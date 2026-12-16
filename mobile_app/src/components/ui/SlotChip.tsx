import React from 'react';
import styles from './SlotChip.module.css';

export interface SlotChipProps {
  time?: string; // e.g. "09:00" or "09:00 - 09:20"
  slot?: { localStartTime: string; localEndTime?: string };
  selected?: boolean;
  isSelected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  onSelect?: () => void;
}

export const SlotChip: React.FC<SlotChipProps> = ({
  time,
  slot,
  selected = false,
  isSelected = false,
  disabled = false,
  onClick,
  onSelect,
}) => {
  const displayTime = time || slot?.localStartTime || '';
  const isCurrentlySelected = selected || isSelected;
  const handleClick = onSelect || onClick;

  return (
    <button
      type="button"
      className={`${styles.slotChip} ${isCurrentlySelected ? styles.selected : ''}`}
      disabled={disabled}
      onClick={handleClick}
    >
      {displayTime}
    </button>
  );
};
