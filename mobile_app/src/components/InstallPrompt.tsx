import React, { useState, useEffect } from 'react';
import styles from './InstallPrompt.module.css';
import { useLanguage } from '../context/LanguageContext';
import { Button } from './ui/Button';
import { Download, X, Share, PlusSquare, Check } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'smartflow_pwa_dismiss_until';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

interface InstallPromptProps {
  onInstallStateChange?: (canInstall: boolean, triggerInstall?: () => void) => void;
}

export const InstallPrompt: React.FC<InstallPromptProps> = ({ onInstallStateChange }) => {
  const { lang } = useLanguage();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  const handleInstallClick = async (eventToUse?: BeforeInstallPromptEvent) => {
    const promptEvent =
      eventToUse || deferredPrompt || (window as any).deferredInstallPrompt;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setShowPrompt(false);
          setDeferredPrompt(null);
          (window as any).deferredInstallPrompt = null;
        }
      } catch (err) {
        console.error('Install prompt error:', err);
      }
    } else {
      alert(
        lang === 'uz'
          ? "Brauzeringiz yuqori o'ng burchagidagi uch nuqta (⋮) menyusini bosing va «Ilovani o'rnatish» (yoki «Bosh ekranga qo'shish») bandini tanlang."
          : "Нажмите на меню (⋮) в правом верхнем углу браузера и выберите «Установить приложение» (или «Добавить на главный экран»)."
      );
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    // Dismiss for 7 days
    localStorage.setItem(DISMISS_KEY, String(Date.now() + SEVEN_DAYS_MS));
  };

  useEffect(() => {
    // 1. Check if already installed
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;

    if (isStandalone) {
      setIsInstalled(true);
      return;
    }

    // 2. Check dismissal in localStorage
    const dismissedUntil = localStorage.getItem(DISMISS_KEY);
    const isDismissed = dismissedUntil && Number(dismissedUntil) > Date.now();

    // 3. Detect iOS Safari
    const ua = window.navigator.userAgent;
    const isIosDevice = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const isSafariBrowser = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/.test(ua);

    if (isIosDevice && isSafariBrowser) {
      setIsIOS(true);
      if (!isDismissed) {
        setShowPrompt(true);
      }
    }

    // 4. Check if prompt was already captured in index.html
    if ((window as any).deferredInstallPrompt) {
      setDeferredPrompt((window as any).deferredInstallPrompt);
      if (!isDismissed) {
        setShowPrompt(true);
      }
    }

    // 5. Always notify desktop navbar that install is available
    if (onInstallStateChange) {
      onInstallStateChange(true, () => handleInstallClick());
    }

    // 6. Show bottom prompt after 3s on initial visits if not dismissed
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!isDismissed) {
      timer = setTimeout(() => {
        setShowPrompt(true);
      }, 3000);
    }

    // 7. Listen for beforeinstallprompt (Android / Desktop Chrome / Edge)
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      (window as any).deferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
      if (!isDismissed) {
        setShowPrompt(true);
      }

      if (onInstallStateChange) {
        onInstallStateChange(true, () => handleInstallClick(promptEvent));
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setShowPrompt(false);
      setDeferredPrompt(null);
      (window as any).deferredInstallPrompt = null;
      if (onInstallStateChange) {
        onInstallStateChange(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled || !showPrompt) {
    return null;
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.promptCard} role="dialog" aria-modal="true">
        <button
          className={styles.closeBtn}
          onClick={handleDismiss}
          aria-label="Yopish"
        >
          <X size={18} />
        </button>

        <div className={styles.cardHeader}>
          <div className={styles.appIcon}>
            <img src="/logo.svg" alt="SmartFlow" width={48} height={48} />
          </div>
          <div>
            <h3 className={styles.title}>SmartFlow</h3>
            <p className={styles.subtitle}>
              {lang === 'uz' ? 'Rasmiy tibbiy ilova' : 'Официальное медицинское приложение'}
            </p>
          </div>
        </div>

        {isIOS ? (
          /* iOS Safari Guide */
          <div className={styles.iosGuide}>
            <p className={styles.iosTitle}>
              {lang === 'uz'
                ? 'Ilovani bosh ekranga qo\'shing:'
                : 'Добавьте приложение на экран «Домой»:'}
            </p>
            <ol className={styles.stepList}>
              <li className={styles.stepItem}>
                <span className={styles.stepNum}>1</span>
                <span>
                  {lang === 'uz' ? 'Brauzer pastidagi ' : 'Нажмите '}
                  <strong>«{lang === 'uz' ? 'Ulashish' : 'Поделиться'}»</strong>
                  <Share size={15} className={styles.inlineIcon} />
                  {lang === 'uz' ? ' belgisini bosing' : ' внизу экрана'}
                </span>
              </li>
              <li className={styles.stepItem}>
                <span className={styles.stepNum}>2</span>
                <span>
                  {lang === 'uz' ? 'Menyudan ' : 'Выберите пункт '}
                  <strong>«{lang === 'uz' ? 'Bosh ekranga qo\'shish' : 'На экран «Домой»'}»</strong>
                  <PlusSquare size={15} className={styles.inlineIcon} />
                </span>
              </li>
              <li className={styles.stepItem}>
                <span className={styles.stepNum}>3</span>
                <span>
                  {lang === 'uz' ? 'Yuqori o\'ngdagi ' : 'В правом верхнем углу нажмите '}
                  <strong>«{lang === 'uz' ? 'Qo\'shish' : 'Добавить'}»</strong>
                  <Check size={15} className={styles.inlineIcon} />
                </span>
              </li>
            </ol>
            <Button variant="outline" size="md" fullWidth onClick={handleDismiss}>
              {lang === 'uz' ? 'Tushunarli' : 'Понятно'}
            </Button>
          </div>
        ) : (
          /* Android & Desktop Chrome */
          <div className={styles.androidPrompt}>
            <p className={styles.desc}>
              {lang === 'uz'
                ? 'SmartFlow ilovasini o\'rnatasizmi? Tezkor kirish, offline rejim va qulay qabul boshqaruvi.'
                : 'Установить SmartFlow? Быстрый доступ, работа без сети и удобная запись к врачам.'}
            </p>
            <div className={styles.actions}>
              <Button
                variant="outline"
                size="md"
                onClick={handleDismiss}
                className={styles.dismissBtn}
              >
                {lang === 'uz' ? 'Keyinroq' : 'Позже'}
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => handleInstallClick()}
                className={styles.installBtn}
              >
                <Download size={16} />
                <span>{lang === 'uz' ? 'O\'rnatish' : 'Установить'}</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

