import React, { useEffect, useState } from 'react';
import { Award, Lock, Save, UserCheck } from 'lucide-react';
import { adminApi } from '../api/client';
import type { Doctor, StaffRecognitionItem } from '../api/types';
import { useLanguage } from '../context/LanguageContext';
import { AvatarUploader } from './AvatarUploader';

interface DoctorProfileTabProps {
  onProfileSaved?: () => void;
}

export const DoctorProfileTab: React.FC<DoctorProfileTabProps> = ({ onProfileSaved }) => {
  const { lang, t } = useLanguage();
  const [profile, setProfile] = useState<Doctor | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [experienceYears, setExperienceYears] = useState(0);
  const [bioUz, setBioUz] = useState('');
  const [bioRu, setBioRu] = useState('');

  const [loading, setLoading] = useState(true);
  const [recognitions, setRecognitions] = useState<StaffRecognitionItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setLoading(true);
    Promise.all([
      adminApi.getMyDoctorProfile(),
      adminApi.getMyRecognitions().catch(() => []),
    ])
      .then(([doc, recs]) => {
        setProfile(doc);
        setRecognitions(recs);
        const parts = (doc.user?.fullName || '').trim().split(/\s+/);
        setFirstName((doc.user as any)?.firstName || parts[0] || '');
        setLastName((doc.user as any)?.lastName || parts.slice(1).join(' ') || '');
        setRoomNumber(doc.roomNumber || '');
        setExperienceYears(doc.experienceYears || 0);
        setBioUz(doc.bioUz || '');
        setBioRu(doc.bioRu || '');
      })
      .catch((err: any) => setErrorMsg(err.message || t('common.error')))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const updated = await adminApi.updateMyDoctorProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        roomNumber: roomNumber.trim(),
        experienceYears: Number(experienceYears) || 0,
        bioUz: bioUz.trim(),
        bioRu: bioRu.trim(),
      });
      setProfile(updated);
      setSuccessMsg(t('doctorProfile.saved'));
      onProfileSaved?.();
      setTimeout(() => setSuccessMsg(''), 3500);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p style={{ color: 'var(--color-text-secondary)' }}>{t('common.loading')}</p>;
  }

  return (
    <div style={{ maxWidth: '720px', display: 'grid', gap: '16px' }}>
      {errorMsg && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'var(--color-error-bg)', color: 'var(--color-error)', fontSize: '13px' }}>
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#DCFCE7', color: '#166534', fontSize: '13px', fontWeight: 600 }}>
          {successMsg}
        </div>
      )}

      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-card)',
          padding: '24px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              background: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <UserCheck size={20} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--color-heading)' }}>
              {t('doctorProfile.title')}
            </h3>
            <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
              {profile?.specialty
                ? lang === 'uz'
                  ? profile.specialty.nameUz
                  : profile.specialty.nameRu
                : ''}{' '}
              {profile?.user?.phone ? `· ${profile.user.phone}` : ''}
            </div>
          </div>
        </div>

        <div style={{ marginBottom: '18px', paddingBottom: '16px', borderBottom: '1px solid var(--color-border)' }}>
          <AvatarUploader
            fullName={profile?.user?.fullName || `${firstName} ${lastName}`.trim()}
            avatarUrl={profile?.user?.avatarUrl}
            size={80}
            onUploaded={(updatedUser) => {
              setProfile((prev) =>
                prev
                  ? { ...prev, user: { ...prev.user, avatarUrl: updatedUser.avatarUrl } }
                  : prev,
              );
              setSuccessMsg(t('avatar.saved'));
              onProfileSaved?.();
              setTimeout(() => setSuccessMsg(''), 3500);
            }}
            onError={(msg) => setErrorMsg(msg)}
          />
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">{t('staff.firstName')} *</label>
              <input
                type="text"
                className="form-input"
                style={{ width: '100%' }}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{t('staff.lastName')} *</label>
              <input
                type="text"
                className="form-input"
                style={{ width: '100%' }}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{t('staff.roomNumber')}</label>
              <input
                type="text"
                className="form-input"
                style={{ width: '100%' }}
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="101"
              />
            </div>
            <div className="form-group">
              <label className="form-label">{t('staff.experienceYears')}</label>
              <input
                type="number"
                min={0}
                max={70}
                className="form-input"
                style={{ width: '100%' }}
                value={experienceYears}
                onChange={(e) => setExperienceYears(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginTop: '8px' }}>
            <label className="form-label">{t('doctorProfile.bioUz')}</label>
            <textarea
              className="form-input"
              style={{ width: '100%', minHeight: '76px' }}
              value={bioUz}
              onChange={(e) => setBioUz(e.target.value)}
              placeholder={t('doctorProfile.bioPlaceholder')}
            />
          </div>

          <div className="form-group">
            <label className="form-label">{t('doctorProfile.bioRu')}</label>
            <textarea
              className="form-input"
              style={{ width: '100%', minHeight: '76px' }}
              value={bioRu}
              onChange={(e) => setBioRu(e.target.value)}
            />
          </div>

          <div
            style={{
              marginTop: '12px',
              marginBottom: '16px',
              padding: '12px 14px',
              borderRadius: '10px',
              background: '#F8FAFC',
              border: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '13px',
              color: 'var(--color-text-secondary)',
            }}
          >
            <Lock size={16} color="#64748B" />
            <span>{t('doctorProfile.passwordLockedNote')}</span>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            disabled={saving}
          >
            <Save size={16} />
            {saving ? t('common.loading') : t('common.save')}
          </button>
        </form>
      </div>

      {/* Rahbariyat taqdirlashlari va tashakkurnomalar */}
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-card)',
          padding: '20px 24px',
        }}
      >
        <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800, color: 'var(--color-heading)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Award size={18} color="#D97706" />
          {t('doctorProfile.myRecognitionsTitle')}
        </h3>
        {recognitions.length === 0 ? (
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-text-secondary)' }}>
            {t('doctorProfile.noRecognitions')}
          </p>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {recognitions.map((rec) => (
              <div
                key={rec.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: '#92400E' }}>
                    🏆 {t(`monitoring.badge_${rec.badgeType}`)}
                  </span>
                  <span style={{ fontSize: '11px', color: '#64748B' }}>
                    {new Date(rec.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#0F172A' }}>{rec.title}</div>
                {rec.note && <div style={{ fontSize: '12px', color: '#475569', marginTop: '3px' }}>{rec.note}</div>}
                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                  {t('monitoring.awardedBy')}: {rec.createdByFullName}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

