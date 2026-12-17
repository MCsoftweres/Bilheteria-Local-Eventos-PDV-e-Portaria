import { useEffect, useState } from 'react';
import { Minus, Plus, Receipt, AlertCircle, CheckCircle2 } from 'lucide-react';
import { EventItem, PaymentMethod, Ticket } from '../types/ticket';
import { getEventSalesStats } from '../storage/localStore';
import { formatBRL, formatDateBR } from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';

interface TicketDeskProps {
  events: EventItem[];
  tickets: Ticket[];
  initialEventId?: string | null;
  onIssueTickets: (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
    paymentMethod: PaymentMethod;
  }) => { issuedTickets: Ticket[]; error?: string };
  onGoToBuilder?: () => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Dinheiro',
  'Pix',
  'Débito',
  'Crédito',
];

export function TicketDesk({
  events,
  tickets,
  initialEventId,
  onIssueTickets,
  onGoToBuilder,
}: TicketDeskProps) {
  const [selectedEventId, setSelectedEventId] = useState<string>(() => {
    if (initialEventId && events.some((e) => e.id === initialEventId)) {
      return initialEventId;
    }
    return events[0]?.id ?? '';
  });

  const [quantity, setQuantity] = useState<number>(1);
  const [buyerName, setBuyerName] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Pix');
  const [lastIssued, setLastIssued] = useState<Ticket[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialEventId && events.some((e) => e.id === initialEventId)) {
      setSelectedEventId(initialEventId);
    } else if (!events.some((e) => e.id === selectedEventId)) {
      setSelectedEventId(events[0]?.id ?? '');
    }
  }, [initialEventId, events, selectedEventId]);

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;

  if (events.length === 0) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Nenhum evento cadastrado para venda
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          Cadastre um evento primeiro para operar o caixa e emitir ingressos.
        </p>
        {onGoToBuilder && (
          <button
            type="button"
            onClick={onGoToBuilder}
            className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-white rounded hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            Criar evento
          </button>
        )}
      </div>
    );
  }

  const stats = selectedEvent
    ? getEventSalesStats(selectedEvent.id, selectedEvent.initialStock, tickets)
    : { soldCount: 0, usedCount: 0, remainingStock: 0, revenue: 0 };

  const isSoldOut = stats.remainingStock === 0;
  const clampedQty = Math.min(
    Math.max(1, quantity),
    Math.max(1, stats.remainingStock)
  );
  const orderTotal = selectedEvent ? selectedEvent.price * clampedQty : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setErrorMsg(null);

    const res = onIssueTickets({
      eventId: selectedEvent.id,
      quantity: clampedQty,
      buyerName,
      paymentMethod,
    });

    if (res.error) {
      setErrorMsg(res.error);
      return;
    }

    setLastIssued(res.issuedTickets);
    setQuantity(1);
    setBuyerName('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Formulário do PDV */}
      <form
        onSubmit={handleSubmit}
        className="no-print lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 space-y-5"
      >
        <div className="border-b border-[var(--border-default)] pb-3">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            PDV / Emissão Rápida
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Selecione o evento, forma de pagamento e emita o cupom com QR Code.
          </p>
        </div>

        <div>
          <label
            htmlFor="pos-event-select"
            className="block text-xs font-medium text-[var(--text-primary)] mb-1.5"
          >
            Evento
          </label>
          <select
            id="pos-event-select"
            value={selectedEventId}
            onChange={(e) => {
              setSelectedEventId(e.target.value);
              setQuantity(1);
              setErrorMsg(null);
            }}
            className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          >
            {events.map((evt) => {
              const s = getEventSalesStats(evt.id, evt.initialStock, tickets);
              return (
                <option key={evt.id} value={evt.id}>
                  {evt.title} — {formatBRL(evt.price)} ({s.remainingStock} disp.)
                </option>
              );
            })}
          </select>
        </div>

        {selectedEvent && (
          <div className="grid grid-cols-3 gap-2 p-3 rounded bg-[var(--bg-main)] border border-[var(--border-default)] text-xs">
            <div>
              <span className="text-[var(--text-secondary)] block">Data</span>
              <span className="font-mono-tabular font-semibold">
                {formatDateBR(selectedEvent.date)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] block">Unitário</span>
              <span className="font-mono-tabular font-semibold">
                {formatBRL(selectedEvent.price)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] block">Disponível</span>
              <span
                className={`font-mono-tabular font-semibold ${
                  isSoldOut ? 'text-[var(--status-invalid-text)]' : ''
                }`}
              >
                {stats.remainingStock} / {selectedEvent.initialStock}
              </span>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
            Quantidade de ingressos
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center">
              <button
                type="button"
                disabled={isSoldOut || clampedQty <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-10 h-10 flex items-center justify-center border border-[var(--border-default)] rounded-l bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] disabled:opacity-40 cursor-pointer"
                aria-label="Reduzir quantidade"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                max={Math.max(1, stats.remainingStock)}
                disabled={isSoldOut}
                value={clampedQty}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val)) {
                    setQuantity(
                      Math.min(Math.max(1, val), Math.max(1, stats.remainingStock))
                    );
                  }
                }}
                className="w-16 h-10 text-center text-sm font-mono-tabular font-semibold border-y border-[var(--border-default)] bg-[var(--bg-surface)] focus:outline-none"
              />
              <button
                type="button"
                disabled={isSoldOut || clampedQty >= stats.remainingStock}
                onClick={() =>
                  setQuantity((q) => Math.min(stats.remainingStock, q + 1))
                }
                className="w-10 h-10 flex items-center justify-center border border-[var(--border-default)] rounded-r bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] disabled:opacity-40 cursor-pointer"
                aria-label="Aumentar quantidade"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              {[1, 2, 4].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={isSoldOut || preset > stats.remainingStock}
                  onClick={() => setQuantity(preset)}
                  className={`px-2.5 h-9 text-xs font-mono-tabular rounded border cursor-pointer disabled:opacity-40 ${
                    clampedQty === preset && !isSoldOut
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-default)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="pos-buyer-name"
            className="block text-xs font-medium text-[var(--text-primary)] mb-1.5"
          >
            Nome do comprador (opcional)
          </label>
          <input
            id="pos-buyer-name"
            type="text"
            value={buyerName}
            onChange={(e) => setBuyerName(e.target.value)}
            placeholder="Balcão"
            disabled={isSoldOut}
            className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
            Forma de pagamento
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`h-10 px-2 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  paymentMethod === method
                    ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                {method}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 p-3 rounded border text-xs bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="pt-3 border-t border-[var(--border-default)] space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-[var(--text-secondary)]">
              Total a cobrar ({clampedQty}x)
            </span>
            <span className="text-2xl font-bold font-mono-tabular text-[var(--text-primary)]">
              {formatBRL(orderTotal)}
            </span>
          </div>

          <button
            type="submit"
            disabled={isSoldOut || !selectedEvent}
            className="w-full h-12 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[var(--accent-operational)] hover:opacity-95 text-white rounded transition-opacity cursor-pointer disabled:opacity-40"
          >
            <Receipt className="w-4 h-4" />
            {isSoldOut ? 'Estoque esgotado' : 'Emitir ingresso(s)'}
          </button>
        </div>
      </form>

      {/* Área do Cupom Térmico Emitido */}
      <div className="lg:col-span-7 space-y-3">
        {lastIssued.length > 0 ? (
          <>
            <div className="no-print flex items-center justify-between gap-3 px-4 py-3 rounded border bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]">
              <div className="flex items-center gap-2 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Emissão concluída: {lastIssued.length} ingresso(s) pronto(s) para impressão ou leitura na portaria.
                </span>
              </div>
            </div>
            <ThermalReceipt
              tickets={lastIssued}
              title="Cupom Emitido no Caixa"
              onClose={() => setLastIssued([])}
            />
          </>
        ) : (
          <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Nenhum cupom emitido nesta operação
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
              Preencha os dados ao lado e clique em emitir para gerar os códigos únicos, QR Codes e visualização térmica 58mm/80mm.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
