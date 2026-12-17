import { AuthSession, UserRole } from '../types/auth';
import {
  createUserInDb,
  findUserByEmailInDb,
  recordAuditEventInDb,
} from '../db/database';
import { generateUniqueId } from '../utils/codeAndQr';
import {
  generateRandomHex,
  hashPasswordPbkdf2,
  sanitizeText,
  verifyPasswordPbkdf2,
} from '../utils/security';

const SESSION_STORAGE_KEY = 'bilheteria_auth_session_v2';
const LOCKOUT_STORAGE_KEY = 'bilheteria_login_lockouts_v1';

export const SESSION_INACTIVITY_MS = 30 * 60 * 1000; // 30 minutos
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000; // 60 segundos

interface LoginAttemptRecord {
  failedCount: number;
  lockedUntil: number | null;
}

function readLockoutMap(): Record<string, LoginAttemptRecord> {
  try {
    const raw = localStorage.getItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLockoutMap(map: Record<string, LoginAttemptRecord>): void {
  localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(map));
}

export function getLoginLockoutRemainingSeconds(email: string): number {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return 0;
  const map = readLockoutMap();
  const entry = map[normalized];
  if (!entry || !entry.lockedUntil) return 0;
  const remainingMs = entry.lockedUntil - Date.now();
  if (remainingMs <= 0) {
    delete map[normalized];
    writeLockoutMap(map);
    return 0;
  }
  return Math.ceil(remainingMs / 1000);
}

function writeSession(session: AuthSession): void {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function getActiveSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      !parsed.userId ||
      !parsed.email ||
      !parsed.role ||
      !parsed.name ||
      typeof parsed.lastActivityAt !== 'number'
    ) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    if (Date.now() - parsed.lastActivityAt >= SESSION_INACTIVITY_MS) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    return parsed as AuthSession;
  } catch {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function touchSessionActivity(): AuthSession | null {
  const session = getActiveSession();
  if (!session) return null;
  const updated: AuthSession = {
    ...session,
    lastActivityAt: Date.now(),
  };
  writeSession(updated);
  return updated;
}

export function clearSessionStorage(): void {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

export async function registerUserWithPbkdf2(params: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<AuthSession> {
  const name = sanitizeText(params.name, 120);
  const email = sanitizeText(params.email, 160).toLowerCase();
  const password = params.password;

  if (!name) {
    throw new Error('Informe seu nome completo.');
  }
  if (!email || !email.includes('@')) {
    throw new Error('Informe um e-mail válido.');
  }
  if (password.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  const existing = findUserByEmailInDb(email);
  if (existing) {
    throw new Error('Já existe uma conta cadastrada com este e-mail.');
  }

  const salt = generateRandomHex(16);
  const passwordHash = await hashPasswordPbkdf2(password, salt);
  const id = generateUniqueId();
  const createdAt = new Date().toISOString();

  await createUserInDb({
    id,
    name,
    email,
    salt,
    passwordHash,
    role: params.role,
    createdAt,
  });

  const session: AuthSession = {
    userId: id,
    name,
    email,
    role: params.role,
    loggedInAt: createdAt,
    lastActivityAt: Date.now(),
  };
  writeSession(session);
  return session;
}

export async function loginUserWithPbkdf2(params: {
  email: string;
  password: string;
}): Promise<AuthSession> {
  const email = sanitizeText(params.email, 160).toLowerCase();
  const password = params.password;

  if (!email || !password) {
    throw new Error('Informe e-mail e senha para entrar.');
  }

  const lockSecs = getLoginLockoutRemainingSeconds(email);
  if (lockSecs > 0) {
    throw new Error(
      `Conta temporariamente bloqueada por tentativas inválidas. Aguarde ${lockSecs}s.`
    );
  }

  const user = findUserByEmailInDb(email);
  const valid =
    user !== null &&
    (await verifyPasswordPbkdf2(password, user.salt, user.passwordHash));

  if (!valid || !user) {
    const map = readLockoutMap();
    const prev = map[email] ?? { failedCount: 0, lockedUntil: null };
    const nextCount = prev.failedCount + 1;

    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      map[email] = {
        failedCount: 0,
        lockedUntil: Date.now() + LOCKOUT_DURATION_MS,
      };
      writeLockoutMap(map);
      await recordAuditEventInDb({
        userId: user?.id ?? 'desconhecido',
        userName: email,
        action: 'LOGIN_LOCKED',
        details: `Bloqueio de 60s aplicado após ${MAX_FAILED_ATTEMPTS} senhas incorretas para ${email}.`,
      });
      throw new Error(
        'Muitas tentativas inválidas. Login bloqueado por 60 segundos.'
      );
    }

    map[email] = { failedCount: nextCount, lockedUntil: null };
    writeLockoutMap(map);

    await recordAuditEventInDb({
      userId: user?.id ?? 'desconhecido',
      userName: email,
      action: 'LOGIN_FAILED',
      details: `Tentativa de login inválida (${nextCount}/${MAX_FAILED_ATTEMPTS}) para ${email}.`,
    });

    const remaining = MAX_FAILED_ATTEMPTS - nextCount;
    throw new Error(
      `E-mail ou senha inválidos. Restam ${remaining} tentativa(s) antes do bloqueio.`
    );
  }

  // Sucesso: limpa bloqueios e registra auditoria
  const map = readLockoutMap();
  if (map[email]) {
    delete map[email];
    writeLockoutMap(map);
  }

  await recordAuditEventInDb({
    userId: user.id,
    userName: user.name,
    action: 'LOGIN_SUCCESS',
    details: `Acesso liberado para ${user.email} (${user.role}).`,
  });

  const session: AuthSession = {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    loggedInAt: new Date().toISOString(),
    lastActivityAt: Date.now(),
  };
  writeSession(session);
  return session;
}
