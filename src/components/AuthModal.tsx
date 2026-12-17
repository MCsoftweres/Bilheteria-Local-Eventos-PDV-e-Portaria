import { useState } from 'react';
import { Lock, UserPlus, LogIn, X } from 'lucide-react';
import {
  AuthSession,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  UserRole,
} from '../types/auth';
import {
  loginLocalUser,
  loginQuickDemo,
  registerLocalUser,
} from '../storage/authStore';

interface AuthModalProps {
  onAuthenticated: (session: AuthSession) => void;
  onClose?: () => void;
  allowClose?: boolean;
}

export function AuthModal({
  onAuthenticated,
  onClose,
  allowClose = false,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('organizador');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const session = await loginLocalUser({ email, password });
      onAuthenticated(session);
    } catch (err) {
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
      const session = await registerLocalUser({ name, email, password, role });
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao criar conta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (demoRole: UserRole) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const session = await loginQuickDemo(demoRole);
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Falha ao carregar acesso demo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#161615]/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--text-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Acesso Operacional Local
            </h2>
          </div>
          {allowClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Fechar janela de login"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-5">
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
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operador@bilheteria.local"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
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
                {submitting ? 'Verificando...' : 'Entrar no sistema'}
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
                  placeholder="Ex.: Mariana Souza"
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
                  placeholder="nome@local"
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
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
                  Perfil de acesso
                </label>
                <div className="space-y-1.5">
                  {(['organizador', 'caixa', 'portaria'] as UserRole[]).map((r) => (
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
                  ))}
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
                className="w-full h-10 text-sm font-medium bg-[var(--accent-operational)] hover:opacity-95 text-white rounded transition-opacity cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Criando conta...' : 'Criar conta e entrar'}
              </button>
            </form>
          )}

          {/* Acesso rápido de demonstração */}
          <div className="pt-4 border-t border-[var(--border-default)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Acesso rápido de demonstração
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                1 clique (SHA-256 local)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['organizador', 'caixa', 'portaria'] as UserRole[]).map((demoRole) => (
                <button
                  key={demoRole}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleQuickDemo(demoRole)}
                  className="px-2.5 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-main)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded transition-colors cursor-pointer text-center"
                >
                  {ROLE_LABELS[demoRole]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
