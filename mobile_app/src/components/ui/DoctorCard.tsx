import React from 'react';
import styles from './DoctorCard.module.css';
import { Card } from './Card';
import { Button } from './Button';
import type { Doctor } from '../../api/types';
import { MapPin, Award, Calendar } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface DoctorCardProps {
  id?: string;
  fullName?: string;
  specialtyName?: string;
  roomNumber?: string;
  experienceYears?: number;
  doctor?: Doctor;
  selected?: boolean;
  onSelect?: (doc: any) => void;
  experienceLabel?: string;
  roomLabel?: string;
}

export const DoctorCard: React.FC<DoctorCardProps> = ({
  id,
  fullName,
  specialtyName,
  roomNumber,
  experienceYears,
  doctor,
  selected = false,
  onSelect,
  experienceLabel = 'yil tajriba',
  roomLabel = '-xona',
}) => {
  const { lang, t } = useLanguage();

  // Resolve values from either flat props or doctor object
  const name = doctor?.user?.fullName || fullName || '';
  const specialty =
    doctor?.specialty
      ? (lang === 'uz' ? doctor.specialty.nameUz : doctor.specialty.nameRu)
      : specialtyName || '';
  const room = doctor?.roomNumber || roomNumber;
  const exp = doctor?.experienceYears !== undefined ? doctor.experienceYears : experienceYears;
  const targetDoc = doctor || { id, user: { fullName: name }, specialty: { nameUz: specialty }, roomNumber: room, experienceYears: exp };

  // Initials (e.g., "Dr. Alisher Vohidov" -> "AV")
  const getInitials = (n: string) => {
    const clean = n.replace(/^(Dr\.|Doktor|Врач)\s*/i, '').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'DR';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  };

  const handleSelect = () => {
    if (onSelect) {
      onSelect(targetDoc);
    }
  };

  return (
    <Card
      interactive
      onClick={handleSelect}
      className={`${styles.doctorCard} ${selected ? styles.selected : ''}`}
    >
      <div className={styles.topRow}>
        <div className={styles.avatar} style={{ overflow: 'hidden' }}>
          {doctor?.user?.avatarUrl ? (
            <img
              src={doctor.user.avatarUrl}
              alt={name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            getInitials(name)
          )}
        </div>
        <div className={styles.info}>
          <h4 className={styles.name}>{name}</h4>
          <p className={styles.specialty}>{specialty}</p>
          <div className={styles.meta}>
            {room && (
              <span className={styles.metaItem}>
                <MapPin size={13} className={styles.metaIcon} />
                {room} {roomLabel}
              </span>
            )}
            {exp !== undefined && (
              <span className={styles.metaItem}>
                <Award size={13} className={styles.metaIcon} />
                {exp} {experienceLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className={styles.cardActions}>
        <Button
          variant="primary"
          fullWidth
          size="md"
          className={styles.bookBtn}
          onClick={(e) => {
            e.stopPropagation();
            handleSelect();
          }}
        >
          <Calendar size={16} />
          <span>{t('doctors.bookAppointment') || 'Qabulga yozilish'}</span>
        </Button>
      </div>
    </Card>
  );
};
