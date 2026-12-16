import React, { useState, useEffect } from 'react';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BottomNav, type TabType } from './components/BottomNav';
import { DesktopNavbar } from './components/DesktopNavbar';
import { Footer } from './components/Footer';
import { InstallPrompt } from './components/InstallPrompt';
import { HomeView } from './views/HomeView';
import { AppointmentsView } from './views/AppointmentsView';
import { ProfileView } from './views/ProfileView';
import { api } from './api/client';
import type { HospitalInfo } from './api/types';
import styles from './App.module.css';

const MainScreen: React.FC = () => {
  const { lang, setLang, t } = useLanguage();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const mustSetupPassword = Boolean(user && user.role === 'PATIENT' && user.mustChangePassword);

  const handleChangeTab = (nextTab: TabType) => {
    if (mustSetupPassword && nextTab !== 'profile') {
      setActiveTab('profile');
      return;
    }
    setActiveTab(nextTab);
  };

  useEffect(() => {
    if (mustSetupPassword && activeTab !== 'profile') {
      setActiveTab('profile');
    }
  }, [mustSetupPassword, activeTab]);
  const [appointmentCount, setAppointmentCount] = useState<number>(0);
  const [hospital, setHospital] = useState<HospitalInfo | null>(null);

  // PWA install state
  const [canInstall, setCanInstall] = useState(false);
  const [triggerInstallFn, setTriggerInstallFn] = useState<(() => void) | undefined>(undefined);

  const refreshAppointmentCount = async () => {
    if (user) {
      try {
        const list = await api.getMyAppointments();
        const active = list.filter((a) => a.status === 'SCHEDULED' || a.status === 'BOOKED').length;
        setAppointmentCount(active);
      } catch {
        // ignore
      }
    } else {
      setAppointmentCount(0);
    }
  };

  useEffect(() => {
    refreshAppointmentCount();
    api.getHospital().then(setHospital).catch(() => null);
  }, [user]);

  return (
    <div className={styles.appShell}>
      {/* Desktop & Tablet Top Navbar */}
      <DesktopNavbar
        activeTab={activeTab}
        onChangeTab={handleChangeTab}
        appointmentCount={appointmentCount}
        canInstall={canInstall}
        onInstallClick={triggerInstallFn}
      />

      {/* PWA Install Prompt (mobile + desktop) */}
      <InstallPrompt
        onInstallStateChange={(can, fn) => {
          setCanInstall(can);
          setTriggerInstallFn(fn ? () => fn : undefined);
        }}
      />

      {/* Mobile Top Header (only on screens < 768px) */}
      <header className={styles.mobileTopHeader}>
        <button
          className={styles.mobileBrand}
          onClick={() => handleChangeTab('home')}
          aria-label="SmartFlow home"
        >
          <div className={styles.mobileBrandLogo}>S+</div>
          <div className={styles.mobileBrandText}>
            <h1 className={styles.mobileBrandName}>SmartFlow</h1>
            <span className={styles.mobileBrandSub}>Medical Clinic</span>
          </div>
        </button>

        <div className={styles.mobileHeaderRight}>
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
        </div>
      </header>

      {/* Main Content Area */}
      <main className={styles.mainContent}>
        {mustSetupPassword && (
          <div
            style={{
              maxWidth: '720px',
              margin: '12px auto 0',
              padding: '10px 14px',
              borderRadius: '12px',
              background: '#FEF3C7',
              border: '1px solid #F59E0B',
              color: '#92400E',
              fontSize: '13px',
              fontWeight: 700,
              textAlign: 'center',
            }}
          >
            {t('auth.setupRequiredLockNotice')}
          </div>
        )}

        {activeTab === 'home' && !mustSetupPassword && (
          <HomeView
            onNavigateAppointments={() => handleChangeTab('appointments')}
            onBookingSuccess={() => {
              refreshAppointmentCount();
              handleChangeTab('appointments');
            }}
            onRequireAuth={() => handleChangeTab('profile')}
          />
        )}

        {activeTab === 'appointments' && !mustSetupPassword && (
          <AppointmentsView
            onNavigateDoctors={() => handleChangeTab('home')}
            onRequireAuth={() => handleChangeTab('profile')}
          />
        )}

        {(activeTab === 'profile' || mustSetupPassword) && <ProfileView />}
      </main>

      {/* Global Footer (Desktop & Tablet) */}
      <Footer
        hospital={hospital}
        onNavigateHome={() => handleChangeTab('home')}
        onNavigateAppointments={() => handleChangeTab('appointments')}
      />

      {/* Fixed Bottom Navigation (Mobile only: < 768px) */}
      <BottomNav
        activeTab={activeTab}
        onChangeTab={handleChangeTab}
        appointmentCount={appointmentCount}
      />
    </div>
  );
};

export function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <MainScreen />
      </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
