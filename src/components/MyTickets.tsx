import { useMemo, useState } from 'react';
import {
  Armchair,
  Calendar,
  MapPin,
  QrCode,
  Search,
  Ticket as TicketIcon,
} from 'lucide-react';
import { AuthSession } from '../types/auth';
import { Ticket } from '../types/ticket';
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatTimeOnlyBR,
} from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';

interface MyTicketsProps {
  tickets: Ticket[];
  session: AuthSession;
  onGoToStorefront: () => void;
}

export function MyTickets({
  tickets,
  session,
  onGoToStorefront,
}: MyTicketsProps) {
  const [lookupInput, setLookupInput] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);

  const visibleTickets = useMemo(() => {
    const userEmail = session.email.trim().toLowerCase();
    const query = lookupInput.trim().toLowerCase();

    if (query) {
      return tickets.filter((t) => {
        const matchesCode = t.code.toLowerCase().includes(query);
        const matchesEmail =
          t.buyerEmail && t.buyerEmail.toLowerCase() === query;
        const matchesEvent = t.eventName.toLowerCase().includes(query);
        return matchesCode || matchesEmail || matchesEvent;
      });
    }

    return tickets.filter(
      (t) =>
        t.buyerUserId === session.userId ||
        (t.buyerEmail && t.buyerEmail.toLowerCase() === userEmail)
    );
  }, [tickets, session.userId, session.email, lookupInput]);

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Meus Ingressos ({visibleTickets.length})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Consulte seus ingressos emitidos, acompanhe o status de portaria e reabra o QR Code.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToStorefront}
          className="px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer"
        >
          Explorar eventos
        </button>
      </div>

      {/* Consulta opcional por código ou e-mail */}
      <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4">
        <label className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
          Localizar ingresso por código (TKT-...), evento ou e-mail de compra
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder={`Exibir ingressos de ${session.email} ou digite TKT-...`}
            className="w-full h-9 pl-9 pr-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>
      </div>

      {selectedTicket && (
        <ThermalReceipt
          tickets={[selectedTicket]}
          title={`Ingresso ${selectedTicket.code}`}
          onClose={() => setSelectedTicket(null)}
        />
      )}

      {visibleTickets.length === 0 ? (
        <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-10 text-center space-y-3">
          <TicketIcon className="w-6 h-6 text-[var(--text-secondary)] mx-auto" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Nenhum ingresso encontrado
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {lookupInput.trim()
              ? 'Nenhum ingresso corresponde ao código ou e-mail informado.'
              : 'Você ainda não realizou compras com esta conta.'}
          </p>
          <button
            type="button"
            onClick={onGoToStorefront}
            className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded cursor-pointer"
          >
            Ver vitrine de eventos
          </button>
        </div>
      ) : (
        <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleTickets.map((t) => (
            <article
              key={t.id}
              className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono-tabular text-sm font-bold text-[var(--text-primary)]">
                      {t.code}
                    </span>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                      {t.eventName}
                    </h3>
                  </div>

                  {t.used ? (
                    <span className="px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)] shrink-0">
                      Já utilizado
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)] shrink-0">
                      Válido
                    </span>
                  )}
                </div>

                <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                  <div className="flex items-center gap-1.5 font-mono-tabular">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {formatDateBR(t.eventDate)} · {t.eventTime}
                    </span>
                  </div>
                  {t.eventVenue && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t.eventVenue}</span>
                    </div>
                  )}
                  {t.seatLabel && (
                    <div className="flex items-center gap-1.5 font-mono-tabular text-[var(--text-primary)] font-medium">
                      <Armchair className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.seatLabel}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-default)] text-[11px]">
                  <div>
                    <span className="text-[var(--text-secondary)] block">
                      Tipo / Lote
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {t.ticketType}
                      {t.batchName ? ` · ${t.batchName}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)] block">
                      Valor pago
                    </span>
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {t.price === 0 ? 'Gratuito' : formatBRL(t.price)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)] block">
                      {t.used ? 'Check-in' : 'Emitido em'}
                    </span>
                    <span className="font-mono-tabular text-[var(--text-primary)]">
                      {t.used && t.usedAt
                        ? formatTimeOnlyBR(t.usedAt)
                        : formatDateTimeBR(t.issuedAt)}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTicket(t)}
                className="w-full h-9 px-3 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                Abrir QR Code / Cupom
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
