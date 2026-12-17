import { useEffect, useMemo, useState } from 'react';
import {
  Minus,
  Plus,
  Receipt,
  AlertCircle,
  CheckCircle2,
  Wallet,
} from 'lucide-react';
import {
  CashSession,
  DiscountCoupon,
  EventItem,
  PaymentMethod,
  SeatItem,
  Ticket,
  TicketBatch,
  TicketType,
} from '../types/ticket';
import { computeTicketUnitPrice } from '../db/database';
import { getEventSalesStats } from '../storage/localStore';
import { formatBRL, formatDateBR } from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';
import { SeatMapPicker } from './SeatMapPicker';

interface TicketDeskProps {
  events: EventItem[];
  tickets: Ticket[];
  seats: SeatItem[];
  batches: TicketBatch[];
  coupons: DiscountCoupon[];
  cashSessions: CashSession[];
  operatorName: string;
  initialEventId?: string | null;
  onIssueTickets: (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
    paymentMethod: PaymentMethod;
    seatIds?: string[];
    batchId?: string | null;
    ticketType: TicketType;
    couponCode?: string | null;
  }) => Promise<{ issuedTickets: Ticket[]; error?: string }>;
  onOpenCashSession: (openingAmount: number) => Promise<{ error?: string }>;
  onGoToBuilder?: () => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Dinheiro',
  'Pix',
  'Débito',
  'Crédito',
];

const TICKET_TYPES: TicketType[] = ['Inteira', 'Meia-Entrada', 'Cortesia'];

export function TicketDesk({
  events,
  tickets,
  seats,
  batches,
  coupons,
  cashSessions,
  operatorName,
  initialEventId,
  onIssueTickets,
  onOpenCashSession,
  onGoToBuilder,
}: TicketDeskProps) {
  const [selectedEventId, setSelectedEventId] = useState<string>(() => {
    if (initialEventId && events.some((e) => e.id === initialEventId)) {
      return initialEventId;
    }
    return events[0]?.id ?? '';
  });

  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [ticketType, setTicketType] = useState<TicketType>('Inteira');
  const [couponInput, setCouponInput] = useState('');
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [quantity, setQuantity] = useState<number>(1);
  const [buyerName, setBuyerName] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Pix');
  const [lastIssued, setLastIssued] = useState<Ticket[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [openingInput, setOpeningInput] = useState('100');
  const [cashError, setCashError] = useState<string | null>(null);

  useEffect(() => {
    if (initialEventId && events.some((e) => e.id === initialEventId)) {
      setSelectedEventId(initialEventId);
    } else if (!events.some((e) => e.id === selectedEventId)) {
      setSelectedEventId(events[0]?.id ?? '');
    }
  }, [initialEventId, events, selectedEventId]);

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;

  const eventSeats = useMemo(
    () => seats.filter((s) => s.eventId === selectedEventId),
    [seats, selectedEventId]
  );

  const eventBatches = useMemo(
    () =>
      batches.filter(
        (b) => b.eventId === selectedEventId && b.isActive && b.stockRemaining > 0
      ),
    [batches, selectedEventId]
  );

  const eventCoupons = useMemo(
    () => coupons.filter((c) => c.eventId === selectedEventId),
    [coupons, selectedEventId]
  );

  useEffect(() => {
    setSelectedBatchId(eventBatches[0]?.id ?? '');
    setSelectedSeatIds([]);
    setQuantity(1);
    setCouponInput('');
    setErrorMsg(null);
  }, [selectedEventId]);

  const openSession = cashSessions.find((s) => s.status === 'open') ?? null;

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

  const hasSeatMap = eventSeats.length > 0;
  const stats = selectedEvent
    ? getEventSalesStats(selectedEvent.id, selectedEvent.initialStock, tickets)
    : { soldCount: 0, usedCount: 0, remainingStock: 0, revenue: 0 };

  const availableCount = hasSeatMap
    ? eventSeats.filter((s) => s.status === 'available').length
    : stats.remainingStock;

  const activeBatch =
    eventBatches.find((b) => b.id === selectedBatchId) ??
    eventBatches[0] ??
    null;

  const matchedCoupon = (() => {
    const clean = couponInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) return null;
    return (
      eventCoupons.find(
        (c) => c.code.toUpperCase() === clean && c.active && c.usedCount < c.maxUses
      ) ?? null
    );
  })();

  const maxAllowedQty = activeBatch
    ? Math.min(availableCount, activeBatch.stockRemaining)
    : availableCount;
  const isSoldOut = availableCount === 0;
  const clampedQty = Math.min(Math.max(1, quantity), Math.max(1, maxAllowedQty));

  const selectedSeatsList = eventSeats.filter((s) =>
    selectedSeatIds.includes(s.id)
  );

  const orderSummary = (() => {
    if (!selectedEvent) return { qty: 0, total: 0, discount: 0 };
    const basePrice = activeBatch ? activeBatch.price : selectedEvent.price;

    if (hasSeatMap) {
      let total = 0;
      let discount = 0;
      for (const seat of selectedSeatsList) {
        const calc = computeTicketUnitPrice({
          baseUnitPrice: seat.priceOverride ?? basePrice,
          ticketType,
          coupon: matchedCoupon,
        });
        total += calc.finalPrice;
        discount += calc.discountAmount;
      }
      return { qty: selectedSeatsList.length, total, discount };
    }

    const calc = computeTicketUnitPrice({
      baseUnitPrice: basePrice,
      ticketType,
      coupon: matchedCoupon,
    });
    return {
      qty: clampedQty,
      total: calc.finalPrice * clampedQty,
      discount: calc.discountAmount * clampedQty,
    };
  })();

  const handleToggleSeat = (seatId: string) => {
    setSelectedSeatIds((prev) =>
      prev.includes(seatId)
        ? prev.filter((id) => id !== seatId)
        : [...prev, seatId]
    );
  };

  const handleOpenDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCashError(null);
    const res = await onOpenCashSession(parseFloat(openingInput) || 0);
    if (res.error) setCashError(res.error);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setErrorMsg(null);

    if (hasSeatMap && selectedSeatIds.length === 0) {
      setErrorMsg('Selecione ao menos 1 assento livre no mapa.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onIssueTickets({
        eventId: selectedEvent.id,
        quantity: hasSeatMap ? selectedSeatIds.length : clampedQty,
        buyerName,
        paymentMethod,
        seatIds: hasSeatMap ? selectedSeatIds : undefined,
        batchId: activeBatch ? activeBatch.id : null,
        ticketType,
        couponCode: couponInput.trim() || null,
      });

      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      setLastIssued(res.issuedTickets);
      setSelectedSeatIds([]);
      setQuantity(1);
      setBuyerName('');
      setCouponInput('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Turno de Caixa */}
      <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <Wallet className="w-4 h-4 text-[var(--text-primary)]" />
          {openSession ? (
            <span>
              Turno de caixa aberto por <strong>{openSession.operatorName}</strong> ·
              Esperado em dinheiro:{' '}
              <strong className="font-mono-tabular">
                {formatBRL(openSession.expectedAmount)}
              </strong>
            </span>
          ) : (
            <span className="text-[var(--text-secondary)]">
              Nenhum turno de caixa aberto ({operatorName}). Abra o caixa para registrar fechamento de turno.
            </span>
          )}
        </div>

        {!openSession && (
          <form onSubmit={handleOpenDrawer} className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              step="0.50"
              value={openingInput}
              onChange={(e) => setOpeningInput(e.target.value)}
              placeholder="Fundo R$"
              className="w-24 h-8 px-2 text-xs font-mono-tabular border border-[var(--border-default)] rounded bg-[var(--bg-surface)]"
            />
            <button
              type="submit"
              className="h-8 px-3 text-xs font-medium bg-[var(--accent-operational)] text-white rounded cursor-pointer whitespace-nowrap"
            >
              Abrir caixa
            </button>
          </form>
        )}
      </div>

      {cashError && (
        <div className="no-print p-2.5 rounded border text-xs bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]">
          {cashError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Formulário do PDV */}
        <form
          onSubmit={handleSubmit}
          className="no-print lg:col-span-6 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 space-y-5"
        >
          <div className="border-b border-[var(--border-default)] pb-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              PDV / Emissão Rápida
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Escolha evento, lote, tipo, cupom, assento e emita o cupom assinado.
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
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
            >
              {events.map((evt) => {
                const evtSeats = seats.filter((s) => s.eventId === evt.id);
                const avail =
                  evtSeats.length > 0
                    ? evtSeats.filter((s) => s.status === 'available').length
                    : getEventSalesStats(evt.id, evt.initialStock, tickets)
                        .remainingStock;
                return (
                  <option key={evt.id} value={evt.id}>
                    {evt.title} — {formatBRL(evt.price)} ({avail} disp.)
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
                <span className="text-[var(--text-secondary)] block">
                  Base / Lote
                </span>
                <span className="font-mono-tabular font-semibold">
                  {formatBRL(
                    activeBatch ? activeBatch.price : selectedEvent.price
                  )}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] block">
                  Disponível
                </span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    isSoldOut ? 'text-[var(--status-invalid-text)]' : ''
                  }`}
                >
                  {availableCount}
                </span>
              </div>
            </div>
          )}

          {/* Lotes */}
          {eventBatches.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
                Lote
              </label>
              <select
                value={activeBatch?.id ?? ''}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
              >
                {eventBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} — {formatBRL(b.price)} ({b.stockRemaining} rest.)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Tipo de ingresso */}
          <div>
            <span className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
              Tipo de ingresso
            </span>
            <div className="grid grid-cols-3 gap-2">
              {TICKET_TYPES.map((tType) => (
                <button
                  key={tType}
                  type="button"
                  onClick={() => setTicketType(tType)}
                  className={`h-9 px-2 text-xs font-medium rounded border cursor-pointer transition-colors ${
                    ticketType === tType
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {tType}
                </button>
              ))}
            </div>
          </div>

          {/* Mapa de assentos OU quantidade */}
          {hasSeatMap ? (
            <SeatMapPicker
              seats={eventSeats}
              selectedSeatIds={selectedSeatIds}
              basePrice={
                activeBatch ? activeBatch.price : (selectedEvent?.price ?? 0)
              }
              onToggleSeat={handleToggleSeat}
            />
          ) : (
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
                    max={Math.max(1, maxAllowedQty)}
                    disabled={isSoldOut}
                    value={clampedQty}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) {
                        setQuantity(
                          Math.min(Math.max(1, val), Math.max(1, maxAllowedQty))
                        );
                      }
                    }}
                    className="w-16 h-10 text-center text-sm font-mono-tabular font-semibold border-y border-[var(--border-default)] bg-[var(--bg-surface)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isSoldOut || clampedQty >= maxAllowedQty}
                    onClick={() =>
                      setQuantity((q) => Math.min(maxAllowedQty, q + 1))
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
                      disabled={isSoldOut || preset > maxAllowedQty}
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
          )}

          {/* Cupom e Comprador */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="pos-buyer-name"
                className="block text-xs font-medium text-[var(--text-primary)] mb-1"
              >
                Comprador (opcional)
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
              <label
                htmlFor="pos-coupon"
                className="block text-xs font-medium text-[var(--text-primary)] mb-1"
              >
                Cupom promocional
              </label>
              <input
                id="pos-coupon"
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Ex.: JAZZ10"
                disabled={isSoldOut}
                className="w-full h-10 px-3 text-xs font-mono-tabular uppercase bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
              {couponInput.trim() && (
                <p className="mt-1 text-[11px] font-mono-tabular text-[var(--text-secondary)]">
                  {matchedCoupon
                    ? `Válido: -${
                        matchedCoupon.discountType === 'percent'
                          ? `${matchedCoupon.discountValue}%`
                          : formatBRL(matchedCoupon.discountValue)
                      }`
                    : 'Cupom inválido ou esgotado'}
                </p>
              )}
            </div>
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
              <div>
                <span className="text-xs text-[var(--text-secondary)] block">
                  Total a cobrar ({orderSummary.qty}x)
                </span>
                {orderSummary.discount > 0 && (
                  <span className="text-[11px] font-mono-tabular text-[var(--accent-operational)]">
                    Desconto aplicado: -{formatBRL(orderSummary.discount)}
                  </span>
                )}
              </div>
              <span className="text-2xl font-bold font-mono-tabular text-[var(--text-primary)]">
                {formatBRL(orderSummary.total)}
              </span>
            </div>

            <button
              type="submit"
              disabled={isSoldOut || !selectedEvent || submitting}
              className="w-full h-12 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[var(--accent-operational)] hover:opacity-95 text-white rounded transition-opacity cursor-pointer disabled:opacity-40"
            >
              <Receipt className="w-4 h-4" />
              {isSoldOut
                ? 'Estoque esgotado'
                : submitting
                  ? 'Emitindo...'
                  : 'Emitir ingresso(s)'}
            </button>
          </div>
        </form>

        {/* Área do Cupom Térmico Emitido */}
        <div className="lg:col-span-6 space-y-3">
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
                Preencha os dados ao lado e clique em emitir para gerar os códigos assinados (HMAC-SHA256), QR Codes e visualização térmica 58mm/80mm.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
