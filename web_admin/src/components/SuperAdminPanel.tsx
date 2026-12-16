import React, { useEffect, useState } from 'react';
import {
  Building2,
  LayoutDashboard,
  Stethoscope,
  FileText,
  LogOut,
  Plus,
  Search,
  Edit3,
  Copy,
  Check,
  X,
  Trash2,
  ShieldCheck,
  Users,
  CalendarDays,
  Eye,
  EyeOff,
  Menu,
  Camera,
} from 'lucide-react';
import { adminApi } from '../api/client';
import type {
  AuditLogItem,
  HospitalStatus,
  Specialty,
  SuperAdminDashboard,
  SuperAdminHospitalItem,
  User,
  WeekdayKey,
  WorkingHoursMap,
} from '../api/types';
import { useLanguage } from '../context/LanguageContext';
import { MapPicker } from './MapPicker';
import { PwaInstallButton } from './PwaInstallButton';
import { AvatarUploader } from './AvatarUploader';

interface SuperAdminPanelProps {
  user: User;
  onLogout: () => Promise<void>;
  onUserUpdated?: () => Promise<void>;
}

type SuperTab = 'dashboard' | 'clinics' | 'specialties' | 'auditLogs';

const WEEKDAYS: WeekdayKey[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

const DEFAULT_WORKING_HOURS: WorkingHoursMap = {
  MONDAY: { open: '08:00', close: '18:00', closed: false },
  TUESDAY: { open: '08:00', close: '18:00', closed: false },
  WEDNESDAY: { open: '08:00', close: '18:00', closed: false },
  THURSDAY: { open: '08:00', close: '18:00', closed: false },
  FRIDAY: { open: '08:00', close: '18:00', closed: false },
  SATURDAY: { open: '09:00', close: '15:00', closed: false },
  SUNDAY: { open: '09:00', close: '15:00', closed: true },
};

export const SuperAdminPanel: React.FC<SuperAdminPanelProps> = ({ user, onLogout, onUserUpdated }) => {
  const { lang, setLang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<SuperTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);

  const [dashboard, setDashboard] = useState<SuperAdminDashboard | null>(null);
  const [hospitals, setHospitals] = useState<SuperAdminHospitalItem[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // One-time temporary password banner
  const [createdCredentials, setCreatedCredentials] = useState<{
    clinicName: string;
    adminName: string;
    adminLogin: string;
    adminPhone: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Add Clinic Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newStir, setNewStir] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newRegion, setNewRegion] = useState('Xorazm viloyati');
  const [newDistrict, setNewDistrict] = useState('Urganch shahri');
  const [newLat, setNewLat] = useState<number | null>(41.55);
  const [newLng, setNewLng] = useState<number | null>(60.6333);
  const [newDescUz, setNewDescUz] = useState('');
  const [newDescRu, setNewDescRu] = useState('');
  const [newIs24Hours, setNewIs24Hours] = useState(false);
  const [newWorkingHours, setNewWorkingHours] = useState<WorkingHoursMap>(DEFAULT_WORKING_HOURS);
  const [newSpecialtyIds, setNewSpecialtyIds] = useState<string[]>([]);
  const [newAdminFirstName, setNewAdminFirstName] = useState('');
  const [newAdminLastName, setNewAdminLastName] = useState('');
  const [newAdminPhone, setNewAdminPhone] = useState('');
  const [newAdminLogin, setNewAdminLogin] = useState('');
  const [adminLoginTouched, setAdminLoginTouched] = useState(false);
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [showNewAdminPwd, setShowNewAdminPwd] = useState(false);
  const [savingClinic, setSavingClinic] = useState(false);

  // Edit Clinic Modal
  const [editingClinic, setEditingClinic] = useState<SuperAdminHospitalItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editStir, setEditStir] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editRegion, setEditRegion] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editLat, setEditLat] = useState<number | null>(null);
  const [editLng, setEditLng] = useState<number | null>(null);
  const [editDescUz, setEditDescUz] = useState('');
  const [editDescRu, setEditDescRu] = useState('');
  const [editIs24Hours, setEditIs24Hours] = useState(false);
  const [editWorkingHours, setEditWorkingHours] = useState<WorkingHoursMap>(DEFAULT_WORKING_HOURS);
  const [editSpecialtyIds, setEditSpecialtyIds] = useState<string[]>([]);

  // Reject Reason Modal
  const [rejectTarget, setRejectTarget] = useState<SuperAdminHospitalItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Specialties CRUD
  const [specNameUz, setSpecNameUz] = useState('');
  const [specNameRu, setSpecNameRu] = useState('');
  const [editingSpecId, setEditingSpecId] = useState<string | null>(null);
  const [editSpecUz, setEditSpecUz] = useState('');
  const [editSpecRu, setEditSpecRu] = useState('');

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  const loadDashboard = async () => {
    try {
      const data = await adminApi.getSuperAdminDashboard();
      setDashboard(data);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const loadHospitals = async (status = statusFilter, search = searchQuery) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await adminApi.getSuperAdminHospitals({
        status: status || undefined,
        search: search.trim() || undefined,
      });
      setHospitals(list);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  const loadSpecialties = async () => {
    try {
      const list = await adminApi.getSuperAdminSpecialties();
      setSpecialties(list);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const loadAuditLogs = async () => {
    setLoading(true);
    try {
      const logs = await adminApi.getSuperAdminAuditLogs(100);
      setAuditLogs(logs);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    loadSpecialties();
  }, []);

  useEffect(() => {
    if (activeTab === 'dashboard') loadDashboard();
    if (activeTab === 'clinics') loadHospitals();
    if (activeTab === 'specialties') loadSpecialties();
    if (activeTab === 'auditLogs') loadAuditLogs();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'clinics') {
      loadHospitals(statusFilter, searchQuery);
    }
  }, [statusFilter]);

  const generateClientPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const bytes = new Uint32Array(12);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  };

  const handleDeleteClinic = async (h: SuperAdminHospitalItem) => {
    if (!window.confirm(`${t('superAdmin.confirmDeleteClinic')}\n\n${h.name}`)) return;
    setErrorMsg('');
    try {
      await adminApi.deleteSuperAdminHospital(h.id);
      showToast(t('superAdmin.clinicDeleted'));
      await Promise.all([loadHospitals(), loadDashboard()]);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleAddClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingClinic(true);
    setErrorMsg('');
    try {
      const res = await adminApi.createSuperAdminHospital({
        name: newName.trim(),
        phone: newPhone.trim(),
        stir: newStir.trim() || undefined,
        address: newAddress.trim(),
        region: newRegion.trim() || undefined,
        district: newDistrict.trim() || undefined,
        latitude: newLat ?? undefined,
        longitude: newLng ?? undefined,
        descriptionUz: newDescUz.trim() || undefined,
        descriptionRu: newDescRu.trim() || undefined,
        is24Hours: newIs24Hours,
        workingHours: newIs24Hours ? undefined : newWorkingHours,
        specialtyIds: newSpecialtyIds,
        adminFirstName: newAdminFirstName.trim(),
        adminLastName: newAdminLastName.trim(),
        adminPhone: newAdminPhone.trim(),
        adminLogin: newAdminLogin.trim() || newName.trim(),
        adminPassword: newAdminPassword.trim() || undefined,
      });

      setCreatedCredentials({
        clinicName: res.hospital.name,
        adminName: res.admin.fullName,
        adminLogin: res.admin.login || res.hospital.name,
        adminPhone: res.admin.phone,
        temporaryPassword: res.temporaryPassword,
      });
      setCopiedPwd(false);
      setShowAddModal(false);
      setNewName('');
      setNewPhone('');
      setNewStir('');
      setNewAddress('');
      setNewDescUz('');
      setNewDescRu('');
      setNewAdminFirstName('');
      setNewAdminLastName('');
      setNewAdminPhone('');
      setNewAdminLogin('');
      setAdminLoginTouched(false);
      setNewAdminPassword('');
      setShowNewAdminPwd(false);
      setNewSpecialtyIds([]);
      setNewIs24Hours(false);
      setNewWorkingHours(DEFAULT_WORKING_HOURS);
      showToast(t('superAdmin.clinicCreated'));
      await Promise.all([loadHospitals(), loadDashboard()]);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSavingClinic(false);
    }
  };

  const openEditModal = (h: SuperAdminHospitalItem) => {
    setEditingClinic(h);
    setEditName(h.name || '');
    setEditPhone(h.phone || '');
    setEditStir(h.stir || '');
    setEditAddress(h.address || '');
    setEditRegion(h.region || '');
    setEditDistrict(h.district || '');
    setEditLat(h.latitude ?? null);
    setEditLng(h.longitude ?? null);
    setEditDescUz(h.descriptionUz || '');
    setEditDescRu(h.descriptionRu || '');
    setEditIs24Hours(Boolean(h.is24Hours));
    setEditWorkingHours(h.workingHours || DEFAULT_WORKING_HOURS);
    setEditSpecialtyIds(h.specialtyIds || []);
  };

  const handleSaveEditClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClinic) return;
    setSavingClinic(true);
    setErrorMsg('');
    try {
      await adminApi.updateSuperAdminHospital(editingClinic.id, {
        name: editName.trim(),
        phone: editPhone.trim(),
        stir: editStir.trim() || undefined,
        address: editAddress.trim(),
        region: editRegion.trim() || undefined,
        district: editDistrict.trim() || undefined,
        latitude: editLat ?? undefined,
        longitude: editLng ?? undefined,
        descriptionUz: editDescUz.trim() || undefined,
        descriptionRu: editDescRu.trim() || undefined,
        is24Hours: editIs24Hours,
        workingHours: editIs24Hours ? undefined : editWorkingHours,
        specialtyIds: editSpecialtyIds,
      });
      setEditingClinic(null);
      showToast(t('superAdmin.clinicUpdated'));
      await loadHospitals();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    } finally {
      setSavingClinic(false);
    }
  };

  const handleStatusChange = async (h: SuperAdminHospitalItem, nextStatus: HospitalStatus) => {
    if (nextStatus === 'REJECTED') {
      setRejectTarget(h);
      setRejectReason(h.rejectionReason || '');
      return;
    }
    setErrorMsg('');
    try {
      await adminApi.updateSuperAdminHospitalStatus(h.id, nextStatus);
      showToast(t('superAdmin.statusUpdated'));
      await Promise.all([loadHospitals(), loadDashboard()]);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !rejectReason.trim()) return;
    setErrorMsg('');
    try {
      await adminApi.updateSuperAdminHospitalStatus(
        rejectTarget.id,
        'REJECTED',
        rejectReason.trim(),
      );
      setRejectTarget(null);
      setRejectReason('');
      showToast(t('superAdmin.statusUpdated'));
      await Promise.all([loadHospitals(), loadDashboard()]);
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleAddSpecialty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!specNameUz.trim() || !specNameRu.trim()) return;
    setErrorMsg('');
    try {
      await adminApi.createSuperAdminSpecialty({
        nameUz: specNameUz.trim(),
        nameRu: specNameRu.trim(),
      });
      setSpecNameUz('');
      setSpecNameRu('');
      showToast(t('superAdmin.specialtyAdded'));
      await loadSpecialties();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleSaveSpecialty = async (id: string) => {
    setErrorMsg('');
    try {
      await adminApi.updateSuperAdminSpecialty(id, {
        nameUz: editSpecUz.trim(),
        nameRu: editSpecRu.trim(),
      });
      setEditingSpecId(null);
      showToast(t('superAdmin.specialtyUpdated'));
      await loadSpecialties();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleToggleSpecialtyActive = async (spec: Specialty) => {
    try {
      await adminApi.updateSuperAdminSpecialty(spec.id, { isActive: !spec.isActive });
      await loadSpecialties();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const handleDeleteSpecialty = async (id: string) => {
    if (!window.confirm(t('superAdmin.confirmDeleteSpecialty'))) return;
    try {
      await adminApi.deleteSuperAdminSpecialty(id);
      showToast(t('superAdmin.specialtyDeleted'));
      await loadSpecialties();
    } catch (err: any) {
      setErrorMsg(err.message || t('common.error'));
    }
  };

  const statusBadgeClass = (st?: HospitalStatus) => {
    switch (st) {
      case 'ACTIVE':
        return 'badge-success';
      case 'PENDING':
        return 'badge-warning';
      case 'SUSPENDED':
      case 'REJECTED':
        return 'badge-error';
      default:
        return 'badge-info';
    }
  };

  const toggleSpecId = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const renderWorkingHoursEditor = (
    hours: WorkingHoursMap,
    setHours: (val: WorkingHoursMap) => void,
    is24: boolean,
    setIs24: (val: boolean) => void,
  ) => (
    <div style={{ marginTop: '12px', padding: '12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid var(--color-border)' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '13px', marginBottom: is24 ? 0 : '10px', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={is24}
          onChange={(e) => setIs24(e.target.checked)}
        />
        {t('clinicProfile.is24Hours')}
      </label>

      {!is24 && (
        <div style={{ display: 'grid', gap: '6px' }}>
          {WEEKDAYS.map((day) => {
            const d = hours[day] || { open: '08:00', close: '18:00', closed: false };
            return (
              <div
                key={day}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '110px 80px 1fr 1fr',
                  gap: '8px',
                  alignItems: 'center',
                  fontSize: '12px',
                }}
              >
                <span style={{ fontWeight: 600 }}>{t(`weekdays.${day}`)}</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(d.closed)}
                    onChange={(e) =>
                      setHours({
                        ...hours,
                        [day]: { ...d, closed: e.target.checked },
                      })
                    }
                  />
                  {t('clinicProfile.closedDay')}
                </label>
                <input
                  type="time"
                  className="form-input"
                  style={{ padding: '4px 8px', fontSize: '12px' }}
                  disabled={Boolean(d.closed)}
                  value={d.open || '08:00'}
                  onChange={(e) =>
                    setHours({
                      ...hours,
                      [day]: { ...d, open: e.target.value },
                    })
                  }
                />
                <input
                  type="time"
                  className="form-input"
                  style={{ padding: '4px 8px', fontSize: '12px' }}
                  disabled={Boolean(d.closed)}
                  value={d.close || '18:00'}
                  onChange={(e) =>
                    setHours({
                      ...hours,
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
  );

  return (
    <div className="admin-layout">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">S+</div>
          <div>
            <div className="brand-title">SmartFlow</div>
            <div className="brand-sub" style={{ color: 'var(--color-primary)', fontWeight: 700 }}>
              {t('roles.SUPER_ADMIN')}
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`nav-link ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => { setActiveTab('dashboard'); setSidebarOpen(false); }}
          >
            <LayoutDashboard size={18} />
            {t('superAdmin.nav.dashboard')}
          </button>
          <button
            type="button"
            className={`nav-link ${activeTab === 'clinics' ? 'active' : ''}`}
            onClick={() => { setActiveTab('clinics'); setSidebarOpen(false); }}
          >
            <Building2 size={18} />
            {t('superAdmin.nav.clinics')}
          </button>
          <button
            type="button"
            className={`nav-link ${activeTab === 'specialties' ? 'active' : ''}`}
            onClick={() => { setActiveTab('specialties'); setSidebarOpen(false); }}
          >
            <Stethoscope size={18} />
            {t('superAdmin.nav.specialties')}
          </button>
          <button
            type="button"
            className={`nav-link ${activeTab === 'auditLogs' ? 'active' : ''}`}
            onClick={() => { setActiveTab('auditLogs'); setSidebarOpen(false); }}
          >
            <FileText size={18} />
            {t('superAdmin.nav.auditLogs')}
          </button>
        </nav>

        <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
          <button
            type="button"
            className="btn"
            style={{ width: '100%', background: '#FEE2E2', color: '#B91C1C', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            onClick={onLogout}
          >
            <LogOut size={16} />
            {t('auth.logout')}
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Menu"
            >
              <Menu size={20} />
            </button>
            <div className="topbar-hospital-name">
              <ShieldCheck size={20} color="var(--color-primary)" />
              {t('superAdmin.dashboardTitle')}
            </div>
          </div>

          <div className="topbar-actions">
            <PwaInstallButton />
            <div className="lang-switch">
              <button type="button" className={`lang-btn ${lang === 'uz' ? 'active' : ''}`} onClick={() => setLang('uz')}>
                UZ
              </button>
              <button type="button" className={`lang-btn ${lang === 'ru' ? 'active' : ''}`} onClick={() => setLang('ru')}>
                RU
              </button>
            </div>
            <button
              type="button"
              className="user-badge user-badge-clickable"
              onClick={() => setShowAvatarModal(true)}
              title={t('avatar.clickToChange')}
            >
              <div className="user-avatar" style={{ overflow: 'hidden' }}>
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.fullName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  user.fullName.charAt(0)
                )}
              </div>
              <div className="user-name-col" style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-heading)' }}>
                  {user.fullName}
                </div>
                <span className="role-pill">{t('roles.SUPER_ADMIN')}</span>
              </div>
              <Camera size={14} color="#64748B" />
            </button>
          </div>
        </header>

        {showAvatarModal && (
          <div className="modal-overlay" onClick={() => setShowAvatarModal(false)}>
            <div className="modal-content" style={{ maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3 className="modal-title">{t('avatar.modalTitle')}</h3>
                <button type="button" onClick={() => setShowAvatarModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}>
                  <X size={20} />
                </button>
              </div>
              <AvatarUploader
                fullName={user.fullName}
                avatarUrl={user.avatarUrl}
                size={88}
                onUploaded={async () => {
                  await onUserUpdated?.();
                  setShowAvatarModal(false);
                  showToast(t('avatar.saved'));
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
            </div>
          </div>
        )}

        <div className="admin-content">
        {errorMsg && (
          <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'var(--color-error-bg)', color: 'var(--color-error)', marginBottom: '16px', fontSize: '13px', display: 'flex', justifyContent: 'space-between' }}>
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
              <X size={16} />
            </button>
          </div>
        )}

        {successMsg && (
          <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#DCFCE7', color: '#166534', marginBottom: '16px', fontSize: '13px', fontWeight: 600 }}>
            {successMsg}
          </div>
        )}

        {createdCredentials && (
          <div
            style={{
              padding: '16px 20px',
              borderRadius: '12px',
              background: '#ECFDF5',
              border: '1px solid #10B981',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <div style={{ fontWeight: 800, color: '#065F46', fontSize: '15px', marginBottom: '4px' }}>
                  {t('superAdmin.credentialsReadyTitle')}
                </div>
                <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#047857' }}>
                  {t('superAdmin.credentialsReadyDesc')}
                </p>
                <div style={{ fontSize: '13px', color: '#064E3B', lineHeight: 1.8 }}>
                  <div><strong>{t('superAdmin.clinicName')}:</strong> {createdCredentials.clinicName}</div>
                  <div><strong>{t('superAdmin.adminName')}:</strong> {createdCredentials.adminName} ({createdCredentials.adminPhone})</div>
                  <div>
                    <strong>{t('superAdmin.adminLogin')}:</strong>{' '}
                    <code style={{ padding: '2px 8px', borderRadius: '6px', background: '#fff', fontWeight: 700 }}>
                      {createdCredentials.adminLogin}
                    </code>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                    <strong>{t('auth.password')}:</strong>
                    <code style={{ padding: '4px 10px', borderRadius: '6px', background: '#fff', fontSize: '14px', fontWeight: 800, letterSpacing: '0.5px' }}>
                      {createdCredentials.temporaryPassword}
                    </code>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '4px 10px', fontSize: '12px', background: '#fff' }}
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          `Login: ${createdCredentials.adminLogin}\nParol: ${createdCredentials.temporaryPassword}`,
                        );
                        setCopiedPwd(true);
                      }}
                    >
                      {copiedPwd ? <Check size={14} /> : <Copy size={14} />}
                      {copiedPwd ? t('superAdmin.copied') : t('superAdmin.copy')}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065F46' }}
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}

        {/* ── DASHBOARD ── */}
        {activeTab === 'dashboard' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: 'var(--color-heading)' }}>
                  {t('superAdmin.dashboardTitle')}
                </h1>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--color-text-secondary)' }}>
                  {t('superAdmin.dashboardSubtitle')}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  setActiveTab('clinics');
                  setShowAddModal(true);
                }}
              >
                <Plus size={16} />
                {t('superAdmin.addClinic')}
              </button>
            </div>

            {dashboard && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
                <div className="stat-card">
                  <div className="stat-label">{t('superAdmin.stats.totalClinics')}</div>
                  <div className="stat-value">{dashboard.clinics.total}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ color: '#15803D' }}>{t('hospitalStatus.ACTIVE')}</div>
                  <div className="stat-value" style={{ color: '#15803D' }}>{dashboard.clinics.ACTIVE}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ color: '#B45309' }}>{t('hospitalStatus.PENDING')}</div>
                  <div className="stat-value" style={{ color: '#B45309' }}>{dashboard.clinics.PENDING}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ color: '#B91C1C' }}>{t('hospitalStatus.SUSPENDED')}</div>
                  <div className="stat-value" style={{ color: '#B91C1C' }}>{dashboard.clinics.SUSPENDED}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ color: '#7F1D1D' }}>{t('hospitalStatus.REJECTED')}</div>
                  <div className="stat-value" style={{ color: '#7F1D1D' }}>{dashboard.clinics.REJECTED}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Users size={14} /> {t('superAdmin.stats.patients')}
                  </div>
                  <div className="stat-value">{dashboard.patientsCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CalendarDays size={14} /> {t('superAdmin.stats.appointments')}
                  </div>
                  <div className="stat-value">{dashboard.appointmentsCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Stethoscope size={14} /> {t('superAdmin.stats.doctors')}
                  </div>
                  <div className="stat-value">{dashboard.doctorsCount}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── CLINICS LIST ── */}
        {activeTab === 'clinics' && (
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: 'var(--color-heading)' }}>
                {t('superAdmin.nav.clinics')}
              </h1>
              <button
                type="button"
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => setShowAddModal(true)}
              >
                <Plus size={16} />
                {t('superAdmin.addClinic')}
              </button>
            </div>

            <div className="card" style={{ marginBottom: '16px', padding: '14px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {['', 'ACTIVE', 'PENDING', 'SUSPENDED', 'REJECTED'].map((st) => (
                    <button
                      key={st || 'ALL'}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className="btn"
                      style={{
                        padding: '6px 12px',
                        fontSize: '12px',
                        background: statusFilter === st ? 'var(--color-primary)' : '#F1F5F9',
                        color: statusFilter === st ? '#fff' : 'var(--color-heading)',
                      }}
                    >
                      {st ? t(`hospitalStatus.${st}`) : t('common.all')}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadHospitals(statusFilter, searchQuery);
                  }}
                  style={{ display: 'flex', gap: '6px' }}
                >
                  <input
                    type="text"
                    className="form-input"
                    placeholder={t('superAdmin.searchClinics')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{ minWidth: '220px' }}
                  />
                  <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Search size={15} />
                  </button>
                </form>
              </div>
            </div>

            {loading ? (
              <p style={{ color: 'var(--color-text-secondary)' }}>{t('common.loading')}</p>
            ) : hospitals.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                {t('superAdmin.noClinics')}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '12px' }}>
                {hospitals.map((h) => (
                  <div key={h.id} className="card" style={{ padding: '16px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '12px' }}>
                      <div style={{ flex: '1 1 320px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--color-heading)' }}>
                            {h.name}
                          </h3>
                          <span className={`badge ${statusBadgeClass(h.status)}`}>
                            {h.status ? t(`hospitalStatus.${h.status}`) : ''}
                          </span>
                          {h.createdBySuperAdmin && (
                            <span className="badge badge-info" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <ShieldCheck size={12} /> {h.verificationMethod || 'JOYIDA'}
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginTop: '6px', lineHeight: 1.6 }}>
                          <div>
                            {h.region ? `${h.region}, ` : ''}{h.district ? `${h.district} — ` : ''}{h.address || '—'}
                          </div>
                          <div>
                            {t('admin.phone')}: <strong>{h.phone || '—'}</strong>
                            {h.stir ? ` · STIR: ${h.stir}` : ''}
                            {h.is24Hours ? ` · ${t('clinicProfile.is24Hours')}` : ''}
                          </div>
                          {h.admin && (
                            <div>
                              {t('roles.HOSPITAL_ADMIN')}: <strong>{h.admin.fullName}</strong> ({h.admin.phone}
                              {h.admin.login ? ` · Login: ${h.admin.login}` : ''})
                            </div>
                          )}
                          {h.status === 'REJECTED' && h.rejectionReason && (
                            <div style={{ color: 'var(--color-error)', marginTop: '4px' }}>
                              {t('superAdmin.rejectionReason')}: {h.rejectionReason}
                            </div>
                          )}
                        </div>

                        {h.specialties && h.specialties.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                            {h.specialties.map((s) => (
                              <span
                                key={s.id}
                                style={{
                                  fontSize: '11px',
                                  padding: '3px 8px',
                                  borderRadius: '999px',
                                  background: '#ECFEFF',
                                  color: '#0E7490',
                                  fontWeight: 600,
                                }}
                              >
                                {lang === 'uz' ? s.nameUz : s.nameRu}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                        <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                          {t('superAdmin.stats.doctors')}: <strong>{h.doctorsCount}</strong> · {t('superAdmin.stats.appointments')}: <strong>{h.appointmentsCount}</strong>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '6px 10px', fontSize: '12px', background: '#F1F5F9', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            onClick={() => openEditModal(h)}
                          >
                            <Edit3 size={13} />
                            {t('superAdmin.edit')}
                          </button>
                          {h.status !== 'ACTIVE' && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '6px 10px', fontSize: '12px', background: '#DCFCE7', color: '#166534' }}
                              onClick={() => handleStatusChange(h, 'ACTIVE')}
                            >
                              {t('superAdmin.activate')}
                            </button>
                          )}
                          {h.status !== 'SUSPENDED' && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '6px 10px', fontSize: '12px', background: '#FEF3C7', color: '#92400E' }}
                              onClick={() => handleStatusChange(h, 'SUSPENDED')}
                            >
                              {t('superAdmin.suspend')}
                            </button>
                          )}
                          {h.status !== 'REJECTED' && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '6px 10px', fontSize: '12px', background: '#FEE2E2', color: '#991B1B' }}
                              onClick={() => handleStatusChange(h, 'REJECTED')}
                            >
                              {t('superAdmin.reject')}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '6px 10px', fontSize: '12px', background: '#DC2626', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            onClick={() => handleDeleteClinic(h)}
                          >
                            <Trash2 size={13} />
                            {t('superAdmin.deleteClinic')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── SPECIALTIES CATALOG CRUD ── */}
        {activeTab === 'specialties' && (
          <div>
            <h1 style={{ margin: '0 0 16px', fontSize: '22px', fontWeight: 800, color: 'var(--color-heading)' }}>
              {t('superAdmin.nav.specialties')}
            </h1>

            <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
              <form
                onSubmit={handleAddSpecialty}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '10px', alignItems: 'end' }}
              >
                <div>
                  <label className="form-label">{t('services.nameUz')}</label>
                  <input
                    type="text"
                    className="form-input"
                    style={{ width: '100%' }}
                    value={specNameUz}
                    onChange={(e) => setSpecNameUz(e.target.value)}
                    placeholder="Stomatologiya"
                    required
                  />
                </div>
                <div>
                  <label className="form-label">{t('services.nameRu')}</label>
                  <input
                    type="text"
                    className="form-input"
                    style={{ width: '100%' }}
                    value={specNameRu}
                    onChange={(e) => setSpecNameRu(e.target.value)}
                    placeholder="Стоматология"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Plus size={16} />
                  {t('superAdmin.addSpecialty')}
                </button>
              </form>
            </div>

            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('services.nameUz')}</th>
                    <th>{t('services.nameRu')}</th>
                    <th>{t('common.status')}</th>
                    <th>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {specialties.map((spec) => (
                    <tr key={spec.id}>
                      <td>
                        {editingSpecId === spec.id ? (
                          <input
                            type="text"
                            className="form-input"
                            value={editSpecUz}
                            onChange={(e) => setEditSpecUz(e.target.value)}
                          />
                        ) : (
                          spec.nameUz
                        )}
                      </td>
                      <td>
                        {editingSpecId === spec.id ? (
                          <input
                            type="text"
                            className="form-input"
                            value={editSpecRu}
                            onChange={(e) => setEditSpecRu(e.target.value)}
                          />
                        ) : (
                          spec.nameRu
                        )}
                      </td>
                      <td>
                        <span className={`badge ${spec.isActive ? 'badge-success' : 'badge-error'}`}>
                          {spec.isActive ? t('common.active') : t('common.inactive')}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          {editingSpecId === spec.id ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '4px 10px', fontSize: '12px' }}
                                onClick={() => handleSaveSpecialty(spec.id)}
                              >
                                {t('common.save')}
                              </button>
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '4px 10px', fontSize: '12px', background: '#F1F5F9' }}
                                onClick={() => setEditingSpecId(null)}
                              >
                                {t('common.cancel')}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '4px 10px', fontSize: '12px', background: '#F1F5F9' }}
                                onClick={() => {
                                  setEditingSpecId(spec.id);
                                  setEditSpecUz(spec.nameUz);
                                  setEditSpecRu(spec.nameRu);
                                }}
                              >
                                <Edit3 size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '4px 10px', fontSize: '12px', background: '#FEF3C7', color: '#92400E' }}
                                onClick={() => handleToggleSpecialtyActive(spec)}
                              >
                                {spec.isActive ? t('common.inactive') : t('common.active')}
                              </button>
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '4px 10px', fontSize: '12px', background: '#FEE2E2', color: '#B91C1C' }}
                                onClick={() => handleDeleteSpecialty(spec.id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── AUDIT LOGS ── */}
        {activeTab === 'auditLogs' && (
          <div>
            <h1 style={{ margin: '0 0 16px', fontSize: '22px', fontWeight: 800, color: 'var(--color-heading)' }}>
              {t('audit.title')}
            </h1>
            <div className="card" style={{ padding: 0, overflow: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('audit.date')}</th>
                    <th>{t('audit.actor')}</th>
                    <th>{t('audit.action')}</th>
                    <th>{t('superAdmin.clinicName')}</th>
                    <th>{t('audit.resource')}</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
                        {t('audit.noLogs')}
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td>
                          {log.actor?.fullName || log.actorId || '—'}{' '}
                          {log.actorRole ? <span className="badge badge-info">{log.actorRole}</span> : null}
                        </td>
                        <td style={{ fontWeight: 600, fontSize: '12px' }}>{log.action}</td>
                        <td>{log.hospital?.name || '—'}</td>
                        <td style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                          {log.details ? JSON.stringify(log.details) : log.resourceId || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* ── ADD CLINIC MODAL ── */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '720px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                {t('superAdmin.addClinicTitle')}
              </h2>
              <button type="button" onClick={() => setShowAddModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddClinic}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">{t('superAdmin.clinicName')} *</label>
                  <input
                    className="form-input"
                    style={{ width: '100%' }}
                    value={newName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewName(val);
                      if (!adminLoginTouched) {
                        setNewAdminLogin(val);
                      }
                    }}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('admin.phone')} *</label>
                  <input className="form-input" style={{ width: '100%' }} placeholder="+998622241122" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label">STIR (9 raqam)</label>
                  <input className="form-input" style={{ width: '100%' }} placeholder="305123456" maxLength={9} value={newStir} onChange={(e) => setNewStir(e.target.value.replace(/\D/g, ''))} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('admin.address')} *</label>
                  <input className="form-input" style={{ width: '100%' }} value={newAddress} onChange={(e) => setNewAddress(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.region')}</label>
                  <input className="form-input" style={{ width: '100%' }} value={newRegion} onChange={(e) => setNewRegion(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.district')}</label>
                  <input className="form-input" style={{ width: '100%' }} value={newDistrict} onChange={(e) => setNewDistrict(e.target.value)} />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '8px' }}>
                <label className="form-label">{t('clinicProfile.locationOnMap')}</label>
                <MapPicker
                  latitude={newLat}
                  longitude={newLng}
                  onChange={(lat, lng) => {
                    setNewLat(lat);
                    setNewLng(lng);
                  }}
                  lang={lang}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.descriptionUz')}</label>
                  <textarea className="form-input" style={{ width: '100%', minHeight: '60px' }} value={newDescUz} onChange={(e) => setNewDescUz(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.descriptionRu')}</label>
                  <textarea className="form-input" style={{ width: '100%', minHeight: '60px' }} value={newDescRu} onChange={(e) => setNewDescRu(e.target.value)} />
                </div>
              </div>

              {renderWorkingHoursEditor(newWorkingHours, setNewWorkingHours, newIs24Hours, setNewIs24Hours)}

              <div style={{ marginTop: '12px' }}>
                <label className="form-label">{t('superAdmin.selectSpecialties')}</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {specialties.filter((s) => s.isActive).map((s) => (
                    <label
                      key={s.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '5px 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--color-border)',
                        background: newSpecialtyIds.includes(s.id) ? '#ECFEFF' : '#fff',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={newSpecialtyIds.includes(s.id)}
                        onChange={() => toggleSpecId(newSpecialtyIds, s.id, setNewSpecialtyIds)}
                      />
                      {lang === 'uz' ? s.nameUz : s.nameRu}
                    </label>
                  ))}
                </div>
              </div>

              <hr style={{ margin: '18px 0', border: 'none', borderTop: '1px solid var(--color-border)' }} />
              <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 700 }}>
                {t('superAdmin.clinicAdminSection')}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div className="form-group">
                  <label className="form-label">{t('superAdmin.adminFirstName')} *</label>
                  <input className="form-input" style={{ width: '100%' }} value={newAdminFirstName} onChange={(e) => setNewAdminFirstName(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('superAdmin.adminLastName')} *</label>
                  <input className="form-input" style={{ width: '100%' }} value={newAdminLastName} onChange={(e) => setNewAdminLastName(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('superAdmin.adminPhone')} *</label>
                  <input className="form-input" style={{ width: '100%' }} placeholder="+998901234567" value={newAdminPhone} onChange={(e) => setNewAdminPhone(e.target.value)} required />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '8px' }}>
                <div className="form-group">
                  <label className="form-label">{t('superAdmin.adminLogin')} *</label>
                  <input
                    className="form-input"
                    style={{ width: '100%' }}
                    placeholder={newName || 'Shifo Med'}
                    value={newAdminLogin}
                    onChange={(e) => {
                      setAdminLoginTouched(true);
                      setNewAdminLogin(e.target.value);
                    }}
                    required
                  />
                </div>
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label">{t('superAdmin.adminPassword')} *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setNewAdminPassword(generateClientPassword());
                        setShowNewAdminPwd(true);
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                    >
                      {t('superAdmin.generatePassword')}
                    </button>
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showNewAdminPwd ? 'text' : 'password'}
                      className="form-input"
                      style={{ width: '100%', paddingRight: '38px' }}
                      minLength={8}
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewAdminPwd((v) => !v)}
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', display: 'flex' }}
                    >
                      {showNewAdminPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '18px' }}>
                <button type="button" className="btn" style={{ background: '#F1F5F9' }} onClick={() => setShowAddModal(false)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingClinic}>
                  {savingClinic ? t('common.loading') : t('superAdmin.createClinicBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── EDIT CLINIC MODAL ── */}
      {editingClinic && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '16px',
              maxWidth: '720px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                {t('superAdmin.editClinicTitle')}
              </h2>
              <button type="button" onClick={() => setEditingClinic(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEditClinic}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">{t('superAdmin.clinicName')} *</label>
                  <input className="form-input" style={{ width: '100%' }} value={editName} onChange={(e) => setEditName(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('admin.phone')}</label>
                  <input className="form-input" style={{ width: '100%' }} value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">STIR</label>
                  <input className="form-input" style={{ width: '100%' }} maxLength={9} value={editStir} onChange={(e) => setEditStir(e.target.value.replace(/\D/g, ''))} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('admin.address')}</label>
                  <input className="form-input" style={{ width: '100%' }} value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.region')}</label>
                  <input className="form-input" style={{ width: '100%' }} value={editRegion} onChange={(e) => setEditRegion(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.district')}</label>
                  <input className="form-input" style={{ width: '100%' }} value={editDistrict} onChange={(e) => setEditDistrict(e.target.value)} />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '8px' }}>
                <label className="form-label">{t('clinicProfile.locationOnMap')}</label>
                <MapPicker
                  latitude={editLat}
                  longitude={editLng}
                  onChange={(lat, lng) => {
                    setEditLat(lat);
                    setEditLng(lng);
                  }}
                  lang={lang}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.descriptionUz')}</label>
                  <textarea className="form-input" style={{ width: '100%', minHeight: '60px' }} value={editDescUz} onChange={(e) => setEditDescUz(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('clinicProfile.descriptionRu')}</label>
                  <textarea className="form-input" style={{ width: '100%', minHeight: '60px' }} value={editDescRu} onChange={(e) => setEditDescRu(e.target.value)} />
                </div>
              </div>

              {renderWorkingHoursEditor(editWorkingHours, setEditWorkingHours, editIs24Hours, setEditIs24Hours)}

              <div style={{ marginTop: '12px' }}>
                <label className="form-label">{t('superAdmin.selectSpecialties')}</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {specialties.filter((s) => s.isActive).map((s) => (
                    <label
                      key={s.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '5px 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--color-border)',
                        background: editSpecialtyIds.includes(s.id) ? '#ECFEFF' : '#fff',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={editSpecialtyIds.includes(s.id)}
                        onChange={() => toggleSpecId(editSpecialtyIds, s.id, setEditSpecialtyIds)}
                      />
                      {lang === 'uz' ? s.nameUz : s.nameRu}
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '18px' }}>
                <button type="button" className="btn" style={{ background: '#F1F5F9' }} onClick={() => setEditingClinic(null)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingClinic}>
                  {savingClinic ? t('common.loading') : t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── REJECT REASON MODAL ── */}
      {rejectTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
        >
          <div style={{ background: '#fff', borderRadius: '16px', maxWidth: '460px', width: '100%', padding: '24px' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 800 }}>
              {t('superAdmin.rejectClinicTitle')}: {rejectTarget.name}
            </h3>
            <form onSubmit={handleConfirmReject}>
              <div className="form-group">
                <label className="form-label">{t('superAdmin.rejectionReason')} *</label>
                <textarea
                  className="form-input"
                  style={{ width: '100%', minHeight: '90px' }}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn" style={{ background: '#F1F5F9' }} onClick={() => setRejectTarget(null)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn" style={{ background: '#DC2626', color: '#fff' }}>
                  {t('superAdmin.reject')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
