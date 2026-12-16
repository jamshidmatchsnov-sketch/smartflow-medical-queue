import React from 'react';
import styles from './BottomNav.module.css';
import { Home, Calendar, User as UserIcon } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export type TabType = 'home' | 'appointments' | 'profile';

interface BottomNavProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
  appointmentCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  appointmentCount = 0,
}) => {
  const { t } = useLanguage();

  const tabs = [
    { id: 'home' as TabType, label: t('nav.home'), icon: <Home size={22} /> },
    {
      id: 'appointments' as TabType,
      label: t('nav.appointments'),
      icon: <Calendar size={22} />,
      badge: appointmentCount > 0 ? appointmentCount : undefined,
    },
    { id: 'profile' as TabType, label: t('nav.profile'), icon: <UserIcon size={22} /> },
  ];

  return (
    <nav className={styles.bottomNav}>
      <div className={styles.container}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              className={`${styles.tabBtn} ${isActive ? styles.active : ''}`}
              onClick={() => onChangeTab(tab.id)}
            >
              <div className={styles.iconWrapper}>
                {tab.icon}
                {tab.badge && <span className={styles.badge}>{tab.badge}</span>}
              </div>
              <span className={styles.label}>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

