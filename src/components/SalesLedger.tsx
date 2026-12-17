import { useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  CashSession,
  EventItem,
  PaymentMethod,
  Ticket,
  TicketBatch,
} from '../types/ticket';
import { UserRole } from '../types/auth';
import { IntegrityStatus } from '../db/database';
import { formatBRL, formatDateTimeBR } from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';

interface SalesLedgerProps {
  events: EventItem[];
  tickets: Ticket[];
  batches: TicketBatch[];
  cashSessions: CashSession[];
  userRole: UserRole;
  operatorName: string;
  checksumHex: string;
  integrityStatus: IntegrityStatus;
  onOpenCashSession: (openingAmount: number) => Promise<{ error?: string }>;
  onCloseCashSession: (
    sessionId: string,
    countedAmount: number
  ) => Promise<{ closedSession?: CashSession; error?: string }>;
  onExportSqlite: () => Promise<Uint8Array>;
  onImportSqlite: (bytes: Uint8Array) => Promise<void>;
  onExportJson: () => string;
  onResetDatabase: () => Promise<void>;
}

const ALL_PAYMENT_METHODS: PaymentMethod[] = [
  'Dinheiro',
  'Pix',
  'Débito',
  'Crédito',
  'Página Pública',
];

function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function SalesLedger({
  events,
  tickets,
  batches,
  cashSessions,
  userRole,
  operatorName,
  checksumHex,
  integrityStatus,
  onOpenCashSession,
  onCloseCashSession,
  onExportSqlite,
  onImportSqlite,
  onExportJson,
  onResetDatabase,
}: SalesLedgerProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'used'>(
    'all'
  );
  const [inspectTicket, setInspectTicket] = useState<Ticket | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Fechamento de Caixa
  const [openingInput, setOpeningInput] = useState('100.00');
  const [countedInput, setCountedInput] = useState('');
  const [cashActionLoading, setCashActionLoading] = useState(false);
  const [cashFeedback, setCashFeedback] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [printingClosingSession, setPrintingClosingSession] =
    useState<CashSession | null>(null);
  const [closingPaperWidth, setClosingPaperWidth] = useState<'58mm' | '80mm'>(
    '80mm'
  );

  const sqliteInputRef = useRef<HTMLInputElement | null>(null);

  const openCashSession = useMemo(
    () => cashSessions.find((s) => s.status === 'open') ?? null,
    [cashSessions]
  );

  const openSessionStats = useMemo(() => {
    if (!openCashSession) return null;
    const sessionTickets = tickets.filter(
      (t) => t.cashSessionId === openCashSession.id
    );
    const byPayment: Record<PaymentMethod, { count: number; total: number }> = {
      Dinheiro: { count: 0, total: 0 },
      Pix: { count: 0, total: 0 },
      Débito: { count: 0, total: 0 },
      Crédito: { count: 0, total: 0 },
      'Página Pública': { count: 0, total: 0 },
    };

    for (const t of sessionTickets) {
      byPayment[t.paymentMethod].count += 1;
      byPayment[t.paymentMethod].total += t.price;
    }

    const expectedDrawer =
      Math.round(
        (openCashSession.openingAmount + byPayment.Dinheiro.total) * 100
      ) / 100;
    const totalSales = sessionTickets.reduce((acc, t) => acc + t.price, 0);

    return {
      ticketsCount: sessionTickets.length,
      byPayment,
      expectedDrawer,
      totalSales,
    };
  }, [openCashSession, tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tickets.filter((t) => {
      if (eventFilter !== 'all' && t.eventId !== eventFilter) return false;
      if (statusFilter === 'available' && t.used) return false;
      if (statusFilter === 'used' && !t.used) return false;
      if (!q) return true;
      return (
        t.code.toLowerCase().includes(q) ||
        t.buyerName.toLowerCase().includes(q) ||
        t.eventName.toLowerCase().includes(q) ||
        (t.seatLabel && t.seatLabel.toLowerCase().includes(q)) ||
        (t.batchName && t.batchName.toLowerCase().includes(q))
      );
    });
  }, [tickets, searchTerm, eventFilter, statusFilter]);

  const summary = useMemo(() => {
    const totalSold = filteredTickets.length;
    const totalUsed = filteredTickets.filter((t) => t.used).length;
    const totalRevenue = filteredTickets.reduce((acc, t) => acc + t.price, 0);
    return {
      totalSold,
      totalUsed,
      totalAvailable: totalSold - totalUsed,
      totalRevenue,
    };
  }, [filteredTickets]);

  const breakdowns = useMemo(() => {
    const byPayment = ALL_PAYMENT_METHODS.map((method) => {
      const items = filteredTickets.filter((t) => t.paymentMethod === method);
      return {
        method,
        count: items.length,
        revenue: items.reduce((acc, t) => acc + t.price, 0),
      };
    });

    const eventMap = new Map<
      string,
      { name: string; count: number; used: number; revenue: number }
    >();
    for (const t of filteredTickets) {
      const entry = eventMap.get(t.eventId) ?? {
        name: t.eventName,
        count: 0,
        used: 0,
        revenue: 0,
      };
      entry.count += 1;
      if (t.used) entry.used += 1;
      entry.revenue += t.price;
      eventMap.set(t.eventId, entry);
    }

    const batchMap = new Map<
      string,
      { name: string; count: number; revenue: number }
    >();
    for (const t of filteredTickets) {
      const key = t.batchId ?? 'sem-lote';
      const label =
        t.batchName ??
        batches.find((b) => b.id === t.batchId)?.name ??
        'Valor padrão / Sem lote';
      const entry = batchMap.get(key) ?? { name: label, count: 0, revenue: 0 };
      entry.count += 1;
      entry.revenue += t.price;
      batchMap.set(key, entry);
    }

    return {
      byPayment,
      byEvent: Array.from(eventMap.values()),
      byBatch: Array.from(batchMap.values()),
    };
  }, [filteredTickets, batches]);

  const eventOptions = useMemo(() => {
    const map = new Map<string, string>();
    events.forEach((e) => map.set(e.id, e.title));
    tickets.forEach((t) => {
      if (!map.has(t.eventId)) {
        map.set(t.eventId, `${t.eventName} (evento arquivado)`);
      }
    });
    return Array.from(map.entries());
  }, [events, tickets]);

  const handleOpenCash = async (e: React.FormEvent) => {
    e.preventDefault();
    setCashFeedback(null);
    setCashActionLoading(true);
    try {
      const amount = Math.max(0, Number(openingInput.replace(',', '.')) || 0);
      const res = await onOpenCashSession(amount);
      if (res.error) {
        setCashFeedback({ type: 'error', message: res.error });
      } else {
        setCountedInput('');
        setCashFeedback({
          type: 'ok',
          message: `Caixa aberto por ${operatorName} com fundo inicial ${formatBRL(amount)}.`,
        });
      }
    } finally {
      setCashActionLoading(false);
    }
  };

  const handleCloseCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openCashSession) return;
    setCashFeedback(null);
    const counted = Number(countedInput.replace(',', '.'));
    if (Number.isNaN(counted) || counted < 0) {
      setCashFeedback({
        type: 'error',
        message: 'Informe o valor contado em gaveta (>= 0).',
      });
      return;
    }

    setCashActionLoading(true);
    try {
      const res = await onCloseCashSession(openCashSession.id, counted);
      if (res.error) {
        setCashFeedback({ type: 'error', message: res.error });
      } else if (res.closedSession) {
        setInspectTicket(null);
        setPrintingClosingSession(res.closedSession);
        setCountedInput('');
        setCashFeedback({
          type: 'ok',
          message: 'Turno encerrado e registrado no SQLite. Relatório térmico pronto para impressão.',
        });
      }
    } finally {
      setCashActionLoading(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Código',
      'Evento',
      'Comprador',
      'E-mail',
      'Assento',
      'Lote',
      'Tipo',
      'Cupom',
      'Desconto (R$)',
      'Pagamento',
      'Valor Pago (R$)',
      'Emitido em',
      'Status Portaria',
      'Validado em',
    ].join(';');

    const rows = filteredTickets.map((t) =>
      [
        csvEscape(t.code),
        csvEscape(t.eventName),
        csvEscape(t.buyerName),
        csvEscape(t.buyerEmail ?? ''),
        csvEscape(t.seatLabel ?? ''),
        csvEscape(t.batchName ?? ''),
        csvEscape(t.ticketType),
        csvEscape(t.couponCode ?? ''),
        csvEscape(t.discountAmount.toFixed(2)),
        csvEscape(t.paymentMethod),
        csvEscape(t.price.toFixed(2)),
        csvEscape(formatDateTimeBR(t.issuedAt)),
        csvEscape(t.used ? 'Utilizado' : 'Disponível'),
        csvEscape(t.usedAt ? formatDateTimeBR(t.usedAt) : ''),
      ].join(';')
    );

    const summaryLines = [
      '',
      'RESUMO DO RELATORIO;',
      `Ingressos filtrados;${summary.totalSold}`,
      `Receita total (R$);${summary.totalRevenue.toFixed(2)}`,
      ...breakdowns.byPayment.map(
        (p) => `Pagamento ${p.method};${p.count};${p.revenue.toFixed(2)}`
      ),
    ];

    const csvContent = '\uFEFF' + [header, ...rows, ...summaryLines].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bilheteria-vendas-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupFeedback({
      type: 'ok',
      message: 'Relatório CSV exportado com sucesso.',
    });
  };

  const handleDownloadSqlite = async () => {
    try {
      const binary = await onExportSqlite();
      const copy = new Uint8Array(binary.length);
      copy.set(binary);
      const blob = new Blob([copy.buffer], { type: 'application/x-sqlite3' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bilheteria-${new Date().toISOString().slice(0, 10)}.sqlite`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupFeedback({
        type: 'ok',
        message: 'Banco SQLite (.sqlite) exportado com sucesso.',
      });
    } catch (err) {
      setBackupFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Erro ao exportar .sqlite.',
      });
    }
  };

  const handleDownloadJson = () => {
    const json = onExportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bilheteria-relatorio-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupFeedback({
      type: 'ok',
      message: 'Relatório JSON exportado com sucesso.',
    });
  };

  const handleImportSqliteFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      await onImportSqlite(new Uint8Array(buffer));
      setInspectTicket(null);
      setPrintingClosingSession(null);
      setBackupFeedback({
        type: 'ok',
        message: 'Banco SQLite (.sqlite) importado e salvo no navegador.',
      });
    } catch (err) {
      setBackupFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao importar arquivo .sqlite.',
      });
    } finally {
      if (sqliteInputRef.current) {
        sqliteInputRef.current.value = '';
      }
    }
  };

  const closingSessionBreakdown = useMemo(() => {
    if (!printingClosingSession) return null;
    const sessionTickets = tickets.filter(
      (t) => t.cashSessionId === printingClosingSession.id
    );
    const byMethod = ALL_PAYMENT_METHODS.map((method) => {
      const items = sessionTickets.filter((t) => t.paymentMethod === method);
      return {
        method,
        count: items.length,
        total: items.reduce((acc, t) => acc + t.price, 0),
      };
    }).filter((m) => m.count > 0 || m.method === 'Dinheiro');

    return {
      totalTickets: sessionTickets.length,
      totalGross: sessionTickets.reduce((acc, t) => acc + t.price, 0),
      byMethod,
    };
  }, [printingClosingSession, tickets]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Exportações */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Vendas, Fechamento de Caixa e Relatórios
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Controle de turno de caixa, resumos por pagamento/evento/lote, exportação CSV e backup SQLite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[var(--accent-operational)] hover:opacity-95 text-white rounded transition-opacity cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={handleDownloadSqlite}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            Exportar .sqlite
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar JSON
          </button>

          {userRole === 'organizador' && (
            <>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                Importar .sqlite
                <input
                  ref={sqliteInputRef}
                  type="file"
                  accept=".sqlite,.db,application/x-sqlite3,application/octet-stream"
                  onChange={handleImportSqliteFile}
                  className="sr-only"
                />
              </label>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--status-used-bg)] text-[var(--text-primary)] rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Resetar banco
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onResetDatabase();
                      setConfirmReset(false);
                      setInspectTicket(null);
                      setPrintingClosingSession(null);
                      setBackupFeedback({
                        type: 'ok',
                        message: 'Banco SQLite restaurado com dados iniciais.',
                      });
                    }}
                    className="px-3 py-2 text-xs font-medium bg-[var(--status-invalid-border)] text-white rounded cursor-pointer whitespace-nowrap"
                  >
                    Confirmar reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-2 text-xs border border-[var(--border-default)] bg-[var(--bg-surface)] rounded cursor-pointer whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Status de integridade */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-operational)]" />
          <span>
            Integridade SQLite:{' '}
            <strong className="text-[var(--text-primary)]">
              {integrityStatus === 'tampered'
                ? 'Divergência detectada'
                : integrityStatus === 'imported'
                  ? 'Importado'
                  : 'Verificado'}
            </strong>
          </span>
        </span>
        <span className="font-mono-tabular truncate max-w-md">
          SHA-256: {checksumHex ? `${checksumHex.slice(0, 24)}...` : '—'}
        </span>
      </div>

      {backupFeedback && (
        <div
          className={`no-print p-3 rounded border text-xs ${
            backupFeedback.type === 'ok'
              ? 'bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]'
              : 'bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]'
          }`}
        >
          {backupFeedback.message}
        </div>
      )}

      {/* Visualização individual de cupom selecionado (prioridade de impressão quando aberto) */}
      {inspectTicket && (
        <div className="space-y-2">
          <ThermalReceipt
            tickets={[inspectTicket]}
            title={`Reimpressão: ${inspectTicket.code}`}
            onClose={() => setInspectTicket(null)}
          />
        </div>
      )}

      {/* Painel de Fechamento de Caixa */}
      <section className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-default)]">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[var(--text-primary)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Fechamento de Caixa / Turno
            </h3>
          </div>
          {openCashSession ? (
            <span className="px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]">
              Caixa aberto · {openCashSession.operatorName}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--bg-main)] border-[var(--border-default)] text-[var(--text-secondary)]">
              Nenhum turno aberto
            </span>
          )}
        </div>

        {cashFeedback && (
          <div
            className={`p-2.5 rounded border text-xs ${
              cashFeedback.type === 'ok'
                ? 'bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]'
                : 'bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]'
            }`}
          >
            {cashFeedback.message}
          </div>
        )}

        {openCashSession && openSessionStats ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded border border-[var(--border-default)] bg-[var(--bg-main)]">
                <span className="text-[var(--text-secondary)] block">
                  Abertura
                </span>
                <span className="font-mono-tabular font-semibold block mt-1">
                  {formatBRL(openCashSession.openingAmount)}
                </span>
              </div>
              <div className="p-3 rounded border border-[var(--border-default)] bg-[var(--bg-main)]">
                <span className="text-[var(--text-secondary)] block">
                  Vendas Dinheiro
                </span>
                <span className="font-mono-tabular font-semibold block mt-1">
                  {formatBRL(openSessionStats.byPayment.Dinheiro.total)}
                </span>
              </div>
              <div className="p-3 rounded border border-[var(--border-default)] bg-[var(--bg-main)]">
                <span className="text-[var(--text-secondary)] block">
                  Esperado Gaveta
                </span>
                <span className="font-mono-tabular font-bold text-[var(--accent-operational)] block mt-1">
                  {formatBRL(openSessionStats.expectedDrawer)}
                </span>
              </div>
              <div className="p-3 rounded border border-[var(--border-default)] bg-[var(--bg-main)]">
                <span className="text-[var(--text-secondary)] block">
                  Total Geral Turno
                </span>
                <span className="font-mono-tabular font-semibold block mt-1">
                  {formatBRL(openSessionStats.totalSales)} ({openSessionStats.ticketsCount})
                </span>
              </div>
            </div>

            <form
              onSubmit={handleCloseCash}
              className="lg:col-span-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5"
            >
              <div className="flex-1">
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Valor contado em dinheiro (R$)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={countedInput}
                  onChange={(e) => setCountedInput(e.target.value)}
                  placeholder={openSessionStats.expectedDrawer.toFixed(2)}
                  className="w-full h-9 px-3 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <button
                type="submit"
                disabled={cashActionLoading}
                className="h-9 px-4 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                {cashActionLoading ? 'Fechando...' : 'Fechar turno'}
              </button>
            </form>
          </div>
        ) : (
          <form
            onSubmit={handleOpenCash}
            className="flex flex-col sm:flex-row sm:items-end gap-3 max-w-md"
          >
            <div className="flex-1">
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Fundo de troco inicial (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={cashActionLoading}
              className="h-9 px-4 text-xs font-medium bg-[var(--accent-operational)] hover:opacity-95 text-white rounded cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {cashActionLoading ? 'Abrindo...' : 'Abrir turno de caixa'}
            </button>
          </form>
        )}

        {/* Histórico de turnos encerrados */}
        {cashSessions.some((s) => s.status === 'closed') && (
          <div className="pt-3 border-t border-[var(--border-default)]">
            <h4 className="text-xs font-semibold text-[var(--text-primary)] mb-2">
              Turnos encerrados ({cashSessions.filter((s) => s.status === 'closed').length})
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                    <th className="py-1.5 pr-3 font-medium">Operador</th>
                    <th className="py-1.5 px-3 font-medium">Aberto / Fechado</th>
                    <th className="py-1.5 px-3 font-medium text-right">Inicial</th>
                    <th className="py-1.5 px-3 font-medium text-right">Esperado</th>
                    <th className="py-1.5 px-3 font-medium text-right">Contado</th>
                    <th className="py-1.5 px-3 font-medium text-right">Diferença</th>
                    <th className="py-1.5 pl-3 font-medium text-right">Relatório</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {cashSessions
                    .filter((s) => s.status === 'closed')
                    .map((s) => {
                      const diff = s.difference ?? 0;
                      return (
                        <tr key={s.id}>
                          <td className="py-2 pr-3 font-medium">{s.operatorName}</td>
                          <td className="py-2 px-3 font-mono-tabular text-[var(--text-secondary)] whitespace-nowrap">
                            {formatDateTimeBR(s.openedAt)} →{' '}
                            {s.closedAt ? formatDateTimeBR(s.closedAt) : '—'}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular text-right">
                            {formatBRL(s.openingAmount)}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular text-right">
                            {formatBRL(s.expectedAmount)}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular text-right">
                            {formatBRL(s.countedAmount ?? 0)}
                          </td>
                          <td
                            className={`py-2 px-3 font-mono-tabular text-right font-semibold ${
                              diff === 0
                                ? 'text-[var(--accent-operational)]'
                                : 'text-[var(--status-invalid-text)]'
                            }`}
                          >
                            {diff > 0 ? `+${formatBRL(diff)}` : formatBRL(diff)}
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectTicket(null);
                                setPrintingClosingSession(s);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer whitespace-nowrap"
                            >
                              <Printer className="w-3 h-3" />
                              Imprimir fechamento
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Prévia de impressão térmica 58mm / 80mm do Fechamento de Turno */}
      {printingClosingSession && closingSessionBreakdown && !inspectTicket && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-default)]">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Resumo de Fechamento de Turno (Térmico)
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex border border-[var(--border-default)] rounded overflow-hidden text-xs">
                {(['58mm', '80mm'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setClosingPaperWidth(w)}
                    className={`px-2.5 py-1 cursor-pointer ${
                      closingPaperWidth === w
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir ({closingPaperWidth})
              </button>
              <button
                type="button"
                onClick={() => setPrintingClosingSession(null)}
                className="px-3 py-1.5 text-xs border border-[var(--border-default)] rounded hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>

          <div className="print-only-container flex justify-center">
            <div
              className="thermal-ticket-sheet bg-white border border-dashed border-[#161615] p-3 text-[#161615] font-mono-tabular text-[11px] leading-snug"
              style={{ width: closingPaperWidth === '58mm' ? '58mm' : '80mm' }}
            >
              <div className="text-center border-b border-dashed border-[#161615] pb-2 mb-2">
                <div className="font-bold text-xs uppercase">
                  FECHAMENTO DE CAIXA
                </div>
                <div className="text-[10px]">BILHETERIA LOCAL</div>
              </div>

              <div className="space-y-1 border-b border-dashed border-[#161615] pb-2 mb-2">
                <div>Operador: {printingClosingSession.operatorName}</div>
                <div>
                  Abertura: {formatDateTimeBR(printingClosingSession.openedAt)}
                </div>
                <div>
                  Fechamento:{' '}
                  {printingClosingSession.closedAt
                    ? formatDateTimeBR(printingClosingSession.closedAt)
                    : '—'}
                </div>
              </div>

              <div className="space-y-1 border-b border-dashed border-[#161615] pb-2 mb-2">
                <div className="font-bold">POR FORMA DE PAGAMENTO</div>
                {closingSessionBreakdown.byMethod.map((m) => (
                  <div key={m.method} className="flex justify-between">
                    <span>
                      {m.method} ({m.count})
                    </span>
                    <span>{formatBRL(m.total)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold pt-1 border-t border-dotted border-[#161615]">
                  <span>Total turno ({closingSessionBreakdown.totalTickets})</span>
                  <span>{formatBRL(closingSessionBreakdown.totalGross)}</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span>Fundo inicial:</span>
                  <span>{formatBRL(printingClosingSession.openingAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Esperado gaveta:</span>
                  <span>{formatBRL(printingClosingSession.expectedAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Contado gaveta:</span>
                  <span>
                    {formatBRL(printingClosingSession.countedAmount ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between font-bold pt-1 border-t border-dashed border-[#161615]">
                  <span>Diferenca:</span>
                  <span>
                    {formatBRL(printingClosingSession.difference ?? 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Resumo numérico */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4">
          <span className="text-xs text-[var(--text-secondary)] block">
            Ingressos filtrados
          </span>
          <span className="mt-1 text-xl font-bold font-mono-tabular block">
            {summary.totalSold}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4">
          <span className="text-xs text-[var(--text-secondary)] block">
            Receita total
          </span>
          <span className="mt-1 text-xl font-bold font-mono-tabular block text-[var(--accent-operational)]">
            {formatBRL(summary.totalRevenue)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4">
          <span className="text-xs text-[var(--text-secondary)] block">
            Validados na portaria
          </span>
          <span className="mt-1 text-xl font-bold font-mono-tabular block">
            {summary.totalUsed}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4">
          <span className="text-xs text-[var(--text-secondary)] block">
            Aguardando entrada
          </span>
          <span className="mt-1 text-xl font-bold font-mono-tabular block">
            {summary.totalAvailable}
          </span>
        </div>
      </div>

      {/* Resumos por Pagamento, Evento e Lote */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Por forma de pagamento
          </h3>
          <div className="divide-y divide-[var(--border-default)] text-xs">
            {breakdowns.byPayment.map((item) => (
              <div
                key={item.method}
                className="py-1.5 flex items-center justify-between gap-2"
              >
                <span>{item.method}</span>
                <span className="font-mono-tabular">
                  {item.count} ·{' '}
                  <strong className="text-[var(--text-primary)]">
                    {formatBRL(item.revenue)}
                  </strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Por evento
          </h3>
          {breakdowns.byEvent.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Sem vendas.</p>
          ) : (
            <div className="divide-y divide-[var(--border-default)] text-xs">
              {breakdowns.byEvent.map((item) => (
                <div
                  key={item.name}
                  className="py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono-tabular shrink-0">
                    {item.count} ·{' '}
                    <strong className="text-[var(--text-primary)]">
                      {formatBRL(item.revenue)}
                    </strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Por lote
          </h3>
          {breakdowns.byBatch.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Sem vendas.</p>
          ) : (
            <div className="divide-y divide-[var(--border-default)] text-xs">
              {breakdowns.byBatch.map((item) => (
                <div
                  key={item.name}
                  className="py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono-tabular shrink-0">
                    {item.count} ·{' '}
                    <strong className="text-[var(--text-primary)]">
                      {formatBRL(item.revenue)}
                    </strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filtros da tabela de ingressos */}
      <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por código (TKT-...), comprador, assento, lote ou evento"
            className="w-full h-9 pl-9 pr-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="h-9 px-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
        >
          <option value="all">Todos os eventos</option>
          {eventOptions.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-[var(--bg-main)] border border-[var(--border-default)] rounded">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'available', label: 'Disponível' },
              { key: 'used', label: 'Utilizado' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`px-2.5 py-1 text-xs rounded-sm cursor-pointer whitespace-nowrap ${
                statusFilter === item.key
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] border border-[var(--border-default)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela de vendas */}
      <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md overflow-hidden">
        {filteredTickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
            Nenhum ingresso encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-3 font-medium">Código</th>
                  <th className="py-2.5 px-3 font-medium">Evento</th>
                  <th className="py-2.5 px-3 font-medium">Comprador</th>
                  <th className="py-2.5 px-3 font-medium">Lote / Tipo</th>
                  <th className="py-2.5 px-3 font-medium">Assento</th>
                  <th className="py-2.5 px-3 font-medium">Pagamento</th>
                  <th className="py-2.5 px-3 font-medium text-right">Valor</th>
                  <th className="py-2.5 px-3 font-medium">Emitido em</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Cupom</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {filteredTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--bg-main)]">
                    <td className="py-2.5 px-3 font-mono-tabular font-bold whitespace-nowrap">
                      {t.code}
                    </td>
                    <td className="py-2.5 px-3 max-w-[190px] truncate">
                      {t.eventName}
                    </td>
                    <td className="py-2.5 px-3 max-w-[130px] truncate">
                      {t.buyerName}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span>{t.ticketType}</span>
                      {t.batchName && (
                        <span className="text-[var(--text-secondary)] block text-[11px]">
                          {t.batchName}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap text-[var(--text-secondary)]">
                      {t.seatLabel ?? '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {t.paymentMethod}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-right whitespace-nowrap font-medium">
                      {formatBRL(t.price)}
                      {t.couponCode && (
                        <span className="block text-[10px] text-[var(--accent-operational)]">
                          {t.couponCode}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap text-[var(--text-secondary)]">
                      {formatDateTimeBR(t.issuedAt)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {t.used ? (
                        <span className="inline-block px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]">
                          Utilizado
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded border text-[11px] font-medium bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]">
                          Disponível
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setPrintingClosingSession(null);
                          setInspectTicket(t);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        Ver cupom
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
