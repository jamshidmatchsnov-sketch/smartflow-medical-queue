import React from 'react';
import styles from './SlotChip.module.css';

export interface SlotChipProps {
  time: string; // e.g. "09:00" or "09:00 - 09:20"
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export const SlotChip: React.FC<SlotChipProps> = ({
  time,
  selected = false,
  disabled = false,
  onClick,
}) => {
  return (
    <button
      type="button"
      className={`${styles.slotChip} ${selected ? styles.selected : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      {time}
    </button>
  );
};
