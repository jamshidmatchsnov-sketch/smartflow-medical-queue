import React, { useEffect, useState, useMemo } from 'react';
import styles from './AppointmentsView.module.css';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import type { Appointment, AvailabilitySlot, QueueSnapshot } from '../api/types';
import {
  Button,
  Badge,
  Skeleton,
  EmptyState,
  Dialog,
  SlotChip,
  Input,
  Toast,
} from '../components/ui';
import {
  Calendar,
  Clock,
  CalendarX2,
  ArrowRightLeft,
  AlertCircle,
  MapPin,
  Stethoscope,
} from 'lucide-react';

interface AppointmentsViewProps {
  onNavigateDoctors: () => void;
  onRequireAuth: () => void;
}

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  onNavigateDoctors,
  onRequireAuth,
}) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [myQueues, setMyQueues] = useState<QueueSnapshot[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter tab: 'all' | 'scheduled' | 'history'
  const [filter, setFilter] = useState<'all' | 'scheduled' | 'history'>('all');

  // Cancel dialog state
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelLoading, setCancelLoading] = useState(false);

  // Reschedule dialog state
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [rescheduleSlots, setRescheduleSlots] = useState<AvailabilitySlot[]>([]);
  const [rescheduleSlot, setRescheduleSlot] = useState<AvailabilitySlot | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [rescheduleLoading, setRescheduleLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const fetchAppointments = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const [data, queues] = await Promise.all([
        api.getMyAppointments(),
        api.getMyQueues().catch(() => []),
      ]);
      // Sort newest first
      data.sort((a, b) => new Date(b.scheduledStart).getTime() - new Date(a.scheduledStart).getTime());
      setAppointments(data);
      setMyQueues(queues);
    } catch {
      setAppointments([]);
      setMyQueues([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAppointments();
  }, [user]);

  // Fetch availability when rescheduling date changes
  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) return;

    const loadSlots = async () => {
      try {
        setLoadingSlots(true);
        setRescheduleSlot(null);
        const slots = await api.getAvailability(rescheduleTarget.doctorId, rescheduleDate);
        setRescheduleSlots(slots);
      } catch {
        setRescheduleSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    };
    loadSlots();
  }, [rescheduleTarget, rescheduleDate]);

  // Cancel handler
  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;

    try {
      setCancelLoading(true);
      await api.cancelAppointment(cancelTarget.id, cancelReason.trim() || undefined);
      setToast({ message: t('appointments.cancelSuccess') || 'Qabul bekor qilindi', type: 'success' });
      setCancelTarget(null);
      setCancelReason('');
      fetchAppointments();
    } catch (err: any) {
      setToast({ message: err.message || t('common.error') || 'Xatolik yuz berdi', type: 'error' });
    } finally {
      setCancelLoading(false);
    }
  };

  // Reschedule handler
  const handleConfirmReschedule = async () => {
    if (!rescheduleTarget || !rescheduleSlot) return;

    try {
      setRescheduleLoading(true);
      await api.rescheduleAppointment(rescheduleTarget.id, {
        scheduledStart: rescheduleSlot.startTime,
        scheduledEnd: rescheduleSlot.endTime,
      });
      setToast({ message: t('appointments.rescheduleSuccess') || 'Qabul vaqti muvaffaqiyatli ko\'chirildi', type: 'success' });
      setRescheduleTarget(null);
      setRescheduleSlot(null);
      fetchAppointments();
    } catch (err: any) {
      setToast({ message: err.message || t('common.error') || 'Xatolik yuz berdi', type: 'error' });
    } finally {
      setRescheduleLoading(false);
    }
  };

  const getStatusBadge = (status: Appointment['status']) => {
    switch (status) {
      case 'BOOKED':
      case 'SCHEDULED':
        return <Badge variant="success">{t('appointments.statusScheduled') || 'Rejalashtirilgan'}</Badge>;
      case 'WAITING':
        return <Badge variant="info">{t('queue.status_WAITING')}</Badge>;
      case 'CALLED':
        return <Badge variant="warning">{t('queue.status_CALLED')}</Badge>;
      case 'SKIPPED':
        return <Badge variant="error">{t('queue.status_SKIPPED')}</Badge>;
      case 'IN_PROGRESS':
        return <Badge variant="info">{t('appointments.statusInProgress') || 'Qabul jarayonida'}</Badge>;
      case 'COMPLETED':
        return <Badge variant="neutral">{t('appointments.statusCompleted') || 'Yakunlandi'}</Badge>;
      case 'CANCELLED':
        return <Badge variant="error">{t('appointments.statusCancelled') || 'Bekor qilindi'}</Badge>;
      case 'RESCHEDULED':
        return <Badge variant="warning">{lang === 'uz' ? 'Ko\'chirilgan' : 'Перенесено'}</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Tashkent',
    });
  };

  // Filtered list
  const filteredAppointments = useMemo(() => {
    if (filter === 'all') return appointments;
    if (filter === 'scheduled') {
      return appointments.filter(
        (a) => a.status === 'SCHEDULED' || a.status === 'BOOKED' || a.status === 'IN_PROGRESS'
      );
    }
    return appointments.filter((a) => a.status === 'COMPLETED' || a.status === 'CANCELLED' || a.status === 'RESCHEDULED');
  }, [appointments, filter]);

  // Date options for reschedule
  const dateOptions = useMemo(() => {
    const dates: { dateStr: string; label: string }[] = [];
    const base = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      if (d.getDay() === 0) continue; // skip Sunday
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

  if (!user) {
    return (
      <div className={styles.container}>
        <div className={styles.authNoticeCard}>
          <div className={styles.authNoticeIcon}>
            <AlertCircle size={36} />
          </div>
          <h2 className={styles.authNoticeTitle}>
            {lang === 'uz' ? 'Qabullarni ko\'rish uchun tizimga kiring' : 'Войдите для просмотра записей'}
          </h2>
          <p className={styles.authNoticeDesc}>
            {lang === 'uz'
              ? 'Siz telefon raqamingiz orqali SMS kod bilan osongina tizimga kirishingiz mumkin.'
              : 'Вы можете легко войти в систему по номеру телефона с помощью SMS-кода.'}
          </p>
          <Button variant="primary" size="lg" onClick={onRequireAuth} className={styles.authBtn}>
            {t('auth.loginTitle') || 'Tizimga kirish'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Header */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('appointments.title') || 'Mening qabullarim'}</h1>
          <p className={styles.subtitle}>
            {lang === 'uz'
              ? 'Shifokor qabullariga yozilishlaringiz tarixi va kelgusi tashriflar'
              : 'История ваших записей к врачам и предстоящие визиты'}
          </p>
        </div>

        {/* Filter Tabs */}
        <div className={styles.filterPills}>
          <button
            type="button"
            className={`${styles.pillBtn} ${filter === 'all' ? styles.pillActive : ''}`}
            onClick={() => setFilter('all')}
          >
            {t('appointments.filterAll') || 'Barchasi'} ({appointments.length})
          </button>
          <button
            type="button"
            className={`${styles.pillBtn} ${filter === 'scheduled' ? styles.pillActive : ''}`}
            onClick={() => setFilter('scheduled')}
          >
            {t('appointments.filterScheduled') || 'Kelgusi'} (
            {appointments.filter((a) => a.status === 'SCHEDULED' || a.status === 'BOOKED').length})
          </button>
          <button
            type="button"
            className={`${styles.pillBtn} ${filter === 'history' ? styles.pillActive : ''}`}
            onClick={() => setFilter('history')}
          >
            {t('appointments.filterHistory') || 'Tarix'} (
            {appointments.filter((a) => a.status === 'COMPLETED' || a.status === 'CANCELLED').length})
          </button>
        </div>
      </div>

      {/* Appointments Grid */}
      <div className={styles.appointmentsGrid}>
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={styles.skeletonCard}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                <Skeleton width="40%" height="20px" />
                <Skeleton width="25%" height="24px" borderRadius="12px" />
              </div>
              <Skeleton width="60%" height="16px" style={{ marginBottom: 8 }} />
              <Skeleton width="80%" height="14px" />
            </div>
          ))
        ) : filteredAppointments.length > 0 ? (
          filteredAppointments.map((appt) => {
            const isCancellable = appt.status === 'SCHEDULED' || appt.status === 'BOOKED';
            const matchedQueue = myQueues.find(
              (q) =>
                q.myTicket &&
                (q.myTicket.appointmentId === appt.id || q.doctorId === appt.doctorId),
            );
            const docName = appt.doctor?.user?.fullName || t('doctors.title');
            const specName = appt.doctor?.specialty
              ? (lang === 'uz' ? appt.doctor.specialty.nameUz : appt.doctor.specialty.nameRu)
              : '';

            return (
              <div key={appt.id} className={styles.appointmentCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.docInfo}>
                    <div className={styles.docAvatar} style={{ overflow: 'hidden' }}>
                      {appt.doctor?.user?.avatarUrl ? (
                        <img
                          src={appt.doctor.user.avatarUrl}
                          alt={docName}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        docName
                          .split(' ')
                          .slice(0, 2)
                          .map((n) => n[0])
                          .join('')
                          .toUpperCase()
                      )}
                    </div>
                    <div>
                      <h3 className={styles.docName}>{docName}</h3>
                      <p className={styles.specialtyName}>{specName}</p>
                    </div>
                  </div>
                  <div>{getStatusBadge(appt.status)}</div>
                </div>

                <div className={styles.cardBody}>
                  {matchedQueue?.myTicket && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'rgba(14, 124, 134, 0.08)',
                        marginBottom: '10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                        fontSize: '13px',
                        fontWeight: 600,
                      }}
                    >
                      <span>
                        {t('queue.liveTitle')}: #{matchedQueue.myTicket.position}
                      </span>
                      <span>
                        {t('queue.patientsAhead')}: {matchedQueue.myTicket.patientsAhead} • ~
                        {matchedQueue.myTicket.estimatedWaitMinutes} {t('queue.minutes')}
                      </span>
                    </div>
                  )}
                  <div className={styles.metaRow}>
                    <div className={styles.metaItem}>
                      <Calendar size={16} className={styles.metaIcon} />
                      <span className={styles.metaVal}>{formatDate(appt.scheduledStart)}</span>
                    </div>
                    {appt.doctor?.roomNumber && (
                      <div className={styles.metaItem}>
                        <MapPin size={16} className={styles.metaIcon} />
                        <span className={styles.metaVal}>
                          {t('doctors.room')} {appt.doctor.roomNumber}
                        </span>
                      </div>
                    )}
                  </div>

                  {appt.service && (
                    <div className={styles.serviceRow}>
                      <Stethoscope size={15} className={styles.serviceIcon} />
                      <span className={styles.serviceName}>
                        {lang === 'uz' ? appt.service.nameUz : appt.service.nameRu}
                      </span>
                      <span className={styles.servicePrice}>
                        {Number(appt.service.price).toLocaleString()} so'm
                      </span>
                    </div>
                  )}

                  {appt.notes && (
                    <div className={styles.notesBox}>
                      <span className={styles.notesLabel}>{t('appointments.notesLabel') || 'Izoh'}:</span>
                      <p className={styles.notesText}>{appt.notes}</p>
                    </div>
                  )}

                  {appt.cancelReason && (
                    <div className={styles.cancelledBox}>
                      <span className={styles.cancelledLabel}>
                        {t('appointments.cancelReasonLabel') || 'Bekor qilish sababi'}:
                      </span>
                      <p className={styles.cancelledText}>{appt.cancelReason}</p>
                    </div>
                  )}
                </div>

                {isCancellable && (
                  <div className={styles.cardActions}>
                    <Button
                      variant="outline"
                      size="sm"
                      className={styles.actionBtn}
                      onClick={() => setRescheduleTarget(appt)}
                    >
                      <ArrowRightLeft size={15} />
                      <span>{t('appointments.rescheduleAction') || 'Ko\'chirish'}</span>
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      className={styles.actionBtn}
                      onClick={() => setCancelTarget(appt)}
                    >
                      <CalendarX2 size={15} />
                      <span>{t('appointments.cancelAction') || 'Bekor qilish'}</span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className={styles.emptyWrap}>
            <EmptyState
              icon={<CalendarX2 size={40} />}
              title={t('appointments.emptyTitle') || 'Qabullar mavjud emas'}
              description={t('appointments.emptyDesc') || 'Sizda hozircha hech qanday qabul yozuvlari yo\'q.'}
              actionLabel={t('appointments.bookNow') || 'Shifokorga yozilish'}
              onAction={onNavigateDoctors}
            />
          </div>
        )}
      </div>

      {/* Cancel Confirmation Dialog */}
      {cancelTarget && (
        <Dialog
          isOpen={!!cancelTarget}
          onClose={() => setCancelTarget(null)}
          title={t('appointments.cancelModalTitle') || 'Qabulni bekor qilish'}
        >
          <div className={styles.cancelDialogContent}>
            <p className={styles.cancelWarningText}>
              {t('appointments.cancelConfirmText', {
                doctorName: cancelTarget.doctor?.user?.fullName || '',
              }) || 'Ushbu qabulni bekor qilmoqchimisiz?'}
            </p>

            <div className={styles.dialogSection}>
              <label className={styles.dialogLabel}>
                {t('appointments.cancelReasonLabel') || 'Bekor qilish sababi (ixtiyoriy)'}
              </label>
              <Input
                placeholder={lang === 'uz' ? 'Masalan: Rejalarim o\'zgardi' : 'Например: Планы изменились'}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>

            <div className={styles.dialogActions}>
              <Button
                variant="outline"
                onClick={() => setCancelTarget(null)}
                disabled={cancelLoading}
              >
                {t('common.cancel') || 'Yo\'q, qolsin'}
              </Button>
              <Button
                variant="danger"
                loading={cancelLoading}
                onClick={handleConfirmCancel}
              >
                {t('appointments.cancelAction') || 'Ha, bekor qilinsin'}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Reschedule Dialog */}
      {rescheduleTarget && (
        <Dialog
          isOpen={!!rescheduleTarget}
          onClose={() => setRescheduleTarget(null)}
          title={t('appointments.rescheduleTitle') || 'Qabul vaqtini ko\'chirish'}
        >
          <div className={styles.rescheduleDialogContent}>
            <div className={styles.dialogSection}>
              <label className={styles.dialogLabel}>
                <Calendar size={16} />
                <span>{t('doctors.selectDate') || 'Yangi sanani tanlang'}</span>
              </label>
              <div className={styles.datesScroll}>
                {dateOptions.map(({ dateStr, label }) => (
                  <button
                    key={dateStr}
                    type="button"
                    className={`${styles.dateBtn} ${rescheduleDate === dateStr ? styles.dateBtnActive : ''}`}
                    onClick={() => setRescheduleDate(dateStr)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.dialogSection}>
              <label className={styles.dialogLabel}>
                <Clock size={16} />
                <span>{t('doctors.selectSlot') || 'Yangi bo\'sh slotni tanlang'}</span>
              </label>

              {loadingSlots ? (
                <div className={styles.slotsSkeletonGrid}>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} width="100%" height="40px" borderRadius="10px" />
                  ))}
                </div>
              ) : rescheduleSlots.length > 0 ? (
                <div className={styles.slotsGrid}>
                  {rescheduleSlots.map((slot) => (
                    <SlotChip
                      key={slot.startTime}
                      slot={slot}
                      isSelected={rescheduleSlot?.startTime === slot.startTime}
                      onSelect={() => setRescheduleSlot(slot)}
                    />
                  ))}
                </div>
              ) : (
                <div className={styles.noSlotsBox}>
                  <p>{t('doctors.noSlots') || 'Tanlangan sanada bo\'sh slotlar yo\'q'}</p>
                </div>
              )}
            </div>

            <div className={styles.dialogActions}>
              <Button
                variant="outline"
                onClick={() => setRescheduleTarget(null)}
                disabled={rescheduleLoading}
              >
                {t('common.cancel') || 'Bekor qilish'}
              </Button>
              <Button
                variant="primary"
                disabled={!rescheduleSlot || rescheduleLoading}
                loading={rescheduleLoading}
                onClick={handleConfirmReschedule}
              >
                {t('appointments.confirmReschedule') || 'Ko\'chirishni tasdiqlash'}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};
