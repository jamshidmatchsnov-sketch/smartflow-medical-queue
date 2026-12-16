import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, LocateFixed, X } from 'lucide-react';
import type { NearbyHospitalItem } from '../api/types';

interface RouteInfo {
  distanceKm: number;
  durationMin: number;
  approximate: boolean;
}

interface ClinicsMapProps {
  userLocation: { lat: number; lng: number } | null;
  clinics: NearbyHospitalItem[];
  selectedClinicId: string | null;
  onSelectClinic: (clinicId: string | null) => void;
  pickMode?: boolean;
  onPickLocation?: (lat: number, lng: number) => void;
  onRequestGps?: () => void;
  geoLoading?: boolean;
  height?: number;
  lang?: 'uz' | 'ru';
  routeInfo?: RouteInfo | null;
  onRouteInfo?: (info: RouteInfo | null) => void;
  routeByRoadLabel?: string;
  routeStraightLabel?: string;
  minutesLabel?: string;
  locateLabel?: string;
}

function createUserIcon() {
  return L.divIcon({
    className: 'sf-user-marker',
    html: `<div class="sf-gps-pulse-wrap"><div class="sf-gps-pulse-ring"></div><div class="sf-gps-core"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function createClinicIcon(selected: boolean, statusType: NearbyHospitalItem['statusType']) {
  const bg = selected
    ? '#1E3A5F'
    : statusType === 'CLOSING_SOON'
      ? '#D97706'
      : statusType === 'CLOSED'
        ? '#64748B'
        : '#0E7C86';
  const size = selected ? 38 : 30;
  const ring = selected ? 'box-shadow:0 0 0 6px rgba(14,124,134,0.28), 0 6px 14px rgba(15,42,58,0.38);' : 'box-shadow:0 4px 10px rgba(15,42,58,0.26);';
  return L.divIcon({
    className: 'sf-clinic-marker',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${bg};border:2.5px solid #FFFFFF;${ring}display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;"><span style="transform:rotate(45deg);color:#FFF;font-weight:800;font-size:${selected ? 16 : 13}px;line-height:1;">+</span></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size - 4],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const ClinicsMap: React.FC<ClinicsMapProps> = ({
  userLocation,
  clinics,
  selectedClinicId,
  onSelectClinic,
  pickMode = false,
  onPickLocation,
  onRequestGps,
  geoLoading = false,
  height = 440,
  lang = 'uz',
  routeInfo = null,
  onRouteInfo,
  routeByRoadLabel = "Yo'l bo'yicha",
  routeStraightLabel = "To'g'ri chiziqda",
  minutesLabel = 'daqiqa',
  locateLabel = 'Mening joylashuvim',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const pickModeRef = useRef(pickMode);
  const onPickRef = useRef(onPickLocation);
  const onRouteInfoRef = useRef(onRouteInfo);

  useEffect(() => {
    pickModeRef.current = pickMode;
    onPickRef.current = onPickLocation;
    onRouteInfoRef.current = onRouteInfo;
  }, [pickMode, onPickLocation, onRouteInfo]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = userLocation
      ? [userLocation.lat, userLocation.lng]
      : [41.5534, 60.6317];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    const routeGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;
    routeLayerRef.current = routeGroup;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pickModeRef.current && onPickRef.current) {
        onPickRef.current(
          Math.round(e.latlng.lat * 100000) / 100000,
          Math.round(e.latlng.lng * 100000) / 100000,
        );
      }
    });

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerRef.current;
    if (!map || !routeGroup) return;
    routeGroup.clearLayers();

    const target = clinics.find((c) => c.id === selectedClinicId);
    if (!userLocation || !target) {
      onRouteInfoRef.current?.(null);
      return;
    }

    const controller = new AbortController();
    const from = userLocation;

    const drawStraight = () => {
      L.polyline(
        [
          [from.lat, from.lng],
          [target.lat, target.lng],
        ],
        { color: '#0E7C86', weight: 4, dashArray: '8 8', opacity: 0.85 },
      ).addTo(routeGroup);
      onRouteInfoRef.current?.({
        distanceKm: target.distanceKm,
        durationMin: 0,
        approximate: true,
      });
      map.fitBounds(
        L.latLngBounds([
          [from.lat, from.lng],
          [target.lat, target.lng],
        ]),
        { padding: [48, 48] },
      );
    };

    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${target.lng},${target.lat}?overview=full&geometries=geojson`;
    fetch(url, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('route'))))
      .then((data) => {
        const route = data?.routes?.[0];
        if (!route) throw new Error('no route');
        const latlngs = (route.geometry.coordinates as [number, number][]).map(
          ([lng, lat]) => [lat, lng] as [number, number],
        );
        // Tashqi kontur + ichki asosiy chiziq (Navigator uslubida)
        L.polyline(latlngs, { color: '#FFFFFF', weight: 8, opacity: 0.9 }).addTo(routeGroup);
        const line = L.polyline(latlngs, { color: '#0E7C86', weight: 5, opacity: 0.95 }).addTo(routeGroup);
        onRouteInfoRef.current?.({
          distanceKm: route.distance / 1000,
          durationMin: Math.max(1, Math.round(route.duration / 60)),
          approximate: false,
        });
        map.fitBounds(line.getBounds(), { padding: [48, 48] });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') drawStraight();
      });

    return () => controller.abort();
  }, [userLocation, clinics, selectedClinicId]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (userLocation) {
      L.marker([userLocation.lat, userLocation.lng], { icon: createUserIcon(), zIndexOffset: 700 })
        .addTo(group)
        .bindTooltip(locateLabel, { direction: 'top' });
      boundsPoints.push([userLocation.lat, userLocation.lng]);
    }

    for (const c of clinics) {
      const isSelected = c.id === selectedClinicId;
      const marker = L.marker([c.lat, c.lng], {
        icon: createClinicIcon(isSelected, c.statusType),
        zIndexOffset: isSelected ? 550 : 100,
      }).addTo(group);

      marker.on('click', () => onSelectClinic(c.id));
      const statusText = lang === 'uz' ? c.statusLabelUz : c.statusLabelRu;
      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;min-width:170px;">
          <div style="font-weight:800;font-size:13px;color:#1E3A5F;margin-bottom:3px;">${escapeHtml(c.name)}</div>
          <div style="font-size:12px;color:#0E7C86;font-weight:700;margin-bottom:2px;">~${c.distanceKm.toFixed(1).replace('.', ',')} km</div>
          <div style="font-size:11px;color:#475569;">${escapeHtml(statusText)}</div>
        </div>`,
      );
      if (isSelected) {
        marker.openPopup();
      }
      boundsPoints.push([c.lat, c.lng]);
    }

    if (selectedClinicId) {
      const target = clinics.find((c) => c.id === selectedClinicId);
      if (target) {
        if (!userLocation) map.panTo([target.lat, target.lng], { animate: true });
        return;
      }
    }

    if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [42, 42], maxZoom: 14 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13);
    }
  }, [userLocation, clinics, selectedClinicId, onSelectClinic, lang, locateLabel]);

  const selectedClinic = clinics.find((c) => c.id === selectedClinicId) || null;

  return (
    <div
      style={{
        position: 'relative',
        borderRadius: '20px',
        overflow: 'hidden',
        border: '1px solid #D5E4E8',
        height: `${height}px`,
        width: '100%',
        background: '#EAF2F4',
        boxShadow: '0 12px 32px rgba(15, 42, 58, 0.10)',
      }}
    >
      <style>{`
        .sf-gps-pulse-wrap {
          position: relative;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .sf-gps-pulse-ring {
          position: absolute;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: rgba(37, 99, 235, 0.28);
          animation: sfPulseRing 1.9s ease-out infinite;
        }
        .sf-gps-core {
          position: relative;
          width: 15px;
          height: 15px;
          border-radius: 50%;
          background: #2563EB;
          border: 3px solid #FFFFFF;
          box-shadow: 0 2px 6px rgba(37, 99, 235, 0.55);
        }
        @keyframes sfPulseRing {
          0% { transform: scale(0.7); opacity: 0.9; }
          100% { transform: scale(2.1); opacity: 0; }
        }
      `}</style>

      <div
        ref={containerRef}
        style={{
          height: '100%',
          width: '100%',
          cursor: pickMode ? 'crosshair' : 'grab',
        }}
      />

      {/* Suzuvchi GPS tugmasi */}
      {onRequestGps && (
        <button
          type="button"
          onClick={onRequestGps}
          disabled={geoLoading}
          title={locateLabel}
          style={{
            position: 'absolute',
            top: '12px',
            right: '12px',
            zIndex: 500,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 13px',
            borderRadius: '12px',
            border: '1px solid rgba(255,255,255,0.75)',
            background: 'rgba(255,255,255,0.92)',
            backdropFilter: 'blur(8px)',
            color: '#0E7C86',
            fontWeight: 700,
            fontSize: '12px',
            cursor: 'pointer',
            boxShadow: '0 6px 18px rgba(15, 42, 58, 0.14)',
          }}
        >
          <LocateFixed size={15} />
          <span>{geoLoading ? '...' : locateLabel}</span>
        </button>
      )}

      {/* Suzuvchi marshrut kartasi */}
      {routeInfo && selectedClinic && (
        <div
          style={{
            position: 'absolute',
            left: '12px',
            right: '12px',
            bottom: '12px',
            zIndex: 500,
            padding: '12px 14px',
            borderRadius: '14px',
            background: 'rgba(15, 42, 58, 0.92)',
            backdropFilter: 'blur(10px)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            boxShadow: '0 10px 26px rgba(15, 42, 58, 0.26)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: '#0E7C86', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Navigation size={16} color="#FFFFFF" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {selectedClinic.name}
              </div>
              <div style={{ fontSize: '12px', color: '#A5F3FC', fontWeight: 600 }}>
                {routeInfo.approximate
                  ? `${routeStraightLabel}: ~${routeInfo.distanceKm.toFixed(1).replace('.', ',')} km`
                  : `${routeByRoadLabel}: ${routeInfo.distanceKm.toFixed(1).replace('.', ',')} km · ~${routeInfo.durationMin} ${minutesLabel}`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectClinic(null)}
            aria-label="Clear route"
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              border: 'none',
              background: 'rgba(255,255,255,0.14)',
              color: '#FFFFFF',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
};
