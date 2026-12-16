import React, { useEffect, useState, useMemo } from 'react';
import styles from './DoctorsView.module.css';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import type { Doctor, Specialty, AvailabilitySlot, ServiceItem } from '../api/types';
import {
  DoctorCard,
  SlotChip,
  Button,
  Input,
  Dialog,
  Skeleton,
  EmptyState,
  Toast,
} from '../components/ui';
import { Search, Calendar as CalendarIcon, Clock, AlertTriangle, CheckCircle2, Stethoscope } from 'lucide-react';

interface DoctorsViewProps {
  initialSpecialty?: string;
  initialSearch?: string;
  initialHospitalId?: string;
  initialHospitalName?: string;
  onClearHospital?: () => void;
  onBookingSuccess: () => void;
  onRequireAuth: () => void;
}

export const DoctorsView: React.FC<DoctorsViewProps> = ({
  initialSpecialty = '',
  initialSearch = '',
  initialHospitalId = '',
  initialHospitalName = '',
  onClearHospital,
  onBookingSuccess,
  onRequireAuth,
}) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();

  // Doctors, Specialties & Services
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>(initialSpecialty);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [loading, setLoading] = useState(true);

  // Booking Modal / Sheet state
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    // Default to today in Asia/Tashkent
    const now = new Date();
    return now.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Sync props if changed
  useEffect(() => {
    setSelectedSpecialty(initialSpecialty || '');
  }, [initialSpecialty]);

  useEffect(() => {
    setSearchQuery(initialSearch || '');
  }, [initialSearch]);

  // Fetch initial specialties & services & doctors
  useEffect(() => {
    const init = async () => {
      try {
        setLoading(true);
        const [specs, servs, docsRes] = await Promise.all([
          api.getSpecialties().catch(() => []),
          api.getServices(initialHospitalId || undefined).catch(() => []),
          api.getDoctors({
            specialtyId: selectedSpecialty || undefined,
            search: searchQuery || undefined,
            hospitalId: initialHospitalId || undefined,
          }).catch(() => ({ data: [], total: 0 })),
        ]);
        setSpecialties(specs);
        setServices(servs);
        setDoctors(docsRes.data);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [initialHospitalId]);

  // Filter doctors when specialty, search, or hospital changes (debounced search)
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await api.getDoctors({
          specialtyId: selectedSpecialty || undefined,
          search: searchQuery.trim() || undefined,
          hospitalId: initialHospitalId || undefined,
        });
        setDoctors(res.data);
      } catch {
        // keep old
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [selectedSpecialty, searchQuery, initialHospitalId]);

  // Fetch availability slots when doctor and date are selected
  useEffect(() => {
    if (!selectedDoctor || !selectedDate) {
      setSlots([]);
      setSelectedSlot(null);
      return;
    }

    const fetchSlots = async () => {
      try {
        setLoadingSlots(true);
        setSelectedSlot(null);
        const data = await api.getAvailability(selectedDoctor.id, selectedDate);
        setSlots(data);
      } catch {
        setSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    };

    fetchSlots();
  }, [selectedDoctor, selectedDate]);

  // Next 10 days for date picker
  const dateOptions = useMemo(() => {
    const dates: { dateStr: string; label: string }[] = [];
    const base = new Date();
    for (let i = 0; i < 10; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const day = d.getDay();
      // Skip Sundays (hospital closed)
      if (day === 0) continue;

      const dateStr = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      dates.push({ dateStr, label });
    }
    return dates;
  }, [lang]);

  const handleOpenBooking = (doc: Doctor) => {
    setSelectedDoctor(doc);
    setSelectedSlot(null);
    setNotes('');
    // Auto select first service or match doctor specialty
    if (services.length > 0) {
      setSelectedServiceId(services[0].id);
    }
  };

  const handleConfirmBooking = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }

    if (!selectedDoctor || !selectedSlot) return;

    try {
      setBookingLoading(true);
      await api.createAppointment({
        doctorId: selectedDoctor.id,
        serviceId: selectedServiceId || undefined,
        scheduledStart: selectedSlot.startTime,
        scheduledEnd: selectedSlot.endTime,
        notes: notes.trim() || undefined,
      });

      setToast({
        message: t('doctors.bookingSuccess') || 'Qabul muvaffaqiyatli band qilindi!',
        type: 'success',
      });

      setSelectedDoctor(null);
      setSelectedSlot(null);
      setNotes('');
      onBookingSuccess();
    } catch (err: any) {
      if (err.status === 409) {
        setToast({
          message:
            lang === 'uz'
              ? 'Tanlangan vaqt oralig\'i allaqachon band. Iltimos, boshqa slotni tanlang.'
              : 'Выбранный слот уже занят. Пожалуйста, выберите другое время.',
          type: 'error',
        });
        // Refresh availability
        const refreshed = await api.getAvailability(selectedDoctor.id, selectedDate).catch(() => []);
        setSlots(refreshed);
        setSelectedSlot(null);
      } else {
        setToast({
          message: err.message || t('common.error') || 'Xatolik yuz berdi',
          type: 'error',
        });
      }
    } finally {
      setBookingLoading(false);
    }
  };

  const selectedServiceObj = services.find((s) => s.id === selectedServiceId);

  return (
    <div className={styles.container}>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Page Header */}
      <div className={styles.header}>
        <div className={styles.headerTitleWrap}>
          <h1 className={styles.title}>{t('doctors.title') || 'Shifokorlar'}</h1>
          <p className={styles.subtitle}>
            {lang === 'uz'
              ? 'Malakali shifokorlarimiz qabuliga qulay vaqtda onlayn yoziling'
              : 'Запишитесь на прием к квалифицированным врачам в удобное время'}
          </p>
        </div>

        {/* Search Bar */}
        <div className={styles.searchBar}>
          <Input
            placeholder={t('doctors.searchPlaceholder') || 'Shifokor ismi yoki mutaxassislik bo\'yicha qidirish...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            icon={<Search size={18} />}
          />
        </div>
      </div>

      {/* Selected Clinic Filter Banner */}
      {initialHospitalId && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#E6F4F5',
            border: '1px solid #0E7C86',
            borderRadius: '12px',
            padding: '10px 14px',
            marginBottom: '12px',
            fontSize: '13px',
            color: '#0F2A3A',
          }}
        >
          <span>
            <strong>{t('nearby.selectedClinic')}:</strong> {initialHospitalName || initialHospitalId}
          </span>
          {onClearHospital && (
            <button
              type="button"
              onClick={onClearHospital}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#0E7C86',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t('nearby.allClinics')} ×
            </button>
          )}
        </div>
      )}

      {/* Specialty Filter Chips */}
      <div className={styles.specialtiesScroll}>
        <button
          className={`${styles.filterChip} ${!selectedSpecialty ? styles.activeChip : ''}`}
          onClick={() => setSelectedSpecialty('')}
        >
          {t('common.all') || 'Barchasi'}
        </button>
        {specialties.map((spec) => (
          <button
            key={spec.id}
            className={`${styles.filterChip} ${selectedSpecialty === spec.id ? styles.activeChip : ''}`}
            onClick={() => setSelectedSpecialty(spec.id)}
          >
            {lang === 'uz' ? spec.nameUz : spec.nameRu}
          </button>
        ))}
      </div>

      {/* Doctors Grid */}
      <div className={styles.doctorsGrid}>
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className={styles.doctorSkeletonCard}>
              <div className={styles.skeletonHeader}>
                <Skeleton width="56px" height="56px" borderRadius="16px" />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Skeleton width="70%" height="20px" />
                  <Skeleton width="40%" height="14px" />
                </div>
              </div>
              <Skeleton width="100%" height="36px" />
              <Skeleton width="100%" height="48px" borderRadius="12px" />
            </div>
          ))
        ) : doctors.length > 0 ? (
          doctors.map((doctor) => (
            <DoctorCard
              key={doctor.id}
              doctor={doctor}
              onSelect={handleOpenBooking}
            />
          ))
        ) : (
          <div className={styles.emptyWrap}>
            <EmptyState
              icon={<AlertTriangle size={36} />}
              title={t('doctors.noDoctors') || 'Shifokorlar topilmadi'}
              description={
                lang === 'uz'
                  ? 'Qidiruv parametrlarini o\'zgartirib ko\'ring yoki filtrni tozalang.'
                  : 'Попробуйте изменить параметры поиска или сбросить фильтр.'
              }
              actionLabel={t('common.all') || 'Filtrni tozalash'}
              onAction={() => {
                setSelectedSpecialty('');
                setSearchQuery('');
              }}
            />
          </div>
        )}
      </div>

      {/* Booking Dialog / Modal */}
      {selectedDoctor && (
        <Dialog
          isOpen={!!selectedDoctor}
          onClose={() => setSelectedDoctor(null)}
          title={t('doctors.bookAppointment') || 'Qabulga yozilish'}
        >
          <div className={styles.bookingDialogContent}>
            {/* Doctor Info Banner */}
            <div className={styles.dialogDocBanner}>
              <div className={styles.dialogDocAvatar}>
                {selectedDoctor.user?.fullName
                  ? selectedDoctor.user.fullName
                      .split(' ')
                      .slice(0, 2)
                      .map((n) => n[0])
                      .join('')
                      .toUpperCase()
                  : 'DR'}
              </div>
              <div>
                <h3 className={styles.dialogDocName}>{selectedDoctor.user?.fullName}</h3>
                <p className={styles.dialogDocSpecialty}>
                  {selectedDoctor.specialty
                    ? (lang === 'uz' ? selectedDoctor.specialty.nameUz : selectedDoctor.specialty.nameRu)
                    : ''}{' '}
                  • {t('doctors.room')} {selectedDoctor.roomNumber}
                </p>
              </div>
            </div>

            {/* Service Selection */}
            {services.length > 0 && (
              <div className={styles.dialogSection}>
                <label className={styles.dialogLabel}>
                  <Stethoscope size={16} />
                  <span>{lang === 'uz' ? 'Tibbiy xizmat' : 'Медицинская услуга'}</span>
                </label>
                <div className={styles.serviceSelector}>
                  {services.map((srv) => (
                    <button
                      key={srv.id}
                      type="button"
                      className={`${styles.serviceOption} ${selectedServiceId === srv.id ? styles.serviceOptionActive : ''}`}
                      onClick={() => setSelectedServiceId(srv.id)}
                    >
                      <span className={styles.srvName}>{lang === 'uz' ? srv.nameUz : srv.nameRu}</span>
                      <span className={styles.srvPrice}>
                        {Number(srv.price).toLocaleString()} {t('home.priceUnit') || 'so\'m'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Date Selection */}
            <div className={styles.dialogSection}>
              <label className={styles.dialogLabel}>
                <CalendarIcon size={16} />
                <span>{t('doctors.selectDate') || 'Qabul sanasini tanlang'}</span>
              </label>
              <div className={styles.datesScroll}>
                {dateOptions.map(({ dateStr, label }) => (
                  <button
                    key={dateStr}
                    type="button"
                    className={`${styles.dateBtn} ${selectedDate === dateStr ? styles.dateBtnActive : ''}`}
                    onClick={() => setSelectedDate(dateStr)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Slots Selection */}
            <div className={styles.dialogSection}>
              <label className={styles.dialogLabel}>
                <Clock size={16} />
                <span>{t('doctors.selectSlot') || 'Bo\'sh vaqtni tanlang'}</span>
                {slots.length > 0 && (
                  <span className={styles.slotsCount}>({slots.length} ta bo'sh)</span>
                )}
              </label>

              {loadingSlots ? (
                <div className={styles.slotsSkeletonGrid}>
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} width="100%" height="42px" borderRadius="10px" />
                  ))}
                </div>
              ) : slots.length > 0 ? (
                <div className={styles.slotsGrid}>
                  {slots.map((slot) => (
                    <SlotChip
                      key={slot.startTime}
                      slot={slot}
                      isSelected={selectedSlot?.startTime === slot.startTime}
                      onSelect={() => setSelectedSlot(slot)}
                    />
                  ))}
                </div>
              ) : (
                <div className={styles.noSlotsBox}>
                  <p>{t('doctors.noSlots') || 'Ushbu sanada bo\'sh slotlar mavjud emas'}</p>
                </div>
              )}
            </div>

            {/* Notes Input */}
            <div className={styles.dialogSection}>
              <label className={styles.dialogLabel}>
                <span>{t('appointments.notesLabel') || 'Qo\'shimcha shikoyat yoki izoh (ixtiyoriy)'}</span>
              </label>
              <textarea
                className={styles.notesTextarea}
                rows={3}
                placeholder={lang === 'uz' ? 'Masalan: Bosh og\'rig\'i va holsizlik...' : 'Например: Головная боль и слабость...'}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
              />
            </div>

            {/* Sticky/Bottom Confirm Action */}
            <div className={styles.confirmBox}>
              {selectedSlot && (
                <div className={styles.summaryRow}>
                  <div className={styles.summaryTime}>
                    <CheckCircle2 size={16} className={styles.checkIcon} />
                    <span>Tanlangan: {selectedDate} {selectedSlot.localStartTime} - {selectedSlot.localEndTime}</span>
                  </div>
                  {selectedServiceObj && (
                    <span className={styles.summaryPrice}>
                      {Number(selectedServiceObj.price).toLocaleString()} so'm
                    </span>
                  )}
                </div>
              )}

              <Button
                variant="primary"
                fullWidth
                size="lg"
                disabled={!selectedSlot || bookingLoading}
                loading={bookingLoading}
                onClick={handleConfirmBooking}
              >
                {!user
                  ? t('auth.loginTitle') || 'Kirish va bron qilish'
                  : t('doctors.confirmBooking') || 'Qabulni tasdiqlash'}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};
