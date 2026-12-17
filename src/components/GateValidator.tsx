import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ScanLine,
} from 'lucide-react';
import { ValidationLog, ValidationResult } from '../types/ticket';
import {
  formatBRL,
  formatDateBR,
  formatTimeOnlyBR,
  normalizeTicketCode,
} from '../utils/codeAndQr';

interface GateValidatorProps {
  logs: ValidationLog[];
  onValidateCode: (rawCode: string) => Promise<ValidationResult>;
}

const CAMERA_REGION_ID = 'gate-qr-camera-region';

export function GateValidator({ logs, onValidateCode }: GateValidatorProps) {
  const [codeInput, setCodeInput] = useState('');
  const [lastResult, setLastResult] = useState<ValidationResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onValidateRef = useRef(onValidateCode);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  onValidateRef.current = onValidateCode;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    return () => {
      const instance = scannerRef.current;
      if (instance) {
        instance
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              instance.clear();
            } catch {
              // Ignora caso DOM já desmontado
            }
          });
        scannerRef.current = null;
      }
    };
  }, []);

  const executeValidation = async (raw: string) => {
    setValidating(true);
    try {
      const result = await onValidateRef.current(raw);
      setLastResult(result);
      setCodeInput('');
    } finally {
      setValidating(false);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || validating) return;
    void executeValidation(codeInput);
  };

  const stopCamera = async () => {
    const instance = scannerRef.current;
    if (instance) {
      try {
        await instance.stop();
      } catch {
        // Câmera já parada
      }
      try {
        instance.clear();
      } catch {
        // Ignora erro de limpeza
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (cameraActive) {
      await stopCamera();
      return;
    }

    try {
      setCameraActive(true);
      await new Promise((resolve) => window.setTimeout(resolve, 50));

      const html5QrCode = new Html5Qrcode(CAMERA_REGION_ID);
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
        },
        (decodedText) => {
          const normalized = normalizeTicketCode(decodedText);
          const now = Date.now();
          if (
            normalized &&
            normalized === lastScanRef.current.code &&
            now - lastScanRef.current.at < 2500
          ) {
            return;
          }
          lastScanRef.current = { code: normalized, at: now };
          void executeValidation(decodedText);
        },
        () => {}
      );
    } catch (err) {
      await stopCamera();
      const message =
        err instanceof Error ? err.message : 'Permissão ou câmera indisponível.';
      if (
        message.toLowerCase().includes('permission') ||
        message.toLowerCase().includes('notallowed')
      ) {
        setCameraError(
          'Permissão de câmera negada pelo navegador. Utilize o leitor USB ou cole o código assinado.'
        );
      } else {
        setCameraError(
          'Nenhuma câmera acessível neste dispositivo. Utilize o leitor USB ou código assinado.'
        );
      }
    }
  };

  const statusStyles = {
    valid: {
      bg: 'var(--status-valid-bg)',
      border: 'var(--status-valid-border)',
      text: 'var(--status-valid-text)',
      label: 'Liberado',
      Icon: CheckCircle2,
    },
    already_used: {
      bg: 'var(--status-used-bg)',
      border: 'var(--status-used-border)',
      text: 'var(--status-used-text)',
      label: 'Já utilizado',
      Icon: AlertTriangle,
    },
    invalid: {
      bg: 'var(--status-invalid-bg)',
      border: 'var(--status-invalid-border)',
      text: 'var(--status-invalid-text)',
      label: 'Inválido',
      Icon: XCircle,
    },
  } as const;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Painel de leitura e status imediato */}
      <div className="lg:col-span-6 space-y-4">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Portaria / Validação Criptográfica
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Valida assinatura HMAC-SHA256 antes de liberar a entrada no SQLite.
              </p>
            </div>
            <button
              type="button"
              onClick={startCamera}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                cameraActive
                  ? 'bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              {cameraActive ? (
                <>
                  <CameraOff className="w-3.5 h-3.5" />
                  Desativar câmera
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  Ler com câmera
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <ScanLine className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="TKT-8F4K2M.9A3F1C..."
                autoComplete="off"
                className="w-full h-12 pl-9 pr-3 text-sm font-mono-tabular uppercase tracking-wider bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={validating}
              className="h-12 px-5 text-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {validating ? 'Validando...' : 'Validar'}
            </button>
          </form>

          {cameraError && (
            <div className="p-3 rounded border text-xs bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]">
              {cameraError}
            </div>
          )}

          {cameraActive && (
            <div className="space-y-2">
              <div
                id={CAMERA_REGION_ID}
                className="w-full overflow-hidden rounded border border-[var(--border-default)] bg-[#161615]"
              />
              <p className="text-[11px] text-[var(--text-secondary)] text-center">
                Aponte o QR Code do ingresso para a área central da câmera.
              </p>
            </div>
          )}
        </div>

        {/* Cartão de resultado de alta legibilidade */}
        {lastResult && (
          <div
            className="p-5 rounded-md border-2 space-y-3"
            style={{
              backgroundColor: statusStyles[lastResult.status].bg,
              borderColor: statusStyles[lastResult.status].border,
              color: statusStyles[lastResult.status].text,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {(() => {
                  const Icon = statusStyles[lastResult.status].Icon;
                  return <Icon className="w-6 h-6 shrink-0" />;
                })()}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider">
                    {statusStyles[lastResult.status].label}
                  </p>
                  <h3 className="text-xl font-bold leading-tight">
                    {lastResult.message}
                  </h3>
                </div>
              </div>
              <span className="text-xs font-mono-tabular">
                {formatTimeOnlyBR(lastResult.validatedAt)}
              </span>
            </div>

            {lastResult.ticket && (
              <div className="pt-3 border-t border-current/20 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="opacity-80 block">Código</span>
                  <span className="font-mono-tabular font-bold text-sm">
                    {lastResult.ticket.code}
                  </span>
                </div>
                <div>
                  <span className="opacity-80 block">Portador</span>
                  <span className="font-semibold">
                    {lastResult.ticket.buyerName}
                  </span>
                </div>
                {lastResult.ticket.seatLabel && (
                  <div className="col-span-2 p-2 rounded border border-current/30 bg-white/60 font-mono-tabular font-bold">
                    Assento: {lastResult.ticket.seatLabel}
                  </div>
                )}
                <div>
                  <span className="opacity-80 block">Tipo / Lote</span>
                  <span className="font-semibold">
                    {lastResult.ticket.ticketType}
                    {lastResult.ticket.batchName
                      ? ` · ${lastResult.ticket.batchName}`
                      : ''}
                  </span>
                </div>
                <div>
                  <span className="opacity-80 block">Desconto</span>
                  <span className="font-mono-tabular font-semibold">
                    {lastResult.ticket.discountAmount > 0
                      ? `-${formatBRL(lastResult.ticket.discountAmount)}${
                          lastResult.ticket.couponCode
                            ? ` (${lastResult.ticket.couponCode})`
                            : ''
                        }`
                      : 'Nenhum'}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="opacity-80 block">Evento</span>
                  <span className="font-semibold">
                    {lastResult.ticket.eventName} ·{' '}
                    {formatDateBR(lastResult.ticket.eventDate)}{' '}
                    {lastResult.ticket.eventTime}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Histórico de validações da portaria */}
      <div className="lg:col-span-6 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-secondary)]">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Últimas leituras na portaria
          </h3>
          <span className="text-xs font-mono-tabular text-[var(--text-secondary)]">
            {logs.length} registro(s)
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
            Nenhuma leitura realizada ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-main)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-3 font-medium">Hora</th>
                  <th className="py-2.5 px-3 font-medium">Código</th>
                  <th className="py-2.5 px-3 font-medium">Resultado</th>
                  <th className="py-2.5 px-3 font-medium">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {logs.slice(0, 30).map((log) => {
                  const style = statusStyles[log.status];
                  return (
                    <tr key={log.id} className="hover:bg-[var(--bg-main)]">
                      <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap text-[var(--text-secondary)]">
                        {formatTimeOnlyBR(log.validatedAt)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular font-semibold whitespace-nowrap max-w-[130px] truncate">
                        {log.code}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className="inline-block px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap"
                          style={{
                            backgroundColor: style.bg,
                            borderColor: style.border,
                            color: style.text,
                          }}
                        >
                          {log.message}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)] max-w-[210px] truncate">
                        {log.eventName
                          ? `${log.ticketType ?? 'Inteira'}${
                              log.seatLabel ? ` · ${log.seatLabel}` : ''
                            } · ${log.buyerName ?? '—'}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
