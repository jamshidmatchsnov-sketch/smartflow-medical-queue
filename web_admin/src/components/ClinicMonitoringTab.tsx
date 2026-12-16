import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  RefreshCw,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { adminApi } from '../api/client';
import type { ClinicMonitoringData, MonitoringDoctorItem } from '../api/types';
import { useLanguage } from '../context/LanguageContext';

type BadgeKind = 'EMPLOYEE_OF_MONTH' | 'BONUS' | 'HIGH_EFFICIENCY' | 'APPRECIATION';

export const ClinicMonitoringTab: React.FC = () => {
  const { lang, t } = useLanguage();
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<ClinicMonitoringData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Taqdirlash modali
  const [awardTarget, setAwardTarget] = useState<MonitoringDoctorItem | null>(null);
  const [badgeType, setBadgeType] = useState<BadgeKind>('EMPLOYEE_OF_MONTH');
  const [awardTitle, setAwardTitle] = useState('');
  const [awardNote, setAwardNote] = useState('');
  const [submittingAward, setSubmittingAward] = useState(false);

  const loadMonitoring = async (periodDays = days) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await adminApi.getClinicMonitoring(periodDays);
      setData(res);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMonitoring(days);
  }, [days]);

  const openAwardModal = (doc: MonitoringDoctorItem) => {
    setAwardTarget(doc);
    setBadgeType('EMPLOYEE_OF_MONTH');
    setAwardTitle(t('monitoring.badge_EMPLOYEE_OF_MONTH'));
    setAwardNote('');
  };

  const handleSubmitAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awardTarget || !awardTitle.trim()) return;
    setSubmittingAward(true);
    setErrorMsg('');
    try {
      await adminApi.createStaffRecognition({
        staffUserId: awardTarget.userId,
        badgeType,
        title: awardTitle.trim(),
        note: awardNote.trim() || undefined,
      });
      setAwardTarget(null);
      setSuccessMsg(t('monitoring.awardSuccess'));
      await loadMonitoring(days);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSubmittingAward(false);
    }
  };

  const formatMoney = (amount: number) =>
    `${Math.round(amount || 0).toLocaleString('ru-RU')} ${t('monitoring.currency')}`;

  const getRankBadge = (rank: number) => {
    if (rank === 1) return '🥇 1';
    if (rank === 2) return '🥈 2';
    if (rank === 3) return '🥉 3';
    return `#${rank}`;
  };

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Header & Period Filter */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          background: 'linear-gradient(135deg, #0F2A3A 0%, #0E7C86 100%)',
          color: '#FFFFFF',
          borderRadius: '16px',
          padding: '22px 24px',
        }}
      >
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '21px', fontWeight: 800 }}>
            {t('monitoring.title')}
          </h2>
          <p style={{ margin: 0, fontSize: '13px', opacity: 0.9 }}>
            {t('monitoring.subtitle')}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { val: 1, label: t('monitoring.period1') },
            { val: 7, label: t('monitoring.period7') },
            { val: 30, label: t('monitoring.period30') },
            { val: 365, label: t('monitoring.period365') },
          ].map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setDays(opt.val)}
              style={{
                padding: '7px 14px',
                borderRadius: '999px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: days === opt.val ? '#FFFFFF' : 'rgba(255,255,255,0.12)',
                color: days === opt.val ? '#0F2A3A' : '#FFFFFF',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => loadMonitoring(days)}
            style={{
              padding: '7px 10px',
              borderRadius: '999px',
              border: '1px solid rgba(255,255,255,0.28)',
              background: 'rgba(255,255,255,0.14)',
              color: '#FFFFFF',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            title={t('common.retry')}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'var(--color-error-bg)', color: 'var(--color-error)', fontSize: '13px' }}>
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#DCFCE7', color: '#166534', fontSize: '13px', fontWeight: 700 }}>
          {successMsg}
        </div>
      )}

      {loading && !data ? (
        <div style={{ padding: '32px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          {t('common.loading')}
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '14px' }}>
            <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px', padding: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {t('monitoring.totalVisits')}
                </span>
                <Users size={18} color="#0E7C86" />
              </div>
              <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--color-heading)' }}>
                {data.summary.totalAppointments}
              </div>
              <div style={{ fontSize: '12px', color: '#15803D', marginTop: '4px', fontWeight: 600 }}>
                {t('monitoring.completedVisits')}: {data.summary.completedCount} ({data.summary.completionRate}%)
              </div>
            </div>

            <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px', padding: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {t('monitoring.waitingNow')}
                </span>
                <Activity size={18} color="#D97706" />
              </div>
              <div style={{ fontSize: '26px', fontWeight: 800, color: '#B45309' }}>
                {data.summary.waitingNowCount}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={13} />
                {t('monitoring.avgWait')}: ~{data.summary.avgWaitMinutes} {t('monitoring.minutes')}
              </div>
            </div>

            <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px', padding: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {t('monitoring.totalRevenue')}
                </span>
                <Wallet size={18} color="#16A34A" />
              </div>
              <div style={{ fontSize: '21px', fontWeight: 800, color: '#166534' }}>
                {formatMoney(data.summary.totalRevenue)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                {t('monitoring.cashShort')}: {Math.round(data.summary.cashRevenue).toLocaleString('ru-RU')} · {t('monitoring.cardShort')}: {Math.round(data.summary.cardRevenue).toLocaleString('ru-RU')}
              </div>
            </div>

            <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px', padding: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {t('monitoring.needsDoctorBadge')}
                </span>
                <TrendingUp size={18} color={data.summary.departmentsNeedingDoctors > 0 ? '#DC2626' : '#16A34A'} />
              </div>
              <div
                style={{
                  fontSize: '26px',
                  fontWeight: 800,
                  color: data.summary.departmentsNeedingDoctors > 0 ? '#DC2626' : '#166534',
                }}
              >
                {data.summary.departmentsNeedingDoctors}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                {t('monitoring.doctorsCount')}: {data.summary.activeDoctorsCount}
              </div>
            </div>
          </div>

          {/* ── BO'LIMLAR YUKLAMASI VA KADRLARGA EHTIYOJ ── */}
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '22px' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '17px', fontWeight: 800, color: 'var(--color-heading)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TrendingUp size={18} color="var(--color-primary)" />
              {t('monitoring.departmentsTitle')}
            </h3>

            {data.departments.length === 0 ? (
              <p style={{ color: 'var(--color-text-secondary)', fontSize: '13px', margin: 0 }}>
                {t('monitoring.noDepartments')}
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '12px' }}>
                {data.departments.map((dep) => {
                  const isCrit = dep.recommendationLevel === 'CRITICAL';
                  const isWarn = dep.recommendationLevel === 'WARNING';
                  return (
                    <div
                      key={dep.specialtyId}
                      style={{
                        border: `1px solid ${isCrit ? '#FCA5A5' : isWarn ? '#FCD34D' : 'var(--color-border)'}`,
                        background: isCrit ? '#FEF2F2' : isWarn ? '#FFFBEB' : '#F8FAFC',
                        borderRadius: '12px',
                        padding: '14px 16px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: '15px', color: 'var(--color-heading)' }}>
                            {lang === 'uz' ? dep.nameUz : dep.nameRu}
                          </span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 10px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 700,
                              background: dep.needsMoreDoctors ? (isCrit ? '#FEE2E2' : '#FEF3C7') : '#DCFCE7',
                              color: dep.needsMoreDoctors ? (isCrit ? '#B91C1C' : '#92400E') : '#166534',
                            }}
                          >
                            {dep.needsMoreDoctors ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                            {dep.needsMoreDoctors ? t('monitoring.needsDoctorBadge') : t('monitoring.optimalBadge')}
                          </span>
                        </div>

                        <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                          <span><strong>{dep.patientsCount}</strong> {t('monitoring.patientsCount')} ({dep.sharePercent}%)</span>
                          <span><strong>{dep.activeDoctorsCount}</strong> {t('monitoring.doctorsCount')}</span>
                          <span>{t('monitoring.perDoctor')}: <strong>{dep.patientsPerDoctor}</strong></span>
                          {dep.waitingNowCount > 0 && (
                            <span style={{ color: '#B45309', fontWeight: 700 }}>
                              {t('monitoring.waitingNow')}: {dep.waitingNowCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ height: '8px', borderRadius: '999px', background: '#E2E8F0', overflow: 'hidden', marginBottom: '8px' }}>
                        <div
                          style={{
                            width: `${Math.min(100, Math.max(dep.patientsCount > 0 ? 6 : 0, dep.sharePercent))}%`,
                            height: '100%',
                            borderRadius: '999px',
                            background: isCrit ? '#DC2626' : isWarn ? '#D97706' : '#0E7C86',
                            transition: 'width 0.3s ease',
                          }}
                        />
                      </div>

                      <div style={{ fontSize: '12px', color: isCrit ? '#991B1B' : isWarn ? '#92400E' : '#334155', fontWeight: 600 }}>
                        {lang === 'uz' ? dep.recommendationUz : dep.recommendationRu}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── SHIFOKORLAR SAMARADORLIGI VA TAQDIRLASH REYTINGI ── */}
          <div className="table-container">
            <div className="table-header-bar">
              <span className="table-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Trophy size={18} color="#D97706" />
                {t('monitoring.doctorsRankingTitle')}
              </span>
            </div>

            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table className="data-table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>{t('monitoring.rank')}</th>
                    <th style={{ padding: '12px 10px' }}>{t('monitoring.doctor')}</th>
                    <th style={{ padding: '12px 10px' }}>{t('monitoring.department')}</th>
                    <th style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>{t('monitoring.completed')}</th>
                    <th style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>{t('monitoring.waitingNow')}</th>
                    <th style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>{t('monitoring.revenue')}</th>
                    <th style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>{t('monitoring.awards')}</th>
                    <th style={{ padding: '12px 10px', whiteSpace: 'nowrap', textAlign: 'right' }}>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.doctorPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '24px' }}>
                        {t('monitoring.noDoctors')}
                      </td>
                    </tr>
                  ) : (
                    data.doctorPerformance.map((doc) => (
                      <tr key={doc.doctorId}>
                        <td style={{ padding: '12px 10px', fontWeight: 800, whiteSpace: 'nowrap' }}>{getRankBadge(doc.rank)}</td>
                        <td style={{ padding: '12px 10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '50%',
                                overflow: 'hidden',
                                background: 'linear-gradient(135deg, #0E7C86, #1E3A5F)',
                                color: '#FFFFFF',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                fontSize: '13px',
                                flexShrink: 0,
                              }}
                            >
                              {doc.avatarUrl ? (
                                <img
                                  src={doc.avatarUrl}
                                  alt={doc.fullName}
                                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                />
                              ) : (
                                doc.fullName.charAt(0).toUpperCase()
                              )}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: 'var(--color-heading)', lineHeight: 1.3 }}>{doc.fullName}</div>
                              <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)' }}>
                                {doc.phone} · {t('reception.room')} {doc.roomNumber}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '12px 10px' }}>
                          {lang === 'uz' ? doc.specialtyNameUz : doc.specialtyNameRu}
                        </td>
                        <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>
                              <strong>{doc.completedCount}</strong> / {doc.totalVisits}
                            </span>
                            <span className={`badge ${doc.completionRate >= 70 ? 'badge-success' : 'badge-info'}`}>
                              {doc.completionRate}%
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                          {doc.waitingNowCount > 0 ? (
                            <span className="badge badge-warning">{doc.waitingNowCount}</span>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td style={{ padding: '12px 10px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {formatMoney(doc.revenueGenerated)}
                        </td>
                        <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                          <span style={{ fontWeight: 700, color: '#B45309' }}>
                            🏆 {doc.recognitionsCount}
                          </span>
                        </td>
                        <td style={{ padding: '12px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{
                              background: '#FEF3C7',
                              color: '#92400E',
                              border: '1px solid #FDE68A',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontWeight: 700,
                              padding: '6px 10px',
                              fontSize: '12px',
                            }}
                            onClick={() => openAwardModal(doc)}
                          >
                            <Award size={14} />
                            {t('monitoring.awardBtn')}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── TAQDIRLANGAN XODIMLAR TARIXI ── */}
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '22px' }}>
            <h3 style={{ margin: '0 0 14px', fontSize: '17px', fontWeight: 800, color: 'var(--color-heading)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Award size={18} color="#D97706" />
              {t('monitoring.recognitionsTitle')}
            </h3>

            {data.recognitions.length === 0 ? (
              <p style={{ color: 'var(--color-text-secondary)', fontSize: '13px', margin: 0 }}>
                {t('monitoring.noRecognitions')}
              </p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '12px' }}>
                {data.recognitions.map((rec) => (
                  <div
                    key={rec.id}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      background: 'linear-gradient(180deg, #FFFBEB 0%, #FFFFFF 100%)',
                      border: '1px solid #FDE68A',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#92400E', textTransform: 'uppercase' }}>
                        🏆 {t(`monitoring.badge_${rec.badgeType}`)}
                      </span>
                      <span style={{ fontSize: '11px', color: '#64748B' }}>
                        {new Date(rec.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div style={{ fontWeight: 800, fontSize: '14px', color: '#0F172A', marginBottom: '2px' }}>
                      {rec.staffFullName}
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#0E7C86', marginBottom: '4px' }}>
                      {rec.title}
                    </div>
                    {rec.note && (
                      <p style={{ margin: '0 0 6px', fontSize: '12px', color: '#475569' }}>{rec.note}</p>
                    )}
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      {t('monitoring.awardedBy')}: {rec.createdByFullName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* ── XODIMNI TAQDIRLASH MODALI ── */}
      {awardTarget && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Trophy size={18} color="#D97706" />
                {t('monitoring.modalTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setAwardTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#F8FAFC', marginBottom: '14px', fontSize: '13px' }}>
              <strong>{awardTarget.fullName}</strong> · {lang === 'uz' ? awardTarget.specialtyNameUz : awardTarget.specialtyNameRu}
            </div>

            <form onSubmit={handleSubmitAward}>
              <div className="form-group">
                <label className="form-label">{t('monitoring.badgeType')}</label>
                <select
                  className="form-input"
                  style={{ width: '100%' }}
                  value={badgeType}
                  onChange={(e) => {
                    const next = e.target.value as BadgeKind;
                    setBadgeType(next);
                    setAwardTitle(t(`monitoring.badge_${next}`));
                  }}
                >
                  <option value="EMPLOYEE_OF_MONTH">{t('monitoring.badge_EMPLOYEE_OF_MONTH')}</option>
                  <option value="BONUS">{t('monitoring.badge_BONUS')}</option>
                  <option value="HIGH_EFFICIENCY">{t('monitoring.badge_HIGH_EFFICIENCY')}</option>
                  <option value="APPRECIATION">{t('monitoring.badge_APPRECIATION')}</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">{t('monitoring.awardTitleLabel')} *</label>
                <input
                  type="text"
                  className="form-input"
                  style={{ width: '100%' }}
                  placeholder={t('monitoring.awardTitlePlaceholder')}
                  value={awardTitle}
                  onChange={(e) => setAwardTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('monitoring.awardNoteLabel')}</label>
                <textarea
                  className="form-input"
                  style={{ width: '100%', minHeight: '72px' }}
                  placeholder={t('monitoring.awardNotePlaceholder')}
                  value={awardNote}
                  onChange={(e) => setAwardNote(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setAwardTarget(null)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submittingAward}>
                  {submittingAward ? t('common.loading') : t('monitoring.awardSubmit')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
