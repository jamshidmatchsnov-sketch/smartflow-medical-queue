import React from 'react';
import styles from './DoctorCard.module.css';
import { Card } from './Card';
import { MapPin, Award } from 'lucide-react';

export interface DoctorCardProps {
  id: string;
  fullName: string;
  specialtyName: string;
  roomNumber?: string;
  experienceYears?: number;
  selected?: boolean;
  onSelect?: () => void;
  experienceLabel?: string;
  roomLabel?: string;
}

export const DoctorCard: React.FC<DoctorCardProps> = ({
  fullName,
  specialtyName,
  roomNumber,
  experienceYears,
  selected = false,
  onSelect,
  experienceLabel = 'yil tajriba',
  roomLabel = '-xona',
}) => {
  // Initials (e.g., "Dr. Alisher Vohidov" -> "AV")
  const getInitials = (name: string) => {
    const clean = name.replace(/^(Dr\.|Doktor|Врач)\s*/i, '').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'DR';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  };

  return (
    <Card
      interactive
      onClick={onSelect}
      className={`${styles.doctorCard} ${selected ? styles.selected : ''}`}
    >
      <div className={styles.avatar}>
        {getInitials(fullName)}
      </div>
      <div className={styles.info}>
        <h4 className={styles.name}>{fullName}</h4>
        <p className={styles.specialty}>{specialtyName}</p>
        <div className={styles.meta}>
          {roomNumber && (
            <span className={styles.metaItem}>
              <MapPin size={14} />
              {roomNumber} {roomLabel}
            </span>
          )}
          {experienceYears !== undefined && (
            <span className={styles.metaItem}>
              <Award size={14} />
              {experienceYears} {experienceLabel}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
};
