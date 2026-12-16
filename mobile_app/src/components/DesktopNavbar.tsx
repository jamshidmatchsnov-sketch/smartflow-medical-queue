import React from 'react';
import styles from './DesktopNavbar.module.css';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { HeartPulse, Download, User as UserIcon } from 'lucide-react';

export type TabType = 'home' | 'appointments' | 'profile';

interface DesktopNavbarProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
  appointmentCount: number;
  onInstallClick?: () => void;
  canInstall?: boolean;
}

export const DesktopNavbar: React.FC<DesktopNavbarProps> = ({
  activeTab,
  onChangeTab,
  appointmentCount,
  onInstallClick,
  canInstall,
}) => {
  const { lang, setLang, t } = useLanguage();
  const { user } = useAuth();

  const getInitials = (name?: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  };

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        {/* Brand */}
        <button
          className={styles.brand}
          onClick={() => onChangeTab('home')}
          aria-label="SmartFlow home"
        >
          <div className={styles.logo}>
            <HeartPulse size={20} className={styles.logoIcon} />
          </div>
          <div className={styles.brandInfo}>
            <span className={styles.brandName}>SmartFlow</span>
            <span className={styles.brandTagline}>Medical Clinic</span>
          </div>
        </button>

        {/* Center Nav Links */}
        <nav className={styles.nav}>
          <button
            className={`${styles.navLink} ${activeTab === 'home' ? styles.navActive : ''}`}
            onClick={() => onChangeTab('home')}
          >
            {t('nav.home') || 'Bosh sahifa'}
          </button>

          <button
            className={`${styles.navLink} ${activeTab === 'appointments' ? styles.navActive : ''}`}
            onClick={() => onChangeTab('appointments')}
          >
            <span>{t('nav.appointments') || 'Mening qabullarim'}</span>
            {appointmentCount > 0 && (
              <span className={styles.counterBadge}>{appointmentCount}</span>
            )}
          </button>
        </nav>

        {/* Right Actions */}
        <div className={styles.actions}>
          {/* PWA Install Button on Desktop */}
          {canInstall && (
            <button
              onClick={onInstallClick}
              className={styles.installBtn}
              title={lang === 'uz' ? 'Ilovani kompyuterga o\'rnatish' : 'Установить приложение'}
            >
              <Download size={16} />
              <span>{lang === 'uz' ? 'Ilovani o\'rnatish' : 'Установить'}</span>
            </button>
          )}

          {/* Language Switcher */}
          <div className={styles.langPill}>
            <button
              type="button"
              className={`${styles.pillBtn} ${lang === 'uz' ? styles.pillActive : ''}`}
              onClick={() => setLang('uz')}
            >
              UZ
            </button>
            <button
              type="button"
              className={`${styles.pillBtn} ${lang === 'ru' ? styles.pillActive : ''}`}
              onClick={() => setLang('ru')}
            >
              RU
            </button>
          </div>

          {/* User Auth / Profile */}
          {user ? (
            <button
              className={`${styles.userBtn} ${activeTab === 'profile' ? styles.userBtnActive : ''}`}
              onClick={() => onChangeTab('profile')}
            >
              <div className={styles.avatar}>{getInitials(user.fullName)}</div>
              <div className={styles.userNameBlock}>
                <span className={styles.userName}>{user.fullName}</span>
                <span className={styles.userRole}>
                  {user.phone || t('nav.profile')}
                </span>
              </div>
            </button>
          ) : (
            <button
              className={styles.loginBtn}
              onClick={() => onChangeTab('profile')}
            >
              <UserIcon size={16} />
              <span>{t('auth.loginTitle') || 'Kirish'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

