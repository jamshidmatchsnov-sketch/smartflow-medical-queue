import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface MapPickerProps {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number, lng: number) => void;
  height?: number;
  lang?: 'uz' | 'ru';
}

const PRESET_CITIES = [
  { labelUz: 'Urganch', labelRu: 'Ургенч', lat: 41.55, lng: 60.6333 },
  { labelUz: 'Xiva', labelRu: 'Хива', lat: 41.3775, lng: 60.3619 },
  { labelUz: 'Toshkent', labelRu: 'Ташкент', lat: 41.2995, lng: 69.2401 },
];

const createPinIcon = () =>
  L.divIcon({
    className: 'smartflow-map-pin',
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0EA5A4;border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#fff;"></div></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });

export const MapPicker: React.FC<MapPickerProps> = ({
  latitude,
  longitude,
  onChange,
  height = 240,
  lang = 'uz',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = latitude ?? 41.55;
    const initialLng = longitude ?? 60.6333;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: latitude != null && longitude != null ? 14 : 11,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    if (latitude != null && longitude != null) {
      markerRef.current = L.marker([latitude, longitude], { icon: createPinIcon() }).addTo(map);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Math.round(e.latlng.lat * 100000) / 100000;
      const lng = Math.round(e.latlng.lng * 100000) / 100000;
      onChangeRef.current(lat, lng);
    });

    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude != null && longitude != null && !Number.isNaN(latitude) && !Number.isNaN(longitude)) {
      if (markerRef.current) {
        markerRef.current.setLatLng([latitude, longitude]);
      } else {
        markerRef.current = L.marker([latitude, longitude], { icon: createPinIcon() }).addTo(map);
      }
      map.panTo([latitude, longitude], { animate: true });
    }
  }, [latitude, longitude]);

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
        <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
          {lang === 'uz'
            ? 'Xaritada kerakli nuqtani bosing:'
            : 'Нажмите на нужную точку на карте:'}
        </span>
        <div style={{ display: 'flex', gap: '6px' }}>
          {PRESET_CITIES.map((city) => (
            <button
              key={city.labelUz}
              type="button"
              onClick={() => {
                onChange(city.lat, city.lng);
                mapRef.current?.setView([city.lat, city.lng], 13);
              }}
              style={{
                fontSize: '11px',
                padding: '4px 8px',
                borderRadius: '6px',
                border: '1px solid var(--color-border)',
                background: '#fff',
                cursor: 'pointer',
                color: 'var(--color-heading)',
              }}
            >
              {lang === 'uz' ? city.labelUz : city.labelRu}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: `${height}px`,
          borderRadius: '12px',
          overflow: 'hidden',
          border: '1px solid var(--color-border)',
        }}
      />

      <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--color-text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
        <span>
          {latitude != null && longitude != null
            ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
            : lang === 'uz'
              ? 'Koordinata tanlanmagan'
              : 'Координаты не выбраны'}
        </span>
        <span>&copy; OpenStreetMap contributors</span>
      </div>
    </div>
  );
};

