import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { ExternalLink, MapPin } from 'lucide-react';
import { EventLocation } from '../types/ticket';

interface EventMapViewProps {
  location: EventLocation;
  eventTitle: string;
  venue?: string;
  accentColor?: string;
  borderColor?: string;
  textColor?: string;
  mutedColor?: string;
}

function sanitizeHexColor(hex?: string): string {
  if (hex && /^#[0-9a-fA-F]{3,8}$/.test(hex)) {
    return hex;
  }
  return '#161615';
}

function createPinIcon(color?: string): L.DivIcon {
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

function buildSafePopupElement(
  title: string,
  venue?: string,
  reference?: string
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.style.minWidth = '150px';
  wrapper.style.fontSize = '12px';
  wrapper.style.lineHeight = '1.4';
  wrapper.style.color = '#161615';

  const strong = document.createElement('strong');
  strong.textContent = title || 'Local do evento';
  strong.style.display = 'block';
  strong.style.marginBottom = '2px';
  wrapper.appendChild(strong);

  if (venue) {
    const venueLine = document.createElement('div');
    venueLine.textContent = venue;
    venueLine.style.color = '#5A5955';
    wrapper.appendChild(venueLine);
  }

  if (reference) {
    const refLine = document.createElement('div');
    refLine.textContent = reference;
    refLine.style.marginTop = '3px';
    refLine.style.fontSize = '11px';
    refLine.style.color = '#5A5955';
    wrapper.appendChild(refLine);
  }

  return wrapper;
}

export function EventMapView({
  location,
  eventTitle,
  venue,
  accentColor,
  borderColor = '#D6D3C9',
  textColor = '#161615',
  mutedColor = '#5A5955',
}: EventMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [location.lat, location.lng],
      zoom: 16,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([location.lat, location.lng], {
      icon: createPinIcon(accentColor),
    }).addTo(map);

    marker.bindPopup(
      buildSafePopupElement(eventTitle, venue, location.reference)
    );

    mapRef.current = map;
    markerRef.current = marker;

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

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    const latLng: [number, number] = [location.lat, location.lng];
    marker.setLatLng(latLng);
    marker.setIcon(createPinIcon(accentColor));
    marker.setPopupContent(
      buildSafePopupElement(eventTitle, venue, location.reference)
    );
    map.setView(latLng, map.getZoom(), { animate: false });
    map.invalidateSize();
  }, [
    location.lat,
    location.lng,
    location.reference,
    eventTitle,
    venue,
    accentColor,
  ]);

  const osmUrl = `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=16/${location.lat}/${location.lng}`;

  return (
    <div
      className="rounded border overflow-hidden"
      style={{ borderColor }}
    >
      <div ref={containerRef} className="w-full h-52 bg-[#ECEAE2]" />
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs border-t"
        style={{ borderColor }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: mutedColor }} />
          <span className="font-mono-tabular truncate" style={{ color: mutedColor }}>
            {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
          </span>
          {location.reference && (
            <>
              <span aria-hidden="true" style={{ color: mutedColor }}>
                ·
              </span>
              <span className="truncate" style={{ color: textColor }}>
                {location.reference}
              </span>
            </>
          )}
        </div>
        <a
          href={osmUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium hover:underline whitespace-nowrap shrink-0"
          style={{ color: textColor }}
        >
          <span>Abrir no OpenStreetMap</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}
