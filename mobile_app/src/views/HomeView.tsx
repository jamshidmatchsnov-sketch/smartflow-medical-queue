import React, { useEffect, useState, useCallback } from 'react';
import styles from './HomeView.module.css';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import type { Appointment, Specialty, QueueSnapshot } from '../api/types';
import { Button, Badge } from '../components/ui';
import { NearbyClinicsFinder } from '../components/NearbyClinicsFinder';
import { useQueueSocket } from '../hooks/useQueueSocket';
import { Calendar, ChevronRight, Radio } from 'lucide-react';

interface HomeViewProps {
  onNavigateAppointments: () => void;
  onBookingSuccess: () => void;
  onRequireAuth: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigateAppointments,
  onBookingSuccess,
  onRequireAuth,
}) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();

  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [upcoming, setUpcoming] = useState<Appointment | null>(null);
  const [activeQueue, setActiveQueue] = useState<QueueSnapshot | null>(null);
  const [checkInLoading, setCheckInLoading] = useState(false);

  const handleQueueSnapshot = useCallback((snap: QueueSnapshot) => {
    setActiveQueue((prev) => (!prev || prev.queueId === snap.queueId ? snap : prev));
  }, []);

  const { connected: wsConnected } = useQueueSocket(
    activeQueue?.queueId || null,
    Boolean(user && activeQueue),
    handleQueueSnapshot,
  );

  const [queueRefreshKey, setQueueRefreshKey] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      const specData = await api.getSpecialties().catch(() => []);
      setSpecialties(specData);

      if (user) {
        const [appts, queues] = await Promise.all([
          api.getMyAppointments().catch(() => []),
          api.getMyQueues().catch(() => []),
        ]);
        const next = appts
          .filter((a) => (a.status === 'SCHEDULED' || a.status === 'BOOKED') && new Date(a.scheduledStart) > new Date())
          .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime())[0];
        setUpcoming(next || null);
        setActiveQueue(queues[0] || null);
      } else {
        setActiveQueue(null);
      }
    };

    fetchData();
  }, [user, queueRefreshKey]);

  const handleConfirmArrival = async () => {
    if (!activeQueue?.myTicket) return;
    try {
      setCheckInLoading(true);
      const res = await api.checkInToQueue(activeQueue.queueId, {
        ticketId: activeQueue.myTicket.id,
      });
      if (res.snapshot) {
        setActiveQueue(res.snapshot);
      }
    } catch {
      // ignore
    } finally {
      setCheckInLoading(false);
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Tashkent',
    });
  };

  return (
    <div className={styles.homeContainer}>
      <div className={styles.bodyWrap}>
        {/* Xizmat (yo'nalish) tanlash, joylashuv, klinikalar ro'yxati va xarita + yo'l + navbat olish */}
        <NearbyClinicsFinder
          specialties={specialties}
          onBookingSuccess={onBookingSuccess}
          onQueueJoined={() => setQueueRefreshKey((k) => k + 1)}
          onRequireAuth={onRequireAuth}
        />

        {/* Yaqin qabul */}
        {upcoming && (
          <section className={styles.upcomingSection}>
            <div className={styles.upcomingCard}>
              <div className={styles.upcomingLeft}>
                <div className={styles.upcomingIcon}>
                  <Calendar size={22} />
                </div>
                <div>
                  <div className={styles.upcomingBadgeRow}>
                    <Badge variant="success">{t('home.upcomingBadge') || 'Yaqin qabul'}</Badge>
                    <span className={styles.upcomingDate}>{formatDate(upcoming.scheduledStart)}</span>
                  </div>
                  <h3 className={styles.upcomingDoctor}>
                    {upcoming.doctor?.user?.fullName || t('appointments.title')}
                  </h3>
                </div>
              </div>
              <Button variant="outline" size="sm" className={styles.viewApptBtn} onClick={onNavigateAppointments}>
                <span>{lang === 'uz' ? "Ko'rish" : 'Открыть'}</span>
                <ChevronRight size={16} />
              </Button>
            </div>
          </section>
        )}

        {/* Jonli navbat */}
        {activeQueue && activeQueue.myTicket && (
          <section className={styles.queueSection}>
            <div className={styles.queueCard}>
              <div className={styles.queueIconWrapper}>
                <Radio size={24} className={styles.queueLiveIcon} />
              </div>
              <div className={styles.queueContent} style={{ width: '100%' }}>
                <div className={styles.queueHeaderRow}>
                  <h3 className={styles.queueTitle}>
                    {t('queue.liveTitle')} — #{activeQueue.myTicket.position}
                  </h3>
                  <Badge variant={activeQueue.myTicket.status === 'CALLED' ? 'warning' : 'success'}>
                    {t(`queue.status_${activeQueue.myTicket.status}`)}
                  </Badge>
                </div>
                <p className={styles.queueDesc} style={{ marginBottom: '10px' }}>
                  {wsConnected ? t('queue.liveBadge') : ''}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', fontSize: '13px', fontWeight: 600 }}>
                  <span>
                    {t('queue.patientsAhead')}: {activeQueue.myTicket.patientsAhead}
                  </span>
                  <span>
                    {t('queue.estimatedWait')}: ~{activeQueue.myTicket.estimatedWaitMinutes} {t('queue.minutes')}
                  </span>
                  {activeQueue.myTicket.status === 'CALLED' && (
                    <Button size="sm" disabled={checkInLoading} onClick={handleConfirmArrival}>
                      {t('queue.checkInConfirm')}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
