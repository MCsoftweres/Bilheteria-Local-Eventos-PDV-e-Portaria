import { useState } from 'react';
import { ArrowLeft, Calendar, Clock, MapPin, Minus, Plus, AlertCircle } from 'lucide-react';
import { EventItem, Ticket } from '../types/ticket';
import {
  formatBRL,
  formatDateBR,
  getContrastTextColor,
  isColorDark,
} from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';
import { EventMapView } from './EventMapView';

interface EventPublicPageProps {
  event: EventItem;
  soldCount: number;
  isPreview?: boolean;
  onBack?: () => void;
  onIssuePublicTickets?: (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
  }) => { issuedTickets: Ticket[]; error?: string };
}

export function EventPublicPage({
  event,
  soldCount,
  isPreview = false,
  onBack,
  onIssuePublicTickets,
}: EventPublicPageProps) {
  const [quantity, setQuantity] = useState(1);
  const [buyerName, setBuyerName] = useState('');
  const [issuedTickets, setIssuedTickets] = useState<Ticket[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewNotice, setPreviewNotice] = useState(false);

  const remainingStock = Math.max(0, event.initialStock - soldCount);
  const isSoldOut = remainingStock === 0;

  const { theme, pageConfig } = event;
  const darkPage = isColorDark(theme.backgroundColor);
  const pageTextColor = darkPage ? '#F6F5F0' : '#161615';
  const pageMutedColor = darkPage ? '#B8B5AC' : '#5A5955';
  const pageSurfaceBg = darkPage ? '#222220' : '#FFFFFF';
  const pageBorderColor = darkPage ? '#3A3935' : '#D6D3C9';
  const accentTextColor = getContrastTextColor(theme.accentColor);
  const solidCoverTextColor = getContrastTextColor(theme.accentColor);

  const clampedQty = Math.min(Math.max(1, quantity), Math.max(1, remainingStock));

  const handleConfirmPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isPreview) {
      setPreviewNotice(true);
      setTimeout(() => setPreviewNotice(false), 3000);
      return;
    }

    if (!onIssuePublicTickets) return;

    const result = onIssuePublicTickets({
      eventId: event.id,
      quantity: clampedQty,
      buyerName,
    });

    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    setIssuedTickets(result.issuedTickets);
    setQuantity(1);
    setBuyerName('');
  };

  const renderCover = (compactTwoColumn: boolean) => {
    if (theme.coverStyle === 'minimal') {
      return null;
    }

    if (theme.coverStyle === 'image') {
      if (theme.coverImageDataUrl) {
        return (
          <div
            className={`overflow-hidden border ${
              compactTwoColumn
                ? 'h-64 lg:h-full min-h-[280px] rounded'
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

      // Fallback limpo quando capa de imagem está selecionada sem arquivo enviado
      return (
        <div
          className={`flex flex-col justify-between p-6 border ${
            compactTwoColumn
              ? 'h-64 lg:h-full min-h-[280px] rounded'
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

    // CoverStyle === 'solid'
    return (
      <div
        className={`flex flex-col justify-between p-6 sm:p-8 border ${
          compactTwoColumn
            ? 'h-full min-h-[280px] rounded'
            : 'w-full min-h-[200px] rounded'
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
          <Calendar className="w-4 h-4 mt-0.5 shrink-0" style={{ color: pageMutedColor }} />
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
          <Clock className="w-4 h-4 mt-0.5 shrink-0" style={{ color: pageMutedColor }} />
          <div>
            <p className="text-xs" style={{ color: pageMutedColor }}>
              Horário de início
            </p>
            <p className="font-medium font-mono-tabular">{event.time || '—'}</p>
          </div>
        </div>

        {pageConfig.showAddress && (
          <div className="flex items-start gap-2.5 sm:col-span-2">
            <MapPin className="w-4 h-4 mt-0.5 shrink-0" style={{ color: pageMutedColor }} />
            <div>
              <p className="text-xs" style={{ color: pageMutedColor }}>
                Local
              </p>
              <p className="font-medium">{event.venue || 'Endereço não informado'}</p>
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
              <strong style={{ color: pageTextColor }}>{remainingStock}</strong> de{' '}
              {event.initialStock}
            </span>
          )}
          {pageConfig.showRemainingStock && pageConfig.showSoldCount && (
            <span aria-hidden="true">·</span>
          )}
          {pageConfig.showSoldCount && (
            <span>
              Emitidos: <strong style={{ color: pageTextColor }}>{soldCount}</strong>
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
      <div className="flex items-baseline justify-between gap-4 border-b pb-3" style={{ borderColor: pageBorderColor }}>
        <div>
          <span className="text-xs block" style={{ color: pageMutedColor }}>
            Ingresso individual
          </span>
          <span className="text-2xl font-bold font-mono-tabular">
            {event.price === 0 ? 'Gratuito' : formatBRL(event.price)}
          </span>
        </div>
        {pageConfig.showRemainingStock && (
          <span className="text-xs font-mono-tabular" style={{ color: pageMutedColor }}>
            {isSoldOut ? 'Esgotado' : `${remainingStock} restantes`}
          </span>
        )}
      </div>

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
            max={Math.max(1, remainingStock)}
            value={clampedQty}
            disabled={isSoldOut}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (!Number.isNaN(val)) {
                setQuantity(Math.min(Math.max(1, val), Math.max(1, remainingStock)));
              }
            }}
            className="w-20 h-10 text-center font-mono-tabular font-semibold rounded border bg-transparent"
            style={{ borderColor: pageBorderColor }}
          />
          <button
            type="button"
            disabled={isSoldOut || clampedQty >= remainingStock}
            onClick={() => setQuantity((q) => Math.min(remainingStock, q + 1))}
            className="w-10 h-10 flex items-center justify-center rounded border disabled:opacity-40 cursor-pointer"
            style={{ borderColor: pageBorderColor }}
            aria-label="Aumentar quantidade"
          >
            <Plus className="w-4 h-4" />
          </button>
          <div className="ml-auto text-right">
            <span className="text-[11px] block" style={{ color: pageMutedColor }}>
              Total
            </span>
            <span className="font-mono-tabular font-bold text-base">
              {formatBRL(event.price * clampedQty)}
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`public-buyer-${event.id}`}
          className="block text-xs font-medium"
          style={{ color: pageMutedColor }}
        >
          Nome do participante (opcional)
        </label>
        <input
          id={`public-buyer-${event.id}`}
          type="text"
          value={buyerName}
          onChange={(e) => setBuyerName(e.target.value)}
          placeholder="Visitante"
          disabled={isSoldOut}
          className="w-full h-10 px-3 text-sm rounded border bg-transparent focus:outline-none"
          style={{ borderColor: pageBorderColor }}
        />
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
        disabled={isSoldOut}
        className="w-full h-11 px-4 rounded font-semibold text-sm transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
        style={{
          backgroundColor: theme.accentColor,
          color: accentTextColor,
        }}
      >
        {isSoldOut
          ? 'Ingressos esgotados'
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
            Voltar para eventos
          </button>
          <span className="text-xs text-[var(--text-secondary)]">
            Visualização da página pública do evento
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
                Apresente o QR Code abaixo na portaria ou imprima o cupom.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIssuedTickets([])}
              className="px-3 py-1.5 text-xs font-medium border border-[var(--status-valid-border)] rounded bg-white text-[var(--status-valid-text)] hover:opacity-90 cursor-pointer shrink-0"
            >
              Nova emissão
            </button>
          </div>
          <ThermalReceipt
            tickets={issuedTickets}
            title="Ingresso(s) Emitido(s)"
          />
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
          <div className="max-w-3xl mx-auto space-y-6">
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
