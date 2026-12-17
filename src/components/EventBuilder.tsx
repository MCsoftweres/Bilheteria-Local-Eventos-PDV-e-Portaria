import { useEffect, useState } from 'react';
import { Upload, X, Check, Eye, SlidersHorizontal, Plus, Trash2 } from 'lucide-react';
import {
  CoverStyle,
  DiscountCoupon,
  DiscountType,
  EventItem,
  PublicPageLayout,
  SeatItem,
  TicketBatch,
} from '../types/ticket';
import { generateUniqueId, resizeImageFileToDataUrl } from '../utils/codeAndQr';
import { EventPublicPage } from './EventPublicPage';
import { EventMapPicker } from './EventMapPicker';
import { SeatMapEditor } from './SeatMapEditor';

interface EventBuilderProps {
  editingEvent: EventItem | null;
  existingSeats: SeatItem[];
  existingBatches: TicketBatch[];
  existingCoupons: DiscountCoupon[];
  soldCountForEditing: number;
  onSaveEvent: (
    eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    options: {
      draftSeats: SeatItem[];
      draftBatches: TicketBatch[];
      draftCoupons: DiscountCoupon[];
    }
  ) => void;
  onCancelEdit: () => void;
}

const ACCENT_PRESETS = [
  { label: 'Grafite', hex: '#161615' },
  { label: 'Verde Floresta', hex: '#1F5C43' },
  { label: 'Azul Marinho', hex: '#1E3A5F' },
  { label: 'Vinho', hex: '#7A2E2E' },
  { label: 'Café', hex: '#5C4033' },
];

const BACKGROUND_PRESETS = [
  { label: 'Papel (#F6F5F0)', hex: '#F6F5F0' },
  { label: 'Branco (#FFFFFF)', hex: '#FFFFFF' },
  { label: 'Areia (#EFECE6)', hex: '#EFECE6' },
  { label: 'Escuro (#161615)', hex: '#161615' },
];

const CTA_SUGGESTIONS = ['Garantir ingresso', 'Comprar agora', 'Retirar entrada'];

function createEmptyDraft(): Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> {
  const defaultDate = new Date();
  defaultDate.setDate(defaultDate.getDate() + 7);
  return {
    title: '',
    subtitle: '',
    date: defaultDate.toISOString().slice(0, 10),
    time: '20:00',
    venue: '',
    location: undefined,
    price: 40,
    initialStock: 100,
    rules: 'Apresentar QR Code na portaria.',
    theme: {
      accentColor: '#161615',
      backgroundColor: '#F6F5F0',
      coverStyle: 'solid',
      coverImageDataUrl: undefined,
      layout: 'classic',
      ctaText: 'Garantir ingresso',
    },
    pageConfig: {
      showAddress: true,
      showRemainingStock: true,
      showRules: true,
      showSoldCount: false,
      showMap: true,
    },
  };
}

export function EventBuilder({
  editingEvent,
  existingSeats,
  existingBatches,
  existingCoupons,
  soldCountForEditing,
  onSaveEvent,
  onCancelEdit,
}: EventBuilderProps) {
  const [draft, setDraft] = useState<
    Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  >(() =>
    editingEvent
      ? {
          id: editingEvent.id,
          title: editingEvent.title,
          subtitle: editingEvent.subtitle,
          date: editingEvent.date,
          time: editingEvent.time,
          venue: editingEvent.venue,
          location: editingEvent.location
            ? { ...editingEvent.location }
            : undefined,
          price: editingEvent.price,
          initialStock: editingEvent.initialStock,
          rules: editingEvent.rules,
          theme: { ...editingEvent.theme },
          pageConfig: {
            ...editingEvent.pageConfig,
            showMap: editingEvent.pageConfig.showMap ?? true,
          },
        }
      : createEmptyDraft()
  );

  const [draftSeats, setDraftSeats] = useState<SeatItem[]>(() => existingSeats);
  const [draftBatches, setDraftBatches] = useState<TicketBatch[]>(
    () => existingBatches
  );
  const [draftCoupons, setDraftCoupons] = useState<DiscountCoupon[]>(
    () => existingCoupons
  );

  // Campos de criação rápida de lote
  const [newBatchName, setNewBatchName] = useState('');
  const [newBatchPrice, setNewBatchPrice] = useState('40');
  const [newBatchStock, setNewBatchStock] = useState('50');

  // Campos de criação rápida de cupom
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<DiscountType>('percent');
  const [newCouponValue, setNewCouponValue] = useState('10');
  const [newCouponMaxUses, setNewCouponMaxUses] = useState('25');

  const [mobilePane, setMobilePane] = useState<'editor' | 'preview'>('editor');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (editingEvent) {
      setDraft({
        id: editingEvent.id,
        title: editingEvent.title,
        subtitle: editingEvent.subtitle,
        date: editingEvent.date,
        time: editingEvent.time,
        venue: editingEvent.venue,
        location: editingEvent.location
          ? { ...editingEvent.location }
          : undefined,
        price: editingEvent.price,
        initialStock: editingEvent.initialStock,
        rules: editingEvent.rules,
        theme: { ...editingEvent.theme },
        pageConfig: {
          ...editingEvent.pageConfig,
          showMap: editingEvent.pageConfig.showMap ?? true,
        },
      });
      setDraftSeats(existingSeats);
      setDraftBatches(existingBatches);
      setDraftCoupons(existingCoupons);
    } else {
      setDraft(createEmptyDraft());
      setDraftSeats([]);
      setDraftBatches([]);
      setDraftCoupons([]);
    }
    setFormError(null);
    setUploadError(null);
  }, [editingEvent, existingSeats, existingBatches, existingCoupons]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 1080, 0.8);
      setDraft((prev) => ({
        ...prev,
        theme: {
          ...prev.theme,
          coverStyle: 'image',
          coverImageDataUrl: dataUrl,
        },
      }));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem.'
      );
    }
  };

  const handleAddBatch = () => {
    const name = newBatchName.trim() || `Lote ${draftBatches.length + 1}`;
    const price = Math.max(0, parseFloat(newBatchPrice) || 0);
    const stock = Math.max(1, parseInt(newBatchStock, 10) || 1);
    setDraftBatches((prev) => [
      ...prev,
      {
        id: generateUniqueId(),
        eventId: draft.id ?? 'draft',
        name,
        price,
        stockTotal: stock,
        stockRemaining: stock,
        isActive: true,
      },
    ]);
    setNewBatchName('');
  };

  const handleAddCoupon = () => {
    const code = newCouponCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return;
    if (draftCoupons.some((c) => c.code === code)) {
      setFormError(`Já existe um cupom com o código ${code}.`);
      return;
    }
    setFormError(null);
    const discountValue = Math.max(0, parseFloat(newCouponValue) || 0);
    const maxUses = Math.max(1, parseInt(newCouponMaxUses, 10) || 1);
    setDraftCoupons((prev) => [
      ...prev,
      {
        id: generateUniqueId(),
        eventId: draft.id ?? 'draft',
        code,
        discountType: newCouponType,
        discountValue,
        maxUses,
        usedCount: 0,
        active: true,
      },
    ]);
    setNewCouponCode('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!draft.title.trim()) {
      setFormError('Informe o título do evento.');
      return;
    }
    if (!draft.date) {
      setFormError('Informe a data do evento.');
      return;
    }
    if (draft.price < 0 || Number.isNaN(draft.price)) {
      setFormError('O preço não pode ser negativo.');
      return;
    }
    if (draft.initialStock < 1 || Number.isNaN(draft.initialStock)) {
      setFormError('O estoque inicial deve ser de pelo menos 1 ingresso.');
      return;
    }
    if (editingEvent && draft.initialStock < soldCountForEditing) {
      setFormError(
        `O estoque inicial não pode ser menor que os ${soldCountForEditing} ingressos já emitidos.`
      );
      return;
    }

    onSaveEvent(
      {
        ...draft,
        title: draft.title.trim(),
        subtitle: draft.subtitle.trim(),
        venue: draft.venue.trim(),
        rules: draft.rules.trim(),
        theme: {
          ...draft.theme,
          ctaText: draft.theme.ctaText.trim() || 'Garantir ingresso',
        },
      },
      {
        draftSeats,
        draftBatches,
        draftCoupons,
      }
    );

    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  const previewEvent: EventItem = {
    id: draft.id ?? 'preview-temp',
    title: draft.title || 'Título do seu evento',
    subtitle:
      draft.subtitle ||
      'Descrição curta exibida abaixo do título na página pública.',
    date: draft.date,
    time: draft.time || '20:00',
    venue: draft.venue || 'Endereço do espaço ou casa de eventos',
    location: draft.location,
    price: Number.isNaN(draft.price) ? 0 : draft.price,
    initialStock:
      draftSeats.length > 0
        ? draftSeats.filter((s) => s.status !== 'blocked').length
        : Number.isNaN(draft.initialStock)
          ? 100
          : draft.initialStock,
    rules: draft.rules,
    theme: draft.theme,
    pageConfig: draft.pageConfig,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {editingEvent
              ? `Editando: ${editingEvent.title}`
              : 'Criar novo evento e página pública'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Configure dados, lotes, cupons, mapa de assentos, OpenStreetMap e tema visual.
          </p>
        </div>

        <div className="flex lg:hidden items-center gap-1 p-1 border border-[var(--border-default)] rounded bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={() => setMobilePane('editor')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors ${
              mobilePane === 'editor'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Editor
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors ${
              mobilePane === 'preview'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Preview ao vivo
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna do formulário */}
        <form
          onSubmit={handleSubmit}
          className={`lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md p-5 space-y-6 ${
            mobilePane === 'preview' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Seção 1: Dados do evento */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] border-b border-[var(--border-default)] pb-2">
              Dados do evento
            </h3>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Título do evento *
              </label>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Ex.: Show Acústico de Inverno"
                className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Subtítulo / descrição curta
              </label>
              <textarea
                rows={2}
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                placeholder="Ex.: Abertura das portas às 19h. Classificação livre."
                className="w-full p-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Data *
                </label>
                <input
                  type="date"
                  required
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  className="w-full h-10 px-3 text-sm font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Horário *
                </label>
                <input
                  type="time"
                  required
                  value={draft.time}
                  onChange={(e) => setDraft({ ...draft, time: e.target.value })}
                  className="w-full h-10 px-3 text-sm font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Local / endereço
              </label>
              <input
                type="text"
                value={draft.venue}
                onChange={(e) => setDraft({ ...draft, venue: e.target.value })}
                placeholder="Ex.: Espaço Cultural — Rua das Flores, 120"
                className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <EventMapPicker
              location={draft.location}
              venueHint={draft.venue}
              accentColor={draft.theme.accentColor}
              onChange={(loc) => setDraft({ ...draft, location: loc })}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Preço base (R$)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.50"
                  value={draft.price}
                  onChange={(e) =>
                    setDraft({ ...draft, price: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full h-10 px-3 text-sm font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  Estoque inicial
                </label>
                <input
                  type="number"
                  min={Math.max(1, soldCountForEditing)}
                  disabled={draftSeats.length > 0}
                  value={
                    draftSeats.length > 0
                      ? draftSeats.filter((s) => s.status !== 'blocked').length
                      : draft.initialStock
                  }
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      initialStock: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="w-full h-10 px-3 text-sm font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)] disabled:bg-[var(--bg-secondary)]"
                />
                {draftSeats.length > 0 ? (
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Calculado pelos assentos livres/vendidos.
                  </p>
                ) : (
                  editingEvent &&
                  soldCountForEditing > 0 && (
                    <p className="mt-1 text-[11px] font-mono-tabular text-[var(--text-secondary)]">
                      Já emitidos: {soldCountForEditing}
                    </p>
                  )
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Regras e avisos curtos
              </label>
              <textarea
                rows={2}
                value={draft.rules}
                onChange={(e) => setDraft({ ...draft, rules: e.target.value })}
                placeholder="Ex.: Classificação 18 anos. Apresentar documento na portaria."
                className="w-full p-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            {/* Mapa de Assentos */}
            <SeatMapEditor
              eventId={draft.id ?? 'draft'}
              basePrice={draft.price}
              seats={draftSeats}
              onChange={setDraftSeats}
            />
          </div>

          {/* Seção 2: Lotes e Cupons */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] border-b border-[var(--border-default)] pb-2">
              Lotes e Cupons de Desconto
            </h3>

            {/* Lotes */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Lotes de ingresso (opcional)
              </p>
              <div className="grid grid-cols-12 gap-1.5">
                <input
                  type="text"
                  value={newBatchName}
                  onChange={(e) => setNewBatchName(e.target.value)}
                  placeholder="Ex.: 1º Lote"
                  className="col-span-5 h-8 px-2 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                />
                <input
                  type="number"
                  min={0}
                  step="0.50"
                  value={newBatchPrice}
                  onChange={(e) => setNewBatchPrice(e.target.value)}
                  placeholder="Preço"
                  className="col-span-3 h-8 px-2 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                />
                <input
                  type="number"
                  min={1}
                  value={newBatchStock}
                  onChange={(e) => setNewBatchStock(e.target.value)}
                  placeholder="Qtd"
                  className="col-span-2 h-8 px-2 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                />
                <button
                  type="button"
                  onClick={handleAddBatch}
                  className="col-span-2 h-8 flex items-center justify-center bg-[var(--accent-primary)] text-white rounded text-xs cursor-pointer"
                  title="Adicionar lote"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {draftBatches.length > 0 && (
                <div className="space-y-1.5">
                  {draftBatches.map((batch) => (
                    <div
                      key={batch.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-main)] text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium truncate block">
                          {batch.name}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-[var(--text-secondary)]">
                          R$ {batch.price.toFixed(2)} · {batch.stockRemaining}/
                          {batch.stockTotal} disp.
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={batch.isActive}
                            onChange={(e) =>
                              setDraftBatches((prev) =>
                                prev.map((b) =>
                                  b.id === batch.id
                                    ? { ...b, isActive: e.target.checked }
                                    : b
                                )
                              )
                            }
                            className="accent-[#1F5C43]"
                          />
                          Ativo
                        </label>
                        {batch.stockRemaining === batch.stockTotal && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftBatches((prev) =>
                                prev.filter((b) => b.id !== batch.id)
                              )
                            }
                            className="text-[var(--status-invalid-text)] cursor-pointer"
                            title="Remover lote"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cupons */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-default)]">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Cupons promocionais (opcional)
              </p>
              <div className="grid grid-cols-12 gap-1.5">
                <input
                  type="text"
                  value={newCouponCode}
                  onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                  placeholder="CÓDIGO"
                  className="col-span-4 h-8 px-2 text-xs font-mono-tabular uppercase bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                />
                <select
                  value={newCouponType}
                  onChange={(e) =>
                    setNewCouponType(e.target.value as DiscountType)
                  }
                  className="col-span-3 h-8 px-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                >
                  <option value="percent">% Desc.</option>
                  <option value="fixed">R$ Fixo</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.50"
                  value={newCouponValue}
                  onChange={(e) => setNewCouponValue(e.target.value)}
                  placeholder="Valor"
                  className="col-span-2 h-8 px-2 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                />
                <input
                  type="number"
                  min={1}
                  value={newCouponMaxUses}
                  onChange={(e) => setNewCouponMaxUses(e.target.value)}
                  placeholder="Usos"
                  title="Máximo de usos"
                  className="col-span-2 h-8 px-2 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded"
                />
                <button
                  type="button"
                  onClick={handleAddCoupon}
                  className="col-span-1 h-8 flex items-center justify-center bg-[var(--accent-primary)] text-white rounded text-xs cursor-pointer"
                  title="Adicionar cupom"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {draftCoupons.length > 0 && (
                <div className="space-y-1.5">
                  {draftCoupons.map((cpn) => (
                    <div
                      key={cpn.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-main)] text-xs"
                    >
                      <div>
                        <span className="font-mono-tabular font-bold">
                          {cpn.code}
                        </span>{' '}
                        <span className="font-mono-tabular text-[var(--text-secondary)]">
                          ·{' '}
                          {cpn.discountType === 'percent'
                            ? `${cpn.discountValue}%`
                            : `R$ ${cpn.discountValue.toFixed(2)}`}{' '}
                          · {cpn.usedCount}/{cpn.maxUses} usos
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cpn.active}
                            onChange={(e) =>
                              setDraftCoupons((prev) =>
                                prev.map((c) =>
                                  c.id === cpn.id
                                    ? { ...c, active: e.target.checked }
                                    : c
                                )
                              )
                            }
                            className="accent-[#1F5C43]"
                          />
                          Ativo
                        </label>
                        {cpn.usedCount === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftCoupons((prev) =>
                                prev.filter((c) => c.id !== cpn.id)
                              )
                            }
                            className="text-[var(--status-invalid-text)] cursor-pointer"
                            title="Remover cupom"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Seção 3: Customização visual da página */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] border-b border-[var(--border-default)] pb-2">
              Aparência da página pública
            </h3>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-2">
                Cor de destaque e botão
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const active =
                    draft.theme.accentColor.toLowerCase() ===
                    preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          theme: { ...draft.theme, accentColor: preset.hex },
                        })
                      }
                      title={preset.label}
                      className={`w-8 h-8 rounded border flex items-center justify-center cursor-pointer transition-transform ${
                        active
                          ? 'ring-2 ring-offset-1 ring-[#161615]'
                          : 'border-[var(--border-default)]'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  );
                })}
                <label className="inline-flex items-center gap-1.5 px-2.5 h-8 border border-[var(--border-default)] rounded text-xs cursor-pointer bg-[var(--bg-surface)]">
                  <input
                    type="color"
                    value={draft.theme.accentColor}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        theme: { ...draft.theme, accentColor: e.target.value },
                      })
                    }
                    className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[11px] uppercase">
                    {draft.theme.accentColor}
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-2">
                Cor de fundo da página
              </label>
              <div className="grid grid-cols-2 gap-2">
                {BACKGROUND_PRESETS.map((bg) => {
                  const active =
                    draft.theme.backgroundColor.toLowerCase() ===
                    bg.hex.toLowerCase();
                  return (
                    <button
                      key={bg.hex}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          theme: { ...draft.theme, backgroundColor: bg.hex },
                        })
                      }
                      className={`flex items-center gap-2 px-3 py-2 text-xs rounded border text-left cursor-pointer ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--bg-secondary)] font-semibold'
                          : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-main)]'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-sm border border-[#9E9B92] shrink-0"
                        style={{ backgroundColor: bg.hex }}
                      />
                      <span className="truncate">{bg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-2">
                Estilo de capa / banner
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: 'image', label: 'Imagem local' },
                    { value: 'solid', label: 'Cor sólida' },
                    { value: 'minimal', label: 'Sem capa' },
                  ] as { value: CoverStyle; label: string }[]
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        theme: { ...draft.theme, coverStyle: item.value },
                      })
                    }
                    className={`px-2.5 py-2 text-xs rounded border cursor-pointer transition-colors ${
                      draft.theme.coverStyle === item.value
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] font-medium'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {draft.theme.coverStyle === 'image' && (
                <div className="mt-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[var(--border-default)] rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {draft.theme.coverImageDataUrl
                          ? 'Trocar imagem'
                          : 'Enviar imagem do computador'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="sr-only"
                      />
                    </label>
                    {draft.theme.coverImageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            theme: {
                              ...draft.theme,
                              coverImageDataUrl: undefined,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs text-[var(--status-invalid-text)] border border-[var(--border-default)] rounded hover:bg-[var(--status-invalid-bg)] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Remover
                      </button>
                    )}
                  </div>
                  {uploadError && (
                    <p className="text-xs text-[var(--status-invalid-text)]">
                      {uploadError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-2">
                Layout da página pública
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    { value: 'classic', label: 'Cartaz clássico (topo + infos)' },
                    { value: 'two-column', label: 'Duas colunas (capa + compra)' },
                  ] as { value: PublicPageLayout; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        theme: { ...draft.theme, layout: opt.value },
                      })
                    }
                    className={`px-3 py-2 text-xs rounded border text-left cursor-pointer transition-colors ${
                      draft.theme.layout === opt.value
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] font-medium'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Texto do botão de compra
              </label>
              <input
                type="text"
                value={draft.theme.ctaText}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    theme: { ...draft.theme, ctaText: e.target.value },
                  })
                }
                placeholder="Garantir ingresso"
                className="w-full h-10 px-3 text-sm bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CTA_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        theme: { ...draft.theme, ctaText: suggestion },
                      })
                    }
                    className="px-2 py-1 text-[11px] border border-[var(--border-default)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[var(--border-default)]">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Blocos visíveis na página pública
              </p>
              {(
                [
                  { key: 'showAddress', label: 'Exibir endereço / local' },
                  { key: 'showMap', label: 'Exibir mapa OpenStreetMap' },
                  { key: 'showRemainingStock', label: 'Exibir estoque restante' },
                  { key: 'showRules', label: 'Exibir avisos e regras' },
                  {
                    key: 'showSoldCount',
                    label: 'Exibir contador de ingressos vendidos',
                  },
                ] as const
              ).map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none"
                >
                  <span className="text-xs text-[var(--text-primary)]">
                    {toggle.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.pageConfig[toggle.key] ?? true}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pageConfig: {
                          ...draft.pageConfig,
                          [toggle.key]: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-[#1F5C43] cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded border text-xs bg-[var(--status-invalid-bg)] border-[var(--status-invalid-border)] text-[var(--status-invalid-text)]">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-default)]">
            <button
              type="submit"
              className="flex-1 h-11 px-4 text-sm font-medium bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              {savedFeedback
                ? 'Evento salvo'
                : editingEvent
                  ? 'Salvar alterações'
                  : 'Publicar evento'}
            </button>
            {editingEvent && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="h-11 px-4 text-sm font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancelar edição
              </button>
            )}
          </div>
        </form>

        {/* Coluna de Preview ao vivo */}
        <div
          className={`lg:col-span-7 space-y-2.5 ${
            mobilePane === 'editor' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between px-3 py-2 bg-[var(--bg-secondary)] border border-[var(--border-default)] rounded-md">
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Preview ao vivo da página pública
            </span>
            <span className="text-[11px] font-mono-tabular text-[var(--text-secondary)]">
              {draft.theme.layout === 'classic' ? 'Cartaz clássico' : 'Duas colunas'} ·{' '}
              {draft.theme.backgroundColor}
            </span>
          </div>

          <EventPublicPage
            event={previewEvent}
            seats={draftSeats}
            batches={draftBatches}
            coupons={draftCoupons}
            soldCount={editingEvent ? soldCountForEditing : 0}
            isPreview={true}
          />
        </div>
      </div>
    </div>
  );
}
