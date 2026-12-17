import { useState } from 'react';
import {
  Armchair,
  Calendar,
  ExternalLink,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { EventItem, SeatItem, Ticket, TicketBatch } from '../types/ticket';
import { UserRole } from '../types/auth';
import { getEventSalesStats } from '../storage/localStore';
import { formatBRL, formatDateBR } from '../utils/codeAndQr';

interface EventsListProps {
  events: EventItem[];
  tickets: Ticket[];
  seats: SeatItem[];
  batches: TicketBatch[];
  userRole: UserRole;
  onCreateNew: () => void;
  onEditEvent: (event: EventItem) => void;
  onOpenPublicPage: (event: EventItem) => void;
  onOpenPos: (eventId: string) => void;
  onOpenGate: () => void;
  onDeleteEvent: (eventId: string) => Promise<void> | void;
}

export function EventsList({
  events,
  tickets,
  seats,
  batches,
  userRole,
  onCreateNew,
  onEditEvent,
  onOpenPublicPage,
  onOpenPos,
  onOpenGate,
  onDeleteEvent,
}: EventsListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canManageEvents = userRole === 'organizador';
  const canOperatePos = userRole === 'organizador' || userRole === 'caixa';
  const canOperateGate = userRole === 'organizador' || userRole === 'portaria';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Eventos cadastrados ({events.length})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Gerencie páginas públicas, mapa de assentos, lotes, estoque disponível e abra o caixa.
          </p>
        </div>

        {canManageEvents && (
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Criar novo evento
          </button>
        )}
      </div>

      {events.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Nenhum evento cadastrado
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {canManageEvents
              ? 'Crie o primeiro evento e personalize sua página pública.'
              : 'Solicite ao organizador o cadastro de um evento.'}
          </p>
          {canManageEvents && (
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-white rounded hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Criar evento
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.map((evt) => {
            const eventSeats = seats.filter((s) => s.eventId === evt.id);
            const eventBatches = batches.filter((b) => b.eventId === evt.id);
            const activeBatches = eventBatches.filter((b) => b.isActive);
            const stats = getEventSalesStats(evt.id, evt.initialStock, tickets);

            const hasSeats = eventSeats.length > 0;
            const totalCapacity = hasSeats
              ? eventSeats.filter((s) => s.status !== 'blocked').length
              : evt.initialStock;
            const remainingStock = hasSeats
              ? eventSeats.filter((s) => s.status === 'available').length
              : stats.remainingStock;

            const startingPrice =
              activeBatches.length > 0
                ? Math.min(...activeBatches.map((b) => b.price))
                : evt.price;

            const isConfirming = confirmDeleteId === evt.id;
            const isDeleting = deletingId === evt.id;

            return (
              <article
                key={evt.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[var(--text-primary)] leading-snug">
                        {evt.title}
                      </h3>
                      {evt.subtitle && (
                        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                          {evt.subtitle}
                        </p>
                      )}
                    </div>
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-[var(--border-default)] shrink-0 mt-1"
                      style={{ backgroundColor: evt.theme.accentColor }}
                      title={`Cor do evento: ${evt.theme.accentColor}`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1 font-mono-tabular">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatDateBR(evt.date)} · {evt.time}
                    </span>
                    {evt.venue && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 truncate max-w-full">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{evt.venue}</span>
                        </span>
                      </>
                    )}
                  </div>

                  {(hasSeats || eventBatches.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                      {hasSeats && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--bg-main)] font-mono-tabular">
                          <Armchair className="w-3 h-3" />
                          Assentos numerados ({totalCapacity})
                        </span>
                      )}
                      {eventBatches.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--bg-main)] font-mono-tabular">
                          <Layers className="w-3 h-3" />
                          {eventBatches.length} lote(s)
                        </span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border-default)] text-xs">
                    <div>
                      <span className="text-[var(--text-secondary)] block">
                        {activeBatches.length > 1 ? 'A partir de' : 'Valor'}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                        {startingPrice === 0 ? 'Gratuito' : formatBRL(startingPrice)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)] block">
                        Emitidos
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                        {stats.soldCount} ({stats.usedCount} portaria)
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)] block">
                        Restantes
                      </span>
                      <span
                        className={`font-mono-tabular font-semibold ${
                          remainingStock === 0
                            ? 'text-[var(--status-invalid-text)]'
                            : 'text-[var(--accent-operational)]'
                        }`}
                      >
                        {remainingStock} / {totalCapacity}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-default)] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPublicPage(evt)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Página pública
                  </button>

                  {canOperatePos && (
                    <button
                      type="button"
                      onClick={() => onOpenPos(evt.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[var(--accent-operational)] hover:opacity-95 text-white rounded transition-opacity cursor-pointer whitespace-nowrap"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      Abrir PDV
                    </button>
                  )}

                  {canOperateGate && userRole === 'portaria' && (
                    <button
                      type="button"
                      onClick={onOpenGate}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      Validar na portaria
                    </button>
                  )}

                  {canManageEvents && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditEvent(evt)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar página
                      </button>

                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(evt.id)}
                          className="ml-auto inline-flex items-center gap-1 px-2.5 py-2 text-xs text-[var(--status-invalid-text)] hover:bg-[var(--status-invalid-bg)] rounded transition-colors cursor-pointer whitespace-nowrap"
                          title="Excluir evento (preserva histórico de ingressos)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir
                        </button>
                      ) : (
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={async () => {
                              setDeletingId(evt.id);
                              try {
                                await onDeleteEvent(evt.id);
                              } finally {
                                setDeletingId(null);
                                setConfirmDeleteId(null);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium bg-[var(--status-invalid-border)] text-white rounded cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            {isDeleting ? 'Removendo...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 text-xs border border-[var(--border-default)] rounded bg-[var(--bg-surface)] cursor-pointer whitespace-nowrap"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
