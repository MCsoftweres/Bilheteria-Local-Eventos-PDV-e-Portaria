import { useMemo, useState } from 'react';
import {
  Armchair,
  ArrowRight,
  Calendar,
  MapPin,
  Search,
} from 'lucide-react';
import { EventItem, SeatItem, Ticket, TicketBatch } from '../types/ticket';
import { getEventSalesStats } from '../storage/localStore';
import {
  formatBRL,
  formatDateBR,
  getContrastTextColor,
} from '../utils/codeAndQr';

interface ClientStorefrontProps {
  events: EventItem[];
  tickets: Ticket[];
  seats: SeatItem[];
  batches: TicketBatch[];
  onSelectEvent: (event: EventItem) => void;
}

type AvailabilityFilter = 'all' | 'available' | 'sold_out';
type DateFilter = 'all' | 'next_7_days' | 'this_month';

export function ClientStorefront({
  events,
  tickets,
  seats,
  batches,
  onSelectEvent,
}: ClientStorefrontProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [availabilityFilter, setAvailabilityFilter] =
    useState<AvailabilityFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');

  const enrichedEvents = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const plus7 = new Date(now);
    plus7.setDate(now.getDate() + 7);
    const plus7Str = plus7.toISOString().slice(0, 10);
    const currentMonthPrefix = todayStr.slice(0, 7);

    const q = searchTerm.trim().toLowerCase();

    return events
      .map((evt) => {
        const eventSeats = seats.filter((s) => s.eventId === evt.id);
        const eventBatches = batches.filter(
          (b) => b.eventId === evt.id && b.isActive
        );
        const stats = getEventSalesStats(evt.id, evt.initialStock, tickets);

        const hasSeats = eventSeats.length > 0;
        const remaining = hasSeats
          ? eventSeats.filter((s) => s.status === 'available').length
          : stats.remainingStock;

        const minPrice =
          eventBatches.length > 0
            ? Math.min(...eventBatches.map((b) => b.price))
            : evt.price;

        return {
          event: evt,
          remaining,
          hasSeats,
          minPrice,
          hasMultipleBatches: eventBatches.length > 1,
        };
      })
      .filter(({ event, remaining }) => {
        if (availabilityFilter === 'available' && remaining <= 0) return false;
        if (availabilityFilter === 'sold_out' && remaining > 0) return false;

        if (dateFilter === 'next_7_days') {
          if (!event.date || event.date < todayStr || event.date > plus7Str) {
            return false;
          }
        } else if (dateFilter === 'this_month') {
          if (!event.date || !event.date.startsWith(currentMonthPrefix)) {
            return false;
          }
        }

        if (!q) return true;
        return (
          event.title.toLowerCase().includes(q) ||
          event.subtitle.toLowerCase().includes(q) ||
          event.venue.toLowerCase().includes(q)
        );
      });
  }, [events, tickets, seats, batches, searchTerm, availabilityFilter, dateFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--text-secondary)]">
            Vitrine Pública de Eventos
          </span>
          <h2 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
            Eventos disponíveis para compra
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Escolha um evento para ver localização no mapa, lotes, assentos e emitir seu QR Code.
          </p>
        </div>

        <div className="text-xs font-mono-tabular text-[var(--text-secondary)] shrink-0">
          {enrichedEvents.length} evento(s) exibido(s)
        </div>
      </div>

      {/* Barra de busca e filtros */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome do evento ou local"
            className="w-full h-9 pl-9 pr-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <select
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value as DateFilter)}
          className="h-9 px-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
        >
          <option value="all">Todas as datas</option>
          <option value="next_7_days">Próximos 7 dias</option>
          <option value="this_month">Este mês</option>
        </select>

        <div className="flex items-center gap-1 p-1 bg-[var(--bg-main)] border border-[var(--border-default)] rounded">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'available', label: 'Disponíveis' },
              { key: 'sold_out', label: 'Esgotados' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setAvailabilityFilter(item.key)}
              className={`px-2.5 py-1 text-xs rounded-sm cursor-pointer whitespace-nowrap ${
                availabilityFilter === item.key
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] border border-[var(--border-default)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid de eventos */}
      {enrichedEvents.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Nenhum evento encontrado
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Ajuste a busca ou os filtros de data e disponibilidade.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {enrichedEvents.map(
            ({ event, remaining, hasSeats, minPrice, hasMultipleBatches }) => {
              const isSoldOut = remaining <= 0;
              const accentContrast = getContrastTextColor(
                event.theme.accentColor
              );

              return (
                <article
                  key={event.id}
                  className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {/* Capa respeitando theme_json */}
                    {event.theme.coverStyle === 'image' &&
                    event.theme.coverImageDataUrl ? (
                      <div className="h-36 w-full border-b border-[var(--border-default)] overflow-hidden bg-[var(--bg-secondary)]">
                        <img
                          src={event.theme.coverImageDataUrl}
                          alt={event.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : event.theme.coverStyle === 'solid' ? (
                      <div
                        className="px-4 py-3 border-b border-[var(--border-default)] flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: event.theme.accentColor,
                          color: accentContrast,
                        }}
                      >
                        <span className="text-[11px] font-mono-tabular uppercase tracking-wider opacity-90">
                          {formatDateBR(event.date)} · {event.time}
                        </span>
                        {hasSeats && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular opacity-90">
                            <Armchair className="w-3 h-3" />
                            Numerado
                          </span>
                        )}
                      </div>
                    ) : (
                      <div
                        className="h-1.5 w-full"
                        style={{ backgroundColor: event.theme.accentColor }}
                      />
                    )}

                    <div className="p-4 space-y-2.5">
                      <h3 className="text-base font-bold text-[var(--text-primary)] leading-snug">
                        {event.title}
                      </h3>

                      {event.subtitle && (
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                          {event.subtitle}
                        </p>
                      )}

                      <div className="space-y-1 pt-1 text-xs text-[var(--text-secondary)]">
                        <div className="flex items-center gap-1.5 font-mono-tabular">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {formatDateBR(event.date)} às {event.time}
                          </span>
                        </div>
                        {event.venue && (
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{event.venue}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 pt-3 border-t border-[var(--border-default)] bg-[var(--bg-main)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] text-[var(--text-secondary)] block">
                          {hasMultipleBatches ? 'A partir de' : 'Valor unitário'}
                        </span>
                        <span className="text-base font-bold font-mono-tabular text-[var(--text-primary)]">
                          {minPrice === 0 ? 'Gratuito' : formatBRL(minPrice)}
                        </span>
                      </div>

                      {isSoldOut ? (
                        <span className="px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]">
                          Esgotado
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded border text-[11px] font-mono-tabular font-medium bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]">
                          {remaining} disponível(is)
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectEvent(event)}
                      className="w-full h-9 px-3 text-xs font-medium rounded flex items-center justify-center gap-1.5 transition-opacity hover:opacity-95 cursor-pointer"
                      style={{
                        backgroundColor: isSoldOut
                          ? '#5A5955'
                          : event.theme.accentColor,
                        color: isSoldOut ? '#FFFFFF' : accentContrast,
                      }}
                    >
                      <span>
                        {isSoldOut
                          ? 'Ver página do evento'
                          : event.theme.ctaText || 'Comprar ingresso'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            }
          )}
        </div>
      )}
    </div>
  );
}
