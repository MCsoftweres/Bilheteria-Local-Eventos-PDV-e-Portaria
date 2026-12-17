import { useMemo } from 'react';
import { SeatItem } from '../types/ticket';
import { formatBRL } from '../utils/codeAndQr';

interface SeatMapPickerProps {
  seats: SeatItem[];
  selectedSeatIds: string[];
  basePrice: number;
  onToggleSeat: (seatId: string) => void;
  borderColor?: string;
  textColor?: string;
  mutedColor?: string;
}

export function SeatMapPicker({
  seats,
  selectedSeatIds,
  basePrice,
  onToggleSeat,
  borderColor = '#D6D3C9',
  textColor = '#161615',
  mutedColor = '#5A5955',
}: SeatMapPickerProps) {
  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);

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

  if (seats.length === 0) return null;

  return (
    <div
      className="rounded border p-4 space-y-3"
      style={{ borderColor, color: textColor }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b" style={{ borderColor }}>
        <span className="text-xs font-semibold">
          Escolha seu(s) assento(s)
        </span>
        <span className="text-[11px] font-mono-tabular" style={{ color: mutedColor }}>
          {selectedSeatIds.length} selecionado(s)
        </span>
      </div>

      {/* Legenda de alto contraste */}
      <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: mutedColor }}>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-sm border border-[#D6D3C9] bg-white inline-block" />
          Livre
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-sm border border-[#164A33] bg-[#1F5C43] inline-block" />
          Selecionado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-sm border border-[#B8B4A8] bg-[#ECEAE2] inline-block" />
          Vendido
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-sm border border-[#B83227] bg-[#FBEAE8] inline-block" />
          Bloqueado
        </span>
      </div>

      {/* Referência de palco / tela */}
      <div
        className="py-1 text-center text-[10px] font-mono-tabular uppercase tracking-widest border rounded-sm"
        style={{ borderColor, color: mutedColor }}
      >
        Palco / Tela
      </div>

      <div className="space-y-4">
        {Array.from(groupedBySector.entries()).map(([sector, rowMap]) => {
          const samplePrice =
            Array.from(rowMap.values())[0]?.[0]?.priceOverride ?? null;
          return (
            <div key={sector} className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Setor {sector}</span>
                <span className="font-mono-tabular text-[11px]" style={{ color: mutedColor }}>
                  {samplePrice !== null ? formatBRL(samplePrice) : formatBRL(basePrice)}
                </span>
              </div>

              <div className="space-y-1.5 overflow-x-auto pb-1">
                {Array.from(rowMap.entries()).map(([rowLabel, rowSeats]) => (
                  <div key={rowLabel} className="flex items-center gap-1.5">
                    <span
                      className="w-5 text-[11px] font-mono-tabular font-bold shrink-0"
                      style={{ color: mutedColor }}
                    >
                      {rowLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      {rowSeats.map((seat) => {
                        const isSelected = selectedSet.has(seat.id);
                        const isSold = seat.status === 'sold' || seat.status === 'reserved';
                        const isBlocked = seat.status === 'blocked';
                        const disabled = isSold || isBlocked;
                        const unitPrice = seat.priceOverride ?? basePrice;

                        return (
                          <button
                            key={seat.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => onToggleSeat(seat.id)}
                            aria-label={`Setor ${seat.sectorName} - Fileira ${seat.rowLabel} - Assento ${String(
                              seat.seatNumber
                            ).padStart(2, '0')} — ${
                              isSelected
                                ? 'Selecionado'
                                : isSold
                                  ? 'Vendido'
                                  : isBlocked
                                    ? 'Bloqueado'
                                    : `Livre — ${formatBRL(unitPrice)}`
                            }`}
                            className={`w-8 h-8 text-[10px] font-mono-tabular font-semibold rounded-sm border transition-colors shrink-0 ${
                              isSelected
                                ? 'bg-[#1F5C43] border-[#164A33] text-white cursor-pointer'
                                : isSold
                                  ? 'bg-[#ECEAE2] border-[#B8B4A8] text-[#8E8B82] line-through cursor-not-allowed'
                                  : isBlocked
                                    ? 'bg-[#FBEAE8] border-[#B83227] text-[#6E1B14] cursor-not-allowed'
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
    </div>
  );
}
