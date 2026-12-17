import { useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  Upload,
  RotateCcw,
  Search,
  Printer,
} from 'lucide-react';
import { EventItem, Ticket } from '../types/ticket';
import { UserRole } from '../types/auth';
import { formatBRL, formatDateTimeBR } from '../utils/codeAndQr';
import { ThermalReceipt } from './ThermalReceipt';

interface SalesLedgerProps {
  events: EventItem[];
  tickets: Ticket[];
  userRole: UserRole;
  onExportSqlite: () => Uint8Array;
  onImportSqlite: (bytes: Uint8Array) => Promise<void>;
  onExportJson: () => string;
  onResetDatabase: () => Promise<void>;
}

export function SalesLedger({
  events,
  tickets,
  userRole,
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

  const sqliteInputRef = useRef<HTMLInputElement | null>(null);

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
        t.eventName.toLowerCase().includes(q)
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

  const handleDownloadSqlite = () => {
    try {
      const binary = onExportSqlite();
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

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Backup SQLite / JSON */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Registro de Vendas e Banco SQLite
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Transações persistidas localmente em SQLite (sql.js) com histórico preservado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      {/* Visualização individual de cupom selecionado */}
      {inspectTicket && (
        <div className="space-y-2">
          <ThermalReceipt
            tickets={[inspectTicket]}
            title={`Reimpressão: ${inspectTicket.code}`}
            onClose={() => setInspectTicket(null)}
          />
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

      {/* Filtros */}
      <div className="no-print bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por código (TKT-...), comprador ou evento"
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
                    <td className="py-2.5 px-3 max-w-[220px] truncate">
                      {t.eventName}
                    </td>
                    <td className="py-2.5 px-3 max-w-[140px] truncate">
                      {t.buyerName}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {t.paymentMethod}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-right whitespace-nowrap font-medium">
                      {formatBRL(t.price)}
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
                        onClick={() => setInspectTicket(t)}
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
