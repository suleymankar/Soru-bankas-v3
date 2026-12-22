import React, { useRef, useState } from 'react';
import {
  Cloud,
  Database,
  Download,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { fileAdapter } from '../../adapters';
import { Modal } from '../../components/Modal';
import { useApp } from '../../context/AppContext';
import { mergeProgressStores } from '../../core/migrations';
import { validateUsername } from '../../core/usernameGuard';
import { formatCloudErrorMessage } from '../../firebase';
import { EXPERIENCE_MANIFESTS, PALETTES } from '../../themes/themeEngine';
import type { ExperienceMode, ProgressStore } from '../../types';

export const SettingsModule: React.FC = () => {
  const {
    progress,
    preferences,
    community,
    authReady,
    firebaseUser,
    cloudRole,
    cloudSyncState,
    lastCloudError,
    signInWithGoogle,
    signOutGoogle,
    syncNow,
    setPalette,
    updatePreferences,
    updateProgress,
    updateCommunity,
    loadDemoProgress,
    resetToCleanProgress,
    deleteAccountAndAllData,
    notify,
  } = useApp();

  const [usernameInput, setUsernameInput] = useState(community.profile.username);
  const [usernameError, setUsernameError] = useState('');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveUsername = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateUsername(usernameInput, community.bannedWords);
    if (!res.valid) {
      setUsernameError(res.reason ?? 'Geçersiz kullanıcı adı.');
      return;
    }
    const clean = usernameInput.trim();
    updateCommunity((prev) => ({
      ...prev,
      profile: { ...prev.profile, username: clean, updatedAt: new Date().toISOString() },
      leaderboard: prev.leaderboard.map((l) =>
        l.userId === prev.profile.userId ? { ...l, username: clean } : l,
      ),
    }));
    setUsernameError('');
    notify('Kullanıcı adınız güncellendi.', 'success');
  };

  const handleExportProgress = () => {
    const filename = `akademikpusula-ilerleme-${new Date().toISOString().slice(0, 10)}.json`;
    fileAdapter.downloadJson(filename, progress);
    notify('İlerleme yedeğiniz JSON olarak indirildi.', 'success');
  };

  const handleRestoreProgressFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await fileAdapter.readTextFile(file);
      const parsed = JSON.parse(text) as Partial<ProgressStore>;
      if (!parsed || typeof parsed !== 'object' || !parsed.questionProgress) {
        notify('Geçersiz ilerleme yedeği dosyası.', 'error');
        return;
      }
      const mergeResult = mergeProgressStores(progress, parsed);
      updateProgress(() => mergeResult.mergedStore);
      notify(
        `Kayıpsız birleştirme tamamlandı: +${mergeResult.questionsAdded} yeni, ${mergeResult.questionsUpdatedFromBackup} güncel kayıt eklendi (${mergeResult.questionsKeptLocalNewer} yerel güncel korundu).`,
        'success',
      );
    } catch {
      notify('JSON yedeği okunamadı. Dosya formatını kontrol edin.', 'error');
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const handlePermanentDelete = () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SIL') return;
    setDeleteModalOpen(false);
    setDeleteConfirmText('');
    deleteAccountAndAllData();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <header>
        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Bulut Senkronizasyonu · Görünüm · Yedekleme ve Google Play Veri Uyumu
        </div>
        <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
          Ayarlar ve Hesap Yönetimi
        </h1>
      </header>

      {/* 0. Firebase Google Hesabı ve Bulut Senkronizasyonu */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Google Hesabı ve Firebase Bulut Eşitleme
            </h2>
          </div>
          {firebaseUser && (
            <span
              className="text-xs font-medium px-2.5 py-1 rounded-md"
              style={{
                backgroundColor:
                  cloudSyncState === 'synced'
                    ? 'var(--status-success-bg)'
                    : cloudSyncState === 'error'
                      ? 'var(--status-error-bg)'
                      : 'var(--accent-soft)',
                color:
                  cloudSyncState === 'synced'
                    ? 'var(--status-success-text)'
                    : cloudSyncState === 'error'
                      ? 'var(--status-error-text)'
                      : 'var(--accent-primary)',
              }}
            >
              {cloudSyncState === 'synced'
                ? 'Bulutla Eşitlendi'
                : cloudSyncState === 'syncing'
                  ? 'Eşitleniyor...'
                  : cloudSyncState === 'error'
                    ? 'Eşitleme Hatası'
                    : 'Yerel Mod'}
            </span>
          )}
        </div>

        {!authReady ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Oturum durumu kontrol ediliyor...
          </p>
        ) : firebaseUser ? (
          <div className="space-y-3">
            <div
              className="p-3.5 rounded-lg flex flex-wrap items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                  {firebaseUser.displayName ?? community.profile.username}
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>{firebaseUser.email}</div>
                <div style={{ color: 'var(--text-muted)' }}>
                  Bulut Yetkisi:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {cloudRole === 'admin'
                      ? 'Yönetici (Admin)'
                      : cloudRole === 'moderator'
                        ? 'Moderatör'
                        : cloudRole === null && cloudSyncState === 'syncing'
                          ? 'Kontrol ediliyor...'
                          : 'Öğrenci'}
                  </strong>
                </div>
                {cloudSyncState === 'error' && lastCloudError && (
                  <div className="pt-1 font-medium" style={{ color: 'var(--status-error-text)' }}>
                    {formatCloudErrorMessage(lastCloudError)}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={cloudSyncState === 'syncing'}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Şimdi Eşitle
                </button>
                <button
                  type="button"
                  onClick={() => void signOutGoogle()}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Oturumu Kapat
                </button>
              </div>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Çözdüğünüz sorular, hata defteriniz, tema tercihleriniz ve destek talepleriniz
              Firebase Firestore üzerinde güvenle saklanır ve cihazlar arasında{' '}
              <span className="font-mono-num">Field-Level Merge</span> ile kayıpsız birleştirilir.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Şu an çevrimdışı yerel moddasınız. İlerlemenizi cihazlar arasında eşitlemek,
              sıralamaya katılmak ve bulut yedeği almak için Google hesabınızla giriş yapın.
            </p>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <LogIn className="w-4 h-4" />
              Google ile Giriş Yap
            </button>
          </div>
        )}
      </section>

      {/* 1. Renk Paleti ve Deneyim Kabuğu */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Renk Paleti (Sayfa Yenilenmeden Anında Değişir)
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PALETTES.map((p) => {
            const active = preferences.selectedPalette === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPalette(p.id)}
                className="p-3.5 rounded-lg text-left space-y-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                }}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-4 h-4 rounded-sm border"
                    style={{ backgroundColor: p.previewBg, borderColor: 'var(--border-strong)' }}
                  />
                  <span
                    className="w-4 h-4 rounded-sm border"
                    style={{ backgroundColor: p.previewCard, borderColor: 'var(--border-strong)' }}
                  />
                  <span
                    className="w-4 h-4 rounded-sm"
                    style={{ backgroundColor: p.previewAccent }}
                  />
                </div>
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {p.name}
                </div>
                <div className="text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  {p.description}
                </div>
              </button>
            );
          })}
        </div>

        {/* Deneyim Modu (Adaptive Shell) */}
        <div
          className="pt-4 space-y-2"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Deneyim Kabuğu (ToneDictionary ve Eklenti Yuvaları)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(Object.keys(EXPERIENCE_MANIFESTS) as ExperienceMode[]).map((modeKey) => {
              const m = EXPERIENCE_MANIFESTS[modeKey];
              const active = preferences.experienceMode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() =>
                    updatePreferences((prev) => ({ ...prev, experienceMode: modeKey }))
                  }
                  className="p-3 rounded-lg text-left cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {m.name}
                  </div>
                  <div className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {m.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Çalışma Tercihleri */}
        <div
          className="pt-4 space-y-3 text-sm"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.studyPrefs.showTimer}
                onChange={(e) =>
                  updatePreferences((prev) => ({
                    ...prev,
                    studyPrefs: { ...prev.studyPrefs, showTimer: e.target.checked },
                  }))
                }
              />
              <span>Soru ekranında kronometreyi göster</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={preferences.studyPrefs.enableKeyboardShortcuts}
                onChange={(e) =>
                  updatePreferences((prev) => ({
                    ...prev,
                    studyPrefs: {
                      ...prev.studyPrefs,
                      enableKeyboardShortcuts: e.target.checked,
                    },
                  }))
                }
              />
              <span>Klavye kısayollarını etkinleştir (A–E, H, F, Enter)</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              Cevaplama Modu:
            </span>
            {(
              [
                ['instant', 'Şıkka dokununca hemen aç'],
                ['confirm', 'Önce seç, "Cevapla" tuşuyla aç'],
              ] as const
            ).map(([modeVal, label]) => {
              const active = (preferences.studyPrefs.answerRevealMode ?? 'instant') === modeVal;
              return (
                <button
                  key={modeVal}
                  type="button"
                  onClick={() =>
                    updatePreferences((prev) => ({
                      ...prev,
                      studyPrefs: { ...prev.studyPrefs, answerRevealMode: modeVal },
                    }))
                  }
                  className="min-h-[36px] px-3 py-1.5 rounded-lg font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                    color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Kullanıcı Adı (UsernameGuard Korumalı) */}
      <section
        className="rounded-xl p-5 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Kullanıcı Adı (UsernameGuard Korumalı)
          </h2>
        </div>

        <form onSubmit={handleSaveUsername} className="flex flex-wrap gap-2 items-start">
          <div className="flex-1 min-w-[220px]">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => {
                setUsernameInput(e.target.value);
                setUsernameError('');
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            {usernameError && (
              <p className="text-xs mt-1.5" style={{ color: 'var(--status-error-text)' }}>
                {usernameError}
              </p>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            Güncelle
          </button>
        </form>
      </section>

      {/* 3. Çoklu Cihaz JSON İlerleme Yedeği ve Field-Level Merge */}
      <section
        className="rounded-xl p-5 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Çoklu Cihaz Uyumlu İlerleme Yedeği (Field-Level Merge)
        </h2>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Geri yükleme işleminde mevcut ilerlemeniz ezilmez; her soru ID&apos;si en güncel{' '}
          <span className="font-mono-num">updatedAt</span> zaman damgasına göre kayıpsız
          birleştirilir. Çevrimdışı kuyrukta bekleyen işlem sayısı:{' '}
          <strong className="font-mono-num">{(progress.syncQueue ?? []).length}</strong>.
        </p>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExportProgress}
            className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Download className="w-4 h-4" />
            JSON İlerleme Yedeği İndir
          </button>

          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Upload className="w-4 h-4" />
            JSON Yedekten Birleştir (Geri Yükle)
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreProgressFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={loadDemoProgress}
            className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Database className="w-3.5 h-3.5" />
            Demo Geçmişi Yükle
          </button>

          <button
            type="button"
            onClick={resetToCleanProgress}
            className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sıfır Başlangıca Dön
          </button>
        </div>
      </section>

      {/* 4. Google Play Zorunluluğu: Kalıcı Hesap ve Veri Silme */}
      <section
        className="rounded-xl p-5 space-y-3"
        style={{
          backgroundColor: 'var(--status-error-bg)',
          border: '1px solid var(--status-error-border)',
        }}
      >
        <h2 className="text-base font-semibold" style={{ color: 'var(--status-error-text)' }}>
          Veri Gizliliği ve Kalıcı Hesap Silme (Mağaza Uyumu)
        </h2>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
          Google Play Store veri güvenliği politikası gereği, tüm ilerleme, destek talebi ve profil
          verilerinizi tek adımda hem bu cihazdan hem de bağlı Firebase bulut hesabınızdan kalıcı
          olarak silebilirsiniz. Bu işlem geri alınamaz.
        </p>
        <button
          type="button"
          onClick={() => setDeleteModalOpen(true)}
          className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--status-error-text)',
            color: 'var(--bg-primary)',
          }}
        >
          <Trash2 className="w-4 h-4" />
          Hesabımı ve Tüm Verilerimi Kalıcı Olarak Sil
        </button>
      </section>

      <Modal
        open={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeleteConfirmText('');
        }}
        title="Hesabı ve Tüm Verileri Kalıcı Olarak Sil"
        subtitle="Bu işlem tüm 5 yerel veri kutusunu ve bağlı Firebase bulut kayıtlarınızı temizler; geri alınamaz."
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDeleteModalOpen(false);
                setDeleteConfirmText('');
              }}
              className="px-4 py-2 rounded-lg text-sm cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={handlePermanentDelete}
              disabled={deleteConfirmText.trim().toUpperCase() !== 'SIL'}
              className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--status-error-text)',
                color: 'var(--bg-primary)',
              }}
            >
              Kalıcı Olarak Sil
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Onaylamak için aşağıdaki kutuya büyük harfle <strong className="font-mono-num">SIL</strong>{' '}
            yazın.
          </p>
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="SIL"
            className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-mono-num"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--status-error-border)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
      </Modal>
    </div>
  );
};
