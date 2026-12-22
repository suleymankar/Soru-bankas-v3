import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer'
            : 'w-full min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer'
        }
        style={{
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border-strong)',
          color: 'var(--text-primary)',
        }}
        title="Uygulamayı ana ekrana ekle"
      >
        <Download className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
        <span>{compact ? 'Yükle' : 'Ana Ekrana Ekle'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer'
              : 'w-full min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer'
          }
          style={{
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <Share className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
          <span>{compact ? 'Ana Ekran' : 'Ana Ekrana Ekle'}</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Ana Ekrana Ekle (iPhone / iPad)"
          subtitle="AkademikPusula logosuyla tam ekran uygulama gibi açın."
          footer={
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Anladım
            </button>
          }
        >
          <div className="space-y-3 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/akademikpusula_logo_1797185437164.jpg"
                alt="AkademikPusula logosu"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl shrink-0"
                style={{ border: '1px solid var(--border-subtle)' }}
              />
              <div className="text-xs leading-relaxed">
                Safari&apos;den ana ekrana eklediğinizde AkademikPusula logosuyla uygulama simgesi oluşur.
              </div>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
              <li>
                Safari alt çubuğundaki <strong style={{ color: 'var(--text-primary)' }}>Paylaş</strong> simgesine dokunun.
              </li>
              <li>
                Aşağı kaydırıp{' '}
                <strong style={{ color: 'var(--text-primary)' }}>Ana Ekrana Ekle</strong> seçeneğine dokunun.
              </li>
              <li>
                Sağ üstten <strong style={{ color: 'var(--text-primary)' }}>Ekle</strong> butonuna basın.
              </li>
            </ol>
          </div>
        </Modal>
      </>
    );
  }

  return null;
};
