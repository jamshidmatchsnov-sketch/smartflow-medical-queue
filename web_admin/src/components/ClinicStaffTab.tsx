import React, { useEffect, useState } from 'react';
import { UserPlus, Copy, Check, X, Eye, EyeOff } from 'lucide-react';
import { adminApi } from '../api/client';
import type { ClinicStaffItem, Specialty, WeekdayKey } from '../api/types';
import { useLanguage } from '../context/LanguageContext';

interface ClinicStaffTabProps {
  onDoctorsChanged?: () => void;
}

const WEEKDAYS: WeekdayKey[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

export const ClinicStaffTab: React.FC<ClinicStaffTabProps> = ({ onDoctorsChanged }) => {
  const { lang, t } = useLanguage();
  const [staff, setStaff] = useState<ClinicStaffItem[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form mode: doctor vs director (monitoring) vs registrar (reception)
  const [mode, setMode] = useState<'doctor' | 'director' | 'registrar'>('doctor');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [specialtyId, setSpecialtyId] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [experienceYears, setExperienceYears] = useState(3);
  const [workDays, setWorkDays] = useState<WeekdayKey[]>([
    'MONDAY',
    'TUESDAY',
    'WEDNESDAY',
    'THURSDAY',
    'FRIDAY',
  ]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(20);
  const [submitting, setSubmitting] = useState(false);

  const [createdTemp, setCreatedTemp] = useState<{
    fullName: string;
    phone: string;
    role: string;
    temporaryPassword: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [staffList, specList] = await Promise.all([
        adminApi.getClinicStaff(),
        adminApi.getSpecialties(),
      ]);
      setStaff(staffList);
      setSpecialties(specList.filter((s) => s.isActive));
      if (specList.length > 0 && !specialtyId) {
        setSpecialtyId(specList[0].id);
      }
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleWorkDay = (day: WeekdayKey) => {
    setWorkDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const generateClientPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const bytes = new Uint32Array(10);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      if (mode === 'doctor') {
        const res = await adminApi.createClinicDoctor({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          password: password.trim() || undefined,
          specialtyId,
          roomNumber: roomNumber.trim() || undefined,
          experienceYears,
          workDays,
          startTime,
          endTime,
          slotDurationMinutes,
        });
        setCreatedTemp({
          fullName: res.user.fullName,
          phone: res.user.phone,
          role: 'DOCTOR',
          temporaryPassword: res.temporaryPassword,
        });
        onDoctorsChanged?.();
      } else if (mode === 'director') {
        const res = await adminApi.createClinicDirector({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          login: loginName.trim() || undefined,
          password: password.trim() || undefined,
        });
        setCreatedTemp({
          fullName: res.user.fullName,
          phone: res.user.phone,
          role: 'DIRECTOR',
          temporaryPassword: res.temporaryPassword,
        });
      } else {
        const res = await adminApi.createClinicRegistrar({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          password: password.trim() || undefined,
        });
        setCreatedTemp({
          fullName: res.user.fullName,
          phone: res.user.phone,
          role: 'REGISTRAR',
          temporaryPassword: res.temporaryPassword,
        });
      }
      setCopied(false);
      setFirstName('');
      setLastName('');
      setPhone('');
      setLoginName('');
      setPassword('');
      setShowPassword(false);
      setRoomNumber('');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (member: ClinicStaffItem) => {
    const nextStatus = member.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await adminApi.updateClinicStaffStatus(member.id, nextStatus);
      await loadData();
      onDoctorsChanged?.();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {errorMsg && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'var(--color-error-bg)', color: 'var(--color-error)', fontSize: '13px' }}>
          {errorMsg}
        </div>
      )}

      {createdTemp && (
        <div style={{ padding: '16px 20px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #10B981' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontWeight: 800, color: '#065F46', marginBottom: '4px' }}>
                {t('staff.addedSuccess')} ({t(`roles.${createdTemp.role}`)})
              </div>
              <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#047857' }}>
                {t('staff.doctorCabinetReady')}
              </p>
              <div style={{ fontSize: '13px', color: '#064E3B' }}>
                <div><strong>{createdTemp.fullName}</strong> ({createdTemp.phone})</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                  <strong>{t('auth.password')}:</strong>
                  <code style={{ padding: '4px 10px', borderRadius: '6px', background: '#fff', fontSize: '14px', fontWeight: 800 }}>
                    {createdTemp.temporaryPassword}
                  </code>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '4px 10px', fontSize: '12px', background: '#fff' }}
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `Telefon: ${createdTemp.phone}\nParol: ${createdTemp.temporaryPassword}`,
                      );
                      setCopied(true);
                    }}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? t('superAdmin.copied') : t('superAdmin.copy')}
                  </button>
                </div>
              </div>
            </div>
            <button type="button" onClick={() => setCreatedTemp(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065F46' }}>
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* ── ADD STAFF FORM ── */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            style={{
              background: mode === 'doctor' ? 'var(--color-primary)' : '#F1F5F9',
              color: mode === 'doctor' ? '#fff' : 'var(--color-heading)',
            }}
            onClick={() => setMode('doctor')}
          >
            <UserPlus size={15} /> {t('staff.addDoctor')}
          </button>
          <button
            type="button"
            className="btn"
            style={{
              background: mode === 'director' ? 'var(--color-primary)' : '#F1F5F9',
              color: mode === 'director' ? '#fff' : 'var(--color-heading)',
            }}
            onClick={() => setMode('director')}
          >
            <UserPlus size={15} /> {t('staff.addDirector')}
          </button>
          <button
            type="button"
            className="btn"
            style={{
              background: mode === 'registrar' ? 'var(--color-primary)' : '#F1F5F9',
              color: mode === 'registrar' ? '#fff' : 'var(--color-heading)',
            }}
            onClick={() => setMode('registrar')}
          >
            <UserPlus size={15} /> {t('staff.addRegistrar')}
          </button>
        </div>

        <form onSubmit={handleCreate}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">{t('staff.firstName')} *</label>
              <input className="form-input" style={{ width: '100%' }} value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">{t('staff.lastName')} *</label>
              <input className="form-input" style={{ width: '100%' }} value={lastName} onChange={(e) => setLastName(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">{t('staff.phone')} *</label>
              <input className="form-input" style={{ width: '100%' }} placeholder="+998901234567" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </div>
            {mode === 'director' && (
              <div className="form-group">
                <label className="form-label">{t('staff.loginOptional')}</label>
                <input className="form-input" style={{ width: '100%' }} placeholder="direktor" value={loginName} onChange={(e) => setLoginName(e.target.value)} />
              </div>
            )}
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label">{t('staff.cabinetPassword')} *</label>
                <button
                  type="button"
                  onClick={() => {
                    setPassword(generateClientPassword());
                    setShowPassword(true);
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  {t('superAdmin.generatePassword')}
                </button>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  style={{ width: '100%', paddingRight: '38px' }}
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', display: 'flex' }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === 'doctor' && (
              <>
                <div className="form-group">
                  <label className="form-label">{t('staff.specialty')} *</label>
                  <select className="form-input" style={{ width: '100%' }} value={specialtyId} onChange={(e) => setSpecialtyId(e.target.value)} required>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {lang === 'uz' ? s.nameUz : s.nameRu}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">{t('staff.roomNumber')}</label>
                  <input className="form-input" style={{ width: '100%' }} placeholder="204" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('staff.experienceYears')}</label>
                  <input type="number" min={0} max={70} className="form-input" style={{ width: '100%' }} value={experienceYears} onChange={(e) => setExperienceYears(Number(e.target.value))} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('schedule.startTime')}</label>
                  <input type="time" className="form-input" style={{ width: '100%' }} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('schedule.endTime')}</label>
                  <input type="time" className="form-input" style={{ width: '100%' }} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('schedule.duration')}</label>
                  <input type="number" min={10} max={120} className="form-input" style={{ width: '100%' }} value={slotDurationMinutes} onChange={(e) => setSlotDurationMinutes(Number(e.target.value))} />
                </div>
              </>
            )}
          </div>

          {mode === 'doctor' && (
            <div style={{ marginTop: '10px' }}>
              <label className="form-label">{t('staff.workDays')}</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {WEEKDAYS.map((day) => (
                  <label
                    key={day}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      background: workDays.includes(day) ? '#ECFEFF' : '#fff',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={workDays.includes(day)}
                      onChange={() => toggleWorkDay(day)}
                    />
                    {t(`weekdays.${day}`)}
                  </label>
                ))}
              </div>
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ marginTop: '16px' }} disabled={submitting}>
            {submitting
              ? t('common.loading')
              : mode === 'doctor'
                ? t('staff.addDoctor')
                : mode === 'director'
                  ? t('staff.addDirector')
                  : t('staff.addRegistrar')}
          </button>
        </form>
      </div>

      {/* ── STAFF TABLE ── */}
      <div className="table-container">
        <div className="table-header-bar">
          <span className="table-title">{t('staff.title')}</span>
        </div>
        {loading ? (
          <p style={{ padding: '16px', color: 'var(--color-text-secondary)' }}>{t('common.loading')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('appointments.patient').replace('Bemor', 'F.I.Sh').replace('Пациент', 'ФИО')}</th>
                <th>{t('staff.phone')}</th>
                <th>{t('common.status')}</th>
                <th>{t('staff.specialty')} / {t('staff.roomNumber')}</th>
                <th>{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '24px' }}>
                    {t('staff.noStaff')}
                  </td>
                </tr>
              ) : (
                staff.map((m) => (
                  <tr key={m.id}>
                    <td>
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
                          {m.avatarUrl ? (
                            <img
                              src={m.avatarUrl}
                              alt={m.fullName}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            m.fullName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div style={{ fontWeight: 700 }}>{m.fullName}</div>
                          <span className="role-pill">{t(`roles.${m.role}`)}</span>
                        </div>
                      </div>
                    </td>
                    <td>{m.phone}</td>
                    <td>
                      <span className={`badge ${m.status === 'ACTIVE' ? 'badge-success' : 'badge-error'}`}>
                        {m.status === 'ACTIVE' ? t('common.active') : t('common.inactive')}
                      </span>
                    </td>
                    <td>
                      {m.doctor ? (
                        <span>
                          {m.doctor.specialty
                            ? lang === 'uz'
                              ? m.doctor.specialty.nameUz
                              : m.doctor.specialty.nameRu
                            : '—'}
                          {m.doctor.roomNumber ? ` (${m.doctor.roomNumber})` : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {m.role !== 'HOSPITAL_ADMIN' && (
                        <button
                          type="button"
                          className="btn"
                          style={{
                            padding: '5px 10px',
                            fontSize: '12px',
                            background: m.status === 'ACTIVE' ? '#FEE2E2' : '#DCFCE7',
                            color: m.status === 'ACTIVE' ? '#B91C1C' : '#166534',
                          }}
                          onClick={() => handleToggleStatus(m)}
                        >
                          {m.status === 'ACTIVE' ? t('common.inactive') : t('common.active')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

