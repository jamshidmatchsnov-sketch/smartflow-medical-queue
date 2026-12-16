import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Radio,
  ShieldCheck,
  Stethoscope,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AvailabilitySlot,
  Doctor,
  NearbyHospitalItem,
  QueueSnapshot,
  ServiceItem,
} from '../api/types';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { Button, Badge, Skeleton } from './ui';

interface ClinicBookingModalProps {
  clinic: NearbyHospitalItem;
  initialSpecialtyId?: string;
  onClose: () => void;
  onBookingSuccess: () => void;
  onQueueJoined: () => void;
  onRequireAuth: () => void;
}

function getTodayTashkent(): string {
  const now = new Date();
  const tashkent = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  return tashkent.toISOString().slice(0, 10);
}

export const ClinicBookingModal: React.FC<ClinicBookingModalProps> = ({
  clinic,
  initialSpecialtyId,
  onClose,
  onBookingSuccess,
  onQueueJoined,
  onRequireAuth,
}) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [bookingTab, setBookingTab] = useState<'scheduled' | 'liveQueue'>('scheduled');

  // Scheduled booking state
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayTashkent);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [notes, setNotes] = useState('');

  // Live queue state
  const [queueSnap, setQueueSnap] = useState<QueueSnapshot | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingDoctors(true);
    setErrorMsg('');

    Promise.all([
      api
        .getDoctors({ hospitalId: clinic.id, specialtyId: initialSpecialtyId || undefined })
        .then(async (res) => {
          if (res.data.length > 0 || !initialSpecialtyId) return res.data;
          const allRes = await api.getDoctors({ hospitalId: clinic.id });
          return allRes.data;
        })
        .catch(() => [] as Doctor[]),
      api.getServices(clinic.id).catch(() => [] as ServiceItem[]),
    ])
      .then(([docList, svcList]) => {
        if (!active) return;
        setDoctors(docList);
        setServices(svcList);
        if (docList.length > 0) {
          setSelectedDoctorId(docList[0].id);
        }
      })
      .finally(() => {
        if (active) setLoadingDoctors(false);
      });

    return () => {
      active = false;
    };
  }, [clinic.id, initialSpecialtyId]);

  useEffect(() => {
    if (!selectedDoctorId || bookingTab !== 'scheduled') return;
    let active = true;
    setLoadingSlots(true);
    setSelectedSlot(null);
    api
      .getAvailability(selectedDoctorId, selectedDate)
      .then((list) => {
        if (active) setSlots(list);
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDoctorId, selectedDate, bookingTab]);

  useEffect(() => {
    if (!selectedDoctorId || bookingTab !== 'liveQueue' || !user) return;
    let active = true;
    setLoadingQueue(true);
    api
      .getQueueForDoctor(selectedDoctorId)
      .then((snap) => {
        if (active) setQueueSnap(snap);
      })
      .catch(() => {
        if (active) setQueueSnap(null);
      })
      .finally(() => {
        if (active) setLoadingQueue(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDoctorId, bookingTab, user]);

  const selectedDoctor = doctors.find((d) => d.id === selectedDoctorId) || null;

  const handleBookScheduled = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!selectedDoctorId || !selectedSlot) return;

    setSubmitting(true);
    setErrorMsg('');
    try {
      await api.createAppointment({
        doctorId: selectedDoctorId,
        serviceId: selectedServiceId || undefined,
        scheduledStart: selectedSlot.startTime,
        scheduledEnd: selectedSlot.endTime,
        notes: notes.trim() || undefined,
      });
      setSuccessMsg(t('doctors.bookingSuccess'));
      setTimeout(() => {
        onBookingSuccess();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinLiveQueue = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!selectedDoctorId) return;

    setSubmitting(true);
    setErrorMsg('');
    try {
      const snap = queueSnap || (await api.getQueueForDoctor(selectedDoctorId));
      const res = await api.checkInToQueue(snap.queueId, {});
      setSuccessMsg(`${t('nearby.queueTicketIssued')} #${res.ticket.position}`);
      setTimeout(() => {
        onQueueJoined();
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1200,
        padding: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#FFFFFF',
          borderRadius: '20px',
          width: '100%',
          maxWidth: '580px',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 24px 60px rgba(15, 42, 58, 0.28)',
          border: '1px solid #E3EAEE',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 20px',
            background: 'linear-gradient(135deg, #0E7C86 0%, #1E3A5F 100%)',
            color: '#FFFFFF',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', opacity: 0.9, marginBottom: '4px' }}>
              <ShieldCheck size={14} />
              <span>{t('nearby.verifiedClinic')}</span>
            </div>
            <h3 style={{ margin: 0, fontSize: '19px', fontWeight: 800 }}>{clinic.name}</h3>
            {clinic.address && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', opacity: 0.88, marginTop: '4px' }}>
                <MapPin size={13} />
                <span>{clinic.address}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '10px',
              border: 'none',
              background: 'rgba(255,255,255,0.16)',
              color: '#FFFFFF',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '20px' }}>
          {errorMsg && (
            <div style={{ padding: '10px 14px', borderRadius: '12px', background: '#FDECEC', color: '#DC2626', fontSize: '13px', marginBottom: '14px', fontWeight: 500 }}>
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div style={{ padding: '12px 14px', borderRadius: '12px', background: '#E8F7EE', color: '#15803D', fontSize: '14px', marginBottom: '14px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={18} />
              <span>{successMsg}</span>
            </div>
          )}

          {!user && (
            <div style={{ padding: '14px', borderRadius: '14px', background: '#FFFBEB', border: '1px solid #FDE68A', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', color: '#92400E', fontWeight: 600 }}>
                {t('nearby.loginToBookPrompt')}
              </span>
              <Button type="button" size="sm" variant="primary" onClick={onRequireAuth}>
                {t('auth.loginTitle')}
              </Button>
            </div>
          )}

          {/* Shifokor tanlash */}
          <div style={{ marginBottom: '16px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#1E3A5F', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Stethoscope size={15} color="#0E7C86" />
              <span>{t('nearby.selectClinicDoctor')}</span>
            </div>

            {loadingDoctors ? (
              <Skeleton height="72px" />
            ) : doctors.length === 0 ? (
              <div style={{ padding: '16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E3EAEE', fontSize: '13px', color: '#5B7080', textAlign: 'center' }}>
                {t('nearby.noDoctorsInClinic')}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '8px', maxHeight: '175px', overflowY: 'auto' }}>
                {doctors.map((doc) => {
                  const isSelected = doc.id === selectedDoctorId;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDoctorId(doc.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        border: isSelected ? '2px solid #0E7C86' : '1px solid #E3EAEE',
                        background: isSelected ? '#F0FAFA' : '#FFFFFF',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '44px',
                            height: '44px',
                            borderRadius: '50%',
                            background: '#E6F4F5',
                            color: '#0E7C86',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            overflow: 'hidden',
                            border: isSelected ? '2px solid #0E7C86' : '1px solid #D3E6E8',
                          }}
                        >
                          {doc.user?.avatarUrl ? (
                            <img
                              src={doc.user.avatarUrl}
                              alt={doc.user.fullName}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <UserIcon size={20} />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F2A3A' }}>
                            {doc.user?.fullName}
                          </div>
                          <div style={{ fontSize: '12px', color: '#5B7080' }}>
                            {lang === 'uz' ? doc.specialty?.nameUz : doc.specialty?.nameRu}
                            {doc.roomNumber ? ` · ${doc.roomNumber}${t('doctors.room')}` : ''}
                            {doc.experienceYears ? ` · ${doc.experienceYears} ${t('doctors.experience')}` : ''}
                          </div>
                        </div>
                      </div>
                      {isSelected && <CheckCircle2 size={18} color="#0E7C86" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedDoctor && (
            <>
              {/* Rejim tanlash: Vaqtga yozilish / Bugungi jonli navbat */}
              <div style={{ display: 'flex', gap: '6px', background: '#F1F5F9', padding: '4px', borderRadius: '12px', marginBottom: '16px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setBookingTab('scheduled');
                    setErrorMsg('');
                  }}
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: '9px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    background: bookingTab === 'scheduled' ? '#FFFFFF' : 'transparent',
                    color: bookingTab === 'scheduled' ? '#0E7C86' : '#5B7080',
                    boxShadow: bookingTab === 'scheduled' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <Calendar size={15} />
                  {t('nearby.tabScheduled')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBookingTab('liveQueue');
                    setErrorMsg('');
                  }}
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: '9px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    background: bookingTab === 'liveQueue' ? '#FFFFFF' : 'transparent',
                    color: bookingTab === 'liveQueue' ? '#0E7C86' : '#5B7080',
                    boxShadow: bookingTab === 'liveQueue' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <Radio size={15} />
                  {t('nearby.tabLiveQueue')}
                </button>
              </div>

              {bookingTab === 'scheduled' ? (
                <div style={{ display: 'grid', gap: '14px' }}>
                  {services.length > 0 && (
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                        {t('nearby.selectServiceOptional')}
                      </label>
                      <select
                        value={selectedServiceId}
                        onChange={(e) => setSelectedServiceId(e.target.value)}
                        style={{ width: '100%', padding: '10px 12px', borderRadius: '12px', border: '1px solid #CBD5E1', fontSize: '13px', background: '#FFFFFF' }}
                      >
                        <option value="">{t('nearby.noServiceSelected')}</option>
                        {services.map((s) => (
                          <option key={s.id} value={s.id}>
                            {lang === 'uz' ? s.nameUz : s.nameRu}
                            {s.price ? ` (${Number(s.price).toLocaleString('uz-UZ')} ${t('home.priceUnit')})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                      {t('doctors.selectDate')}
                    </label>
                    <input
                      type="date"
                      value={selectedDate}
                      min={getTodayTashkent()}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '12px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                      {t('doctors.selectSlot')}
                    </label>
                    {loadingSlots ? (
                      <Skeleton height="54px" />
                    ) : slots.length === 0 ? (
                      <div style={{ padding: '14px', borderRadius: '12px', background: '#F8FAFC', color: '#64748B', fontSize: '13px', textAlign: 'center' }}>
                        {t('doctors.noSlots')}
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(78px, 1fr))', gap: '8px', maxHeight: '140px', overflowY: 'auto' }}>
                        {slots.map((slot) => {
                          const active = selectedSlot?.startTime === slot.startTime;
                          return (
                            <button
                              key={slot.startTime}
                              type="button"
                              onClick={() => setSelectedSlot(slot)}
                              style={{
                                padding: '8px 6px',
                                borderRadius: '10px',
                                border: active ? '2px solid #0E7C86' : '1px solid #E3EAEE',
                                background: active ? '#E6F4F5' : '#FFFFFF',
                                color: active ? '#0E7C86' : '#0F2A3A',
                                fontWeight: 700,
                                fontSize: '13px',
                                cursor: 'pointer',
                              }}
                            >
                              {slot.localStartTime}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                      {t('doctors.notesLabel')}
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t('doctors.notesPlaceholder')}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '12px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    />
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    loading={submitting}
                    disabled={!selectedSlot || submitting}
                    onClick={handleBookScheduled}
                    style={{ width: '100%' }}
                  >
                    {t('doctors.confirmBooking')}
                  </Button>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '14px' }}>
                  <div style={{ padding: '16px', borderRadius: '14px', background: '#F0FAFA', border: '1px solid #BAE6FD' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontWeight: 700, fontSize: '14px', color: '#0F2A3A' }}>
                        {t('queue.liveTitle')} ({getTodayTashkent()})
                      </span>
                      <Badge variant="success">{t('queue.liveBadge')}</Badge>
                    </div>
                    {loadingQueue ? (
                      <Skeleton height="32px" />
                    ) : queueSnap ? (
                      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '13px', color: '#334155' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <Clock size={14} color="#0E7C86" />
                          {t('queue.patientsAhead')}: <strong>{queueSnap.waitingCount}</strong>
                        </span>
                        <span>
                          {t('queue.estimatedWait')}:{' '}
                          <strong>
                            ~{queueSnap.waitingCount * (queueSnap.slotDurationMinutes || 20)} {t('queue.minutes')}
                          </strong>
                        </span>
                      </div>
                    ) : (
                      <p style={{ margin: 0, fontSize: '13px', color: '#5B7080' }}>
                        {t('nearby.liveQueueReadyHint')}
                      </p>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    loading={submitting}
                    disabled={submitting}
                    icon={<Radio size={16} />}
                    onClick={handleJoinLiveQueue}
                    style={{ width: '100%' }}
                  >
                    {t('queue.joinTodayQueue')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
