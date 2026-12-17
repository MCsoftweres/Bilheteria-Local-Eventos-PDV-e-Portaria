import { Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function NetworkStatusBadge() {
  const isOnline = useOnlineStatus();

  return (
    <span
      title={
        isOnline
          ? 'Conectado à rede'
          : 'Modo offline ativo — banco SQLite e QR Code operando localmente'
      }
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border rounded whitespace-nowrap shrink-0 ${
        isOnline
          ? 'bg-[var(--bg-main)] border-[var(--border-default)] text-[var(--text-secondary)]'
          : 'bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]'
      }`}
    >
      {isOnline ? (
        <Wifi className="w-3 h-3" />
      ) : (
        <WifiOff className="w-3 h-3" />
      )}
      <span>{isOnline ? 'Online' : 'Offline'}</span>
    </span>
  );
}
