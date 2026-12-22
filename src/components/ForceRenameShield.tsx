import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateUsername } from '../core/usernameGuard';
import { Modal } from './Modal';

export const ForceRenameShield: React.FC = () => {
  const { community, updateCommunity, notify } = useApp();
  const [candidate, setCandidate] = useState('');
  const [error, setError] = useState('');

  if (!community.profile.forceRename) return null;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateUsername(candidate, community.bannedWords);
    if (!res.valid) {
      setError(res.reason ?? 'Geçersiz kullanıcı adı.');
      return;
    }

    const cleanName = candidate.trim();
    updateCommunity((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        username: cleanName,
        forceRename: false,
        forceRenameReason: undefined,
        updatedAt: new Date().toISOString(),
      },
      leaderboard: prev.leaderboard.map((entry) =>
        entry.userId === prev.profile.userId ? { ...entry, username: cleanName } : entry,
      ),
    }));
    setCandidate('');
    setError('');
    notify('Yeni kullanıcı adınız onaylandı ve güncellendi.', 'success');
  };

  return (
    <Modal
      open={true}
      preventClose={true}
      title="Zorunlu Kullanıcı Adı Güncellemesi"
      subtitle="Devam edebilmek için topluluk kurallarına uygun yeni bir kullanıcı adı belirleyin."
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        <div
          className="p-3 rounded-lg flex items-start gap-2.5 text-xs"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            border: '1px solid var(--status-warn-border)',
            color: 'var(--status-warn-text)',
          }}
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {community.profile.forceRenameReason ||
              'Moderatör incelemesi sonucunda mevcut kullanıcı adınızın değiştirilmesi talep edilmiştir.'}
          </span>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Yeni Kullanıcı Adı (3–24 karakter)
          </label>
          <input
            type="text"
            value={candidate}
            onChange={(e) => {
              setCandidate(e.target.value);
              setError('');
            }}
            placeholder="Örn. IktisatAdayi2026"
            className="w-full px-3 py-2.5 rounded-lg text-sm"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            autoFocus
          />
          {error && (
            <p className="text-xs" style={{ color: 'var(--status-error-text)' }}>
              {error}
            </p>
          )}
        </div>

        <button
          type="submit"
          className="w-full min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-primary)',
            color: 'var(--accent-contrast)',
          }}
        >
          Kullanıcı Adını Onayla ve Devam Et
        </button>
      </form>
    </Modal>
  );
};
