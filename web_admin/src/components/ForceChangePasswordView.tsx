import React, { useState } from 'react';
import { ShieldAlert, KeyRound, LogOut } from 'lucide-react';
import { adminApi } from '../api/client';
import type { User } from '../api/types';
import { useLanguage } from '../context/LanguageContext';

interface ForceChangePasswordViewProps {
  user: User;
  onSuccess: (updatedUser: User) => void;
  onLogout: () => Promise<void>;
}

export const ForceChangePasswordView: React.FC<ForceChangePasswordViewProps> = ({
  user,
  onSuccess,
  onLogout,
}) => {
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError(t('changePassword.minLengthError'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('changePassword.mismatchError'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminApi.changePassword(currentPassword, newPassword);
      onSuccess(res.user);
    } catch (err: any) {
      setError(err.message || t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-box" style={{ maxWidth: '460px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: '#FEF3C7',
              color: '#D97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ShieldAlert size={22} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--color-heading)' }}>
              {t('changePassword.title')}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--color-text-secondary)' }}>
              {user.fullName} ({user.phone})
            </p>
          </div>
        </div>

        <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '18px', lineHeight: 1.5 }}>
          {t('changePassword.subtitle')}
        </p>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'var(--color-error-bg)',
              color: 'var(--color-error)',
              fontSize: '13px',
              marginBottom: '14px',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">{t('changePassword.currentPassword')}</label>
            <input
              type="password"
              className="form-input"
              style={{ width: '100%' }}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div className="form-group">
            <label className="form-label">{t('changePassword.newPassword')}</label>
            <input
              type="password"
              className="form-input"
              style={{ width: '100%' }}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
              autoComplete="new-password"
            />
          </div>
          <div className="form-group">
            <label className="form-label">{t('changePassword.confirmPassword')}</label>
            <input
              type="password"
              className="form-input"
              style={{ width: '100%' }}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              required
              autoComplete="new-password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            disabled={submitting}
          >
            <KeyRound size={16} />
            {submitting ? t('common.loading') : t('changePassword.submit')}
          </button>
        </form>

        <button
          type="button"
          className="btn"
          style={{
            width: '100%',
            marginTop: '10px',
            background: '#F1F5F9',
            color: 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
          }}
          onClick={onLogout}
        >
          <LogOut size={15} />
          {t('auth.logout')}
        </button>
      </div>
    </div>
  );
};

