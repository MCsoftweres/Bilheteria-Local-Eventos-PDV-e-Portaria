import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, Search, Trash2 } from 'lucide-react';
import { EventLocation } from '../types/ticket';

interface EventMapPickerProps {
  location?: EventLocation;
  venueHint?: string;
  accentColor?: string;
  onChange: (location: EventLocation | undefined) => void;
}

const DEFAULT_CENTER: [number, number] = [-23.55052, -46.633308];

function sanitizeHexColor(hex?: string): string {
  if (hex && /^#[0-9a-fA-F]{3,8}$/.test(hex)) {
    return hex;
  }
  return '#161615';
}

function createMarkerIcon(color?: string): L.DivIcon {
  const safeColor = sanitizeHexColor(color);
  return L.divIcon({
    className: '',
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    popupAnchor: [0, -34],
    html: `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 1C7.37258 1 2 6.37258 2 13C2 21.5 14 35 14 35C14 35 26 21.5 26 13C26 6.37258 20.6274 1 14 1Z" fill="${safeColor}" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="14" cy="13" r="4.5" fill="#FFFFFF"/>
    </svg>`,
  });
}

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function EventMapPicker({
  location,
  venueHint,
  accentColor,
  onChange,
}: EventMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const locationRef = useRef(location);

  onChangeRef.current = onChange;
  locationRef.current = location;

  const [searchQuery, setSearchQuery] = useState(
    location?.reference || venueHint || ''
  );
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mapNotice, setMapNotice] = useState<string | null>(null);

  useEffect(() => {
    if (location?.reference !== undefined) {
      setSearchQuery(location.reference);
    }
  }, [location?.reference]);

  // Inicialização do mapa Leaflet
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialLatLng: [number, number] = locationRef.current
      ? [locationRef.current.lat, locationRef.current.lng]
      : DEFAULT_CENTER;

    const map = L.map(el, {
      center: initialLatLng,
      zoom: locationRef.current ? 16 : 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const lat = roundCoord(ev.latlng.lat);
      const lng = roundCoord(ev.latlng.lng);
      setMapNotice(null);
      onChangeRef.current({
        lat,
        lng,
        reference: locationRef.current?.reference,
      });
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sincronização do marcador e centro ao alterar coordenadas ou cor
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const icon = createMarkerIcon(accentColor);

    if (!location) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const latLng: [number, number] = [location.lat, location.lng];
    if (!markerRef.current) {
      const marker = L.marker(latLng, { draggable: true, icon }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current({
          lat: roundCoord(pos.lat),
          lng: roundCoord(pos.lng),
          reference: locationRef.current?.reference,
        });
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(latLng);
      markerRef.current.setIcon(icon);
    }

    map.setView(latLng, Math.max(map.getZoom(), 15), { animate: false });
    map.invalidateSize();
  }, [location?.lat, location?.lng, accentColor]);

  const handleNominatimSearch = async () => {
    const q = (searchQuery || venueHint || '').trim();
    if (!q) {
      setMapNotice('Digite um endereço ou ponto de referência para buscar.');
      return;
    }

    setSearching(true);
    setMapNotice(null);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
        q
      )}`;
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      });

      if (response.status === 429) {
        setMapNotice(
          'Limite temporário de consultas no Nominatim atingido. Clique diretamente no mapa para marcar o local.'
        );
        return;
      }

      if (!response.ok) {
        setMapNotice(
          'Não foi possível buscar o endereço no momento. Clique no mapa para marcar manualmente.'
        );
        return;
      }

      const data = (await response.json()) as Array<{
        lat?: string;
        lon?: string;
      }>;

      if (!Array.isArray(data) || data.length === 0 || !data[0].lat || !data[0].lon) {
        setMapNotice(
          'Endereço não encontrado. Tente incluir cidade/estado ou clique no mapa.'
        );
        return;
      }

      const lat = roundCoord(parseFloat(data[0].lat));
      const lng = roundCoord(parseFloat(data[0].lon));

      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        setMapNotice('Coordenadas inválidas retornadas. Clique no mapa para marcar.');
        return;
      }

      onChange({
        lat,
        lng,
        reference: q,
      });
    } catch {
      setMapNotice(
        'Sem resposta do serviço de busca. Clique diretamente no mapa para posicionar o marcador.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleUseGeolocation = () => {
    if (!('geolocation' in navigator)) {
      setMapNotice('Geolocalização não suportada neste navegador.');
      return;
    }

    setLocating(true);
    setMapNotice(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onChange({
          lat: roundCoord(position.coords.latitude),
          lng: roundCoord(position.coords.longitude),
          reference: location?.reference ?? (searchQuery.trim() || undefined),
        });
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setMapNotice(
            'Permissão de localização negada. Clique no mapa para escolher o ponto.'
          );
        } else {
          setMapNotice(
            'Não foi possível obter sua localização atual. Marque diretamente no mapa.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleManualCoordChange = (field: 'lat' | 'lng', raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) return;
    const baseLat = location?.lat ?? DEFAULT_CENTER[0];
    const baseLng = location?.lng ?? DEFAULT_CENTER[1];
    onChange({
      lat: field === 'lat' ? Math.max(-90, Math.min(90, parsed)) : baseLat,
      lng: field === 'lng' ? Math.max(-180, Math.min(180, parsed)) : baseLng,
      reference: location?.reference,
    });
  };

  return (
    <div className="space-y-3 pt-2 border-t border-[var(--border-default)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-primary)]">
          Localização no mapa (OpenStreetMap)
        </span>
        {location && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--status-invalid-text)] hover:underline cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Remover marcador
          </button>
        )}
      </div>

      {/* Busca por endereço / referência */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            const val = e.target.value;
            setSearchQuery(val);
            if (location) {
              onChange({
                ...location,
                reference: val,
              });
            }
          }}
          placeholder="Endereço ou ponto de referência (ex.: Av. Paulista, 1000)"
          className="flex-1 h-9 px-3 text-xs bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
        />
        <button
          type="button"
          onClick={handleNominatimSearch}
          disabled={searching}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-secondary)] hover:bg-[var(--border-default)] text-[var(--text-primary)] rounded transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
        >
          <Search className="w-3.5 h-3.5" />
          {searching ? 'Buscando...' : 'Buscar endereço'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleUseGeolocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded transition-colors cursor-pointer disabled:opacity-50"
        >
          <Crosshair className="w-3.5 h-3.5" />
          {locating ? 'Obtendo localização...' : 'Usar minha localização atual'}
        </button>

        <span className="text-[11px] text-[var(--text-secondary)]">
          Clique no mapa ou arraste o pino para ajustar
        </span>
      </div>

      {mapNotice && (
        <p className="p-2 rounded border text-[11px] bg-[var(--status-used-bg)] border-[var(--status-used-border)] text-[var(--status-used-text)]">
          {mapNotice}
        </p>
      )}

      {/* Container do mapa Leaflet */}
      <div
        ref={containerRef}
        className="w-full h-56 rounded border border-[var(--border-default)] overflow-hidden bg-[var(--bg-secondary)]"
      />

      {/* Coordenadas manuais */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-0.5">
            Latitude
          </label>
          <input
            type="number"
            step="0.000001"
            value={location ? location.lat : ''}
            onChange={(e) => handleManualCoordChange('lat', e.target.value)}
            placeholder="-23.550520"
            className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[var(--text-secondary)] mb-0.5">
            Longitude
          </label>
          <input
            type="number"
            step="0.000001"
            value={location ? location.lng : ''}
            onChange={(e) => handleManualCoordChange('lng', e.target.value)}
            placeholder="-46.633308"
            className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-[var(--bg-surface)] border border-[var(--border-default)] rounded focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>
      </div>

      {!location && (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          Nenhum marcador definido. Clique no mapa acima para definir as coordenadas.
        </p>
      )}
    </div>
  );
}
