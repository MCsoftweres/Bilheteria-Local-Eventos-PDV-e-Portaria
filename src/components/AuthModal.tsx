import { useEffect, useState } from 'react';
import { Lock, LogIn, UserPlus, AlertTriangle } from 'lucide-react';
import {
  AuthSession,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  UserRole,
} from '../types/auth';
import {
  getLoginLockoutRemainingSeconds,
  loginUserWithPbkdf2,
  registerUserWithPbkdf2,
} from '../storage/authStore';

interface AuthModalProps {
  onAuthenticated: (session: AuthSession) => void;
  sessionNotice?: string | null;
}

export function AuthModal({ onAuthenticated, sessionNotice }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('organizador');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    const updateLock = () => {
      setLockSeconds(getLoginLockoutRemainingSeconds(email));
    };
    updateLock();
    const interval = window.setInterval(updateLock, 1000);
    return () => window.clearInterval(interval);
  }, [email]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const remaining = getLoginLockoutRemainingSeconds(email);
    if (remaining > 0) {
      setLockSeconds(remaining);
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginUserWithPbkdf2({ email, password });
      setPassword('');
      onAuthenticated(session);
    } catch (err) {
      setLockSeconds(getLoginLockoutRemainingSeconds(email));
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao entrar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const session = await registerUserWithPbkdf2({
        name,
        email,
        password,
        role,
      });
      setPassword('');
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao criar conta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-main)] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-secondary)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--text-primary)]" />
            <h1 className="text-sm font-semibold text-[var(--text-primary)]">
              Bilheteria Local — Autenticação Obrigatória
            </h1>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {sessionNotice && (
            <div className="p-2.5 rounded border text-xs bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]">
              {sessionNotice}
            </div>
          )}

          {/* Abas Entrar / Criar conta */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-main)] border border-[var(--border-default)] rounded">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Criar conta
            </button>
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Senha
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              {lockSeconds > 0 && (
                <div className="flex items-start gap-2 p-2.5 rounded border text-xs bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Login temporariamente bloqueado por excesso de tentativas. Aguarde{' '}
                    <strong className="font-mono-tabular">{lockSeconds}s</strong>.
                  </span>
                </div>
              )}

              {errorMsg && lockSeconds === 0 && (
                <div className="p-2.5 rounded border text-xs bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || lockSeconds > 0}
                className="w-full h-10 text-sm font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer disabled:opacity-50"
              >
                {lockSeconds > 0
                  ? `Bloqueado (${lockSeconds}s)`
                  : submitting
                    ? 'Autenticando...'
                    : 'Entrar'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Nome completo
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Senha (mínimo 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Crie uma senha forte"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
                  Perfil de acesso
                </label>
                <div className="space-y-1.5">
                  {(['organizador', 'caixa', 'portaria', 'cliente'] as UserRole[]).map(
                    (r) => (
                      <label
                        key={r}
                        className={`flex items-start gap-2.5 p-2.5 rounded border cursor-pointer text-xs ${
                          role === r
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-main)]'
                            : 'border-[var(--border-default)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="role"
                          value={r}
                          checked={role === r}
                          onChange={() => setRole(r)}
                          className="mt-0.5 accent-[#161615]"
                        />
                        <div>
                          <span className="font-semibold text-[var(--text-primary)] block">
                            {ROLE_LABELS[r]}
                          </span>
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            {ROLE_DESCRIPTIONS[r]}
                          </span>
                        </div>
                      </label>
                    )
                  )}
                </div>
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded border text-xs bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 text-sm font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Criando conta...' : 'Criar conta e entrar'}
              </button>
            </form>
          )}

          <p className="text-[11px] text-[var(--text-secondary)] pt-2 border-t border-[var(--border-default)]">
            Credenciais protegidas localmente com salt aleatório e PBKDF2 (SHA-256). Sessão expira após 30 min sem atividade.
          </p>
        </div>
      </div>
    </div>
  );
}
