import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Clock,
  Stethoscope,
  Heart,
  Brain,
  Baby,
  Eye,
  Crosshair,
  CalendarPlus,
  Search,
  LocateFixed,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../api/client';
import type { Specialty, NearbyHospitalItem, LocationOption } from '../api/types';
import { Button, Badge, Card, Skeleton } from './ui';
import { ClinicsMap } from './ClinicsMap';
import { ClinicBookingModal } from './ClinicBookingModal';

interface NearbyClinicsFinderProps {
  specialties: Specialty[];
  onBookingSuccess: () => void;
  onQueueJoined: () => void;
  onRequireAuth: () => void;
}

const DEFAULT_COORDS = { lat: 41.5534, lng: 60.6317 }; // Urganch markazi

export const NearbyClinicsFinder: React.FC<NearbyClinicsFinderProps> = ({
  specialties,
  onBookingSuccess,
  onQueueJoined,
  onRequireAuth,
}) => {
  const { t, lang } = useLanguage();

  const [selectedSpecialtyId, setSelectedSpecialtyId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(DEFAULT_COORDS);
  const [locationLabel, setLocationLabel] = useState<string>('');
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [pickOnMap, setPickOnMap] = useState(false);

  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number>(200);

  const [clinics, setClinics] = useState<NearbyHospitalItem[]>([]);
  const [loadingClinics, setLoadingClinics] = useState(false);
  const [selectedClinicId, setSelectedClinicId] = useState<string | null>(null);
  const [routeInfo, setRouteInfo] = useState<{
    distanceKm: number;
    durationMin: number;
    approximate: boolean;
  } | null>(null);
  const [bookingClinic, setBookingClinic] = useState<NearbyHospitalItem | null>(null);

  useEffect(() => {
    api.getHospitalLocations().then(setLocations).catch(() => []);
  }, []);

  const fetchNearby = useCallback(
    async (
      coords: { lat: number; lng: number },
      specId: string,
      onlyOpen: boolean,
      rad: number,
    ) => {
      setLoadingClinics(true);
      try {
        const res = await api.getNearbyHospitals({
          lat: coords.lat,
          lng: coords.lng,
          specialtyId: specId || undefined,
          openNow: onlyOpen,
          radiusKm: rad,
          limit: 50,
        });
        setClinics(res.data);
      } catch {
        setClinics([]);
      } finally {
        setLoadingClinics(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (userLocation) {
      fetchNearby(userLocation, selectedSpecialtyId, openNowOnly, radiusKm);
    }
  }, [userLocation, selectedSpecialtyId, openNowOnly, radiusKm, fetchNearby]);

  const filteredClinics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clinics;
    return clinics.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        (c.region || '').toLowerCase().includes(q) ||
        (c.district || '').toLowerCase().includes(q),
    );
  }, [clinics, searchQuery]);

  const handleRequestBrowserGeo = () => {
    setGeoError(null);
    if (!('geolocation' in navigator)) {
      setGeoError(t('nearby.geoUnsupported'));
      setShowLocationModal(true);
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLoading(false);
        setShowLocationModal(false);
        setPickOnMap(false);
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocationLabel(t('nearby.myLocation'));
      },
      () => {
        setGeoLoading(false);
        setGeoError(t('nearby.geoDeniedFallback'));
        setShowLocationModal(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleSelectRegion = (loc: LocationOption) => {
    setUserLocation({ lat: loc.lat, lng: loc.lng });
    setLocationLabel(`${loc.region}, ${loc.district}`);
    setShowLocationModal(false);
    setPickOnMap(false);
    setGeoError(null);
  };

  const handlePickFromMap = (lat: number, lng: number) => {
    setUserLocation({ lat, lng });
    setLocationLabel(`${t('nearby.customMapPoint')} (${lat.toFixed(3)}, ${lng.toFixed(3)})`);
    setPickOnMap(false);
    setShowLocationModal(false);
  };

  const handleSpecialtyClick = (specId: string) => {
    setSelectedSpecialtyId((prev) => (prev === specId ? '' : specId));
  };

  const getSpecialtyIcon = (nameUz: string) => {
    const lower = nameUz.toLowerCase();
    if (lower.includes('kardio')) return <Heart size={18} color="#E11D48" />;
    if (lower.includes('nevro')) return <Brain size={18} color="#7C3AED" />;
    if (lower.includes('pediatr')) return <Baby size={18} color="#EA580C" />;
    if (lower.includes('oftalmo') || lower.includes("ko'z")) return <Eye size={18} color="#2563EB" />;
    return <Stethoscope size={18} color="#0E7C86" />;
  };

  const getStatusBadgeStyle = (statusType: NearbyHospitalItem['statusType']) => {
    if (statusType === 'OPEN' || statusType === 'OPEN_24_7') {
      return { background: '#E8F7EE', color: '#15803D', border: '1px solid #BBF7D0' };
    }
    if (statusType === 'CLOSING_SOON') {
      return { background: '#FFF4E0', color: '#B45309', border: '1px solid #FDE68A' };
    }
    return { background: '#F1F5F9', color: '#475569', border: '1px solid #E2E8F0' };
  };

  const formatDistance = (km: number) => `~${km.toFixed(1).replace('.', ',')} km`;

  return (
    <section style={{ marginBottom: '28px' }}>
      {/* ─── 1. ZAMONAVIY GEOLOKATSIYA VA QIDIRUV BANNERI ─── */}
      <div
        style={{
          borderRadius: '22px',
          padding: '22px 24px',
          background: 'linear-gradient(135deg, #0E7C86 0%, #145369 52%, #1E3A5F 100%)',
          color: '#FFFFFF',
          marginBottom: '18px',
          boxShadow: '0 14px 36px rgba(14, 124, 134, 0.22)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '999px', background: 'rgba(255,255,255,0.16)', fontSize: '12px', fontWeight: 600, marginBottom: '8px' }}>
              <MapPin size={13} />
              <span>{locationLabel || t('nearby.defaultRegionHint')}</span>
            </div>
            <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 800, letterSpacing: '-0.02em' }}>
              {t('nearby.title')}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', opacity: 0.88 }}>
              {t('nearby.subtitle')}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleRequestBrowserGeo}
              disabled={geoLoading}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '10px 16px',
                borderRadius: '12px',
                border: 'none',
                background: '#FFFFFF',
                color: '#0E7C86',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0,0,0,0.14)',
              }}
            >
              <LocateFixed size={16} />
              <span>{geoLoading ? t('common.loading') : t('nearby.allowLocation')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLocationModal((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 14px',
                borderRadius: '12px',
                border: '1px solid rgba(255,255,255,0.35)',
                background: 'rgba(255,255,255,0.12)',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <MapPin size={15} />
              <span>{t('nearby.chooseLocation')}</span>
            </button>
          </div>
        </div>

        {/* Klinika nomi bo'yicha jonli qidiruv */}
        <div style={{ position: 'relative', maxWidth: '520px' }}>
          <Search
            size={17}
            style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('nearby.searchClinicPlaceholder')}
            style={{
              width: '100%',
              padding: '11px 38px 11px 42px',
              borderRadius: '14px',
              border: 'none',
              background: 'rgba(255,255,255,0.96)',
              color: '#0F2A3A',
              fontSize: '14px',
              fontWeight: 500,
              outline: 'none',
              boxShadow: '0 4px 16px rgba(0,0,0,0.10)',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: '#64748B',
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* ─── 2. GEOLOKATSIYA ZAXIRA VA VILOYAT TANLASH OYNASI ─── */}
      {showLocationModal && (
        <Card style={{ marginBottom: '16px', border: '1.5px solid #0E7C86', background: '#F8FDFD' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Navigation size={18} color="#0E7C86" />
              <strong style={{ color: '#1E3A5F', fontSize: '15px' }}>{t('nearby.locationPromptTitle')}</strong>
            </div>
            <button
              type="button"
              onClick={() => setShowLocationModal(false)}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#5B7080' }}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          <p style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5, margin: '0 0 12px' }}>
            {t('nearby.locationPrivacyNote')}
          </p>

          {geoError && (
            <div style={{ background: '#FFF4E0', color: '#92400E', padding: '10px 12px', borderRadius: '10px', fontSize: '13px', marginBottom: '12px' }}>
              {geoError}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={geoLoading}
              icon={<LocateFixed size={15} />}
              onClick={handleRequestBrowserGeo}
            >
              {t('nearby.allowLocation')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={<Crosshair size={15} />}
              onClick={() => {
                setPickOnMap(true);
                setShowLocationModal(false);
              }}
            >
              {t('nearby.pickOnMap')}
            </Button>
          </div>

          {locations.length > 0 && (
            <div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#5B7080', marginBottom: '8px' }}>
                {t('nearby.selectRegionFallback')}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {locations.map((loc) => (
                  <button
                    key={`${loc.region}-${loc.district}`}
                    type="button"
                    onClick={() => handleSelectRegion(loc)}
                    style={{
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      borderRadius: '999px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#0F2A3A',
                      cursor: 'pointer',
                    }}
                  >
                    {loc.region}, {loc.district} ({loc.clinicsCount})
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ─── 3. YO'NALISHLAR (XIZMAT TURLARI) ─── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
          gap: '10px',
          marginBottom: '16px',
        }}
      >
        {specialties.map((spec) => {
          const active = selectedSpecialtyId === spec.id;
          return (
            <button
              key={spec.id}
              type="button"
              onClick={() => handleSpecialtyClick(spec.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '11px 12px',
                borderRadius: '14px',
                border: active ? '2px solid #0E7C86' : '1px solid #E3EAEE',
                background: active ? '#E6F4F5' : '#FFFFFF',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease',
                boxShadow: active ? '0 4px 12px rgba(14,124,134,0.14)' : '0 1px 3px rgba(15,42,58,0.04)',
              }}
            >
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: active ? '#FFFFFF' : '#F4F8F9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {getSpecialtyIcon(spec.nameUz)}
              </div>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F2A3A' }}>
                {lang === 'uz' ? spec.nameUz : spec.nameRu}
              </span>
            </button>
          );
        })}
      </div>

      {/* Xaritada nuqta tanlash eslatmasi */}
      {pickOnMap && (
        <div
          style={{
            background: '#E8F0FE',
            color: '#1E3A8A',
            padding: '10px 14px',
            borderRadius: '12px',
            marginBottom: '12px',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{t('nearby.clickMapInstruction')}</span>
          <button
            type="button"
            onClick={() => setPickOnMap(false)}
            style={{ border: 'none', background: 'transparent', color: '#1E3A8A', fontWeight: 700, cursor: 'pointer' }}
          >
            {t('common.cancel')}
          </button>
        </div>
      )}

      {/* ─── 4. FILTR PANELI ─── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setOpenNowOnly((v) => !v)}
            style={{
              border: openNowOnly ? '1.5px solid #16A34A' : '1px solid #D5E4E8',
              background: openNowOnly ? '#E8F7EE' : '#FFFFFF',
              color: openNowOnly ? '#16A34A' : '#0F2A3A',
              borderRadius: '999px',
              padding: '7px 14px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('nearby.openNowFilter')}
          </button>

          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            style={{
              border: '1px solid #D5E4E8',
              borderRadius: '999px',
              padding: '7px 14px',
              fontSize: '13px',
              fontWeight: 600,
              background: '#FFFFFF',
              color: '#0F2A3A',
            }}
          >
            <option value={15}>15 km</option>
            <option value={50}>50 km</option>
            <option value={200}>200 km</option>
            <option value={1500}>{t('nearby.allCountry')}</option>
          </select>

          {selectedSpecialtyId && (
            <button
              type="button"
              onClick={() => setSelectedSpecialtyId('')}
              style={{
                border: '1px solid #0E7C86',
                background: '#E6F4F5',
                color: '#0E7C86',
                borderRadius: '999px',
                padding: '7px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t('nearby.clearSpecialty')} ×
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPickOnMap((v) => !v)}
          style={{
            border: pickOnMap ? '1.5px solid #0E7C86' : '1px solid #D5E4E8',
            background: pickOnMap ? '#E6F4F5' : '#FFFFFF',
            borderRadius: '999px',
            padding: '7px 14px',
            fontSize: '12px',
            color: '#0E7C86',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
          }}
        >
          <Crosshair size={14} />
          {t('nearby.pickOnMap')}
        </button>
      </div>

      {/* ─── 5. XARITA VA KLINIKALAR RO'YXATI ─── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '18px',
          alignItems: 'start',
        }}
      >
        <div>
          <ClinicsMap
            userLocation={userLocation}
            clinics={filteredClinics}
            selectedClinicId={selectedClinicId}
            onSelectClinic={setSelectedClinicId}
            pickMode={pickOnMap}
            onPickLocation={handlePickFromMap}
            onRequestGps={handleRequestBrowserGeo}
            geoLoading={geoLoading}
            height={440}
            lang={lang}
            routeInfo={routeInfo}
            onRouteInfo={setRouteInfo}
            routeByRoadLabel={t('nearby.routeByRoad')}
            routeStraightLabel={t('nearby.routeStraight')}
            minutesLabel={t('queue.minutes')}
            locateLabel={t('nearby.myLocation')}
          />
        </div>

        {/* Klinikalar ro'yxati */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '440px', overflowY: 'auto', paddingRight: '2px' }}>
          {loadingClinics ? (
            <>
              <Skeleton height="135px" />
              <Skeleton height="135px" />
            </>
          ) : filteredClinics.length === 0 ? (
            <Card>
              <p style={{ margin: 0, textAlign: 'center', color: '#5B7080', fontSize: '14px' }}>
                {t('nearby.noClinicsFound')}
              </p>
            </Card>
          ) : (
            filteredClinics.map((clinic) => {
              const isSelected = clinic.id === selectedClinicId;
              const statusStyle = getStatusBadgeStyle(clinic.statusType);
              const statusText = lang === 'uz' ? clinic.statusLabelUz : clinic.statusLabelRu;

              return (
                <Card
                  key={clinic.id}
                  onClick={() => setSelectedClinicId(clinic.id)}
                  style={{
                    cursor: 'pointer',
                    border: isSelected ? '2px solid #0E7C86' : '1px solid #E3EAEE',
                    background: isSelected ? '#F4FBFB' : '#FFFFFF',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '6px' }}>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: '#1E3A5F' }}>
                        {clinic.name}
                      </div>
                      {clinic.isVerified && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#0E7C86', fontWeight: 600 }}>
                          <ShieldCheck size={13} />
                          {t('nearby.verifiedClinic')}
                        </span>
                      )}
                    </div>
                    <Badge variant="info">{formatDistance(clinic.distanceKm)}</Badge>
                  </div>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, marginBottom: '8px', ...statusStyle }}>
                    <Clock size={13} />
                    <span>{statusText}</span>
                  </div>

                  <div style={{ fontSize: '13px', color: '#334155', display: 'flex', alignItems: 'flex-start', gap: '6px', marginBottom: '6px' }}>
                    <MapPin size={14} style={{ marginTop: '2px', flexShrink: 0, color: '#5B7080' }} />
                    <span>{clinic.address}</span>
                  </div>

                  {clinic.phone && (
                    <div style={{ fontSize: '13px', marginBottom: '10px' }}>
                      <a
                        href={`tel:${clinic.phone.replace(/\s+/g, '')}`}
                        onClick={(e) => e.stopPropagation()}
                        style={{ color: '#0E7C86', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <Phone size={14} />
                        {clinic.phone}
                      </a>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid #F1F5F9' }}>
                    <div style={{ fontSize: '12px', color: '#5B7080' }}>
                      {clinic.servicesCount} {t('nearby.servicesCountLabel')}
                      {clinic.minPrice !== null && (
                        <>
                          {' · '}
                          {clinic.minPrice.toLocaleString('uz-UZ')}
                          {clinic.maxPrice && clinic.maxPrice !== clinic.minPrice
                            ? `–${clinic.maxPrice.toLocaleString('uz-UZ')}`
                            : ''}{' '}
                          {t('home.priceUnit')}
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        icon={<Navigation size={14} />}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClinicId(clinic.id);
                        }}
                      >
                        {t('nearby.showRoute')}
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        icon={<CalendarPlus size={14} />}
                        onClick={(e) => {
                          e.stopPropagation();
                          setBookingClinic(clinic);
                        }}
                      >
                        {t('nearby.takeQueueOrBook')}
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Klinika ichidan qabulga yozilish / jonli navbat olish modali */}
      {bookingClinic && (
        <ClinicBookingModal
          clinic={bookingClinic}
          initialSpecialtyId={selectedSpecialtyId || undefined}
          onClose={() => setBookingClinic(null)}
          onBookingSuccess={() => {
            setBookingClinic(null);
            onBookingSuccess();
          }}
          onQueueJoined={() => {
            setBookingClinic(null);
            onQueueJoined();
          }}
          onRequireAuth={() => {
            setBookingClinic(null);
            onRequireAuth();
          }}
        />
      )}
    </section>
  );
};
