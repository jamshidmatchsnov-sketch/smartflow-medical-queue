import React, { useState, useEffect, useRef } from 'react';
import styles from './ProfileView.module.css';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  Card,
  Button,
  Input,
  OtpInput,
  Badge,
  Toast,
} from '../components/ui';
import {
  User,
  Phone,
  Globe,
  LogOut,
  ShieldCheck,
  Info,
  Copy,
  ExternalLink,
  RefreshCw,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  Edit3,
} from 'lucide-react';

const TelegramIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.19-.08-.05-.19-.02-.27 0-.12.03-1.99 1.27-5.63 3.73-.53.36-1.02.54-1.45.53-.48-.01-1.4-.27-2.08-.49-.84-.27-1.51-.42-1.45-.89.03-.25.38-.51 1.05-.78 4.12-1.79 6.87-2.97 8.25-3.54 3.92-1.63 4.73-1.91 5.26-1.92.12 0 .37.03.54.17.14.12.18.28.2.45-.01.07-.01.18-.02.26z" />
  </svg>
);

function normalizePhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) return `+${digits}`;
  if (digits.length === 9) return `+998${digits}`;
  return raw.trim();
}

function splitFullName(fullName?: string, firstName?: string, lastName?: string): { first: string; last: string } {
  if (firstName || lastName) {
    return { first: firstName || '', last: lastName || '' };
  }
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

export const ProfileView: React.FC = () => {
  const { t, lang, setLang } = useLanguage();
  const { user, setUser, logout } = useAuth();

  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [step, setStep] = useState<'form' | 'forgot' | 'verify'>('form');

  // Registration & Forgot Password form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('+998');
  const [consentAccepted, setConsentAccepted] = useState(false);

  // Login (Ism + Familiya + Parol) form state
  const [loginFirstName, setLoginFirstName] = useState('');
  const [loginLastName, setLoginLastName] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [needsPhoneDisambiguation, setNeedsPhoneDisambiguation] = useState(false);
  const [loginPhone, setLoginPhone] = useState('+998');

  // Telegram session & OTP verification state
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [botUrl, setBotUrl] = useState<string | null>(null);
  const [botUsername, setBotUsername] = useState('smartflow_clinic_bot');
  const [codeSentByBot, setCodeSentByBot] = useState(false);
  const [code, setCode] = useState('');
  const [expiresLeft, setExpiresLeft] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Logged-in profile & password setup/edit state
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api
      .getAuthConfig()
      .then((cfg) => {
        if (cfg.botUsername) setBotUsername(cfg.botUsername);
        setDemoMode(Boolean(cfg.demoMode));
      })
      .catch(() => null);
  }, []);

  // Sync editable profile fields when user logs in or updates
  useEffect(() => {
    if (user) {
      const parsed = splitFullName(user.fullName, user.firstName, user.lastName);
      setEditFirstName(parsed.first);
      setEditLastName(parsed.last);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    }
  }, [user]);

  // Countdown timers (5-min expiry + 60s resend cooldown)
  useEffect(() => {
    if (step !== 'verify') return;
    const id = setInterval(() => {
      setExpiresLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [step]);

  // Poll session status to detect when user/friend shared contact and Telegram bot sent 6-digit code
  useEffect(() => {
    if (step !== 'verify' || !sessionToken || codeSentByBot) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    pollRef.current = setInterval(async () => {
      try {
        const st = await api.getSessionStatus(sessionToken);
        if (st.codeSent || st.status === 'VERIFIED') {
          setCodeSentByBot(true);
          setResendCooldown(60);
          setToast({ message: t('auth.codeSentInTelegram'), type: 'success' });
          if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
          }
        } else if (st.status === 'EXPIRED') {
          setToast({ message: t('auth.sessionExpired'), type: 'error' });
          setStep('form');
          setSessionToken(null);
        }
      } catch {
        // silent poll retry
      }
    }, 2200);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [step, sessionToken, codeSentByBot, t]);

  const handleStartRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentAccepted) {
      setToast({ message: t('auth.consentRequired'), type: 'error' });
      return;
    }
    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setToast({ message: t('auth.nameMinError'), type: 'error' });
      return;
    }
    const normalized = normalizePhoneInput(phone);
    if (!/^\+998\d{9}$/.test(normalized)) {
      setToast({ message: t('auth.phoneFormatError'), type: 'error' });
      return;
    }

    try {
      setLoading(true);
      const res = await api.startRegistration({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: normalized,
        consentAccepted: true,
      });
      setPhone(normalized);
      setSessionToken(res.sessionToken);
      setBotUrl(res.botUrl);
      setBotUsername(res.botUsername);
      setExpiresLeft(res.expiresInSeconds || 300);
      setResendCooldown(res.resendCooldownSeconds || 60);
      setCodeSentByBot(false);
      setCode('');
      setStep('verify');
    } catch (err: any) {
      setToast({ message: err.message || t('common.error'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handlePatientPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginFirstName.trim().length < 2 || loginLastName.trim().length < 2) {
      setToast({ message: t('auth.nameMinError'), type: 'error' });
      return;
    }
    if (loginPassword.trim().length < 4) {
      setToast({ message: t('auth.passwordMinError'), type: 'error' });
      return;
    }

    let optionalPhone: string | undefined;
    if (needsPhoneDisambiguation && loginPhone.trim()) {
      const norm = normalizePhoneInput(loginPhone);
      if (!/^\+998\d{9}$/.test(norm)) {
        setToast({ message: t('auth.phoneFormatError'), type: 'error' });
        return;
      }
      optionalPhone = norm;
    }

    try {
      setLoading(true);
      const res = await api.patientLogin({
        firstName: loginFirstName.trim(),
        lastName: loginLastName.trim(),
        password: loginPassword.trim(),
        phone: optionalPhone,
      });
      if (res.user) {
        setUser(res.user);
        setLoginPassword('');
        setNeedsPhoneDisambiguation(false);
        setToast({ message: t('auth.loginSuccess'), type: 'success' });
      }
    } catch (err: any) {
      const msg = String(err?.message || t('common.error'));
      if (msg.startsWith('DISAMBIGUATE_PHONE:')) {
        setNeedsPhoneDisambiguation(true);
        setToast({ message: t('auth.disambiguatePhoneHint'), type: 'error' });
      } else {
        setToast({ message: msg, type: 'error' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStartForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhoneInput(phone);
    if (!/^\+998\d{9}$/.test(normalized)) {
      setToast({ message: t('auth.phoneFormatError'), type: 'error' });
      return;
    }

    try {
      setLoading(true);
      const res = await api.startPasswordReset({ phone: normalized });
      setPhone(normalized);
      setSessionToken(res.sessionToken);
      setBotUrl(res.botUrl);
      setBotUsername(res.botUsername);
      setExpiresLeft(res.expiresInSeconds || 300);
      setResendCooldown(res.resendCooldownSeconds || 60);
      setCodeSentByBot(false);
      setCode('');
      setStep('verify');
      setToast({ message: res.message, type: 'success' });
    } catch (err: any) {
      setToast({ message: err.message || t('common.error'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    if (code.length !== 6) return;
    const normalized = normalizePhoneInput(phone);
    try {
      setLoading(true);
      const res = await api.verifyTelegramCode({
        phone: normalized,
        code,
        sessionToken: sessionToken || undefined,
      });
      if (res.user) {
        setUser(res.user);
        setStep('form');
        setCode('');
        setSessionToken(null);
        setToast({ message: t('auth.loginSuccess'), type: 'success' });
      }
    } catch (err: any) {
      setToast({ message: err.message || t('common.error'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    try {
      setLoading(true);
      const res = await api.resendCode({
        phone: normalizePhoneInput(phone),
        sessionToken: sessionToken || undefined,
      });
      setResendCooldown(res.resendCooldownSeconds || 60);
      setExpiresLeft(300);
      setToast({ message: res.message, type: 'success' });
    } catch (err: any) {
      setToast({ message: err.message || t('common.error'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfileAndPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const mustSetup = Boolean(user.mustChangePassword);
    if (editFirstName.trim().length < 2 || editLastName.trim().length < 2) {
      setToast({ message: t('auth.nameMinError'), type: 'error' });
      return;
    }

    if (mustSetup || newPassword.trim().length > 0) {
      if (newPassword.trim().length < 4) {
        setToast({ message: t('auth.passwordMinError'), type: 'error' });
        return;
      }
      if (newPassword.trim() !== confirmPassword.trim()) {
        setToast({ message: t('auth.passwordMismatch'), type: 'error' });
        return;
      }
    }

    try {
      setLoading(true);
      const res = await api.setupPatientPassword({
        firstName: editFirstName.trim(),
        lastName: editLastName.trim(),
        newPassword: newPassword.trim() ? newPassword.trim() : undefined,
        currentPassword: !mustSetup && currentPassword.trim() ? currentPassword.trim() : undefined,
      });
      setUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsEditingProfile(false);
      setToast({ message: t('auth.profileSavedSuccess'), type: 'success' });
    } catch (err: any) {
      setToast({ message: err.message || t('common.error'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleCopyBotLink = async () => {
    if (!botUrl) return;
    try {
      await navigator.clipboard.writeText(botUrl);
      setToast({ message: t('auth.linkCopied'), type: 'success' });
    } catch {
      setToast({ message: botUrl, type: 'success' });
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const getInitials = (name: string) => {
    if (!name) return 'U';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  };

  const mustSetupPassword = Boolean(user && user.role === 'PATIENT' && user.mustChangePassword);

  return (
    <div className={styles.container}>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <div className={styles.header}>
        <h2 className={styles.title}>{t('profile.title')}</h2>
      </div>

      {user ? (
        <>
          <Card className={styles.profileCard}>
            <div className={styles.avatar}>{getInitials(user.fullName)}</div>
            <div className={styles.profileDetails}>
              <h3 className={styles.userName}>{user.fullName}</h3>
              <p className={styles.userPhone}>{user.phone}</p>
              <Badge variant="success">{user.role}</Badge>
            </div>
          </Card>

          {/* Majburiy 1-marta yoki parol tiklangandan keyin parol o'rnatish kartasi */}
          {mustSetupPassword ? (
            <Card
              style={{
                border: '2px solid #0E7C86',
                background: 'linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%)',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    background: '#0E7C86',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>
                    {t('auth.setupRequiredTitle')}
                  </h3>
                  <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
                    {t('auth.setupRequiredDesc')}
                  </p>
                </div>
              </div>

              <form className={styles.authForm} onSubmit={handleSaveProfileAndPassword}>
                <Input
                  label={t('auth.firstName')}
                  placeholder={t('auth.firstNamePlaceholder')}
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                  icon={<User size={18} />}
                  required
                />
                <Input
                  label={t('auth.lastName')}
                  placeholder={t('auth.lastNamePlaceholder')}
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                  icon={<User size={18} />}
                  required
                />

                <div style={{ position: 'relative' }}>
                  <Input
                    label={t('auth.newPasswordLabel')}
                    placeholder={t('auth.passwordPlaceholder')}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    icon={<Lock size={18} />}
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    aria-label={showNewPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '34px',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#64748B',
                      padding: '4px',
                    }}
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                <Input
                  label={t('auth.confirmPasswordLabel')}
                  placeholder={t('auth.passwordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  icon={<Lock size={18} />}
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                />

                <Button type="submit" variant="primary" fullWidth loading={loading} disabled={loading}>
                  <CheckCircle2 size={18} />
                  <span>{t('auth.saveProfilePassword')}</span>
                </Button>
              </form>
            </Card>
          ) : (
            <Card className={styles.settingsCard} style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div className={styles.settingLabel}>
                  <Edit3 size={18} />
                  <span>{t('auth.editProfileSection')}</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditingProfile((v) => !v)}
                >
                  {isEditingProfile ? t('auth.cancelEdit') : t('auth.editProfileToggle')}
                </Button>
              </div>

              {isEditingProfile && (
                <form
                  className={styles.authForm}
                  onSubmit={handleSaveProfileAndPassword}
                  style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid #E3EAEE' }}
                >
                  <Input
                    label={t('auth.firstName')}
                    placeholder={t('auth.firstNamePlaceholder')}
                    value={editFirstName}
                    onChange={(e) => setEditFirstName(e.target.value)}
                    icon={<User size={18} />}
                    required
                  />
                  <Input
                    label={t('auth.lastName')}
                    placeholder={t('auth.lastNamePlaceholder')}
                    value={editLastName}
                    onChange={(e) => setEditLastName(e.target.value)}
                    icon={<User size={18} />}
                    required
                  />

                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    {t('auth.optionalNewPasswordHint')}
                  </div>

                  <Input
                    label={t('auth.currentPasswordLabel')}
                    placeholder="••••"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    icon={<Lock size={18} />}
                    type="password"
                    autoComplete="current-password"
                  />

                  <Input
                    label={t('auth.newPasswordLabel')}
                    placeholder={t('auth.passwordPlaceholder')}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    icon={<KeyRound size={18} />}
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                  />

                  {newPassword.trim().length > 0 && (
                    <Input
                      label={t('auth.confirmPasswordLabel')}
                      placeholder={t('auth.passwordPlaceholder')}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      icon={<KeyRound size={18} />}
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                    />
                  )}

                  <Button type="submit" variant="primary" fullWidth loading={loading} disabled={loading}>
                    {t('auth.saveChanges')}
                  </Button>
                </form>
              )}
            </Card>
          )}

          <Card className={styles.settingsCard}>
            <div className={styles.settingItem}>
              <div className={styles.settingLabel}>
                <Globe size={18} />
                <span>{t('profile.language')}</span>
              </div>
              <div className={styles.langToggle}>
                <button
                  type="button"
                  className={`${styles.langBtn} ${lang === 'uz' ? styles.activeLang : ''}`}
                  onClick={() => setLang('uz')}
                >
                  O&apos;zb
                </button>
                <button
                  type="button"
                  className={`${styles.langBtn} ${lang === 'ru' ? styles.activeLang : ''}`}
                  onClick={() => setLang('ru')}
                >
                  Рус
                </button>
              </div>
            </div>

            <div className={styles.divider} />

            <div className={styles.settingItem}>
              <div className={styles.settingLabel}>
                <Info size={18} />
                <span>{t('profile.aboutApp')}</span>
              </div>
              <span className={styles.versionTag}>{t('profile.version')}</span>
            </div>
          </Card>

          <Button
            variant="danger"
            size="md"
            fullWidth
            icon={<LogOut size={18} />}
            onClick={logout}
          >
            {t('auth.logout')}
          </Button>
        </>
      ) : (
        <Card className={styles.authCard}>
          <div className={styles.authHeader}>
            <div className={styles.authIcon}>
              <ShieldCheck size={28} />
            </div>
            <h3 className={styles.authTitle}>{t('auth.welcome')}</h3>
            <p className={styles.authDesc}>{t('auth.welcomeDesc')}</p>
          </div>

          {step === 'form' && (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                  marginBottom: '16px',
                  background: '#F1F5F9',
                  padding: '4px',
                  borderRadius: '12px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  style={{
                    height: '40px',
                    borderRadius: '10px',
                    border: 'none',
                    cursor: 'pointer',
                    fontWeight: 600,
                    background: authTab === 'register' ? '#FFFFFF' : 'transparent',
                    color: authTab === 'register' ? '#0E7C86' : '#5B7080',
                  }}
                >
                  {t('auth.tabRegister')}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  style={{
                    height: '40px',
                    borderRadius: '10px',
                    border: 'none',
                    cursor: 'pointer',
                    fontWeight: 600,
                    background: authTab === 'login' ? '#FFFFFF' : 'transparent',
                    color: authTab === 'login' ? '#0E7C86' : '#5B7080',
                  }}
                >
                  {t('auth.tabLogin')}
                </button>
              </div>

              {authTab === 'register' ? (
                <form className={styles.authForm} onSubmit={handleStartRegister}>
                  <div
                    style={{
                      fontSize: '12px',
                      color: '#0F2A3A',
                      background: '#F0FDFA',
                      border: '1px solid #CCFBF1',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      lineHeight: 1.45,
                    }}
                  >
                    {t('auth.registerHint')}
                  </div>

                  <Input
                    label={t('auth.firstName')}
                    placeholder={t('auth.firstNamePlaceholder')}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    icon={<User size={18} />}
                    required
                  />
                  <Input
                    label={t('auth.lastName')}
                    placeholder={t('auth.lastNamePlaceholder')}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    icon={<User size={18} />}
                    required
                  />
                  <Input
                    label={t('auth.phoneLabel')}
                    placeholder={t('auth.phonePlaceholder')}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    icon={<Phone size={18} />}
                    type="tel"
                    required
                  />

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '10px',
                      fontSize: '13px',
                      color: '#334155',
                      cursor: 'pointer',
                      margin: '4px 0 8px',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      style={{ marginTop: '2px', width: '18px', height: '18px', accentColor: '#0E7C86' }}
                    />
                    <span>{t('auth.consentLabel')}</span>
                  </label>

                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    loading={loading}
                    disabled={!consentAccepted || loading}
                  >
                    <TelegramIcon size={18} />
                    <span>{t('auth.continueTelegram')}</span>
                  </Button>
                </form>
              ) : (
                <form className={styles.authForm} onSubmit={handlePatientPasswordLogin}>
                  <Input
                    label={t('auth.firstName')}
                    placeholder={t('auth.firstNamePlaceholder')}
                    value={loginFirstName}
                    onChange={(e) => setLoginFirstName(e.target.value)}
                    icon={<User size={18} />}
                    required
                  />
                  <Input
                    label={t('auth.lastName')}
                    placeholder={t('auth.lastNamePlaceholder')}
                    value={loginLastName}
                    onChange={(e) => setLoginLastName(e.target.value)}
                    icon={<User size={18} />}
                    required
                  />

                  {needsPhoneDisambiguation && (
                    <Input
                      label={t('auth.phoneLabel')}
                      placeholder={t('auth.phonePlaceholder')}
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      icon={<Phone size={18} />}
                      type="tel"
                      required
                    />
                  )}

                  <div style={{ position: 'relative' }}>
                    <Input
                      label={t('auth.passwordLabel')}
                      placeholder={t('auth.passwordPlaceholder')}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      icon={<Lock size={18} />}
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label={showLoginPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '34px',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#64748B',
                        padding: '4px',
                      }}
                    >
                      {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    loading={loading}
                    disabled={loading}
                  >
                    <span>{t('auth.loginSubmit')}</span>
                  </Button>

                  <div style={{ textAlign: 'center', marginTop: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setStep('forgot')}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0E7C86',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      {t('auth.forgotPasswordLink')}
                    </button>
                  </div>
                </form>
              )}

              {demoMode && (
                <p style={{ fontSize: '12px', color: '#5B7080', marginTop: '12px', textAlign: 'center' }}>
                  {t('auth.mockNote')}
                </p>
              )}
            </>
          )}

          {step === 'forgot' && (
            <form className={styles.authForm} onSubmit={handleStartForgotPassword}>
              <div
                style={{
                  background: '#F0FDFA',
                  border: '1px solid #CCFBF1',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  fontSize: '13px',
                  color: '#0F2A3A',
                  lineHeight: 1.5,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '4px', color: '#1E3A5F' }}>
                  {t('auth.forgotTitle')}
                </div>
                <p style={{ margin: 0 }}>{t('auth.forgotDesc')}</p>
              </div>

              <Input
                label={t('auth.phoneLabel')}
                placeholder={t('auth.phonePlaceholder')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                icon={<Phone size={18} />}
                type="tel"
                required
              />

              <Button type="submit" variant="primary" fullWidth loading={loading} disabled={loading}>
                <TelegramIcon size={18} />
                <span>{t('auth.forgotSubmit')}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                fullWidth
                onClick={() => setStep('form')}
              >
                {t('auth.backToForm')}
              </Button>
            </form>
          )}

          {step === 'verify' && (
            <div className={styles.authForm}>
              {codeSentByBot ? (
                <div
                  style={{
                    background: '#DCFCE7',
                    border: '1px solid #86EFAC',
                    borderRadius: '12px',
                    padding: '12px 14px',
                    fontSize: '13px',
                    color: '#166534',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <CheckCircle2 size={18} />
                  <span>{t('auth.codeReadyBanner')}</span>
                </div>
              ) : (
                <div
                  style={{
                    background: '#E6F4F5',
                    borderRadius: '12px',
                    padding: '14px',
                    fontSize: '13px',
                    color: '#0F2A3A',
                    lineHeight: 1.5,
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: '6px', color: '#1E3A5F' }}>
                    {t('auth.telegramStepTitle')}
                  </div>
                  <p style={{ margin: 0 }}>{t('auth.telegramStepDesc')}</p>
                </div>
              )}

              {botUrl && !codeSentByBot && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '8px' }}>
                  <Button
                    type="button"
                    variant="primary"
                    fullWidth
                    onClick={() => window.open(botUrl, '_blank', 'noopener,noreferrer')}
                    style={{ background: '#24A1DE' }}
                  >
                    <TelegramIcon size={18} />
                    <span>{t('auth.continueTelegram')}</span>
                    <ExternalLink size={16} />
                  </Button>

                  {/* Boshqa telefondan (do'stingizning telefonidan) tasdiqlash uchun QR-kod + @{bot} yo'riqnomasi */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '14px',
                      padding: '12px',
                      borderRadius: '12px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      flexWrap: 'wrap',
                    }}
                  >
                    <QrCodeSvg value={botUrl} size={124} />
                    <div style={{ flex: '1 1 180px', fontSize: '12px', color: '#334155', lineHeight: 1.5 }}>
                      <div style={{ fontWeight: 700, color: '#0F172A', marginBottom: '4px' }}>
                        {t('auth.otherPhoneQrTitle')}
                      </div>
                      <p style={{ margin: '0 0 8px' }}>
                        {t('auth.otherPhoneQrDesc').replace('{bot}', botUsername)}
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyBotLink}
                        style={{
                          border: '1px solid #CBD5E1',
                          background: '#FFFFFF',
                          borderRadius: '8px',
                          padding: '5px 10px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '12px',
                          fontWeight: 600,
                          color: '#0E7C86',
                        }}
                      >
                        <Copy size={13} />
                        {t('auth.copyLink')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div style={{ textAlign: 'center', marginBottom: '4px' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#1E3A5F', marginBottom: '4px' }}>
                  {t('auth.enterTelegramCode')}
                </div>
                <div style={{ fontSize: '12px', color: '#5B7080' }}>
                  {phone} · {t('auth.codeExpiresIn')}: <strong>{formatTimer(expiresLeft)}</strong>
                </div>
              </div>

              <OtpInput value={code} onChange={setCode} length={6} />

              <Button
                type="button"
                variant="primary"
                fullWidth
                loading={loading}
                disabled={code.length !== 6 || loading}
                onClick={handleVerifyCode}
              >
                {loading ? t('auth.verifying') : t('auth.verifyCode')}
              </Button>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginTop: '6px' }}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={resendCooldown > 0 || loading}
                  onClick={handleResend}
                >
                  <RefreshCw size={14} />
                  <span>
                    {resendCooldown > 0
                      ? t('auth.resendWait').replace('{sec}', String(resendCooldown))
                      : t('auth.resendCode')}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setStep('form');
                    setCode('');
                    setSessionToken(null);
                  }}
                >
                  {t('auth.backToForm')}
                </Button>
              </div>
            </div>
          )}

          {/* Language toggle for guests */}
          <div style={{ marginTop: '20px', paddingTop: '14px', borderTop: '1px solid #E3EAEE', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '13px', color: '#5B7080' }}>{t('profile.language')}</span>
            <div className={styles.langToggle}>
              <button
                type="button"
                className={`${styles.langBtn} ${lang === 'uz' ? styles.activeLang : ''}`}
                onClick={() => setLang('uz')}
              >
                O&apos;zb
              </button>
              <button
                type="button"
                className={`${styles.langBtn} ${lang === 'ru' ? styles.activeLang : ''}`}
                onClick={() => setLang('ru')}
              >
                Рус
              </button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
