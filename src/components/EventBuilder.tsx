import { useEffect, useState } from 'react';
import { Upload, X, Check, Eye, SlidersHorizontal } from 'lucide-react';
import {
  CoverStyle,
  EventItem,
  PublicPageLayout,
} from '../types/ticket';
import { resizeImageFileToDataUrl } from '../utils/codeAndQr';
import { EventPublicPage } from './EventPublicPage';
import { EventMapPicker } from './EventMapPicker';

interface EventBuilderProps {
  editingEvent: EventItem | null;
  soldCountForEditing: number;
  onSaveEvent: (
    eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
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
          location: editingEvent.location ? { ...editingEvent.location } : undefined,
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
        location: editingEvent.location ? { ...editingEvent.location } : undefined,
        price: editingEvent.price,
        initialStock: editingEvent.initialStock,
        rules: editingEvent.rules,
        theme: { ...editingEvent.theme },
        pageConfig: {
          ...editingEvent.pageConfig,
          showMap: editingEvent.pageConfig.showMap ?? true,
        },
      });
    } else {
      setDraft(createEmptyDraft());
    }
    setFormError(null);
    setUploadError(null);
  }, [editingEvent]);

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

    onSaveEvent({
      ...draft,
      title: draft.title.trim(),
      subtitle: draft.subtitle.trim(),
      venue: draft.venue.trim(),
      rules: draft.rules.trim(),
      theme: {
        ...draft.theme,
        ctaText: draft.theme.ctaText.trim() || 'Garantir ingresso',
      },
    });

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
    initialStock: Number.isNaN(draft.initialStock) ? 100 : draft.initialStock,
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
            {editingEvent ? `Editando: ${editingEvent.title}` : 'Criar novo evento e página pública'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Configure informações, tema visual e visualize o resultado em tempo real antes de salvar.
          </p>
        </div>

        {/* Alternador Editor/Preview em telas pequenas */}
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
                placeholder="Ex.: Abertura das portas às 19h. Couvert artístico incluso."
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
                  Preço (R$)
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
                  value={draft.initialStock}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      initialStock: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="w-full h-10 px-3 text-sm font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
                />
                {editingEvent && soldCountForEditing > 0 && (
                  <p className="mt-1 text-[11px] font-mono-tabular text-[var(--text-secondary)]">
                    Já emitidos: {soldCountForEditing}
                  </p>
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
          </div>

          {/* Seção 2: Customização visual da página */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] border-b border-[var(--border-default)] pb-2">
              Aparência da página pública
            </h3>

            {/* Cor de destaque */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-2">
                Cor de destaque e botão
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const active =
                    draft.theme.accentColor.toLowerCase() === preset.hex.toLowerCase();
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
                        active ? 'ring-2 ring-offset-1 ring-[#161615]' : 'border-[var(--border-default)]'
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

            {/* Cor de fundo */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-2">
                Cor de fundo da página
              </label>
              <div className="grid grid-cols-2 gap-2">
                {BACKGROUND_PRESETS.map((bg) => {
                  const active =
                    draft.theme.backgroundColor.toLowerCase() === bg.hex.toLowerCase();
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

            {/* Estilo de capa */}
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

            {/* Layout da página pública */}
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

            {/* Texto do botão */}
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

            {/* Blocos opcionais */}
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
                  { key: 'showSoldCount', label: 'Exibir contador de ingressos vendidos' },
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
            soldCount={editingEvent ? soldCountForEditing : 0}
            isPreview={true}
          />
        </div>
      </div>
    </div>
  );
}
