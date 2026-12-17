import { useMemo, useState } from 'react';
import { Grid3X3, Plus, Trash2 } from 'lucide-react';
import { SeatItem } from '../types/ticket';
import { formatBRL, generateUniqueId } from '../utils/codeAndQr';

interface SeatMapEditorProps {
  eventId: string;
  basePrice: number;
  seats: SeatItem[];
  onChange: (seats: SeatItem[]) => void;
}

const ROW_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function SeatMapEditor({
  eventId,
  basePrice,
  seats,
  onChange,
}: SeatMapEditorProps) {
  const [sectorName, setSectorName] = useState('Plateia');
  const [rowCount, setRowCount] = useState(4);
  const [seatsPerRow, setSeatsPerRow] = useState(8);
  const [sectorPriceInput, setSectorPriceInput] = useState('');
  const [editorError, setEditorError] = useState<string | null>(null);

  const groupedBySector = useMemo(() => {
    const sectors = new Map<string, Map<string, SeatItem[]>>();
    for (const seat of seats) {
      if (!sectors.has(seat.sectorName)) {
        sectors.set(seat.sectorName, new Map());
      }
      const rowMap = sectors.get(seat.sectorName)!;
      if (!rowMap.has(seat.rowLabel)) {
        rowMap.set(seat.rowLabel, []);
      }
      rowMap.get(seat.rowLabel)!.push(seat);
    }
    return sectors;
  }, [seats]);

  const stats = useMemo(() => {
    let available = 0;
    let blocked = 0;
    let sold = 0;
    for (const s of seats) {
      if (s.status === 'available') available++;
      else if (s.status === 'blocked') blocked++;
      else if (s.status === 'sold') sold++;
    }
    return { available, blocked, sold, total: seats.length };
  }, [seats]);

  const handleGenerateSector = () => {
    setEditorError(null);
    const cleanSector = sectorName.trim();
    if (!cleanSector) {
      setEditorError('Informe o nome do setor (ex.: Plateia, Setor A, Mezanino).');
      return;
    }

    const rows = Math.min(26, Math.max(1, Math.floor(rowCount)));
    const cols = Math.min(24, Math.max(1, Math.floor(seatsPerRow)));

    const existingSectorSold = seats.some(
      (s) =>
        s.sectorName.toLowerCase() === cleanSector.toLowerCase() &&
        s.status === 'sold'
    );
    if (existingSectorSold) {
      setEditorError(
        `O setor "${cleanSector}" possui assentos vendidos e não pode ser substituído. Use outro nome de setor ou edite assentos individuais.`
      );
      return;
    }

    const parsedPrice =
      sectorPriceInput.trim() === ''
        ? null
        : Math.max(0, parseFloat(sectorPriceInput));

    if (parsedPrice !== null && Number.isNaN(parsedPrice)) {
      setEditorError('Preço por setor inválido.');
      return;
    }

    const remainingOtherSectors = seats.filter(
      (s) => s.sectorName.toLowerCase() !== cleanSector.toLowerCase()
    );

    const newSeats: SeatItem[] = [];
    for (let r = 0; r < rows; r++) {
      const rowLabel = ROW_LETTERS[r];
      for (let c = 1; c <= cols; c++) {
        const padded = String(c).padStart(2, '0');
        newSeats.push({
          id: generateUniqueId(),
          eventId,
          sectorName: cleanSector,
          rowLabel,
          seatNumber: c,
          label: `${rowLabel}-${padded}`,
          priceOverride: parsedPrice,
          status: 'available',
          ticketId: null,
        });
      }
    }

    onChange([...remainingOtherSectors, ...newSeats]);
  };

  const handleToggleSeat = (seatId: string) => {
    onChange(
      seats.map((s) => {
        if (s.id !== seatId) return s;
        if (s.status === 'sold' || s.status === 'reserved') return s;
        return {
          ...s,
          status: s.status === 'blocked' ? 'available' : 'blocked',
        };
      })
    );
  };

  const handleRemoveSector = (sectorToRemove: string) => {
    const hasSold = seats.some(
      (s) => s.sectorName === sectorToRemove && s.status === 'sold'
    );
    if (hasSold) {
      setEditorError(
        `Não é possível remover "${sectorToRemove}" porque já há assentos vendidos nele.`
      );
      return;
    }
    setEditorError(null);
    onChange(seats.filter((s) => s.sectorName !== sectorToRemove));
  };

  return (
    <div className="space-y-4 pt-3 border-t border-[var(--border-default)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid3X3 className="w-4 h-4 text-[var(--text-primary)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Mapa de Assentos Numerados (opcional)
          </span>
        </div>
        {stats.total > 0 && (
          <span className="text-[11px] font-mono-tabular text-[var(--text-secondary)]">
            {stats.available} livres · {stats.blocked} bloq. · {stats.sold} vendidos
          </span>
        )}
      </div>

      {/* Gerador de grade por setor */}
      <div className="p-3 rounded border border-[var(--border-default)] bg-[var(--bg-main)] space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Setor
            </label>
            <input
              type="text"
              value={sectorName}
              onChange={(e) => setSectorName(e.target.value)}
              placeholder="Plateia"
              className="w-full h-8 px-2.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Fileiras (A..)
            </label>
            <input
              type="number"
              min={1}
              max={26}
              value={rowCount}
              onChange={(e) => setRowCount(parseInt(e.target.value, 10) || 1)}
              className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Assentos/fila
            </label>
            <input
              type="number"
              min={1}
              max={24}
              value={seatsPerRow}
              onChange={(e) =>
                setSeatsPerRow(parseInt(e.target.value, 10) || 1)
              }
              className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Preço setor (R$)
            </label>
            <input
              type="number"
              min={0}
              step="0.50"
              value={sectorPriceInput}
              onChange={(e) => setSectorPriceInput(e.target.value)}
              placeholder={`Base (${basePrice})`}
              className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerateSector}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Gerar / atualizar grade do setor
        </button>

        {editorError && (
          <p className="text-[11px] text-[var(--status-invalid-text)]">
            {editorError}
          </p>
        )}
      </div>

      {/* Grade interativa para bloquear/desbloquear assentos */}
      {seats.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-sm border border-[#D6D3C9] bg-white inline-block" />
              Disponível (clique para bloquear)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-sm border border-[#B83227] bg-[#FBEAE8] inline-block" />
              Bloqueado (PCD / Técnica)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-sm border border-[#8E8B82] bg-[#ECEAE2] inline-block" />
              Vendido
            </span>
          </div>

          {Array.from(groupedBySector.entries()).map(([sector, rowMap]) => {
            const samplePrice =
              Array.from(rowMap.values())[0]?.[0]?.priceOverride ?? null;
            const hasSold = Array.from(rowMap.values())
              .flat()
              .some((s) => s.status === 'sold');

            return (
              <div
                key={sector}
                className="p-3 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-default)]">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Setor {sector}{' '}
                    <span className="font-mono-tabular font-normal text-[var(--text-secondary)]">
                      · {samplePrice !== null ? formatBRL(samplePrice) : `Base (${formatBRL(basePrice)})`}
                    </span>
                  </div>
                  {!hasSold && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSector(sector)}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--status-invalid-text)] hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remover setor
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 overflow-x-auto pb-1">
                  {Array.from(rowMap.entries()).map(([rowLabel, rowSeats]) => (
                    <div key={rowLabel} className="flex items-center gap-1.5">
                      <span className="w-5 text-[11px] font-mono-tabular font-bold text-[var(--text-secondary)] shrink-0">
                        {rowLabel}
                      </span>
                      <div className="flex items-center gap-1">
                        {rowSeats.map((seat) => {
                          const isSold = seat.status === 'sold';
                          const isBlocked = seat.status === 'blocked';
                          return (
                            <button
                              key={seat.id}
                              type="button"
                              disabled={isSold}
                              onClick={() => handleToggleSeat(seat.id)}
                              title={`Setor ${seat.sectorName} · ${seat.label} (${
                                isSold
                                  ? 'Vendido'
                                  : isBlocked
                                    ? 'Bloqueado'
                                    : 'Disponível'
                              })`}
                              className={`w-8 h-7 text-[10px] font-mono-tabular font-semibold rounded-sm border transition-colors shrink-0 ${
                                isSold
                                  ? 'bg-[#ECEAE2] border-[#B8B4A8] text-[#8E8B82] cursor-not-allowed'
                                  : isBlocked
                                    ? 'bg-[#FBEAE8] border-[#B83227] text-[#6E1B14] cursor-pointer'
                                    : 'bg-white border-[#D6D3C9] text-[#161615] hover:border-[#161615] cursor-pointer'
                              }`}
                            >
                              {String(seat.seatNumber).padStart(2, '0')}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
