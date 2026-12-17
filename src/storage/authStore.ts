import { AuthSession, UserAccount, UserRole } from '../types/auth';
import { generateUniqueId } from '../utils/codeAndQr';

const AUTH_STORAGE_KEYS = {
  users: 'bilheteria_auth_users_v1',
  session: 'bilheteria_auth_session_v1',
} as const;

interface DemoPreset {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export const DEMO_ACCOUNTS: DemoPreset[] = [
  {
    name: 'Clara Mendes',
    email: 'organizador@bilheteria.local',
    password: '123456',
    role: 'organizador',
  },
  {
    name: 'Rafael Lima',
    email: 'caixa@bilheteria.local',
    password: '123456',
    role: 'caixa',
  },
  {
    name: 'Bruno Alves',
    email: 'portaria@bilheteria.local',
    password: '123456',
    role: 'portaria',
  },
];

export async function hashPasswordSha256(
  password: string,
  normalizedEmail: string
): Promise<string> {
  const payload = `${normalizedEmail}::${password}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  throw new Error('Web Crypto API (SHA-256) indisponível neste ambiente.');
}

function readUsers(): UserAccount[] {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEYS.users);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UserAccount[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: UserAccount[]): void {
  localStorage.setItem(AUTH_STORAGE_KEYS.users, JSON.stringify(users));
}

export function getActiveSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEYS.session);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.userId || !parsed.email || !parsed.role || !parsed.name) {
      return null;
    }
    return parsed as AuthSession;
  } catch {
    return null;
  }
}

function writeSession(user: UserAccount): AuthSession {
  const session: AuthSession = {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    loggedInAt: new Date().toISOString(),
  };
  localStorage.setItem(AUTH_STORAGE_KEYS.session, JSON.stringify(session));
  return session;
}

export function logoutSession(): void {
  localStorage.removeItem(AUTH_STORAGE_KEYS.session);
}

export async function ensureDemoUsersSeeded(): Promise<void> {
  const existing = readUsers();
  if (existing.length > 0) return;

  const seeded: UserAccount[] = await Promise.all(
    DEMO_ACCOUNTS.map(async (preset) => {
      const normalizedEmail = preset.email.trim().toLowerCase();
      const passwordHash = await hashPasswordSha256(
        preset.password,
        normalizedEmail
      );
      return {
        id: generateUniqueId(),
        name: preset.name,
        email: normalizedEmail,
        passwordHash,
        role: preset.role,
        createdAt: new Date().toISOString(),
      };
    })
  );

  writeUsers(seeded);
}

export async function registerLocalUser(params: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<AuthSession> {
  await ensureDemoUsersSeeded();

  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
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

  const users = readUsers();
  if (users.some((u) => u.email === email)) {
    throw new Error('Já existe uma conta cadastrada com este e-mail.');
  }

  const passwordHash = await hashPasswordSha256(password, email);
  const newUser: UserAccount = {
    id: generateUniqueId(),
    name,
    email,
    passwordHash,
    role: params.role,
    createdAt: new Date().toISOString(),
  };

  writeUsers([...users, newUser]);
  return writeSession(newUser);
}

export async function loginLocalUser(params: {
  email: string;
  password: string;
}): Promise<AuthSession> {
  await ensureDemoUsersSeeded();

  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!email || !password) {
    throw new Error('Informe e-mail e senha para entrar.');
  }

  const users = readUsers();
  const found = users.find((u) => u.email === email);
  if (!found) {
    throw new Error('E-mail ou senha inválidos.');
  }

  const passwordHash = await hashPasswordSha256(password, email);
  if (passwordHash !== found.passwordHash) {
    throw new Error('E-mail ou senha inválidos.');
  }

  return writeSession(found);
}

export async function loginQuickDemo(role: UserRole): Promise<AuthSession> {
  await ensureDemoUsersSeeded();

  const preset = DEMO_ACCOUNTS.find((a) => a.role === role);
  if (!preset) {
    throw new Error('Perfil de demonstração não encontrado.');
  }

  const normalizedEmail = preset.email.toLowerCase();
  const users = readUsers();
  let target = users.find((u) => u.email === normalizedEmail);

  if (!target) {
    const passwordHash = await hashPasswordSha256(
      preset.password,
      normalizedEmail
    );
    target = {
      id: generateUniqueId(),
      name: preset.name,
      email: normalizedEmail,
      passwordHash,
      role: preset.role,
      createdAt: new Date().toISOString(),
    };
    writeUsers([...users, target]);
  }

  return writeSession(target);
}
