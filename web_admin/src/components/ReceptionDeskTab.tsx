import React, { useEffect, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Gift,
  Printer,
  RefreshCw,
  Ticket,
  UserPlus,
  CheckCircle2,
} from 'lucide-react';
import { adminApi } from '../api/client';
import type {
  Doctor,
  QueueSnapshot,
  ReceptionTicketReceipt,
  ServiceItem,
} from '../api/types';
import { useLanguage } from '../context/LanguageContext';

interface ReceptionDeskTabProps {
  doctors: Doctor[];
  services: ServiceItem[];
}

export const ReceptionDeskTab: React.FC<ReceptionDeskTabProps> = ({ doctors, services }) => {
  const { lang, t } = useLanguage();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('+998');
  const [serviceId, setServiceId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'FREE'>('CASH');
  const [paymentAmount, setPaymentAmount] = useState<string>('0');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [activeReceipt, setActiveReceipt] = useState<ReceptionTicketReceipt | null>(null);
  const [todayTickets, setTodayTickets] = useState<ReceptionTicketReceipt[]>([]);
  const [queueSnapshots, setQueueSnapshots] = useState<QueueSnapshot[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  useEffect(() => {
    if (doctors.length > 0 && !doctorId) {
      setDoctorId(doctors[0].id);
    }
  }, [doctors, doctorId]);

  const loadReceptionData = async () => {
    setLoadingList(true);
    try {
      const [tickets, queues] = await Promise.all([
        adminApi.getTodayReceptionTickets(),
        adminApi.getTodayQueues().catch(() => []),
      ]);
      setTodayTickets(tickets);
      setQueueSnapshots(queues);
    } catch {
      // ignore initial load error
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadReceptionData();
  }, []);

  const handleSelectService = (nextServiceId: string) => {
    setServiceId(nextServiceId);
    const srv = services.find((s) => s.id === nextServiceId);
    if (srv && srv.price != null) {
      setPaymentAmount(String(Math.round(Number(srv.price))));
      if (paymentMethod === 'FREE' && Number(srv.price) > 0) {
        setPaymentMethod('CASH');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorId) {
      setErrorMsg(t('reception.selectDoctor'));
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await adminApi.registerReceptionWalkIn({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
        doctorId,
        serviceId: serviceId || undefined,
        paymentMethod,
        paymentAmount: paymentMethod === 'FREE' ? 0 : Number(paymentAmount) || 0,
        notes: notes.trim() || undefined,
      });
      setActiveReceipt(res.receipt);
      setSuccessMsg(t('reception.ticketIssuedSuccess'));
      setFirstName('');
      setLastName('');
      setPhone('+998');
      setNotes('');
      await loadReceptionData();
      setTimeout(() => setSuccessMsg(''), 4500);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintTicket = (receipt?: ReceptionTicketReceipt) => {
    if (receipt) {
      setActiveReceipt(receipt);
      setTimeout(() => window.print(), 80);
    } else {
      window.print();
    }
  };

  const waitingMap = new Map<string, number>();
  for (const q of queueSnapshots) {
    waitingMap.set(q.doctorId, q.waitingCount);
  }

  const todayCash = todayTickets
    .filter((tk) => tk.paymentStatus === 'PAID' && tk.paymentMethod === 'CASH')
    .reduce((s, tk) => s + Number(tk.paymentAmount || 0), 0);
  const todayCard = todayTickets
    .filter((tk) => tk.paymentStatus === 'PAID' && tk.paymentMethod === 'CARD')
    .reduce((s, tk) => s + Number(tk.paymentAmount || 0), 0);
  const todayTotal = todayCash + todayCard;

  const formatMoney = (val: number) =>
    `${Math.round(val || 0).toLocaleString('ru-RU')} ${t('monitoring.currency')}`;

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Chop etish paytida faqat qog'oz navbat cheki chiqishi uchun maxsus print CSS */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #printable-queue-ticket, #printable-queue-ticket * { visibility: visible !important; }
          #printable-queue-ticket {
            position: fixed !important;
            left: 50% !important;
            top: 12px !important;
            transform: translateX(-50%) !important;
            width: 310px !important;
            border: 2px dashed #0F172A !important;
            box-shadow: none !important;
            background: #FFFFFF !important;
            color: #000000 !important;
            padding: 18px !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* Header */}
      <div
        className="no-print"
        style={{
          background: 'linear-gradient(135deg, #0E7C86 0%, #1E3A5F 100%)',
          color: '#FFFFFF',
          borderRadius: '16px',
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '20px', fontWeight: 800 }}>
            {t('reception.title')}
          </h2>
          <p style={{ margin: 0, fontSize: '13px', opacity: 0.9 }}>
            {t('reception.subtitle')}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px' }}>
          <div style={{ background: 'rgba(255,255,255,0.14)', padding: '8px 14px', borderRadius: '10px' }}>
            <div style={{ opacity: 0.85 }}>{t('reception.todayCash')}</div>
            <div style={{ fontWeight: 800, fontSize: '14px' }}>{formatMoney(todayCash)}</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.14)', padding: '8px 14px', borderRadius: '10px' }}>
            <div style={{ opacity: 0.85 }}>{t('reception.todayCard')}</div>
            <div style={{ fontWeight: 800, fontSize: '14px' }}>{formatMoney(todayCard)}</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.22)', padding: '8px 14px', borderRadius: '10px' }}>
            <div style={{ opacity: 0.9 }}>{t('reception.todayTotal')}</div>
            <div style={{ fontWeight: 800, fontSize: '14px' }}>{formatMoney(todayTotal)}</div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="no-print" style={{ padding: '12px 16px', borderRadius: '10px', background: 'var(--color-error-bg)', color: 'var(--color-error)', fontSize: '13px' }}>
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="no-print" style={{ padding: '12px 16px', borderRadius: '10px', background: '#DCFCE7', color: '#166534', fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={16} />
          {successMsg}
        </div>
      )}

      {/* Main 2-column workspace: Registration Form + Printable Ticket */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '20px', alignItems: 'start' }}>
        {/* Left: Walk-in Registration + Payment Form */}
        <form
          className="no-print"
          onSubmit={handleSubmit}
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-card)',
            padding: '22px',
            display: 'grid',
            gap: '14px',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--color-heading)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={18} color="var(--color-primary)" />
            {t('reception.patientInfo')}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">{t('reception.firstName')} *</label>
              <input
                type="text"
                className="form-input"
                style={{ width: '100%' }}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Sardor"
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">{t('reception.lastName')} *</label>
              <input
                type="text"
                className="form-input"
                style={{ width: '100%' }}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Qodirov"
                required
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">{t('reception.phone')} *</label>
            <input
              type="tel"
              className="form-input"
              style={{ width: '100%' }}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+998901234567"
              required
            />
          </div>

          <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '12px', fontWeight: 800, fontSize: '15px', color: 'var(--color-heading)' }}>
            {t('reception.serviceAndDoctor')}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">{t('reception.selectService')}</label>
            <select
              className="form-input"
              style={{ width: '100%' }}
              value={serviceId}
              onChange={(e) => handleSelectService(e.target.value)}
            >
              <option value="">{t('reception.noService')}</option>
              {services.map((srv) => (
                <option key={srv.id} value={srv.id}>
                  {lang === 'uz' ? srv.nameUz : srv.nameRu}
                  {srv.price != null ? ` — ${Math.round(Number(srv.price)).toLocaleString('ru-RU')} ${t('monitoring.currency')}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">{t('reception.selectDoctor')} *</label>
            <select
              className="form-input"
              style={{ width: '100%' }}
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              required
            >
              {doctors.map((doc) => {
                const waiting = waitingMap.get(doc.id) || 0;
                const spec = doc.specialty
                  ? lang === 'uz'
                    ? doc.specialty.nameUz
                    : doc.specialty.nameRu
                  : '';
                return (
                  <option key={doc.id} value={doc.id}>
                    {doc.user.fullName} ({spec}{doc.roomNumber ? `, ${t('reception.room')} ${doc.roomNumber}` : ''}) — {waiting} {t('reception.waitingNowBadge')}
                  </option>
                );
              })}
            </select>
          </div>

          <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '12px', fontWeight: 800, fontSize: '15px', color: 'var(--color-heading)' }}>
            {t('reception.paymentSection')}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
            {[
              { id: 'CASH' as const, label: t('reception.method_CASH'), icon: <Banknote size={15} /> },
              { id: 'CARD' as const, label: t('reception.method_CARD'), icon: <CreditCard size={15} /> },
              { id: 'FREE' as const, label: t('reception.method_FREE'), icon: <Gift size={15} /> },
            ].map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => {
                  setPaymentMethod(pm.id);
                  if (pm.id === 'FREE') setPaymentAmount('0');
                }}
                style={{
                  padding: '10px 8px',
                  borderRadius: '10px',
                  border: paymentMethod === pm.id ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                  background: paymentMethod === pm.id ? '#ECFEFF' : '#FFFFFF',
                  color: paymentMethod === pm.id ? '#0E7C86' : '#334155',
                  fontWeight: 700,
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                {pm.icon}
                {pm.label}
              </button>
            ))}
          </div>

          {paymentMethod !== 'FREE' && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">{t('reception.amountLabel')} *</label>
              <input
                type="number"
                min={0}
                step={1000}
                className="form-input"
                style={{ width: '100%', fontWeight: 700, fontSize: '16px' }}
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">{t('reception.notesLabel')}</label>
            <input
              type="text"
              className="form-input"
              style={{ width: '100%' }}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px', fontSize: '14px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            disabled={submitting}
          >
            <Ticket size={18} />
            {submitting ? t('common.loading') : t('reception.issueTicketBtn')}
          </button>
        </form>

        {/* Right: Printable Thermal Queue Ticket Receipt */}
        <div
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-card)',
            padding: '22px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          {activeReceipt ? (
            <>
              <div className="no-print" style={{ fontWeight: 800, fontSize: '15px', color: '#166534', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={18} />
                {t('reception.ticketReadyTitle')}
              </div>

              <div
                id="printable-queue-ticket"
                style={{
                  width: '100%',
                  maxWidth: '330px',
                  background: '#FFFFFF',
                  border: '2px dashed #1E293B',
                  borderRadius: '14px',
                  padding: '20px 18px',
                  color: '#0F172A',
                  fontFamily: 'monospace, sans-serif',
                }}
              >
                <div style={{ textAlign: 'center', borderBottom: '1px dashed #94A3B8', paddingBottom: '10px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '15px', fontWeight: 800 }}>{activeReceipt.hospitalName}</div>
                  {activeReceipt.hospitalAddress && (
                    <div style={{ fontSize: '11px', color: '#475569', marginTop: '2px' }}>
                      {activeReceipt.hospitalAddress}
                    </div>
                  )}
                  <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '1.5px', marginTop: '8px', color: '#0E7C86' }}>
                    {t('reception.ticketHeader')}
                  </div>
                </div>

                <div style={{ textAlign: 'center', margin: '10px 0 14px' }}>
                  <div style={{ fontSize: '42px', fontWeight: 900, lineHeight: 1, letterSpacing: '2px' }}>
                    #{activeReceipt.ticketLabel}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '6px' }}>
                    {t('reception.room')}: {activeReceipt.roomNumber}
                  </div>
                </div>

                <div style={{ fontSize: '12px', display: 'grid', gap: '6px', borderTop: '1px dashed #94A3B8', borderBottom: '1px dashed #94A3B8', padding: '10px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{t('queue.patient')}:</span>
                    <strong style={{ textAlign: 'right' }}>{activeReceipt.patientFullName}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{t('staff.phone')}:</span>
                    <strong>{activeReceipt.patientPhone}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{t('monitoring.doctor')}:</span>
                    <strong style={{ textAlign: 'right' }}>{activeReceipt.doctorFullName}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{t('nav.services')}:</span>
                    <strong style={{ textAlign: 'right' }}>
                      {lang === 'uz' ? activeReceipt.serviceNameUz : activeReceipt.serviceNameRu}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{t('reception.patientsAhead')}:</span>
                    <strong>{activeReceipt.patientsAhead}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{t('reception.estWait')}:</span>
                    <strong>~{activeReceipt.estimatedWaitMinutes} {t('monitoring.minutes')}</strong>
                  </div>
                </div>

                <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: activeReceipt.paymentStatus === 'FREE' ? '#E0F2FE' : '#DCFCE7',
                      color: activeReceipt.paymentStatus === 'FREE' ? '#0369A1' : '#166534',
                      fontWeight: 800,
                      fontSize: '11px',
                    }}
                  >
                    {activeReceipt.paymentStatus === 'FREE'
                      ? t('reception.freeStamp')
                      : `${t('reception.paidStamp')} (${t(`reception.method_${activeReceipt.paymentMethod}`)})`}
                  </span>
                  <strong>{formatMoney(activeReceipt.paymentAmount)}</strong>
                </div>

                <div style={{ textAlign: 'center', fontSize: '11px', color: '#64748B', marginTop: '12px' }}>
                  {new Date(activeReceipt.issuedAt).toLocaleString()}
                </div>
              </div>

              <div className="no-print" style={{ display: 'flex', gap: '10px', width: '100%', maxWidth: '330px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  onClick={() => handlePrintTicket()}
                >
                  <Printer size={16} />
                  {t('reception.printTicketBtn')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setActiveReceipt(null)}
                >
                  {t('reception.newPatientBtn')}
                </button>
              </div>
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '42px 16px', color: 'var(--color-text-secondary)' }}>
              <Ticket size={44} style={{ opacity: 0.35, marginBottom: '10px' }} />
              <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--color-heading)', marginBottom: '4px' }}>
                {t('reception.ticketHeader')}
              </div>
              <p style={{ margin: 0, fontSize: '13px', maxWidth: '260px' }}>
                {t('reception.subtitle')}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Today's Issued Tickets Table */}
      <div className="table-container no-print">
        <div className="table-header-bar">
          <span className="table-title">{t('reception.todayTicketsTitle')}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={loadReceptionData} disabled={loadingList}>
            <RefreshCw size={14} />
            {t('common.retry')}
          </button>
        </div>

        <table className="data-table">
          <thead>
            <tr>
              <th>{t('queue.position')}</th>
              <th>{t('queue.patient')}</th>
              <th>{t('monitoring.doctor')}</th>
              <th>{t('nav.services')}</th>
              <th>{t('reception.paymentSection')}</th>
              <th>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {todayTickets.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '24px' }}>
                  {t('reception.noTicketsToday')}
                </td>
              </tr>
            ) : (
              todayTickets.map((tk) => (
                <tr key={tk.ticketId}>
                  <td style={{ fontWeight: 800, color: 'var(--color-primary)' }}>#{tk.ticketLabel}</td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{tk.patientFullName}</div>
                    <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)' }}>{tk.patientPhone}</div>
                  </td>
                  <td>
                    <div>{tk.doctorFullName}</div>
                    <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)' }}>
                      {t('reception.room')} {tk.roomNumber}
                    </div>
                  </td>
                  <td>{lang === 'uz' ? tk.serviceNameUz : tk.serviceNameRu}</td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{formatMoney(tk.paymentAmount)}</div>
                    <div style={{ fontSize: '11px', color: '#166534' }}>
                      {tk.paymentStatus === 'FREE'
                        ? t('reception.freeStamp')
                        : t(`reception.method_${tk.paymentMethod}`)}
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      onClick={() => handlePrintTicket(tk)}
                    >
                      <Printer size={14} />
                      {t('reception.reprintBtn')}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

