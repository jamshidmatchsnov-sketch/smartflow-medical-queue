import React, { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { adminApi } from '../api/client';
import type { User } from '../api/types';
import { useLanguage } from '../context/LanguageContext';

interface AvatarUploaderProps {
  fullName: string;
  avatarUrl?: string | null;
  size?: number;
  onUploaded?: (user: User) => void;
  onError?: (msg: string) => void;
}

async function resizeImageToSquareDataUrl(file: File, targetSize = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Rasmni o\'qishda xatolik'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Yaroqsiz rasm fayli'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const AvatarUploader: React.FC<AvatarUploaderProps> = ({
  fullName,
  avatarUrl,
  size = 84,
  onUploaded,
  onError,
}) => {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const initials = (fullName || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      onError?.(t('avatar.invalidType'));
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await resizeImageToSquareDataUrl(file, 320);
      const res = await adminApi.uploadMyAvatar(dataUrl);
      onUploaded?.(res.user);
    } catch (err: any) {
      onError?.(err.message || t('common.error'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
      <div
        style={{
          position: 'relative',
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '50%',
          overflow: 'hidden',
          background: 'linear-gradient(135deg, #0E7C86 0%, #1E3A5F 100%)',
          color: '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: `${Math.round(size * 0.34)}px`,
          fontWeight: 800,
          border: '3px solid #E6F4F5',
          boxShadow: '0 4px 12px rgba(14, 124, 134, 0.18)',
          flexShrink: 0,
        }}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={fullName}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>

      <div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Camera size={15} />
          {uploading ? t('common.loading') : t('avatar.uploadBtn')}
        </button>
        <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
          {t('avatar.hint')}
        </div>
      </div>
    </div>
  );
};

