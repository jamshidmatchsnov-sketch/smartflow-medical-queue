import React, { useEffect } from 'react';
import styles from './Toast.module.css';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info';
  onClose: () => void;
  duration?: number;
}

export const Toast: React.FC<ToastProps> = ({
  message,
  type = 'info',
  onClose,
  duration = 3500,
}) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  const icons = {
    success: <CheckCircle2 size={20} className={styles.iconSuccess} />,
    error: <AlertCircle size={20} className={styles.iconError} />,
    info: <Info size={20} className={styles.iconInfo} />,
  };

  return (
    <div className={`${styles.toast} ${styles[type]}`}>
      {icons[type]}
      <span className={styles.message}>{message}</span>
      <button className={styles.closeBtn} onClick={onClose} aria-label="Close">
        <X size={16} />
      </button>
    </div>
  );
};

