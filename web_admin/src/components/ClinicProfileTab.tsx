import React, { useEffect, useState } from 'react';
import { Trash2, Plus, Save, AlertTriangle } from 'lucide-react';
import { adminApi } from '../api/client';
import type {
  HospitalExceptionItem,
  HospitalInfo,
  Specialty,
  WeekdayKey,
  WorkingHoursMap,
} from '../api/types';
import { useLanguage } from '../context/LanguageContext';
import { MapPicker } from './MapPicker';

interface ClinicProfileTabProps {
  hospital: HospitalInfo | null;
  onUpdated: (h: HospitalInfo) => void;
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

const DEFAULT_HOURS: WorkingHoursMap = {
  MONDAY: { open: '08:00', close: '18:00', closed: false },
  TUESDAY: { open: '08:00', close: '18:00', closed: false },
  WEDNESDAY: { open: '08:00', close: '18:00', closed: false },
  THURSDAY: { open: '08:00', close: '18:00', closed: false },
  FRIDAY: { open: '08:00', close: '18:00', closed: false },
  SATURDAY: { open: '09:00', close: '15:00', closed: false },
  SUNDAY: { open: '09:00', close: '15:00', closed: true },
};

export const ClinicProfileTab: React.FC<ClinicProfileTabProps> = ({ hospital, onUpdated }) => {
  const { lang, t } = useLanguage();
  const [name, setName] = useState(hospital?.name || '');
  const [phone, setPhone] = useState(hospital?.phone || '');
  const [email, setEmail] = useState(hospital?.email || '');
  const [address, setAddress] = useState(hospital?.address || '');
  const [region, setRegion] = useState(hospital?.region || '');
  const [district, setDistrict] = useState(hospital?.district || '');
  const [descriptionUz, setDescriptionUz] = useState(hospital?.descriptionUz || '');
  const [descriptionRu, setDescriptionRu] = useState(hospital?.descriptionRu || '');
  const [lat, setLat] = useState<number | null>(hospital?.latitude ?? null);
  const [lng, setLng] = useState<number | null>(hospital?.longitude ?? null);
  const [is24Hours, setIs24Hours] = useState(Boolean(hospital?.is24Hours));
  const [workingHours, setWorkingHours] = useState<WorkingHoursMap>(
    hospital?.workingHours || DEFAULT_HOURS,
  );
  const [selectedSpecialtyIds, setSelectedSpecialtyIds] = useState<string[]>(
    hospital?.specialtyIds || [],
  );

  const [allSpecialties, setAllSpecialties] = useState<Specialty[]>([]);
  const [exceptions, setExceptions] = useState<HospitalExceptionItem[]>([]);
  const [excDate, setExcDate] = useState('');
  const [excClosed, setExcClosed] = useState(true);
  const [excOpen, setExcOpen] = useState('09:00');
  const [excClose, setExcClose] = useState('14:00');
  const [excReason, setExcReason] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!hospital) return;
    setName(hospital.name || '');
    setPhone(hospital.phone || '');
    setEmail(hospital.email || '');
    setAddress(hospital.address || '');
    setRegion(hospital.region || '');
    setDistrict(hospital.district || '');
    setDescriptionUz(hospital.descriptionUz || '');
    setDescriptionRu(hospital.descriptionRu || '');
    setLat(hospital.latitude ?? null);
    setLng(hospital.longitude ?? null);
    setIs24Hours(Boolean(hospital.is24Hours));
    setWorkingHours(hospital.workingHours || DEFAULT_HOURS);
    setSelectedSpecialtyIds(hospital.specialtyIds || []);
  }, [hospital]);

  useEffect(() => {
    adminApi.getSpecialties().then(setAllSpecialties).catch(() => null);
    adminApi.getHospitalExceptions().then(setExceptions).catch(() => null);
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const updated = await adminApi.updateHospital({
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        region: region.trim() || undefined,
        district: district.trim() || undefined,
        descriptionUz: descriptionUz.trim() || undefined,
        descriptionRu: descriptionRu.trim() || undefined,
        latitude: lat ?? undefined,
        longitude: lng ?? undefined,
        is24Hours,
        workingHours: is24Hours ? undefined : workingHours,
        specialtyIds: selectedSpecialtyIds,
      });
      onUpdated({ ...updated, specialtyIds: selectedSpecialtyIds });
      setSuccessMsg(t('admin.hospitalSaved'));
      setTimeout(() => setSuccessMsg(''), 3500);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excDate) return;
    setErrorMsg('');
    try {
      await adminApi.createHospitalException({
        exceptionDate: excDate,
        isClosed: excClosed,
        openTime: excClosed ? undefined : excOpen,
        closeTime: excClosed ? undefined : excClose,
        reason: excReason.trim() || undefined,
      });
      setExcDate('');
      setExcReason('');
      const refreshed = await adminApi.getHospitalExceptions();
      setExceptions(refreshed);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleDeleteException = async (id: string) => {
    try {
      await adminApi.deleteHospitalException(id);
      setExceptions((prev) => prev.filter((item) => item.id !== id));
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const toggleSpec = (id: string) => {
    setSelectedSpecialtyIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div style={{ display: 'grid', gap: '20px', maxWidth: '920px' }}>
      {hospital?.status && hospital.status !== 'ACTIVE' && (
        <div
          style={{
            padding: '14px 18px',
            borderRadius: '12px',
            background: '#FEF3C7',
            border: '1px solid #F59E0B',
            color: '#92400E',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={18} />
          <span>
            {t('common.status')}: <strong>{t(`hospitalStatus.${hospital.status}`)}</strong>.{' '}
            {lang === 'uz'
              ? 'Klinika faqat ACTIVE holatda bemorlarga ko\'rinadi.'
              : 'Клиника видна пациентам только в статусе ACTIVE.'}
          </span>
        </div>
      )}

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

      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
        <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-heading)', marginBottom: '16px' }}>
          {t('admin.editHospital')}
        </h3>

        <form onSubmit={handleSaveProfile}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">{t('superAdmin.clinicName')} *</label>
              <input className="form-input" style={{ width: '100%' }} value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">{t('admin.phone')}</label>
              <input className="form-input" style={{ width: '100%' }} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">{t('admin.email')}</label>
              <input type="email" className="form-input" style={{ width: '100%' }} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">{t('admin.address')}</label>
              <input className="form-input" style={{ width: '100%' }} value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">{t('clinicProfile.region')}</label>
              <input className="form-input" style={{ width: '100%' }} value={region} onChange={(e) => setRegion(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">{t('clinicProfile.district')}</label>
              <input className="form-input" style={{ width: '100%' }} value={district} onChange={(e) => setDistrict(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '8px' }}>
            <div className="form-group">
              <label className="form-label">{t('clinicProfile.descriptionUz')}</label>
              <textarea className="form-input" style={{ width: '100%', minHeight: '70px' }} value={descriptionUz} onChange={(e) => setDescriptionUz(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">{t('clinicProfile.descriptionRu')}</label>
              <textarea className="form-input" style={{ width: '100%', minHeight: '70px' }} value={descriptionRu} onChange={(e) => setDescriptionRu(e.target.value)} />
            </div>
          </div>

          <div className="form-group" style={{ marginTop: '12px' }}>
            <label className="form-label">{t('clinicProfile.locationOnMap')}</label>
            <MapPicker
              latitude={lat}
              longitude={lng}
              onChange={(nextLat, nextLng) => {
                setLat(nextLat);
                setLng(nextLng);
              }}
              lang={lang}
            />
          </div>

          <div style={{ marginTop: '16px', padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid var(--color-border)' }}>
            <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '10px', color: 'var(--color-heading)' }}>
              {t('clinicProfile.workingHours')}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '13px', marginBottom: is24Hours ? 0 : '10px', cursor: 'pointer' }}>
              <input type="checkbox" checked={is24Hours} onChange={(e) => setIs24Hours(e.target.checked)} />
              {t('clinicProfile.is24Hours')}
            </label>

            {!is24Hours && (
              <div style={{ display: 'grid', gap: '6px' }}>
                {WEEKDAYS.map((day) => {
                  const d = workingHours[day] || { open: '08:00', close: '18:00', closed: false };
                  return (
                    <div
                      key={day}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '120px 100px 1fr 1fr',
                        gap: '8px',
                        alignItems: 'center',
                        fontSize: '13px',
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{t(`weekdays.${day}`)}</span>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', fontSize: '12px' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(d.closed)}
                          onChange={(e) =>
                            setWorkingHours({
                              ...workingHours,
                              [day]: { ...d, closed: e.target.checked },
                            })
                          }
                        />
                        {t('clinicProfile.closedDay')}
                      </label>
                      <input
                        type="time"
                        className="form-input"
                        disabled={Boolean(d.closed)}
                        value={d.open || '08:00'}
                        onChange={(e) =>
                          setWorkingHours({
                            ...workingHours,
                            [day]: { ...d, open: e.target.value },
                          })
                        }
                      />
                      <input
                        type="time"
                        className="form-input"
                        disabled={Boolean(d.closed)}
                        value={d.close || '18:00'}
                        onChange={(e) =>
                          setWorkingHours({
                            ...workingHours,
                            [day]: { ...d, close: e.target.value },
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ marginTop: '16px' }}>
            <label className="form-label">{t('clinicProfile.specialties')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {allSpecialties
                .filter((s) => s.isActive)
                .map((s) => (
                  <label
                    key={s.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      background: selectedSpecialtyIds.includes(s.id) ? '#ECFEFF' : '#fff',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedSpecialtyIds.includes(s.id)}
                      onChange={() => toggleSpec(s.id)}
                    />
                    {lang === 'uz' ? s.nameUz : s.nameRu}
                  </label>
                ))}
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ marginTop: '18px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            disabled={saving}
          >
            <Save size={16} />
            {saving ? t('common.loading') : t('common.save')}
          </button>
        </form>
      </div>

      {/* ── BAYRAM / ISTISNO KUNLARI ── */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
        <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--color-heading)', marginBottom: '14px' }}>
          {t('clinicProfile.exceptions')}
        </h3>

        <form onSubmit={handleAddException} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end', marginBottom: '16px' }}>
          <div>
            <label className="form-label">{t('schedule.exceptionDate')}</label>
            <input type="date" className="form-input" value={excDate} onChange={(e) => setExcDate(e.target.value)} required />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', paddingBottom: '10px', cursor: 'pointer' }}>
            <input type="checkbox" checked={excClosed} onChange={(e) => setExcClosed(e.target.checked)} />
            {t('clinicProfile.closedDay')}
          </label>
          {!excClosed && (
            <>
              <div>
                <label className="form-label">{t('schedule.startTime')}</label>
                <input type="time" className="form-input" value={excOpen} onChange={(e) => setExcOpen(e.target.value)} />
              </div>
              <div>
                <label className="form-label">{t('schedule.endTime')}</label>
                <input type="time" className="form-input" value={excClose} onChange={(e) => setExcClose(e.target.value)} />
              </div>
            </>
          )}
          <div style={{ flex: 1, minWidth: '180px' }}>
            <label className="form-label">{t('schedule.reason')}</label>
            <input type="text" className="form-input" style={{ width: '100%' }} value={excReason} onChange={(e) => setExcReason(e.target.value)} placeholder="Navro'z bayrami" />
          </div>
          <button type="submit" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={15} />
            {t('clinicProfile.addException')}
          </button>
        </form>

        {exceptions.length === 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>{t('clinicProfile.noExceptions')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('schedule.exceptionDate')}</th>
                <th>{t('common.status')}</th>
                <th>{t('schedule.reason')}</th>
                <th>{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {exceptions.map((ex) => (
                <tr key={ex.id}>
                  <td style={{ fontWeight: 700 }}>{ex.exceptionDate}</td>
                  <td>
                    {ex.isClosed
                      ? t('clinicProfile.closedDay')
                      : `${ex.openTime?.slice(0, 5) || ''} - ${ex.closeTime?.slice(0, 5) || ''}`}
                  </td>
                  <td>{ex.reason || '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteException(ex.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

