import { useMemo, useState } from 'react';
import { ShieldCheck, ShieldAlert, Search } from 'lucide-react';
import { AuditLog } from '../types/ticket';
import { IntegrityStatus } from '../db/database';
import { formatDateTimeBR } from '../utils/codeAndQr';

interface AuditLogsViewProps {
  auditLogs: AuditLog[];
  checksumHex: string;
  integrityStatus: IntegrityStatus;
}

export function AuditLogsView({
  auditLogs,
  checksumHex,
  integrityStatus,
}: AuditLogsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const actionTypes = useMemo(() => {
    const unique = new Set(auditLogs.map((l) => l.action));
    return Array.from(unique).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (!q) return true;
      return (
        log.userName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, searchTerm, actionFilter]);

  const integrityBadge =
    integrityStatus === 'tampered'
      ? {
          label: 'Divergência de integridade detectada no snapshot local',
          classes:
            'bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]',
          Icon: ShieldAlert,
        }
      : integrityStatus === 'imported'
        ? {
            label: 'Banco importado externamente (checksum recalculado)',
            classes:
              'bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]',
            Icon: ShieldCheck,
          }
        : {
            label: 'Integridade do snapshot SQLite verificada (SHA-256)',
            classes:
              'bg-[var(--status-valid-bg)] border-[var(--status-valid-border)] text-[var(--status-valid-text)]',
            Icon: ShieldCheck,
          };

  const StatusIcon = integrityBadge.Icon;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          Auditoria e Integridade Local
        </h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Registro imutável de autenticações, bloqueios, emissões, alterações de eventos e leitura na portaria.
        </p>
      </div>

      {/* Status de integridade SHA-256 do SQLite */}
      <div
        className={`border rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${integrityBadge.classes}`}
      >
        <div className="flex items-start gap-2.5">
          <StatusIcon className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-semibold">{integrityBadge.label}</div>
            <div className="text-[11px] opacity-90 mt-0.5">
              Checksum atual do snapshot em localStorage:
            </div>
          </div>
        </div>
        <div className="font-mono-tabular text-[11px] break-all bg-[var(--bg-surface)]/80 px-2.5 py-1.5 rounded border border-current/20">
          {checksumHex || '—'}
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filtrar por operador, ação ou descrição"
            className="w-full h-9 pl-9 pr-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="h-9 px-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
        >
          <option value="all">Todas as ações ({auditLogs.length})</option>
          {actionTypes.map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>
      </div>

      {/* Tabela */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
            Nenhum registro de auditoria encontrado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-3 font-medium">Data / Hora</th>
                  <th className="py-2.5 px-3 font-medium">Usuário</th>
                  <th className="py-2.5 px-3 font-medium">Ação</th>
                  <th className="py-2.5 px-3 font-medium">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--bg-main)]">
                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap text-[var(--text-secondary)]">
                      {formatDateTimeBR(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {log.userName}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--bg-main)] font-mono-tabular text-[11px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-primary)]">
                      {log.details}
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
