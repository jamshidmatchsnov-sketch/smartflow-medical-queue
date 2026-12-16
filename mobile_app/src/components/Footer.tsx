import React from 'react';
import styles from './Footer.module.css';
import { useLanguage } from '../context/LanguageContext';
import type { HospitalInfo } from '../api/types';
import { Phone, MapPin, Clock, ShieldCheck, HeartPulse } from 'lucide-react';

interface FooterProps {
  hospital: HospitalInfo | null;
  onNavigateHome: () => void;
  onNavigateAppointments: () => void;
}

const CURRENT_YEAR = new Date().getFullYear();

export const Footer: React.FC<FooterProps> = ({
  hospital,
  onNavigateHome,
  onNavigateAppointments,
}) => {
  const { t } = useLanguage();

  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        <div className={styles.grid}>
          {/* Brand Col */}
          <div className={styles.col}>
            <div className={styles.brand}>
              <div className={styles.logo}>
                <HeartPulse size={22} className={styles.pulseIcon} />
              </div>
              <span className={styles.brandName}>SmartFlow</span>
            </div>
            <p className={styles.brandDesc}>
              {t('home.greeting')} — onlayn qabul, shaffof tibbiy xizmatlar va zamonaviy tibbiyot tizimi.
            </p>
            <div className={styles.badgeRow}>
              <span className={styles.verifiedBadge}>
                <ShieldCheck size={14} />
                Litsenziyalangan tibbiy markaz
              </span>
            </div>
          </div>

          {/* Quick Links */}
          <div className={styles.col}>
            <h4 className={styles.colTitle}>{t('common.navigation') || 'Navigatsiya'}</h4>
            <ul className={styles.linkList}>
              <li>
                <button onClick={onNavigateHome} className={styles.textLink}>
                  {t('nav.home') || 'Bosh sahifa'}
                </button>
              </li>
              <li>
                <button onClick={onNavigateAppointments} className={styles.textLink}>
                  {t('nav.appointments') || 'Mening qabullarim'}
                </button>
              </li>
            </ul>
          </div>

          {/* Contact Details */}
          <div className={styles.col}>
            <h4 className={styles.colTitle}>{t('common.contacts') || 'Aloqa'}</h4>
            <div className={styles.contactItem}>
              <MapPin size={16} className={styles.contactIcon} />
              <span>{hospital?.address || 'Toshkent sh., Yunusobod t., Amir Temur shoh ko\'chasi 108'}</span>
            </div>
            {hospital?.phone && (
              <a href={`tel:${hospital.phone}`} className={styles.contactItem}>
                <Phone size={16} className={styles.contactIcon} />
                <span>{hospital.phone}</span>
              </a>
            )}
            <div className={styles.contactItem}>
              <Clock size={16} className={styles.contactIcon} />
              <span>Dush - Shan: 08:30 — 18:00</span>
            </div>
          </div>

          {/* Emergency info */}
          <div className={styles.col}>
            <h4 className={styles.colTitle}>Favqulodda yordam</h4>
            <p className={styles.emergencyDesc}>
              Shoshilinch tibbiy holatlarda kechiktirmasdan tez tibbiy yordam xizmatiga murojaat qiling:
            </p>
            <a href="tel:103" className={styles.emergencyBtn}>
              <Phone size={18} />
              <span>Tez yordam — 103</span>
            </a>
          </div>
        </div>

        {/* Bottom bar */}
        <div className={styles.bottomBar}>
          <p className={styles.copyright}>
            © {CURRENT_YEAR} SmartFlow Medical System. Barcha huquqlar himoyalangan.
          </p>
          <p className={styles.subtext}>
            Yagona tibbiy qabul va navbat boshqaruvi platformasi
          </p>
        </div>
      </div>
    </footer>
  );
};
