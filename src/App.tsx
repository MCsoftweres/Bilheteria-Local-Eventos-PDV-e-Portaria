import { useEffect, useState } from 'react';
import { LogOut, Shield, User } from 'lucide-react';
import {
  AppTab,
  DiscountCoupon,
  EventItem,
  PaymentMethod,
  SeatItem,
  TicketBatch,
  TicketType,
} from './types/ticket';
import {
  AuthSession,
  getAllowedTabsForRole,
  getDefaultTabForRole,
  ROLE_LABELS,
} from './types/auth';
import {
  clearSessionStorage,
  getActiveSession,
  touchSessionActivity,
} from './storage/authStore';
import {
  closeCashSessionInDb,
  DatabaseState,
  deleteEventInDb,
  exportSqliteBinary,
  exportStateAsJson,
  importSqliteBinary,
  initDatabase,
  issueTicketsInDb,
  openCashSessionInDb,
  readDatabaseState,
  recordAuditEventInDb,
  resetSqliteDatabase,
  upsertEventInDb,
  validateTicketInDb,
} from './db/database';
import { getEventSalesStats } from './storage/localStore';
import { AuthModal } from './components/AuthModal';
import { EventsList } from './components/EventsList';
import { EventBuilder } from './components/EventBuilder';
import { EventPublicPage } from './components/EventPublicPage';
import { TicketDesk } from './components/TicketDesk';
import { GateValidator } from './components/GateValidator';
import { SalesLedger } from './components/SalesLedger';
import { ClientStorefront } from './components/ClientStorefront';
import { MyTickets } from './components/MyTickets';
import { AuditLogsView } from './components/AuditLogsView';
import { NetworkStatusBadge } from './components/NetworkStatusBadge';
import { PWAInstallButton } from './components/PWAInstallButton';

const TAB_LABELS: Record<AppTab, string> = {
  events: 'Eventos',
  builder: 'Criar / Editar Página',
  pos: 'PDV / Caixa',
  gate: 'Portaria',
  sales: 'Vendas & Caixa',
  audit: 'Auditoria',
  storefront: 'Vitrine de Eventos',
  my_tickets: 'Meus Ingressos',
};

const EMPTY_DB_STATE: DatabaseState = {
  events: [],
  tickets: [],
  seats: [],
  batches: [],
  coupons: [],
  cashSessions: [],
  validationLogs: [],
  auditLogs: [],
  checksumHex: '',
  integrityStatus: 'verified',
};

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbState, setDbState] = useState<DatabaseState>(EMPTY_DB_STATE);

  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      localStorage.removeItem('bilheteria_auth_session_v1');
      localStorage.removeItem('bilheteria_users_v1');
    } catch {
      // Ignora caso storage esteja restrito
    }
    return getActiveSession();
  });
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    session ? getDefaultTabForRole(session.role) : 'events'
  );
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [publicEventId, setPublicEventId] = useState<string | null>(null);
  const [posEventId, setPosEventId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        await initDatabase();
        if (!active) return;
        setDbState(readDatabaseState());
        setDbReady(true);
      } catch (err) {
        if (!active) return;
        setDbError(
          err instanceof Error
            ? err.message
            : 'Falha ao inicializar banco SQLite local.'
        );
      }
    }
    boot();
    return () => {
      active = false;
    };
  }, []);

  // Monitoramento de atividade e expiração automática de sessão (30 minutos)
  useEffect(() => {
    if (!session || !dbReady) return;

    let lastTouch = 0;
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastTouch < 10_000) return;
      lastTouch = now;
      const updated = touchSessionActivity();
      if (!updated) {
        setSession(null);
        setSessionNotice('Sessão expirada após 30 minutos de inatividade.');
      }
    };

    const eventsToWatch = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    eventsToWatch.forEach((ev) =>
      window.addEventListener(ev, handleActivity, { passive: true })
    );

    const interval = window.setInterval(() => {
      const current = getActiveSession();
      if (!current) {
        clearSessionStorage();
        setSession(null);
        setPublicEventId(null);
        setEditingEventId(null);
        setSessionNotice('Sessão expirada após 30 minutos de inatividade.');
        void recordAuditEventInDb({
          userId: session.userId,
          userName: session.name,
          action: 'SESSION_EXPIRED',
          details: 'Sessão encerrada automaticamente por inatividade (30 min).',
        }).then((next) => setDbState(next));
      }
    }, 15_000);

    return () => {
      eventsToWatch.forEach((ev) =>
        window.removeEventListener(ev, handleActivity)
      );
      window.clearInterval(interval);
    };
  }, [session, dbReady]);

  if (dbError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-main)]">
        <div className="max-w-md w-full bg-[var(--bg-surface)] border border-[var(--status-invalid-border)] rounded-md p-6 space-y-3">
          <h1 className="text-base font-bold text-[var(--status-invalid-text)]">
            Erro ao iniciar banco SQLite local
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">{dbError}</p>
        </div>
      </div>
    );
  }

  if (!dbReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-main)]">
        <div className="text-xs font-mono-tabular text-[var(--text-secondary)]">
          Carregando banco local SQLite...
        </div>
      </div>
    );
  }

  // Bloqueio total sem login: apenas a tela de autenticação é renderizada
  if (!session) {
    return (
      <AuthModal
        sessionNotice={sessionNotice}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setSessionNotice(null);
          setDbState(readDatabaseState());
          setActiveTab(getDefaultTabForRole(newSession.role));
          setPublicEventId(null);
          setEditingEventId(null);
        }}
      />
    );
  }

  const actor = { userId: session.userId, userName: session.name };
  const allowedTabs = getAllowedTabsForRole(session.role);
  const currentTab = allowedTabs.includes(activeTab)
    ? activeTab
    : getDefaultTabForRole(session.role);

  const editingEvent =
    editingEventId
      ? dbState.events.find((e) => e.id === editingEventId) ?? null
      : null;

  const publicEvent =
    publicEventId
      ? dbState.events.find((e) => e.id === publicEventId) ?? null
      : null;

  const handleSaveEvent = async (
    eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    options: {
      draftSeats: SeatItem[];
      draftBatches: TicketBatch[];
      draftCoupons: DiscountCoupon[];
    }
  ) => {
    const { state } = await upsertEventInDb(eventInput, {
      ...options,
      actor,
    });
    setDbState(state);
    setEditingEventId(null);
    setActiveTab('events');
  };

  const handleDeleteEvent = async (eventId: string) => {
    const next = await deleteEventInDb(eventId, actor);
    setDbState(next);
    if (editingEventId === eventId) setEditingEventId(null);
    if (publicEventId === eventId) setPublicEventId(null);
  };

  const handleIssueFromPos = async (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
    paymentMethod: PaymentMethod;
    seatIds?: string[];
    batchId?: string | null;
    ticketType: TicketType;
    couponCode?: string | null;
  }) => {
    const res = await issueTicketsInDb({
      ...params,
      defaultBuyerFallback: 'Balcão',
      actor,
    });
    setDbState(res.state);
    return { issuedTickets: res.issuedTickets, error: res.error };
  };

  const handleIssueFromPublicPage = async (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
    buyerEmail?: string;
    paymentMethod: PaymentMethod;
    seatIds?: string[];
    batchId?: string | null;
    ticketType: TicketType;
    couponCode?: string | null;
  }) => {
    const res = await issueTicketsInDb({
      eventId: params.eventId,
      quantity: params.quantity,
      buyerName: params.buyerName,
      buyerEmail: params.buyerEmail ?? session.email,
      buyerUserId: session.userId,
      paymentMethod: params.paymentMethod,
      defaultBuyerFallback: session.name || 'Cliente',
      seatIds: params.seatIds,
      batchId: params.batchId,
      ticketType: params.ticketType,
      couponCode: params.couponCode,
      actor,
    });
    setDbState(res.state);
    return { issuedTickets: res.issuedTickets, error: res.error };
  };

  const handleValidateCode = async (rawCode: string) => {
    const { state, result } = await validateTicketInDb(rawCode, actor);
    setDbState(state);
    return result;
  };

  const handleOpenCashSession = async (openingAmount: number) => {
    const res = await openCashSessionInDb({
      operatorName: session.name,
      openingAmount,
      actor,
    });
    setDbState(res.state);
    return { error: res.error };
  };

  const handleCloseCashSession = async (
    sessionId: string,
    countedAmount: number
  ) => {
    const res = await closeCashSessionInDb({
      sessionId,
      countedAmount,
      actor,
    });
    setDbState(res.state);
    return { closedSession: res.closedSession, error: res.error };
  };

  const handleLogout = async () => {
    clearSessionStorage();
    setSessionNotice(null);
    setPublicEventId(null);
    setEditingEventId(null);
    setSession(null);
    try {
      const next = await recordAuditEventInDb({
        userId: actor.userId,
        userName: actor.userName,
        action: 'LOGOUT',
        details: `Sessão encerrada pelo usuário ${session.email}.`,
      });
      setDbState(next);
    } catch {
      // Ignora erro de auditoria ao encerrar sessão
    }
  };

  const isClientRole = session.role === 'cliente';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-main)] text-[var(--text-primary)]">
      {/* Barra superior */}
      <header className="no-print bg-[var(--bg-surface)] border-b border-[var(--border-default)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPublicEventId(null);
                setActiveTab(getDefaultTabForRole(session.role));
              }}
              className="text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
            >
              {isClientRole ? 'Bilheteria · Eventos' : 'Bilheteria Local'}
            </button>
            <NetworkStatusBadge />
          </div>

          <nav
            aria-label="Navegação principal"
            className="hidden lg:flex items-center gap-1 overflow-x-auto"
          >
            {allowedTabs.map((tab) => {
              const isSelected = currentTab === tab && !publicEvent;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setPublicEventId(null);
                    if (tab !== 'builder') setEditingEventId(null);
                    setActiveTab(tab);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  {TAB_LABELS[tab]}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[var(--border-default)] rounded bg-[var(--bg-main)] whitespace-nowrap">
              {session.role === 'organizador' ? (
                <Shield className="w-3.5 h-3.5 text-[var(--accent-operational)]" />
              ) : (
                <User className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              )}
              <span className="font-medium max-w-[110px] truncate">
                {session.name}
              </span>
              <span className="text-[var(--text-secondary)] hidden sm:inline">
                · {ROLE_LABELS[session.role]}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Navegação responsiva móvel / tablet */}
        <nav
          aria-label="Navegação móvel"
          className="lg:hidden border-t border-[var(--border-default)] px-3 py-2 flex items-center gap-1.5 overflow-x-auto"
        >
          {allowedTabs.map((tab) => {
            const isSelected = currentTab === tab && !publicEvent;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setPublicEventId(null);
                  if (tab !== 'builder') setEditingEventId(null);
                  setActiveTab(tab);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-main)] text-[var(--text-secondary)] border border-[var(--border-default)]'
                }`}
              >
                {TAB_LABELS[tab]}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Conteúdo principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {publicEvent ? (
          <EventPublicPage
            event={publicEvent}
            seats={dbState.seats.filter((s) => s.eventId === publicEvent.id)}
            batches={dbState.batches.filter((b) => b.eventId === publicEvent.id)}
            coupons={dbState.coupons.filter((c) => c.eventId === publicEvent.id)}
            soldCount={
              getEventSalesStats(
                publicEvent.id,
                publicEvent.initialStock,
                dbState.tickets
              ).soldCount
            }
            defaultBuyerName={session.name}
            defaultBuyerEmail={session.email}
            onBack={() => setPublicEventId(null)}
            onIssuePublicTickets={handleIssueFromPublicPage}
          />
        ) : (
          <>
            {currentTab === 'storefront' &&
              (session.role === 'cliente' || session.role === 'organizador') && (
                <ClientStorefront
                  events={dbState.events}
                  tickets={dbState.tickets}
                  seats={dbState.seats}
                  batches={dbState.batches}
                  onSelectEvent={(evt) => setPublicEventId(evt.id)}
                />
              )}

            {currentTab === 'my_tickets' && session.role === 'cliente' && (
              <MyTickets
                tickets={dbState.tickets}
                session={session}
                onGoToStorefront={() => setActiveTab('storefront')}
              />
            )}

            {currentTab === 'events' && session.role !== 'cliente' && (
              <EventsList
                events={dbState.events}
                tickets={dbState.tickets}
                seats={dbState.seats}
                batches={dbState.batches}
                userRole={session.role}
                onCreateNew={() => {
                  setEditingEventId(null);
                  setActiveTab('builder');
                }}
                onEditEvent={(evt) => {
                  setEditingEventId(evt.id);
                  setActiveTab('builder');
                }}
                onOpenPublicPage={(evt) => {
                  setPublicEventId(evt.id);
                }}
                onOpenPos={(eventId) => {
                  setPosEventId(eventId);
                  setActiveTab('pos');
                }}
                onOpenGate={() => {
                  setActiveTab('gate');
                }}
                onDeleteEvent={handleDeleteEvent}
              />
            )}

            {currentTab === 'builder' && session.role === 'organizador' && (
              <EventBuilder
                editingEvent={editingEvent}
                existingSeats={
                  editingEvent
                    ? dbState.seats.filter((s) => s.eventId === editingEvent.id)
                    : []
                }
                existingBatches={
                  editingEvent
                    ? dbState.batches.filter((b) => b.eventId === editingEvent.id)
                    : []
                }
                existingCoupons={
                  editingEvent
                    ? dbState.coupons.filter((c) => c.eventId === editingEvent.id)
                    : []
                }
                soldCountForEditing={
                  editingEvent
                    ? getEventSalesStats(
                        editingEvent.id,
                        editingEvent.initialStock,
                        dbState.tickets
                      ).soldCount
                    : 0
                }
                onSaveEvent={handleSaveEvent}
                onCancelEdit={() => {
                  setEditingEventId(null);
                  setActiveTab('events');
                }}
              />
            )}

            {currentTab === 'pos' &&
              (session.role === 'organizador' || session.role === 'caixa') && (
                <TicketDesk
                  events={dbState.events}
                  tickets={dbState.tickets}
                  seats={dbState.seats}
                  batches={dbState.batches}
                  coupons={dbState.coupons}
                  cashSessions={dbState.cashSessions}
                  operatorName={session.name}
                  initialEventId={posEventId}
                  onIssueTickets={handleIssueFromPos}
                  onOpenCashSession={handleOpenCashSession}
                  onGoToBuilder={
                    session.role === 'organizador'
                      ? () => {
                          setEditingEventId(null);
                          setActiveTab('builder');
                        }
                      : undefined
                  }
                />
              )}

            {currentTab === 'gate' &&
              (session.role === 'organizador' ||
                session.role === 'portaria') && (
                <GateValidator
                  logs={dbState.validationLogs}
                  onValidateCode={handleValidateCode}
                />
              )}

            {currentTab === 'sales' &&
              (session.role === 'organizador' || session.role === 'caixa') && (
                <SalesLedger
                  events={dbState.events}
                  tickets={dbState.tickets}
                  batches={dbState.batches}
                  cashSessions={dbState.cashSessions}
                  userRole={session.role}
                  operatorName={session.name}
                  checksumHex={dbState.checksumHex}
                  integrityStatus={dbState.integrityStatus}
                  onOpenCashSession={handleOpenCashSession}
                  onCloseCashSession={handleCloseCashSession}
                  onExportSqlite={() => exportSqliteBinary(actor)}
                  onImportSqlite={async (bytes) => {
                    const next = await importSqliteBinary(bytes, actor);
                    setDbState(next);
                  }}
                  onExportJson={exportStateAsJson}
                  onResetDatabase={async () => {
                    const next = await resetSqliteDatabase(actor);
                    setDbState(next);
                  }}
                />
              )}

            {currentTab === 'audit' && session.role === 'organizador' && (
              <AuditLogsView
                auditLogs={dbState.auditLogs}
                checksumHex={dbState.checksumHex}
                integrityStatus={dbState.integrityStatus}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
