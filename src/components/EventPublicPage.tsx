import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Minus,
  Plus,
  AlertCircle,
} from 'lucide-react';
import {
  DiscountCoupon,
  EventItem,
  PaymentMethod,
  SeatItem,
  Ticket,
  TicketBatch,
  TicketType,
} from '../types/ticket';
import { computeTicketUnitPrice } from '../db/database';
import {
  formatBRL,
  formatDateBR,
  getContrastTextColor,
  isColorDark,
} from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';
import { EventMapView } from './EventMapView';
import { SeatMapPicker } from './SeatMapPicker';

interface EventPublicPageProps {
  event: EventItem;
  seats?: SeatItem[];
  batches?: TicketBatch[];
  coupons?: DiscountCoupon[];
  soldCount: number;
  isPreview?: boolean;
  defaultBuyerName?: string;
  defaultBuyerEmail?: string;
  onBack?: () => void;
  onIssuePublicTickets?: (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
    buyerEmail?: string;
    paymentMethod: PaymentMethod;
    seatIds?: string[];
    batchId?: string | null;
    ticketType: TicketType;
    couponCode?: string | null;
  }) => Promise<{ issuedTickets: Ticket[]; error?: string }>;
}

const PUBLIC_PAYMENT_METHODS: Array<'Pix' | 'Crédito' | 'Débito'> = [
  'Pix',
  'Crédito',
  'Débito',
];

export function EventPublicPage({
  event,
  seats = [],
  batches = [],
  coupons = [],
  soldCount,
  isPreview = false,
  defaultBuyerName = '',
  defaultBuyerEmail = '',
  onBack,
  onIssuePublicTickets,
}: EventPublicPageProps) {
  const activeBatches = useMemo(
    () => batches.filter((b) => b.isActive && b.stockRemaining > 0),
    [batches]
  );

  const [selectedBatchId, setSelectedBatchId] = useState<string>(() =>
    activeBatches[0]?.id ?? ''
  );
  const [ticketType, setTicketType] = useState<TicketType>('Inteira');
  const [couponInput, setCouponInput] = useState('');
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [buyerName, setBuyerName] = useState(defaultBuyerName);
  const [buyerEmail, setBuyerEmail] = useState(defaultBuyerEmail);
  const [paymentMethod, setPaymentMethod] = useState<'Pix' | 'Crédito' | 'Débito'>(
    'Pix'
  );
  const [issuedTickets, setIssuedTickets] = useState<Ticket[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewNotice, setPreviewNotice] = useState(false);

  const hasSeatMap = seats.length > 0;
  const remainingStock = hasSeatMap
    ? seats.filter((s) => s.status === 'available').length
    : Math.max(0, event.initialStock - soldCount);
  const isSoldOut = remainingStock === 0;

  const activeBatch =
    activeBatches.find((b) => b.id === selectedBatchId) ??
    activeBatches[0] ??
    null;

  const matchedCoupon = useMemo(() => {
    const clean = couponInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) return null;
    return (
      coupons.find(
        (c) => c.code.toUpperCase() === clean && c.active && c.usedCount < c.maxUses
      ) ?? null
    );
  }, [couponInput, coupons]);

  const { theme, pageConfig } = event;
  const darkPage = isColorDark(theme.backgroundColor);
  const pageTextColor = darkPage ? '#F6F5F0' : '#161615';
  const pageMutedColor = darkPage ? '#B8B5AC' : '#5A5955';
  const pageSurfaceBg = darkPage ? '#222220' : '#FFFFFF';
  const pageBorderColor = darkPage ? '#3A3935' : '#D6D3C9';
  const accentTextColor = getContrastTextColor(theme.accentColor);
  const solidCoverTextColor = getContrastTextColor(theme.accentColor);

  const maxOrderQty = activeBatch
    ? Math.min(remainingStock, activeBatch.stockRemaining)
    : remainingStock;
  const clampedQty = Math.min(Math.max(1, quantity), Math.max(1, maxOrderQty));

  const selectedSeatsList = useMemo(
    () => seats.filter((s) => selectedSeatIds.includes(s.id)),
    [seats, selectedSeatIds]
  );

  const orderSummary = useMemo(() => {
    const baseBatchOrEventPrice = activeBatch ? activeBatch.price : event.price;

    if (hasSeatMap) {
      let total = 0;
      let totalDiscount = 0;
      for (const s of selectedSeatsList) {
        const raw = s.priceOverride ?? baseBatchOrEventPrice;
        const calc = computeTicketUnitPrice({
          baseUnitPrice: raw,
          ticketType,
          coupon: matchedCoupon,
        });
        total += calc.finalPrice;
        totalDiscount += calc.discountAmount;
      }
      return {
        qty: selectedSeatsList.length,
        total,
        totalDiscount,
      };
    }

    const calc = computeTicketUnitPrice({
      baseUnitPrice: baseBatchOrEventPrice,
      ticketType,
      coupon: matchedCoupon,
    });
    return {
      qty: clampedQty,
      total: calc.finalPrice * clampedQty,
      totalDiscount: calc.discountAmount * clampedQty,
    };
  }, [
    activeBatch,
    event.price,
    hasSeatMap,
    selectedSeatsList,
    ticketType,
    matchedCoupon,
    clampedQty,
  ]);

  const handleToggleSeat = (seatId: string) => {
    setSelectedSeatIds((prev) =>
      prev.includes(seatId)
        ? prev.filter((id) => id !== seatId)
        : [...prev, seatId]
    );
  };

  const handleConfirmPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isPreview) {
      setPreviewNotice(true);
      setTimeout(() => setPreviewNotice(false), 3000);
      return;
    }

    if (hasSeatMap && selectedSeatIds.length === 0) {
      setErrorMsg('Selecione pelo menos 1 assento livre no mapa.');
      return;
    }

    if (!onIssuePublicTickets) return;

    setSubmitting(true);
    try {
      const result = await onIssuePublicTickets({
        eventId: event.id,
        quantity: hasSeatMap ? selectedSeatIds.length : clampedQty,
        buyerName,
        buyerEmail: buyerEmail.trim() || undefined,
        paymentMethod,
        seatIds: hasSeatMap ? selectedSeatIds : undefined,
        batchId: activeBatch ? activeBatch.id : null,
        ticketType,
        couponCode: couponInput.trim() || null,
      });

      if (result.error) {
        setErrorMsg(result.error);
        return;
      }

      setIssuedTickets(result.issuedTickets);
      setSelectedSeatIds([]);
      setQuantity(1);
      setCouponInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const renderCover = (compactTwoColumn: boolean) => {
    if (theme.coverStyle === 'minimal') return null;

    if (theme.coverStyle === 'image') {
      if (theme.coverImageDataUrl) {
        return (
          <div
            className={`overflow-hidden border ${
              compactTwoColumn
                ? 'h-64 lg:h-full min-h-[260px] rounded'
                : 'w-full h-56 sm:h-72 rounded'
            }`}
            style={{ borderColor: pageBorderColor }}
          >
            <img
              src={theme.coverImageDataUrl}
              alt={event.title}
              className="w-full h-full object-cover"
            />
          </div>
        );
      }
      return (
        <div
          className={`flex flex-col justify-between p-6 border ${
            compactTwoColumn
              ? 'h-64 lg:h-full min-h-[260px] rounded'
              : 'w-full h-52 rounded'
          }`}
          style={{
            backgroundColor: theme.accentColor,
            color: solidCoverTextColor,
            borderColor: pageBorderColor,
          }}
        >
          <span className="text-xs font-mono-tabular uppercase tracking-wider opacity-80">
            {formatDateBR(event.date)} · {event.time}
          </span>
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-balance">
              {event.title || 'Título do evento'}
            </h2>
            {event.subtitle && (
              <p className="mt-2 text-sm opacity-90 max-w-xl">{event.subtitle}</p>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className={`flex flex-col justify-between p-6 sm:p-8 border ${
          compactTwoColumn
            ? 'h-full min-h-[260px] rounded'
            : 'w-full min-h-[190px] rounded'
        }`}
        style={{
          backgroundColor: theme.accentColor,
          color: solidCoverTextColor,
          borderColor: pageBorderColor,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular opacity-85">
          <span>
            {formatDateBR(event.date)} · {event.time}
          </span>
          {pageConfig.showAddress && event.venue && (
            <span className="truncate max-w-xs">{event.venue}</span>
          )}
        </div>
        <div className="mt-6">
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight text-balance">
            {event.title || 'Título do evento'}
          </h2>
          {event.subtitle && (
            <p className="mt-3 text-sm sm:text-base opacity-90 leading-relaxed max-w-2xl">
              {event.subtitle}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderEventDetails = () => (
    <div className="space-y-4">
      {(theme.coverStyle !== 'solid' || theme.layout === 'two-column') && (
        <div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance"
            style={{ color: pageTextColor }}
          >
            {event.title || 'Título do evento'}
          </h1>
          {event.subtitle && (
            <p
              className="mt-2 text-sm sm:text-base leading-relaxed"
              style={{ color: pageMutedColor }}
            >
              {event.subtitle}
            </p>
          )}
        </div>
      )}

      <div
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4 border-y text-sm"
        style={{ borderColor: pageBorderColor }}
      >
        <div className="flex items-start gap-2.5">
          <Calendar
            className="w-4 h-4 mt-0.5 shrink-0"
            style={{ color: pageMutedColor }}
          />
          <div>
            <p className="text-xs" style={{ color: pageMutedColor }}>
              Data
            </p>
            <p className="font-medium font-mono-tabular">
              {formatDateBR(event.date)}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <Clock
            className="w-4 h-4 mt-0.5 shrink-0"
            style={{ color: pageMutedColor }}
          />
          <div>
            <p className="text-xs" style={{ color: pageMutedColor }}>
              Horário de início
            </p>
            <p className="font-medium font-mono-tabular">{event.time || '—'}</p>
          </div>
        </div>

        {pageConfig.showAddress && (
          <div className="flex items-start gap-2.5 sm:col-span-2">
            <MapPin
              className="w-4 h-4 mt-0.5 shrink-0"
              style={{ color: pageMutedColor }}
            />
            <div>
              <p className="text-xs" style={{ color: pageMutedColor }}>
                Local
              </p>
              <p className="font-medium">
                {event.venue || 'Endereço não informado'}
              </p>
            </div>
          </div>
        )}
      </div>

      {(pageConfig.showRemainingStock || pageConfig.showSoldCount) && (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular"
          style={{ color: pageMutedColor }}
        >
          {pageConfig.showRemainingStock && (
            <span>
              Disponíveis:{' '}
              <strong style={{ color: pageTextColor }}>{remainingStock}</strong>
            </span>
          )}
          {pageConfig.showRemainingStock && pageConfig.showSoldCount && (
            <span aria-hidden="true">·</span>
          )}
          {pageConfig.showSoldCount && (
            <span>
              Emitidos:{' '}
              <strong style={{ color: pageTextColor }}>{soldCount}</strong>
            </span>
          )}
        </div>
      )}

      {pageConfig.showRules && event.rules && (
        <div
          className="p-3.5 rounded border text-xs leading-relaxed"
          style={{
            backgroundColor: darkPage ? '#1B1B19' : 'rgba(0,0,0,0.03)',
            borderColor: pageBorderColor,
            color: pageMutedColor,
          }}
        >
          <p className="font-semibold mb-1" style={{ color: pageTextColor }}>
            Regras e avisos
          </p>
          <p className="whitespace-pre-line">{event.rules}</p>
        </div>
      )}

      {hasSeatMap && (
        <SeatMapPicker
          seats={seats}
          selectedSeatIds={selectedSeatIds}
          basePrice={activeBatch ? activeBatch.price : event.price}
          onToggleSeat={handleToggleSeat}
          borderColor={pageBorderColor}
          textColor={pageTextColor}
          mutedColor={pageMutedColor}
        />
      )}

      {pageConfig.showMap !== false &&
        event.location &&
        Number.isFinite(event.location.lat) &&
        Number.isFinite(event.location.lng) && (
          <EventMapView
            location={event.location}
            eventTitle={event.title}
            venue={pageConfig.showAddress ? event.venue : undefined}
            accentColor={theme.accentColor}
            borderColor={pageBorderColor}
            textColor={pageTextColor}
            mutedColor={pageMutedColor}
          />
        )}
    </div>
  );

  const renderPurchaseBox = () => (
    <form
      onSubmit={handleConfirmPurchase}
      className="p-5 rounded border space-y-4"
      style={{
        backgroundColor: pageSurfaceBg,
        borderColor: pageBorderColor,
        color: pageTextColor,
      }}
    >
      <div
        className="flex items-baseline justify-between gap-4 border-b pb-3"
        style={{ borderColor: pageBorderColor }}
      >
        <div>
          <span className="text-xs block" style={{ color: pageMutedColor }}>
            {activeBatch ? activeBatch.name : 'Ingresso individual'}
          </span>
          <span className="text-2xl font-bold font-mono-tabular">
            {(activeBatch ? activeBatch.price : event.price) === 0
              ? 'Gratuito'
              : formatBRL(activeBatch ? activeBatch.price : event.price)}
          </span>
        </div>
        {pageConfig.showRemainingStock && (
          <span
            className="text-xs font-mono-tabular"
            style={{ color: pageMutedColor }}
          >
            {isSoldOut ? 'Esgotado' : `${remainingStock} restantes`}
          </span>
        )}
      </div>

      {/* Seletor de lote */}
      {activeBatches.length > 0 && (
        <div className="space-y-1.5">
          <label className="block text-xs font-medium" style={{ color: pageMutedColor }}>
            Lote
          </label>
          <select
            value={activeBatch?.id ?? ''}
            onChange={(e) => setSelectedBatchId(e.target.value)}
            disabled={isSoldOut}
            className="w-full h-10 px-3 text-xs rounded border bg-transparent"
            style={{ borderColor: pageBorderColor }}
          >
            {activeBatches.map((b) => (
              <option key={b.id} value={b.id} className="text-[#161615]">
                {b.name} — {formatBRL(b.price)} ({b.stockRemaining} disp.)
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Tipo de ingresso */}
      <div className="space-y-1.5">
        <span className="block text-xs font-medium" style={{ color: pageMutedColor }}>
          Tipo de ingresso
        </span>
        <div className="grid grid-cols-2 gap-2">
          {(['Inteira', 'Meia-Entrada'] as const).map((typeOpt) => (
            <button
              key={typeOpt}
              type="button"
              onClick={() => setTicketType(typeOpt)}
              className="h-9 px-2 text-xs font-medium rounded border cursor-pointer transition-opacity"
              style={{
                borderColor:
                  ticketType === typeOpt ? theme.accentColor : pageBorderColor,
                backgroundColor:
                  ticketType === typeOpt ? theme.accentColor : 'transparent',
                color: ticketType === typeOpt ? accentTextColor : pageTextColor,
              }}
            >
              {typeOpt === 'Meia-Entrada' ? 'Meia-Entrada (50%)' : 'Inteira'}
            </button>
          ))}
        </div>
      </div>

      {/* Quantidade ou resumo dos assentos selecionados */}
      {hasSeatMap ? (
        <div className="space-y-1.5">
          <span className="block text-xs font-medium" style={{ color: pageMutedColor }}>
            Assentos selecionados ({selectedSeatsList.length})
          </span>
          {selectedSeatsList.length === 0 ? (
            <p className="text-xs" style={{ color: pageMutedColor }}>
              Selecione no mapa ao lado os assentos desejados.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {selectedSeatsList.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleToggleSeat(s.id)}
                  className="px-2 py-1 text-[11px] font-mono-tabular rounded border cursor-pointer"
                  style={{ borderColor: pageBorderColor }}
                  title="Clique para remover"
                >
                  {s.sectorName} · {s.label} ×
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <label className="block text-xs font-medium" style={{ color: pageMutedColor }}>
            Quantidade
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSoldOut || clampedQty <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="w-10 h-10 flex items-center justify-center rounded border disabled:opacity-40 cursor-pointer"
              style={{ borderColor: pageBorderColor }}
              aria-label="Diminuir quantidade"
            >
              <Minus className="w-4 h-4" />
            </button>
            <input
              type="number"
              min={1}
              max={Math.max(1, maxOrderQty)}
              value={clampedQty}
              disabled={isSoldOut}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!Number.isNaN(val)) {
                  setQuantity(Math.min(Math.max(1, val), Math.max(1, maxOrderQty)));
                }
              }}
              className="w-20 h-10 text-center font-mono-tabular font-semibold rounded border bg-transparent"
              style={{ borderColor: pageBorderColor }}
            />
            <button
              type="button"
              disabled={isSoldOut || clampedQty >= maxOrderQty}
              onClick={() => setQuantity((q) => Math.min(maxOrderQty, q + 1))}
              className="w-10 h-10 flex items-center justify-center rounded border disabled:opacity-40 cursor-pointer"
              style={{ borderColor: pageBorderColor }}
              aria-label="Aumentar quantidade"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cupom promocional */}
      <div className="space-y-1">
        <label className="block text-xs font-medium" style={{ color: pageMutedColor }}>
          Cupom de desconto (opcional)
        </label>
        <input
          type="text"
          value={couponInput}
          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
          placeholder="Ex.: JAZZ10"
          disabled={isSoldOut}
          className="w-full h-9 px-3 text-xs font-mono-tabular uppercase rounded border bg-transparent focus:outline-none"
          style={{ borderColor: pageBorderColor }}
        />
        {couponInput.trim() && (
          <p className="text-[11px] font-mono-tabular">
            {matchedCoupon
              ? `Cupom ${matchedCoupon.code} válido (-${
                  matchedCoupon.discountType === 'percent'
                    ? `${matchedCoupon.discountValue}%`
                    : formatBRL(matchedCoupon.discountValue)
                })`
              : 'Cupom não encontrado ou esgotado.'}
          </p>
        )}
      </div>

      {/* Dados do comprador e pagamento */}
      <div className="space-y-2.5">
        <div>
          <label
            htmlFor={`public-buyer-${event.id}`}
            className="block text-xs font-medium mb-1"
            style={{ color: pageMutedColor }}
          >
            Nome completo
          </label>
          <input
            id={`public-buyer-${event.id}`}
            type="text"
            required={!isPreview}
            value={buyerName}
            onChange={(e) => setBuyerName(e.target.value)}
            placeholder="Nome do participante"
            disabled={isSoldOut}
            className="w-full h-10 px-3 text-sm rounded border bg-transparent focus:outline-none"
            style={{ borderColor: pageBorderColor }}
          />
        </div>

        <div>
          <label
            htmlFor={`public-email-${event.id}`}
            className="block text-xs font-medium mb-1"
            style={{ color: pageMutedColor }}
          >
            E-mail (opcional)
          </label>
          <input
            id={`public-email-${event.id}`}
            type="email"
            value={buyerEmail}
            onChange={(e) => setBuyerEmail(e.target.value)}
            placeholder="para localizar em Meus Ingressos"
            disabled={isSoldOut}
            className="w-full h-10 px-3 text-sm rounded border bg-transparent focus:outline-none"
            style={{ borderColor: pageBorderColor }}
          />
        </div>

        <div>
          <span
            className="block text-xs font-medium mb-1"
            style={{ color: pageMutedColor }}
          >
            Forma de pagamento
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {PUBLIC_PAYMENT_METHODS.map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => setPaymentMethod(pm)}
                className="h-9 text-xs font-medium rounded border cursor-pointer"
                style={{
                  borderColor:
                    paymentMethod === pm ? theme.accentColor : pageBorderColor,
                  backgroundColor:
                    paymentMethod === pm ? theme.accentColor : 'transparent',
                  color: paymentMethod === pm ? accentTextColor : pageTextColor,
                }}
              >
                {pm}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Total */}
      <div
        className="flex items-baseline justify-between pt-3 border-t"
        style={{ borderColor: pageBorderColor }}
      >
        <div>
          <span className="text-xs block" style={{ color: pageMutedColor }}>
            Total ({orderSummary.qty} ingresso{orderSummary.qty !== 1 ? 's' : ''})
          </span>
          {orderSummary.totalDiscount > 0 && (
            <span className="text-[11px] font-mono-tabular text-[#1F5C43]">
              Economia: {formatBRL(orderSummary.totalDiscount)}
            </span>
          )}
        </div>
        <span className="font-mono-tabular font-bold text-xl">
          {formatBRL(orderSummary.total)}
        </span>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 p-2.5 rounded border text-xs bg-[#FBEAE8] border-[#B83227] text-[#6E1B14]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {previewNotice && (
        <p className="text-xs font-medium" style={{ color: pageMutedColor }}>
          Modo preview: salve o evento para emitir ingressos reais pela página pública.
        </p>
      )}

      <button
        type="submit"
        disabled={isSoldOut || submitting}
        className="w-full h-11 px-4 rounded font-semibold text-sm transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
        style={{
          backgroundColor: theme.accentColor,
          color: accentTextColor,
        }}
      >
        {isSoldOut
          ? 'Ingressos esgotados'
          : submitting
            ? 'Emitindo ingresso...'
            : theme.ctaText.trim() || 'Garantir ingresso'}
      </button>
    </form>
  );

  return (
    <div className="space-y-5">
      {!isPreview && onBack && (
        <div className="no-print flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar
          </button>
          <span className="text-xs text-[var(--text-secondary)]">
            Página pública do evento
          </span>
        </div>
      )}

      {issuedTickets.length > 0 && !isPreview && (
        <div className="space-y-3">
          <div className="no-print flex items-center justify-between gap-4 p-4 rounded border bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]">
            <div>
              <p className="text-sm font-semibold">
                {issuedTickets.length === 1
                  ? 'Ingresso emitido com sucesso'
                  : `${issuedTickets.length} ingressos emitidos com sucesso`}
              </p>
              <p className="text-xs mt-0.5">
                Apresente o QR Code assinado na portaria ou imprima/baixe o comprovante.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIssuedTickets([])}
              className="px-3 py-1.5 text-xs font-medium border border-[var(--status-valid-border)] rounded bg-white text-[var(--status-valid-text)] hover:opacity-90 cursor-pointer shrink-0"
            >
              Nova compra
            </button>
          </div>
          <ThermalReceipt tickets={issuedTickets} title="Ingresso Digital Emitido" />
        </div>
      )}

      <div
        className="no-print rounded-md border p-5 sm:p-8 transition-colors"
        style={{
          backgroundColor: theme.backgroundColor,
          color: pageTextColor,
          borderColor: pageBorderColor,
        }}
      >
        {theme.layout === 'two-column' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 flex flex-col gap-5">
              {renderCover(true)}
              {renderEventDetails()}
            </div>
            <div className="lg:col-span-5 flex flex-col justify-start">
              {renderPurchaseBox()}
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-6">
            {renderCover(false)}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-7">{renderEventDetails()}</div>
              <div className="md:col-span-5">{renderPurchaseBox()}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
