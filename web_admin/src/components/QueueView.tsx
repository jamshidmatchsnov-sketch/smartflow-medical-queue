import React, { useEffect, useState, useCallback } from 'react';
import {
  Radio,
  Play,
  CheckCircle2,
  SkipForward,
  RotateCcw,
  Pause,
  UserPlus,
  Search,
  PhoneCall,
} from 'lucide-react';
import { adminApi } from '../api/client';
import type { Doctor, QueueSnapshot, QueueTicketView, User } from '../api/types';
import { useQueueSocket } from '../hooks/useQueueSocket';

interface QueueViewProps {
  user: User;
  doctors: Doctor[];
  t: (key: string) => string;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export const QueueView: React.FC<QueueViewProps> = ({
  user,
  doctors,
  t,
  onError,
  onSuccess,
}) => {
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [snapshot, setSnapshot] = useState<QueueSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Walk-in bemor qidirish
  const [patientSearch, setPatientSearch] = useState('');
  const [patients, setPatients] = useState<User[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [searchingPatients, setSearchingPatients] = useState(false);

  // Shifokorni avtomatik tanlash
  useEffect(() => {
    if (doctors.length === 0) return;
    if (user.role === 'DOCTOR') {
      const myDoc = doctors.find((d) => d.userId === user.id);
      if (myDoc) setSelectedDoctorId(myDoc.id);
    } else if (!selectedDoctorId) {
      setSelectedDoctorId(doctors[0].id);
    }
  }, [doctors, user, selectedDoctorId]);

  const loadSnapshot = useCallback(async () => {
    if (!selectedDoctorId) return;
    try {
      setLoading(true);
      const snap = await adminApi.getQueueForDoctor(selectedDoctorId);
      setSnapshot(snap);
    } catch (err: any) {
      onError(err.message || t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [selectedDoctorId, onError, t]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const handleSocketSnapshot = useCallback((snap: QueueSnapshot) => {
    setSnapshot(snap);
  }, []);

  const { connected } = useQueueSocket(
    snapshot?.queueId || null,
    adminApi.getToken(),
    handleSocketSnapshot,
  );

  // Bemor qidirish
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setSearchingPatients(true);
        const list = await adminApi.getPatients(patientSearch.trim() || undefined);
        setPatients(list);
      } catch {
        setPatients([]);
      } finally {
        setSearchingPatients(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [patientSearch]);

  const runAction = async (fn: () => Promise<any>, successMsg?: string) => {
    try {
      setActionLoading(true);
      const res = await fn();
      if (res?.snapshot) {
        setSnapshot(res.snapshot);
      } else if (res?.queueId) {
        setSnapshot(res);
      } else {
        await loadSnapshot();
      }
      if (successMsg) onSuccess(successMsg);
    } catch (err: any) {
      onError(err.message || t('common.error'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCallNext = () => {
    if (!snapshot) return;
    runAction(() => adminApi.callNext(snapshot.queueId), t('queue.calledSuccess'));
  };

  const handleStart = (ticketId: string) => {
    if (!snapshot) return;
    runAction(() => adminApi.startTicket(snapshot.queueId, ticketId), t('queue.startedSuccess'));
  };

  const handleComplete = (ticketId: string) => {
    if (!snapshot) return;
    runAction(() => adminApi.completeTicket(snapshot.queueId, ticketId), t('queue.completedSuccess'));
  };

  const handleSkip = (ticketId: string) => {
    if (!snapshot) return;
    const reason = window.prompt(t('queue.skipReasonPrompt')) || undefined;
    runAction(
      () => adminApi.skipTicket(snapshot.queueId, ticketId, { reason }),
      t('queue.skippedSuccess'),
    );
  };

  const handleRequeue = (ticketId: string) => {
    if (!snapshot) return;
    runAction(() => adminApi.requeueTicket(snapshot.queueId, ticketId), t('queue.requeuedSuccess'));
  };

  const handleTogglePause = () => {
    if (!snapshot) return;
    if (snapshot.status === 'ACTIVE') {
      const pausedReason = window.prompt(t('queue.pauseReasonPrompt')) || undefined;
      runAction(() =>
        adminApi.updateQueueStatus(snapshot.queueId, { status: 'PAUSED', pausedReason }),
      );
    } else {
      runAction(() => adminApi.updateQueueStatus(snapshot.queueId, { status: 'ACTIVE' }));
    }
  };

  const handleAddWalkIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !selectedPatientId) return;
    runAction(async () => {
      const res = await adminApi.checkIn(snapshot.queueId, { patientId: selectedPatientId });
      setSelectedPatientId('');
      return res;
    }, t('queue.walkInAdded'));
  };

  const currentTicket = snapshot?.currentTicket;
  const tickets: QueueTicketView[] = snapshot?.tickets || [];
  const canStartOrComplete =
    user.role === 'DOCTOR' ||
    user.role === 'HOSPITAL_ADMIN' ||
    user.role === 'SUPER_ADMIN';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header + Doctor Selector + Live indicator */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Radio size={20} color="var(--color-primary)" />
            {t('queue.title')}
          </h2>
          <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '12px', fontSize: '13px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: connected ? '#16a34a' : '#d97706',
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: connected ? '#16a34a' : '#d97706',
                }}
              />
              {connected ? t('queue.liveConnected') : t('queue.liveDisconnected')}
            </span>
            {snapshot && (
              <span className={`badge badge-${snapshot.status === 'ACTIVE' ? 'success' : 'warning'}`}>
                {t(`queue.status_${snapshot.status}`)}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {user.role !== 'DOCTOR' && (
            <select
              className="form-input"
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              style={{ minWidth: '240px' }}
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.user.fullName} ({d.roomNumber})
                </option>
              ))}
            </select>
          )}

          {snapshot && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={actionLoading}
              onClick={handleTogglePause}
            >
              {snapshot.status === 'ACTIVE' ? <Pause size={16} /> : <Play size={16} />}
              {snapshot.status === 'ACTIVE' ? t('queue.pauseQueue') : t('queue.resumeQueue')}
            </button>
          )}

          {snapshot && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={actionLoading || snapshot.status !== 'ACTIVE' || snapshot.waitingCount === 0}
              onClick={handleCallNext}
            >
              <PhoneCall size={16} />
              {t('queue.callNext')}
            </button>
          )}
        </div>
      </div>

      {/* Stats + Current Patient */}
      {snapshot && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px',
          }}
        >
          <div className="card">
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {t('queue.waitingCount')}
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '4px' }}>
              {snapshot.waitingCount}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {t('queue.completedCount')}
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '4px' }}>
              {snapshot.completedCount}
            </div>
          </div>
          <div className="card" style={{ gridColumn: 'span 2' }}>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {t('queue.currentPatient')}
            </div>
            {currentTicket ? (
              <div
                style={{
                  marginTop: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <span style={{ fontSize: '22px', fontWeight: 700, marginRight: '10px' }}>
                    #{currentTicket.position}
                  </span>
                  <span style={{ fontSize: '16px', fontWeight: 600 }}>
                    {currentTicket.patient?.fullName || '—'}
                  </span>
                  <span style={{ marginLeft: '10px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {currentTicket.patient?.phone}
                  </span>
                  <span style={{ marginLeft: '10px' }} className="badge badge-info">
                    {t(`status.${currentTicket.status}`)}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {currentTicket.status === 'CALLED' && canStartOrComplete && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={actionLoading}
                      onClick={() => handleStart(currentTicket.id)}
                    >
                      <Play size={15} />
                      {t('queue.startAppointment')}
                    </button>
                  )}
                  {(currentTicket.status === 'IN_PROGRESS' || currentTicket.status === 'CALLED') &&
                    canStartOrComplete && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ background: '#16a34a' }}
                        disabled={actionLoading}
                        onClick={() => handleComplete(currentTicket.id)}
                      >
                        <CheckCircle2 size={15} />
                        {t('queue.completeAppointment')}
                      </button>
                    )}
                  {currentTicket.status === 'CALLED' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={actionLoading}
                      onClick={() => handleSkip(currentTicket.id)}
                    >
                      <SkipForward size={15} />
                      {t('queue.skipPatient')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: '8px', color: 'var(--text-secondary)' }}>—</div>
            )}
          </div>
        </div>
      )}

      {/* Walk-in Bemor Qo'shish */}
      {snapshot && (
        <form
          onSubmit={handleAddWalkIn}
          className="card"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            <UserPlus size={18} color="var(--color-primary)" />
            {t('queue.addWalkIn')}
          </div>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }}
            />
            <input
              type="text"
              className="form-input"
              placeholder={t('queue.searchPatient')}
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
              style={{ paddingLeft: '32px', width: '100%' }}
            />
          </div>
          <select
            className="form-input"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            style={{ flex: '1 1 240px' }}
          >
            <option value="">
              {searchingPatients ? t('common.loading') : t('queue.selectPatient')}
            </option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.phone})
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={actionLoading || !selectedPatientId}
          >
            <UserPlus size={16} />
            {t('queue.addToQueue')}
          </button>
        </form>
      )}

      {/* Navbat Jadvali */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>{t('queue.today')}</h3>
        {loading && !snapshot ? (
          <p>{t('common.loading')}</p>
        ) : tickets.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>{t('queue.noQueue')}</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>{t('queue.position')}</th>
                  <th>{t('queue.patient')}</th>
                  <th>{t('queue.status')}</th>
                  <th>{t('queue.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((tk) => (
                  <tr key={tk.id}>
                    <td style={{ fontWeight: 700 }}>
                      {tk.position > 0 ? `#${tk.position}` : '—'}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{tk.patient?.fullName || '—'}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {tk.patient?.phone}
                      </div>
                    </td>
                    <td>
                      <span className="badge">{t(`status.${tk.status}`)}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {tk.status === 'CALLED' && canStartOrComplete && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={actionLoading}
                            onClick={() => handleStart(tk.id)}
                          >
                            <Play size={14} />
                            {t('queue.startAppointment')}
                          </button>
                        )}
                        {(tk.status === 'IN_PROGRESS' || tk.status === 'CALLED') &&
                          canStartOrComplete && (
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ background: '#16a34a' }}
                              disabled={actionLoading}
                              onClick={() => handleComplete(tk.id)}
                            >
                              <CheckCircle2 size={14} />
                              {t('queue.completeAppointment')}
                            </button>
                          )}
                        {tk.status === 'CALLED' && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={actionLoading}
                            onClick={() => handleSkip(tk.id)}
                          >
                            <SkipForward size={14} />
                            {t('queue.skipPatient')}
                          </button>
                        )}
                        {tk.status === 'SKIPPED' && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={actionLoading}
                            onClick={() => handleRequeue(tk.id)}
                          >
                            <RotateCcw size={14} />
                            {t('queue.requeuePatient')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

