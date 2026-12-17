import { useEffect, useState } from 'react';
import { Printer, Check } from 'lucide-react';
import { Ticket } from '../types/ticket';
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  generateQrDataUrl,
} from '../utils/codeAndQr';

interface ThermalReceiptProps {
  tickets: Ticket[];
  onClose?: () => void;
  title?: string;
}

type PaperWidth = '58mm' | '80mm';

export function ThermalReceipt({
  tickets,
  onClose,
  title = 'Comprovante de Ingresso',
}: ThermalReceiptProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [paperWidth, setPaperWidth] = useState<PaperWidth>('80mm');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function buildQrs() {
      const entries = await Promise.all(
        tickets.map(async (t) => {
          const url = await generateQrDataUrl(t.code, 220);
          return [t.id, url] as const;
        })
      );
      if (!cancelled) {
        setQrMap(Object.fromEntries(entries));
      }
    }
    if (tickets.length > 0) {
      buildQrs();
    }
    return () => {
      cancelled = true;
    };
  }, [tickets]);

  if (tickets.length === 0) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // Ignora caso clipboard não esteja disponível
    }
  };

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md">
      {/* Barra de controles (oculta na impressão) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap">
            {title} ({tickets.length})
          </h3>
          <div className="flex items-center border border-[var(--border-default)] rounded bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setPaperWidth('58mm')}
              className={`px-2 py-1 text-xs font-mono-tabular rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                paperWidth === '58mm'
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              58mm
            </button>
            <button
              type="button"
              onClick={() => setPaperWidth('80mm')}
              className={`px-2 py-1 text-xs font-mono-tabular rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                paperWidth === '80mm'
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              80mm
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir cupom
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fechar
            </button>
          )}
        </div>
      </div>

      {/* Área de impressão térmica */}
      <div className="print-only-container p-4 sm:p-6 bg-[var(--bg-main)] flex flex-col items-center gap-5">
        {tickets.map((ticket, index) => (
          <article
            key={ticket.id}
            style={{
              width: paperWidth === '58mm' ? '220px' : '302px',
            }}
            className="thermal-ticket-sheet bg-white text-[#161615] border border-dashed border-[#8E8B82] p-4 font-mono-tabular text-xs leading-snug"
          >
            <div className="text-center border-b border-dashed border-[#8E8B82] pb-2.5 mb-2.5">
              <p className="text-[10px] uppercase tracking-wider text-[#5A5955]">
                Ingresso Individual {tickets.length > 1 ? `${index + 1}/${tickets.length}` : ''}
              </p>
              <h4 className="mt-1 text-sm font-bold leading-tight break-words font-sans text-[#161615]">
                {ticket.eventName}
              </h4>
            </div>

            <div className="space-y-1 text-[11px] border-b border-dashed border-[#8E8B82] pb-2.5 mb-3">
              <div className="flex justify-between gap-2">
                <span className="text-[#5A5955]">Data/Hora:</span>
                <span className="font-semibold text-right">
                  {formatDateBR(ticket.eventDate)} · {ticket.eventTime}
                </span>
              </div>
              {ticket.eventVenue && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A5955] shrink-0">Local:</span>
                  <span className="text-right break-words font-sans text-[11px]">
                    {ticket.eventVenue}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#5A5955]">Portador:</span>
                <span className="font-medium text-right truncate max-w-[160px]">
                  {ticket.buyerName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5A5955]">Pagamento:</span>
                <span>{ticket.paymentMethod}</span>
              </div>
              <div className="flex justify-between gap-2 pt-1 border-t border-dotted border-[#D6D3C9]">
                <span className="text-[#5A5955] font-semibold">Valor:</span>
                <span className="font-bold text-sm">{formatBRL(ticket.price)}</span>
              </div>
            </div>

            {/* QR Code real gerado localmente */}
            <div className="flex flex-col items-center justify-center py-1">
              {qrMap[ticket.id] ? (
                <img
                  src={qrMap[ticket.id]}
                  alt={`QR Code do ingresso ${ticket.code}`}
                  className="w-36 h-36 object-contain border border-[#ECEAE2] p-1 bg-white"
                />
              ) : (
                <div className="w-36 h-36 border border-[#D6D3C9] flex items-center justify-center text-[11px] text-[#5A5955]">
                  Gerando QR...
                </div>
              )}

              <button
                type="button"
                onClick={() => handleCopyCode(ticket.code)}
                title="Clique para copiar o código"
                className="no-print-btn mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#D6D3C9] rounded text-sm font-bold tracking-widest text-[#161615] hover:bg-[#F6F5F0] cursor-pointer"
              >
                <span>{ticket.code}</span>
                {copiedCode === ticket.code && (
                  <Check className="w-3.5 h-3.5 text-[#1F5C43]" />
                )}
              </button>
            </div>

            <div className="mt-3 pt-2 border-t border-dashed border-[#8E8B82] text-[10px] text-[#5A5955] text-center space-y-0.5">
              <p>Emitido em {formatDateTimeBR(ticket.issuedAt)}</p>
              <p>Válido para 1 entrada · Não reutilizável</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
