import { useEffect, useState } from 'react';
import { LogOut, User } from 'lucide-react';
import { AppTab, EventItem, PaymentMethod } from './types/ticket';
import {
  AuthSession,
  getAllowedTabsForRole,
  getDefaultTabForRole,
  ROLE_LABELS,
} from './types/auth';
import {
  ensureDemoUsersSeeded,
  getActiveSession,
  logoutSession,
} from './storage/authStore';
import {
  DatabaseState,
  deleteEventInDb,
  exportSqliteBinary,
  exportStateAsJson,
  importSqliteBinary,
  initDatabase,
  issueTicketsInDb,
  readDatabaseState,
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

const TAB_LABELS: Record<AppTab, string> = {
  events: 'Eventos',
  builder: 'Criar / Editar Página',
  pos: 'PDV / Caixa',
  gate: 'Portaria',
  sales: 'Vendas',
};

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbState, setDbState] = useState<DatabaseState>({
    events: [],
    tickets: [],
    validationLogs: [],
  });

  const [session, setSession] = useState<AuthSession | null>(() =>
    getActiveSession()
  );
  const [showAuthModal, setShowAuthModal] = useState(false);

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
        await Promise.all([initDatabase(), ensureDemoUsersSeeded()]);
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

  if (!session) {
    return (
      <div className="min-h-screen bg-[var(--bg-main)]">
        <AuthModal
          allowClose={false}
          onAuthenticated={(newSession) => {
            setSession(newSession);
            setActiveTab(getDefaultTabForRole(newSession.role));
            setPublicEventId(null);
            setEditingEventId(null);
          }}
        />
      </div>
    );
  }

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

  const handleSaveEvent = (
    eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    const { state } = upsertEventInDb(eventInput);
    setDbState(state);
    setEditingEventId(null);
    setActiveTab('events');
  };

  const handleDeleteEvent = (eventId: string) => {
    const next = deleteEventInDb(eventId);
    setDbState(next);
    if (editingEventId === eventId) setEditingEventId(null);
    if (publicEventId === eventId) setPublicEventId(null);
  };

  const handleIssueFromPos = (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
    paymentMethod: PaymentMethod;
  }) => {
    const res = issueTicketsInDb({
      ...params,
      defaultBuyerFallback: 'Balcão',
    });
    setDbState(res.state);
    return { issuedTickets: res.issuedTickets, error: res.error };
  };

  const handleIssueFromPublicPage = (params: {
    eventId: string;
    quantity: number;
    buyerName: string;
  }) => {
    const res = issueTicketsInDb({
      eventId: params.eventId,
      quantity: params.quantity,
      buyerName: params.buyerName,
      paymentMethod: 'Página Pública',
      defaultBuyerFallback: 'Visitante',
    });
    setDbState(res.state);
    return { issuedTickets: res.issuedTickets, error: res.error };
  };

  const handleValidateCode = (rawCode: string) => {
    const { state, result } = validateTicketInDb(rawCode);
    setDbState(state);
    return result;
  };

  const handleLogout = () => {
    logoutSession();
    setSession(null);
    setPublicEventId(null);
    setEditingEventId(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-main)] text-[var(--text-primary)]">
      {/* Barra superior operacional */}
      <header className="no-print bg-[var(--bg-surface)] border-b border-[var(--border-default)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setPublicEventId(null);
              setActiveTab(getDefaultTabForRole(session.role));
            }}
            className="text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bilheteria Local
          </button>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-1"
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
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-[var(--border-default)] rounded bg-[var(--bg-main)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer whitespace-nowrap"
              title="Trocar operador ou perfil"
            >
              <User className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span className="font-medium max-w-[120px] truncate">
                {session.name}
              </span>
              <span className="text-[var(--text-secondary)] hidden sm:inline">
                · {ROLE_LABELS[session.role]}
              </span>
            </button>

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

        {/* Navegação móvel */}
        <nav
          aria-label="Navegação móvel"
          className="md:hidden border-t border-[var(--border-default)] px-3 py-2 flex items-center gap-1.5 overflow-x-auto"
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
            soldCount={
              getEventSalesStats(
                publicEvent.id,
                publicEvent.initialStock,
                dbState.tickets
              ).soldCount
            }
            onBack={() => setPublicEventId(null)}
            onIssuePublicTickets={handleIssueFromPublicPage}
          />
        ) : (
          <>
            {currentTab === 'events' && (
              <EventsList
                events={dbState.events}
                tickets={dbState.tickets}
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
                  initialEventId={posEventId}
                  onIssueTickets={handleIssueFromPos}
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
                  userRole={session.role}
                  onExportSqlite={exportSqliteBinary}
                  onImportSqlite={async (bytes) => {
                    const next = await importSqliteBinary(bytes);
                    setDbState(next);
                  }}
                  onExportJson={exportStateAsJson}
                  onResetDatabase={async () => {
                    const next = await resetSqliteDatabase();
                    setDbState(next);
                  }}
                />
              )}
          </>
        )}
      </main>

      {showAuthModal && (
        <AuthModal
          allowClose={true}
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(newSession) => {
            setSession(newSession);
            setShowAuthModal(false);
            setPublicEventId(null);
            setEditingEventId(null);
            setActiveTab(getDefaultTabForRole(newSession.role));
          }}
        />
      )}
    </div>
  );
}
