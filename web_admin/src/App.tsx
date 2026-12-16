import React, { useState, useEffect } from 'react';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { adminApi } from './api/client';
import type {
  Appointment,
  Doctor,
  ServiceItem,
  HospitalInfo,
  AuditLogItem,
  ScheduleTemplate,
  ScheduleException,
  AvailabilitySlot,
} from './api/types';
import {
  LayoutDashboard,
  CalendarDays,
  CalendarPlus,
  Clock,
  BriefcaseMedical,
  FileText,
  Settings,
  LogOut,
  Hospital,
  Plus,
  Trash2,
  X,
  Radio,
  Users,
  Eye,
  EyeOff,
  UserCheck,
  BarChart3,
  Ticket,
  Menu,
  Camera,
} from 'lucide-react';
import { QueueView } from './components/QueueView';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { ForceChangePasswordView } from './components/ForceChangePasswordView';
import { ClinicProfileTab } from './components/ClinicProfileTab';
import { ClinicStaffTab } from './components/ClinicStaffTab';
import { DoctorProfileTab } from './components/DoctorProfileTab';
import { ClinicMonitoringTab } from './components/ClinicMonitoringTab';
import { ReceptionDeskTab } from './components/ReceptionDeskTab';
import { PwaInstallButton } from './components/PwaInstallButton';
import { AvatarUploader } from './components/AvatarUploader';

type NavTab =
  | 'dashboard'
  | 'monitoring'
  | 'reception'
  | 'queue'
  | 'appointments'
  | 'newBooking'
  | 'schedule'
  | 'services'
  | 'staff'
  | 'auditLogs'
  | 'settings'
  | 'myProfile';

function AdminMain() {
  const { lang, setLang, t } = useLanguage();
  const { user, isSuperPortal, login, setStaffUser, logout, refreshUser, loading: authLoading } = useAdminAuth();

  // Navigation
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const selectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSidebarOpen(false);
  };

  // Shared Data
  const [hospital, setHospital] = useState<HospitalInfo | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Filters
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0],
  );
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState<string>('');

  // Reschedule Modal
  const [rescheduleAppt, setRescheduleAppt] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlots, setRescheduleSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedNewSlot, setSelectedNewSlot] = useState<AvailabilitySlot | null>(null);
  const [rescheduleLoading, setRescheduleLoading] = useState(false);

  // New Booking State (Registrar / Admin)
  const [bookingDoctorId, setBookingDoctorId] = useState('');
  const [bookingServiceId, setBookingServiceId] = useState('');
  const [bookingDate, setBookingDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [bookingSlots, setBookingSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedBookingSlot, setSelectedBookingSlot] = useState<AvailabilitySlot | null>(null);
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  // Schedule Management State (Admin)
  const [scheduleDoctorId, setScheduleDoctorId] = useState('');
  const [scheduleTemplates, setScheduleTemplates] = useState<ScheduleTemplate[]>([]);
  const [scheduleExceptions, setScheduleExceptions] = useState<ScheduleException[]>([]);
  const [newTemplateDay, setNewTemplateDay] = useState(1);
  const [newTemplateStart, setNewTemplateStart] = useState('09:00');
  const [newTemplateEnd, setNewTemplateEnd] = useState('17:00');
  const [newTemplateDuration, setNewTemplateDuration] = useState(20);

  // Exception Form
  const [newExceptionDate, setNewExceptionDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [newExceptionType, setNewExceptionType] = useState<'DAY_OFF' | 'BREAK' | 'SHORT_DAY' | 'EXTRA_WORKING'>('DAY_OFF');
  const [newExceptionStart, setNewExceptionStart] = useState('');
  const [newExceptionEnd, setNewExceptionEnd] = useState('');
  const [newExceptionReason, setNewExceptionReason] = useState('');

  // Services Management State (Admin)
  const [newServiceNameUz, setNewServiceNameUz] = useState('');
  const [newServiceNameRu, setNewServiceNameRu] = useState('');
  const [newServicePrice, setNewServicePrice] = useState<string>('');
  const [newServiceDuration, setNewServiceDuration] = useState(20);

  // Audit Logs State (Admin)
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  // Login Form State
  const [loginMode, setLoginMode] = useState<'telegram' | 'password'>('password');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [staffFullName, setStaffFullName] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [tgToken, setTgToken] = useState<string | null>(null);
  const [tgBotUrl, setTgBotUrl] = useState<string | null>(null);
  const [tgWaiting, setTgWaiting] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Telegram Polling for Staff/Doctors
  useEffect(() => {
    if (!tgWaiting || !tgToken) return;

    const timer = setInterval(async () => {
      try {
        const res = await adminApi.verifyVerification({
          token: tgToken,
          fullName: staffFullName.trim() || undefined,
          consentAccepted,
          portal: 'staff',
        });
        if (res.verified && res.user) {
          clearInterval(timer);
          setTgWaiting(false);
          setTgToken(null);
          setStaffUser(res.user);
        }
      } catch (err: any) {
        clearInterval(timer);
        setTgWaiting(false);
        setTgToken(null);
        setLoginError(err.message || 'Telegram tasdiqlashda xatolik');
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [tgWaiting, tgToken, staffFullName, consentAccepted, setStaffUser]);

  // Load Initial Metadata
  useEffect(() => {
    if (user && user.role !== 'SUPER_ADMIN' && !user.mustChangePassword) {
      if (user.role === 'DIRECTOR') {
        setActiveTab('monitoring');
      } else if (user.role === 'REGISTRAR') {
        setActiveTab('reception');
      }

      adminApi.getHospital().then((h) => {
        setHospital(h);
      }).catch(() => null);

      adminApi.getDoctors().then((res) => {
        setDoctors(res.data);
        if (res.data.length > 0) {
          setBookingDoctorId(res.data[0].id);
          setScheduleDoctorId(res.data[0].id);
        } else if (user.role === 'HOSPITAL_ADMIN') {
          // Birinchi kirishda hali shifokor bo'lmasa, to'g'ridan-to'g'ri Doktor qo'shish bo'limini ochish
          setActiveTab('staff');
        }
      }).catch(() => null);

      adminApi.getServices().then(setServices).catch(() => null);
    }
  }, [user]);

  // Load Appointments on Filter Change
  const refreshAppointments = async () => {
    if (!user) return;
    setLoadingData(true);
    setErrorMessage('');
    try {
      if (user.role === 'DOCTOR') {
        // If doctor, find the doctor entity id corresponding to current user
        const currentDoc = doctors.find((d) => d.userId === user.id);
        if (currentDoc) {
          const list = await adminApi.getDoctorAppointments(currentDoc.id, selectedDate);
          setAppointments(list);
        } else {
          const list = await adminApi.getAllAppointments(selectedDate);
          setAppointments(list);
        }
      } else {
        if (selectedDoctorFilter) {
          const list = await adminApi.getDoctorAppointments(selectedDoctorFilter, selectedDate);
          setAppointments(list);
        } else {
          const list = await adminApi.getAllAppointments(selectedDate);
          setAppointments(list);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Xatolik yuz berdi');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (user && user.role !== 'SUPER_ADMIN' && !user.mustChangePassword && (activeTab === 'dashboard' || activeTab === 'appointments')) {
      refreshAppointments();
    }
  }, [user, activeTab, selectedDate, selectedDoctorFilter, doctors]);

  // Load Slots for New Booking
  useEffect(() => {
    if (bookingDoctorId && bookingDate) {
      adminApi.getDoctorAvailability(bookingDoctorId, bookingDate)
        .then((slots) => {
          setBookingSlots(slots.filter((s) => s.available));
          setSelectedBookingSlot(null);
        })
        .catch(() => setBookingSlots([]));
    }
  }, [bookingDoctorId, bookingDate]);

  // Load Slots for Reschedule
  useEffect(() => {
    if (rescheduleAppt && rescheduleDate) {
      adminApi.getDoctorAvailability(rescheduleAppt.doctorId, rescheduleDate)
        .then((slots) => {
          setRescheduleSlots(slots.filter((s) => s.available));
          setSelectedNewSlot(null);
        })
        .catch(() => setRescheduleSlots([]));
    }
  }, [rescheduleAppt, rescheduleDate]);

  // Load Schedules for Selected Doctor
  const refreshDoctorSchedules = async (docId: string) => {
    if (!docId) return;
    try {
      const [tmpl, exc] = await Promise.all([
        adminApi.getDoctorScheduleTemplates(docId),
        adminApi.getDoctorScheduleExceptions(docId),
      ]);
      setScheduleTemplates(tmpl);
      setScheduleExceptions(exc);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (activeTab === 'schedule' && scheduleDoctorId) {
      refreshDoctorSchedules(scheduleDoctorId);
    }
  }, [activeTab, scheduleDoctorId]);

  // Load Audit Logs
  useEffect(() => {
    if (
      activeTab === 'auditLogs' &&
      (user?.role === 'HOSPITAL_ADMIN' || user?.role === 'DIRECTOR' || user?.role === 'SUPER_ADMIN')
    ) {
      adminApi.getAuditLogs(30).then(setAuditLogs).catch(() => null);
    }
  }, [activeTab, user]);

  // Handle Login Submit
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginSubmitting(true);
    setLoginError('');
    try {
      await login(loginPhone, loginPassword);
    } catch (err: any) {
      setLoginError(err.message || 'Kirishda xatolik. Telefon yoki parol noto\'g\'ri.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  // Handle Cancel Appointment
  const handleCancelAppt = async (apptId: string) => {
    if (!window.confirm(t('appointments.confirmCancel'))) return;
    try {
      await adminApi.cancelAppointment(apptId, 'Admin paneldan bekor qilindi');
      setSuccessMessage(t('appointments.cancelSuccess'));
      refreshAppointments();
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: any) {
      alert(err.message || 'Xatolik');
    }
  };

  // Handle Reschedule Appointment
  const handleRescheduleSubmit = async () => {
    if (!rescheduleAppt || !selectedNewSlot) return;
    setRescheduleLoading(true);
    try {
      await adminApi.rescheduleAppointment(
        rescheduleAppt.id,
        selectedNewSlot.start,
        selectedNewSlot.end,
        'Registrator tomonidan ko\'chirildi',
      );
      setSuccessMessage(t('appointments.rescheduleSuccess'));
      setRescheduleAppt(null);
      refreshAppointments();
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: any) {
      alert(err.message || 'Ko\'chirishda xatolik');
    } finally {
      setRescheduleLoading(false);
    }
  };

  // Handle Create Booking Submit
  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDoctorId || !selectedBookingSlot) {
      alert('Shifokor va bo\'sh slotni tanlang!');
      return;
    }
    setBookingSubmitting(true);
    try {
      await adminApi.createAppointment({
        doctorId: bookingDoctorId,
        serviceId: bookingServiceId || undefined,
        type: 'SCHEDULED',
        scheduledStart: selectedBookingSlot.start,
        scheduledEnd: selectedBookingSlot.end,
        notes: bookingNotes || undefined,
      });
      setSuccessMessage(t('appointments.createdSuccess'));
      setSelectedBookingSlot(null);
      setBookingNotes('');
      // Refresh slots
      const slots = await adminApi.getDoctorAvailability(bookingDoctorId, bookingDate);
      setBookingSlots(slots.filter((s) => s.available));
      setTimeout(() => setSuccessMessage(''), 4000);
    } catch (err: any) {
      alert(err.message || 'Qabul yaratishda xatolik');
    } finally {
      setBookingSubmitting(false);
    }
  };

  // Handle Upsert Schedule Template
  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleDoctorId) return;
    try {
      await adminApi.upsertScheduleTemplate(scheduleDoctorId, {
        dayOfWeek: Number(newTemplateDay),
        startTime: newTemplateStart,
        endTime: newTemplateEnd,
        slotDurationMinutes: Number(newTemplateDuration),
        isActive: true,
      });
      refreshDoctorSchedules(scheduleDoctorId);
      setSuccessMessage(t('schedule.saved'));
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: any) {
      alert(err.message || 'Jadval saqlashda xatolik');
    }
  };

  // Handle Delete Schedule Template
  const handleDeleteTemplate = async (tmplId: string) => {
    if (!scheduleDoctorId) return;
    try {
      await adminApi.deleteScheduleTemplate(scheduleDoctorId, tmplId);
      refreshDoctorSchedules(scheduleDoctorId);
    } catch (err: any) {
      alert(err.message || 'O\'chirishda xatolik');
    }
  };

  // Handle Add Exception
  const handleAddException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleDoctorId || !newExceptionDate) return;
    try {
      await adminApi.addScheduleException(scheduleDoctorId, {
        exceptionDate: newExceptionDate,
        exceptionType: newExceptionType,
        startTime: newExceptionStart || undefined,
        endTime: newExceptionEnd || undefined,
        reason: newExceptionReason || undefined,
      });
      refreshDoctorSchedules(scheduleDoctorId);
      setNewExceptionReason('');
      setSuccessMessage(t('schedule.saved'));
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: any) {
      alert(err.message || 'Istisno saqlashda xatolik');
    }
  };

  // Handle Delete Exception
  const handleDeleteException = async (excId: string) => {
    if (!scheduleDoctorId) return;
    try {
      await adminApi.deleteScheduleException(scheduleDoctorId, excId);
      refreshDoctorSchedules(scheduleDoctorId);
    } catch (err: any) {
      alert(err.message || 'O\'chirishda xatolik');
    }
  };

  // Handle Add Service
  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createService({
        nameUz: newServiceNameUz,
        nameRu: newServiceNameRu,
        durationMinutes: Number(newServiceDuration),
        price: newServicePrice !== '' ? Number(newServicePrice) : undefined,
      });
      const list = await adminApi.getServices();
      setServices(list);
      setNewServiceNameUz('');
      setNewServiceNameRu('');
      setNewServicePrice('');
      setSuccessMessage(t('services.added'));
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: any) {
      alert(err.message || 'Xizmat qo\'shishda xatolik');
    }
  };

  // Handle Delete Service
  const handleDeleteService = async (srvId: string) => {
    if (!window.confirm('Xizmatni o\'chirishni tasdiqlaysizmi?')) return;
    try {
      await adminApi.deleteService(srvId);
      const list = await adminApi.getServices();
      setServices(list);
      setSuccessMessage(t('services.deleted'));
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: any) {
      alert(err.message || 'Xizmatni o\'chirishda xatolik');
    }
  };

  // Helper for Status Badge Class
  const getBadgeClass = (st: string) => {
    switch (st) {
      case 'BOOKED':
      case 'SCHEDULED':
        return 'badge-info';
      case 'IN_PROGRESS':
      case 'WAITING':
      case 'CALLED':
        return 'badge-warning';
      case 'COMPLETED':
        return 'badge-success';
      case 'CANCELLED':
      case 'SKIPPED':
        return 'badge-error';
      default:
        return 'badge-info';
    }
  };

  if (authLoading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>{t('common.loading')}</p>
      </div>
    );
  }

  // Not logged in -> Show Clean Clinical Staff Login Screen
  if (!user) {
    return (
      <div className="auth-wrapper">
        <div className="auth-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="brand-icon">S+</div>
              <div>
                <span style={{ fontWeight: 800, fontSize: '18px', color: 'var(--color-heading)' }}>SmartFlow</span>
                <div style={{ fontSize: '11px', color: isSuperPortal ? '#7C3AED' : 'var(--color-text-secondary)', fontWeight: isSuperPortal ? 700 : 500 }}>
                  {isSuperPortal ? 'SUPER ADMIN PORTAL' : 'CLINIC ADMIN PORTAL'}
                </div>
              </div>
            </div>
            <div className="lang-switch">
              <button
                type="button"
                className={`lang-btn ${lang === 'uz' ? 'active' : ''}`}
                onClick={() => setLang('uz')}
              >
                UZ
              </button>
              <button
                type="button"
                className={`lang-btn ${lang === 'ru' ? 'active' : ''}`}
                onClick={() => setLang('ru')}
              >
                RU
              </button>
            </div>
          </div>

          <h2 className="auth-title">
            {isSuperPortal ? t('auth.superAdminLogin') : t('auth.staffLogin')}
          </h2>
          <p className="auth-desc">
            {isSuperPortal ? t('auth.superAdminDesc') : t('auth.loginDesc')}
          </p>

          {/* Kirish usulini tanlash (faqat klinika xodimlari uchun; Super Admin faqat parol bilan kiradi) */}
          {!isSuperPortal && (
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', background: '#F1F5F9', padding: '4px', borderRadius: '10px' }}>
              <button
                type="button"
                onClick={() => { setLoginMode('telegram'); setLoginError(''); }}
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '13px',
                  background: loginMode === 'telegram' ? '#FFFFFF' : 'transparent',
                  color: loginMode === 'telegram' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                  boxShadow: loginMode === 'telegram' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {lang === 'uz' ? 'Telegram orqali' : 'Через Telegram'}
              </button>
              <button
                type="button"
                onClick={() => { setLoginMode('password'); setLoginError(''); setTgWaiting(false); }}
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '13px',
                  background: loginMode === 'password' ? '#FFFFFF' : 'transparent',
                  color: loginMode === 'password' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                  boxShadow: loginMode === 'password' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {lang === 'uz' ? 'Parol orqali' : 'По паролю'}
              </button>
            </div>
          )}

          {loginError && (
            <div style={{ padding: '10px 14px', borderRadius: '12px', background: 'var(--color-error-bg)', color: 'var(--color-error)', fontSize: '13px', marginBottom: '16px' }}>
              {loginError}
            </div>
          )}

          {!isSuperPortal && loginMode === 'telegram' ? (
            tgWaiting ? (
              <div style={{ textAlign: 'center', padding: '16px 0' }}>
                <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-heading)', marginBottom: '8px' }}>
                  {lang === 'uz' ? 'Telegram botda tasdiqlash kutilmoqda...' : 'Ожидание подтверждения в Telegram...'}
                </div>
                <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px', lineHeight: 1.5 }}>
                  {lang === 'uz'
                    ? 'Botda «📲 Telefon raqamimni ulashish» tugmasini bosing. Tasdiqlangach kabinetingiz avtomatik ochiladi.'
                    : 'Нажмите «Поделиться контактом» в Telegram боте.'}
                </p>
                {tgBotUrl && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%', background: '#24A1DE', marginBottom: '10px' }}
                    onClick={() => window.open(tgBotUrl, '_blank')}
                  >
                    {lang === 'uz' ? 'Telegram botni qayta ochish' : 'Открыть Telegram бот'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', background: '#F1F5F9', color: 'var(--color-text)' }}
                  onClick={() => { setTgWaiting(false); setTgToken(null); }}
                >
                  {lang === 'uz' ? 'Bekor qilish' : 'Отмена'}
                </button>
              </div>
            ) : (
              <div>
                <div className="form-group">
                  <label className="form-label">{t('auth.phone')}</label>
                  <input
                    type="tel"
                    className="form-input"
                    style={{ width: '100%' }}
                    placeholder="+998901111111"
                    value={loginPhone}
                    onChange={(e) => setLoginPhone(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{lang === 'uz' ? 'Ism-familiyangiz' : 'ФИО'}</label>
                  <input
                    type="text"
                    className="form-input"
                    style={{ width: '100%' }}
                    placeholder="Dr. Alisher Vohidov"
                    value={staffFullName}
                    onChange={(e) => setStaffFullName(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', margin: '12px 0 16px 0' }}>
                  <input
                    type="checkbox"
                    id="staffConsent"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: 'var(--color-primary)' }}
                  />
                  <label htmlFor="staffConsent" style={{ fontSize: '12px', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                    {lang === 'uz' ? 'Shaxsiy ma\'lumotlarimni qayta ishlashga roziman *' : 'Согласен(на) на обработку данных *'}
                  </label>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%', background: consentAccepted ? '#24A1DE' : undefined }}
                  disabled={!consentAccepted || loginSubmitting}
                  onClick={async () => {
                    setLoginError('');
                    setLoginSubmitting(true);
                    try {
                      const res = await adminApi.initiateVerification({
                        phone: loginPhone.trim() || undefined,
                        consentAccepted,
                      });
                      if (res.token && res.botUrl) {
                        setTgToken(res.token);
                        setTgBotUrl(res.botUrl);
                        setTgWaiting(true);
                        window.open(res.botUrl, '_blank');
                      } else {
                        setLoginError(res.message || 'Telegram sessiyasi yaratilmadi');
                      }
                    } catch (err: any) {
                      setLoginError(err.message || 'Xatolik');
                    } finally {
                      setLoginSubmitting(false);
                    }
                  }}
                >
                  {loginSubmitting
                    ? (lang === 'uz' ? 'Yuklanmoqda...' : 'Загрузка...')
                    : (lang === 'uz' ? 'Telegram bot orqali tasdiqlash' : 'Войти через Telegram')}
                </button>
              </div>
            )
          ) : (
            <form onSubmit={handleLoginSubmit}>
              <div className="form-group">
                <label className="form-label">
                  {isSuperPortal ? t('auth.phone') : t('auth.loginOrPhone')}
                </label>
                <input
                  type={isSuperPortal ? 'tel' : 'text'}
                  className="form-input"
                  style={{ width: '100%' }}
                  placeholder={
                    isSuperPortal
                      ? '+998901234567'
                      : lang === 'uz'
                        ? 'Shifoxona nomi yoki +998...'
                        : 'Название клиники или +998...'
                  }
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t('auth.password')}</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-input"
                    style={{ width: '100%', paddingRight: '40px' }}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Toggle password visibility"
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--color-text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '8px' }}
                disabled={loginSubmitting}
              >
                {loginSubmitting ? t('auth.signingIn') : t('auth.signIn')}
              </button>
            </form>
          )}

          <div className="demo-box" style={{ textAlign: 'center' }}>
            <a
              href={isSuperPortal ? '/admin' : '/super-admin'}
              style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-primary)', textDecoration: 'none' }}
            >
              {isSuperPortal ? t('auth.switchToClinicAdmin') : t('auth.switchToSuperAdmin')}
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Birinchi kirishda parolni almashtirish majburiy
  if (user.mustChangePassword) {
    return (
      <ForceChangePasswordView
        user={user}
        onSuccess={(updatedUser) => setStaffUser(updatedUser)}
        onLogout={logout}
      />
    );
  }

  // SUPER_ADMIN alohida platforma paneliga yo'naltiriladi
  if (user.role === 'SUPER_ADMIN') {
    return <SuperAdminPanel user={user} onLogout={logout} onUserUpdated={refreshUser} />;
  }

  // Calculate Dashboard Statistics
  const totalCount = appointments.length;
  const bookedCount = appointments.filter((a) => a.status === 'BOOKED' || a.status === 'SCHEDULED').length;
  const inProgressCount = appointments.filter((a) => a.status === 'IN_PROGRESS' || a.status === 'WAITING' || a.status === 'CALLED').length;
  const completedCount = appointments.filter((a) => a.status === 'COMPLETED').length;
  const cancelledCount = appointments.filter((a) => a.status === 'CANCELLED').length;

  return (
    <div className="admin-layout">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />
      {/* Sidebar */}
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">S+</div>
          <div>
            <h1 className="brand-title">SmartFlow</h1>
            <p className="brand-sub">Medical Admin</p>
          </div>
        </div>

        <nav className="sidebar-nav">
          {(user.role === 'DIRECTOR' || user.role === 'HOSPITAL_ADMIN') && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'monitoring' ? 'active' : ''}`}
              onClick={() => selectTab('monitoring')}
            >
              <BarChart3 size={18} />
              {t('nav.monitoring')}
            </button>
          )}

          {(user.role === 'REGISTRAR' || user.role === 'HOSPITAL_ADMIN') && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'reception' ? 'active' : ''}`}
              onClick={() => selectTab('reception')}
            >
              <Ticket size={18} />
              {t('nav.reception')}
            </button>
          )}

          {user.role !== 'REGISTRAR' && user.role !== 'DIRECTOR' && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => selectTab('dashboard')}
            >
              <LayoutDashboard size={18} />
              {t('nav.dashboard')}
            </button>
          )}

          <button
            type="button"
            className={`nav-link ${activeTab === 'queue' ? 'active' : ''}`}
            onClick={() => selectTab('queue')}
          >
            <Radio size={18} />
            {t('nav.queue')}
          </button>

          {user.role !== 'REGISTRAR' && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'appointments' ? 'active' : ''}`}
              onClick={() => selectTab('appointments')}
            >
              <CalendarDays size={18} />
              {t('nav.appointments')}
            </button>
          )}

          {user.role === 'DOCTOR' && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'myProfile' ? 'active' : ''}`}
              onClick={() => selectTab('myProfile')}
            >
              <UserCheck size={18} />
              {t('nav.myProfile')}
            </button>
          )}

          {user.role === 'HOSPITAL_ADMIN' && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'newBooking' ? 'active' : ''}`}
              onClick={() => selectTab('newBooking')}
            >
              <CalendarPlus size={18} />
              {t('nav.newBooking')}
            </button>
          )}

          {user.role === 'DIRECTOR' && (
            <button
              type="button"
              className={`nav-link ${activeTab === 'auditLogs' ? 'active' : ''}`}
              onClick={() => selectTab('auditLogs')}
            >
              <FileText size={18} />
              {t('nav.auditLogs')}
            </button>
          )}

          {user.role === 'HOSPITAL_ADMIN' && (
            <>
              <button
                type="button"
                className={`nav-link ${activeTab === 'schedule' ? 'active' : ''}`}
                onClick={() => selectTab('schedule')}
              >
                <Clock size={18} />
                {t('nav.schedule')}
              </button>

              <button
                type="button"
                className={`nav-link ${activeTab === 'services' ? 'active' : ''}`}
                onClick={() => selectTab('services')}
              >
                <BriefcaseMedical size={18} />
                {t('nav.services')}
              </button>

              <button
                type="button"
                className={`nav-link ${activeTab === 'staff' ? 'active' : ''}`}
                onClick={() => selectTab('staff')}
              >
                <Users size={18} />
                {t('clinicProfile.staff')}
              </button>

              <button
                type="button"
                className={`nav-link ${activeTab === 'auditLogs' ? 'active' : ''}`}
                onClick={() => selectTab('auditLogs')}
              >
                <FileText size={18} />
                {t('nav.auditLogs')}
              </button>

              <button
                type="button"
                className={`nav-link ${activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => selectTab('settings')}
              >
                <Settings size={18} />
                {t('nav.settings')}
              </button>
            </>
          )}
        </nav>
      </aside>

      {/* Main Area */}
      <div className="admin-main">
        {/* Topbar */}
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
              <Hospital size={20} color="var(--color-primary)" />
              {hospital?.name || t('admin.hospitalName')}
            </div>
          </div>

          <div className="topbar-actions">
            <PwaInstallButton />
            <div className="lang-switch">
              <button
                type="button"
                className={`lang-btn ${lang === 'uz' ? 'active' : ''}`}
                onClick={() => setLang('uz')}
              >
                UZ
              </button>
              <button
                type="button"
                className={`lang-btn ${lang === 'ru' ? 'active' : ''}`}
                onClick={() => setLang('ru')}
              >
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
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  user.fullName.charAt(0)
                )}
              </div>
              <div className="user-name-col" style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-heading)' }}>
                  {user.fullName}
                </div>
                <span className="role-pill">{t(`roles.${user.role}`)}</span>
              </div>
              <Camera size={14} color="#64748B" />
            </button>

            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ color: 'var(--color-error)', borderColor: 'var(--color-border)' }}
              onClick={() => logout()}
              title={t('auth.logout')}
            >
              <LogOut size={16} />
              {t('auth.logout')}
            </button>
          </div>
        </header>

        {/* Dynamic Content */}
        <main className="admin-content">
          {successMessage && (
            <div style={{ padding: '12px 18px', borderRadius: '12px', background: 'var(--color-success-bg)', color: 'var(--color-success)', fontWeight: 600, fontSize: '14px' }}>
              ✓ {successMessage}
            </div>
          )}

          {errorMessage && (
            <div style={{ padding: '12px 18px', borderRadius: '12px', background: 'var(--color-error-bg)', color: 'var(--color-error)', fontWeight: 600, fontSize: '14px' }}>
              ⚠ {errorMessage}
            </div>
          )}

          {/* ── TAB: QUEUE ── */}
          {activeTab === 'queue' && (
            <QueueView
              user={user}
              doctors={doctors}
              t={t}
              onError={(msg) => setErrorMessage(msg)}
              onSuccess={(msg) => setSuccessMessage(msg)}
            />
          )}

          {/* ── TAB: DASHBOARD ── */}
          {activeTab === 'dashboard' && (
            <>
              <div>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-heading)' }}>
                  {t('dashboard.welcome')}, {user.fullName}!
                </h2>
                <p style={{ color: 'var(--color-text-secondary)', fontSize: '14px', marginTop: '4px' }}>
                  {t('admin.subtitle')}
                </p>
              </div>

              {/* Stats */}
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-title">{t('dashboard.totalAppointments')}</div>
                  <div className="stat-value">{totalCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">{t('dashboard.totalWaiting')}</div>
                  <div className="stat-value" style={{ color: 'var(--color-info)' }}>{bookedCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">{t('dashboard.inProgress')}</div>
                  <div className="stat-value" style={{ color: 'var(--color-warning)' }}>{inProgressCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">{t('dashboard.completed')}</div>
                  <div className="stat-value" style={{ color: 'var(--color-success)' }}>{completedCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">{t('dashboard.cancelled')}</div>
                  <div className="stat-value" style={{ color: 'var(--color-error)' }}>{cancelledCount}</div>
                </div>
              </div>

              {/* Today Appointments List preview */}
              <div className="table-container">
                <div className="table-header-bar">
                  <span className="table-title">{t('dashboard.todayAppointments')} ({selectedDate})</span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setActiveTab('appointments')}
                  >
                    {t('common.all')} →
                  </button>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('appointments.time')}</th>
                      <th>{t('appointments.patient')}</th>
                      <th>{t('appointments.filterDoctor')}</th>
                      <th>{t('appointments.service')}</th>
                      <th>{t('appointments.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appointments.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                          {t('dashboard.noAppointments')}
                        </td>
                      </tr>
                    ) : (
                      appointments.slice(0, 5).map((a) => (
                        <tr key={a.id}>
                          <td style={{ fontWeight: 600 }}>
                            {new Date(a.scheduledStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td>{a.patient?.fullName || 'Bemor (ID: ' + a.patientId.slice(0, 8) + '...)'}</td>
                          <td>{a.doctor?.user?.fullName || 'Shifokor'}</td>
                          <td>{lang === 'ru' ? a.service?.nameRu || 'Консультация' : a.service?.nameUz || 'Ko\'rik'}</td>
                          <td>
                            <span className={`badge ${getBadgeClass(a.status)}`}>
                              {t(`status.${a.status}`)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ── TAB: APPOINTMENTS ── */}
          {activeTab === 'appointments' && (
            <div className="table-container">
              <div className="table-header-bar">
                <span className="table-title">{t('appointments.title')}</span>
                <div className="table-filters">
                  <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    {t('appointments.filterDate')}:
                  </label>
                  <input
                    type="date"
                    className="form-input"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />

                  {user.role !== 'DOCTOR' && (
                    <select
                      className="form-input"
                      value={selectedDoctorFilter}
                      onChange={(e) => setSelectedDoctorFilter(e.target.value)}
                    >
                      <option value="">{t('appointments.allDoctors')}</option>
                      {doctors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.user?.fullName} ({lang === 'ru' ? d.specialty?.nameRu : d.specialty?.nameUz})
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={refreshAppointments}
                  >
                    {t('common.retry')}
                  </button>
                </div>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('appointments.time')}</th>
                    <th>{t('appointments.patient')}</th>
                    <th>{t('appointments.filterDoctor')}</th>
                    <th>{t('appointments.service')}</th>
                    <th>{t('appointments.status')}</th>
                    <th>{t('appointments.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingData ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '32px' }}>
                        {t('common.loading')}
                      </td>
                    </tr>
                  ) : appointments.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                        {t('dashboard.noAppointments')}
                      </td>
                    </tr>
                  ) : (
                    appointments.map((a) => (
                      <tr key={a.id}>
                        <td style={{ fontWeight: 600, color: 'var(--color-heading)' }}>
                          {new Date(a.scheduledStart).toLocaleDateString()} {new Date(a.scheduledStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{a.patient?.fullName || 'Bemor'}</div>
                          <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>{a.patient?.phone || ''}</div>
                        </td>
                        <td>
                          <div>{a.doctor?.user?.fullName || 'Shifokor'}</div>
                          <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                            {lang === 'ru' ? a.doctor?.specialty?.nameRu : a.doctor?.specialty?.nameUz}
                          </div>
                        </td>
                        <td>
                          {lang === 'ru' ? a.service?.nameRu || 'Общий осмотр' : a.service?.nameUz || 'Umumiy ko\'rik'}
                        </td>
                        <td>
                          <span className={`badge ${getBadgeClass(a.status)}`}>
                            {t(`status.${a.status}`)}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            {a.status !== 'CANCELLED' && a.status !== 'COMPLETED' && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => {
                                    setRescheduleAppt(a);
                                    setRescheduleDate(new Date().toISOString().split('T')[0]);
                                  }}
                                >
                                  {t('appointments.reschedule')}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleCancelAppt(a.id)}
                                >
                                  {t('appointments.cancel')}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* ── TAB: NEW BOOKING (Registrar / Admin) ── */}
          {activeTab === 'newBooking' && (
            <div style={{ maxWidth: '680px', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '28px', boxShadow: 'var(--shadow-sm)' }}>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-heading)', marginBottom: '20px' }}>
                {t('appointments.newAppointmentTitle')}
              </h3>

              <form onSubmit={handleCreateBooking}>
                <div className="form-group">
                  <label className="form-label">{t('appointments.selectDoctor')}</label>
                  <select
                    className="form-input"
                    style={{ width: '100%' }}
                    value={bookingDoctorId}
                    onChange={(e) => setBookingDoctorId(e.target.value)}
                    required
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.user?.fullName} — {lang === 'ru' ? d.specialty?.nameRu : d.specialty?.nameUz} (Xona: {d.roomNumber})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">{t('appointments.selectService')}</label>
                  <select
                    className="form-input"
                    style={{ width: '100%' }}
                    value={bookingServiceId}
                    onChange={(e) => setBookingServiceId(e.target.value)}
                  >
                    <option value="">-- Ixtiyoriy xizmat --</option>
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {lang === 'ru' ? s.nameRu : s.nameUz}{s.price != null ? ` (${Number(s.price).toLocaleString()} so'm)` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">{t('appointments.selectDate')}</label>
                  <input
                    type="date"
                    className="form-input"
                    style={{ width: '100%' }}
                    value={bookingDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setBookingDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">{t('appointments.selectSlot')}</label>
                  {bookingSlots.length === 0 ? (
                    <div style={{ padding: '16px', background: 'var(--color-bg)', borderRadius: '12px', color: 'var(--color-text-secondary)', fontSize: '13px' }}>
                      {t('appointments.noSlots')}
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: '8px' }}>
                      {bookingSlots.map((slot, idx) => {
                        const timeStr = new Date(slot.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        const isSelected = selectedBookingSlot?.start === slot.start;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedBookingSlot(slot)}
                            style={{
                              padding: '8px',
                              borderRadius: '8px',
                              border: isSelected ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                              background: isSelected ? 'var(--color-primary-light)' : 'var(--color-surface)',
                              color: isSelected ? 'var(--color-primary)' : 'var(--color-text)',
                              fontWeight: 700,
                              cursor: 'pointer',
                              fontSize: '13px',
                            }}
                          >
                            {timeStr}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label">{t('appointments.notes')}</label>
                  <textarea
                    className="form-input"
                    style={{ width: '100%', minHeight: '80px', resize: 'vertical' }}
                    placeholder={t('appointments.notesPlaceholder')}
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%', marginTop: '12px' }}
                  disabled={bookingSubmitting || !selectedBookingSlot}
                >
                  {bookingSubmitting ? t('appointments.creating') : t('appointments.createBtn')}
                </button>
              </form>
            </div>
          )}

          {/* ── TAB: SCHEDULE (Admin) ── */}
          {activeTab === 'schedule' && user.role === 'HOSPITAL_ADMIN' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px', boxShadow: 'var(--shadow-sm)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-heading)' }}>
                    {t('schedule.title')}
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600 }}>{t('schedule.selectDoctor')}:</label>
                    <select
                      className="form-input"
                      value={scheduleDoctorId}
                      onChange={(e) => setScheduleDoctorId(e.target.value)}
                    >
                      {doctors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.user?.fullName} — {lang === 'ru' ? d.specialty?.nameRu : d.specialty?.nameUz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Templates Section */}
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-heading)', marginBottom: '12px' }}>
                  {t('schedule.templates')}
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px', marginBottom: '24px' }}>
                  {scheduleTemplates.map((tmpl) => (
                    <div key={tmpl.id} style={{ padding: '14px', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--color-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--color-heading)' }}>
                          {t(`days.${tmpl.dayOfWeek}`)}
                        </div>
                        <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                          {tmpl.startTime} - {tmpl.endTime} ({tmpl.slotDurationMinutes} daq)
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteTemplate(tmpl.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add Template Form */}
                <form onSubmit={handleAddTemplate} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap', padding: '16px', background: 'var(--color-bg)', borderRadius: '12px', marginBottom: '28px' }}>
                  <div>
                    <label className="form-label">{t('schedule.dayOfWeek')}</label>
                    <select
                      className="form-input"
                      value={newTemplateDay}
                      onChange={(e) => setNewTemplateDay(Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                        <option key={d} value={d}>{t(`days.${d}`)}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.startTime')}</label>
                    <input
                      type="time"
                      className="form-input"
                      value={newTemplateStart}
                      onChange={(e) => setNewTemplateStart(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.endTime')}</label>
                    <input
                      type="time"
                      className="form-input"
                      value={newTemplateEnd}
                      onChange={(e) => setNewTemplateEnd(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.duration')}</label>
                    <input
                      type="number"
                      className="form-input"
                      style={{ width: '80px' }}
                      value={newTemplateDuration}
                      onChange={(e) => setNewTemplateDuration(Number(e.target.value))}
                      min={5}
                      max={120}
                      required
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" style={{ minHeight: '38px' }}>
                    <Plus size={16} /> {t('schedule.addTemplate')}
                  </button>
                </form>

                {/* Exceptions Section */}
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-heading)', marginBottom: '12px' }}>
                  {t('schedule.exceptions')}
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px', marginBottom: '24px' }}>
                  {scheduleExceptions.map((exc) => (
                    <div key={exc.id} style={{ padding: '14px', border: '1px solid var(--color-border)', borderRadius: '12px', background: 'var(--color-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--color-heading)' }}>
                          {exc.exceptionDate} — {exc.exceptionType}
                        </div>
                        <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                          {exc.startTime && exc.endTime ? `${exc.startTime} - ${exc.endTime}` : ''} {exc.reason ? `(${exc.reason})` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteException(exc.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add Exception Form */}
                <form onSubmit={handleAddException} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap', padding: '16px', background: 'var(--color-bg)', borderRadius: '12px' }}>
                  <div>
                    <label className="form-label">{t('schedule.exceptionDate')}</label>
                    <input
                      type="date"
                      className="form-input"
                      value={newExceptionDate}
                      onChange={(e) => setNewExceptionDate(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.exceptionType')}</label>
                    <select
                      className="form-input"
                      value={newExceptionType}
                      onChange={(e) => setNewExceptionType(e.target.value as any)}
                    >
                      <option value="DAY_OFF">{t('schedule.dayOff')}</option>
                      <option value="BREAK">{t('schedule.break')}</option>
                      <option value="SHORT_DAY">{t('schedule.shortDay')}</option>
                      <option value="EXTRA_WORKING">{t('schedule.extraWorking')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.startTime')}</label>
                    <input
                      type="time"
                      className="form-input"
                      value={newExceptionStart}
                      onChange={(e) => setNewExceptionStart(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.endTime')}</label>
                    <input
                      type="time"
                      className="form-input"
                      value={newExceptionEnd}
                      onChange={(e) => setNewExceptionEnd(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label">{t('schedule.reason')}</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Sabab..."
                      value={newExceptionReason}
                      onChange={(e) => setNewExceptionReason(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" style={{ minHeight: '38px' }}>
                    <Plus size={16} /> {t('schedule.addException')}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ── TAB: SERVICES (Admin) ── */}
          {activeTab === 'services' && user.role === 'HOSPITAL_ADMIN' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px', boxShadow: 'var(--shadow-sm)' }}>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-heading)', marginBottom: '16px' }}>
                  {t('services.add')}
                </h3>
                <form onSubmit={handleAddService} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: '180px' }}>
                    <label className="form-label">{t('services.nameUz')}</label>
                    <input
                      type="text"
                      className="form-input"
                      style={{ width: '100%' }}
                      placeholder="Masalan: Kardiolog ko'rigi"
                      value={newServiceNameUz}
                      onChange={(e) => setNewServiceNameUz(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: '180px' }}>
                    <label className="form-label">{t('services.nameRu')}</label>
                    <input
                      type="text"
                      className="form-input"
                      style={{ width: '100%' }}
                      placeholder="Например: Осмотр кардиолога"
                      value={newServiceNameRu}
                      onChange={(e) => setNewServiceNameRu(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ width: '140px' }}>
                    <label className="form-label">{t('services.price')}</label>
                    <input
                      type="number"
                      className="form-input"
                      style={{ width: '100%' }}
                      placeholder="Ixtiyoriy"
                      value={newServicePrice}
                      onChange={(e) => setNewServicePrice(e.target.value)}
                      min={0}
                      step={10000}
                    />
                  </div>
                  <div style={{ width: '100px' }}>
                    <label className="form-label">{t('services.duration')}</label>
                    <input
                      type="number"
                      className="form-input"
                      style={{ width: '100%' }}
                      value={newServiceDuration}
                      onChange={(e) => setNewServiceDuration(Number(e.target.value))}
                      min={5}
                      max={120}
                      required
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" style={{ minHeight: '40px' }}>
                    <Plus size={16} /> {t('services.save')}
                  </button>
                </form>
              </div>

              <div className="table-container">
                <div className="table-header-bar">
                  <span className="table-title">{t('services.title')}</span>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('services.nameUz')}</th>
                      <th>{t('services.nameRu')}</th>
                      <th>{t('services.duration')}</th>
                      <th>{t('services.price')}</th>
                      <th>{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {services.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: '32px' }}>
                          {t('services.noServices')}
                        </td>
                      </tr>
                    ) : (
                      services.map((s) => (
                        <tr key={s.id}>
                          <td style={{ fontWeight: 600 }}>{s.nameUz}</td>
                          <td>{s.nameRu}</td>
                          <td>{s.durationMinutes} daqiqa</td>
                          <td style={{ fontWeight: 700, color: 'var(--color-primary)' }}>
                            {s.price != null ? `${Number(s.price).toLocaleString()} so'm` : '—'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteService(s.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── TAB: AUDIT LOGS (Admin & Director) ── */}
          {activeTab === 'auditLogs' && (user.role === 'HOSPITAL_ADMIN' || user.role === 'DIRECTOR') && (
            <div className="table-container">
              <div className="table-header-bar">
                <span className="table-title">{t('audit.title')}</span>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('audit.date')}</th>
                    <th>{t('audit.action')}</th>
                    <th>{t('audit.actor')}</th>
                    <th>{t('audit.resource')}</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '32px' }}>
                        {t('audit.noLogs')}
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td>{new Date(log.createdAt).toLocaleString()}</td>
                        <td style={{ fontWeight: 700, color: 'var(--color-primary)' }}>{log.action}</td>
                        <td>{log.actorId || 'Tizim'}</td>
                        <td>{log.resourceId || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* ── TAB: MONITORING (Director & Clinic Admin) ── */}
          {activeTab === 'monitoring' && (user.role === 'DIRECTOR' || user.role === 'HOSPITAL_ADMIN') && (
            <ClinicMonitoringTab />
          )}

          {/* ── TAB: RECEPTION DESK (Registrar & Clinic Admin) ── */}
          {activeTab === 'reception' && (user.role === 'REGISTRAR' || user.role === 'HOSPITAL_ADMIN') && (
            <ReceptionDeskTab doctors={doctors} services={services} />
          )}

          {/* ── TAB: DOCTOR PROFILE (Doctor only, no password change) ── */}
          {activeTab === 'myProfile' && user.role === 'DOCTOR' && (
            <DoctorProfileTab onProfileSaved={() => refreshUser()} />
          )}

          {/* ── TAB: STAFF (Clinic Admin) ── */}
          {activeTab === 'staff' && user.role === 'HOSPITAL_ADMIN' && (
            <ClinicStaffTab
              onDoctorsChanged={() => {
                adminApi.getDoctors().then((res) => setDoctors(res.data)).catch(() => null);
              }}
            />
          )}

          {/* ── TAB: SETTINGS / HOSPITAL (Clinic Admin) ── */}
          {activeTab === 'settings' && user.role === 'HOSPITAL_ADMIN' && (
            <ClinicProfileTab
              hospital={hospital}
              onUpdated={(updated) => setHospital(updated)}
            />
          )}
        </main>
      </div>

      {/* ── AVATAR UPLOAD MODAL (Barcha xodimlar: Direktor, Admin, Registrator, Shifokor) ── */}
      {showAvatarModal && (
        <div className="modal-overlay" onClick={() => setShowAvatarModal(false)}>
          <div className="modal-content" style={{ maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('avatar.modalTitle')}</h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
                onClick={() => setShowAvatarModal(false)}
              >
                <X size={20} />
              </button>
            </div>
            <AvatarUploader
              fullName={user.fullName}
              avatarUrl={user.avatarUrl}
              size={88}
              onUploaded={async () => {
                await refreshUser();
                setShowAvatarModal(false);
                setSuccessMessage(t('avatar.saved'));
                setTimeout(() => setSuccessMessage(''), 3500);
              }}
              onError={(msg) => setErrorMessage(msg)}
            />
          </div>
        </div>
      )}

      {/* ── RESCHEDULE MODAL ── */}
      {rescheduleAppt && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h3 className="modal-title">{t('appointments.reschedule')}</h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                onClick={() => setRescheduleAppt(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ marginBottom: '16px', fontSize: '14px' }}>
              <div><strong>{t('appointments.patient')}:</strong> {rescheduleAppt.patient?.fullName || 'Bemor'}</div>
              <div><strong>{t('appointments.filterDoctor')}:</strong> {rescheduleAppt.doctor?.user?.fullName || 'Shifokor'}</div>
            </div>

            <div className="form-group">
              <label className="form-label">{t('appointments.selectNewDate')}</label>
              <input
                type="date"
                className="form-input"
                style={{ width: '100%' }}
                value={rescheduleDate}
                min={new Date().toISOString().split('T')[0]}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t('appointments.selectNewSlot')}</label>
              {rescheduleSlots.length === 0 ? (
                <div style={{ padding: '14px', background: 'var(--color-bg)', borderRadius: '10px', fontSize: '13px', color: 'var(--color-text-secondary)' }}>
                  {t('appointments.noSlots')}
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: '8px' }}>
                  {rescheduleSlots.map((slot, idx) => {
                    const timeStr = new Date(slot.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const isSelected = selectedNewSlot?.start === slot.start;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedNewSlot(slot)}
                        style={{
                          padding: '8px',
                          borderRadius: '8px',
                          border: isSelected ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                          background: isSelected ? 'var(--color-primary-light)' : 'var(--color-surface)',
                          color: isSelected ? 'var(--color-primary)' : 'var(--color-text)',
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontSize: '13px',
                        }}
                      >
                        {timeStr}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={() => setRescheduleAppt(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={rescheduleLoading || !selectedNewSlot}
                onClick={handleRescheduleSubmit}
              >
                {rescheduleLoading ? t('common.loading') : t('appointments.reschedule')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <AdminAuthProvider>
        <AdminMain />
      </AdminAuthProvider>
    </LanguageProvider>
  );
}

export default App;
