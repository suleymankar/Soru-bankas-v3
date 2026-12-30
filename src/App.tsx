import React, { useEffect, useState } from 'react';
import { Cloud, LogIn, PanelLeftOpen, X } from 'lucide-react';
import { platformAdapter } from './adapters';
import { AppFooter } from './components/AppFooter';
import { DevRoleBar } from './components/DevRoleBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ForceRenameShield } from './components/ForceRenameShield';
import { HybridNav } from './components/HybridNav';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AppProvider, useApp } from './context/AppContext';
import { AdminModule } from './modules/admin/AdminModule';
import { LeaderboardModule } from './modules/leaderboard/LeaderboardModule';
import { ModeratorModule } from './modules/moderator/ModeratorModule';
import { NotesModule } from './modules/notes/NotesModule';
import { ProgressModule } from './modules/progress/ProgressModule';
import { SettingsModule } from './modules/settings/SettingsModule';
import { MistakeBookModule } from './modules/study/MistakeBookModule';
import { StudyModule } from './modules/study/StudyModule';
import { SupportModule } from './modules/support/SupportModule';

const AppShell: React.FC = () => {
  const {
    activeSection,
    setActiveSection,
    community,
    toasts,
    dismissToast,
    authReady,
    firebaseUser,
    cloudRole,
    signInWithGoogle,
  } = useApp();
  const { role } = community.profile;
  const isVerifiedAdmin = Boolean(firebaseUser && cloudRole === 'admin');
  const isVerifiedModeratorOrAdmin = Boolean(
    firebaseUser && (cloudRole === 'admin' || cloudRole === 'moderator'),
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Android geri tuşu dostu yönlendirme
  useEffect(() => {
    return platformAdapter.registerBackHandler(() => {
      if (activeSection !== 'study') {
        setActiveSection('study');
        return true;
      }
      return false;
    });
  }, [activeSection, setActiveSection]);

  const renderActiveModule = () => {
    switch (activeSection) {
      case 'study':
        return (
          <ErrorBoundary moduleName="Çalışma ve Soru Motoru">
            <StudyModule />
          </ErrorBoundary>
        );
      case 'notes':
        return (
          <ErrorBoundary moduleName="Ders Notları">
            <NotesModule />
          </ErrorBoundary>
        );
      case 'mistakes':
        return (
          <ErrorBoundary moduleName="Akıllı Hata Defteri">
            <MistakeBookModule />
          </ErrorBoundary>
        );
      case 'progress':
        return (
          <ErrorBoundary moduleName="Kişisel Durum Takibi">
            <ProgressModule />
          </ErrorBoundary>
        );
      case 'leaderboard':
        return (
          <ErrorBoundary moduleName="Sınav Sıralaması">
            <LeaderboardModule />
          </ErrorBoundary>
        );
      case 'support':
        return (
          <ErrorBoundary moduleName="Destek Merkezi">
            <SupportModule />
          </ErrorBoundary>
        );
      case 'moderator':
        return isVerifiedModeratorOrAdmin && (role === 'moderator' || role === 'admin') ? (
          <ErrorBoundary moduleName="Moderatör Masası">
            <ModeratorModule />
          </ErrorBoundary>
        ) : (
          <ErrorBoundary moduleName="Çalışma ve Soru Motoru">
            <StudyModule />
          </ErrorBoundary>
        );
      case 'admin':
        return isVerifiedAdmin && role === 'admin' ? (
          <ErrorBoundary moduleName="Admin Stüdyosu">
            <AdminModule />
          </ErrorBoundary>
        ) : (
          <ErrorBoundary moduleName="Çalışma ve Soru Motoru">
            <StudyModule />
          </ErrorBoundary>
        );
      case 'settings':
        return (
          <ErrorBoundary moduleName="Ayarlar">
            <SettingsModule />
          </ErrorBoundary>
        );
      default:
        return (
          <ErrorBoundary moduleName="Çalışma ve Soru Motoru">
            <StudyModule />
          </ErrorBoundary>
        );
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      <DevRoleBar />

      {/* Mobil / Tablet / Dar Ekran Üst Başlık */}
      <header
        className="lg:hidden px-3 sm:px-4 py-3 flex items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            title="Sol Menüyü Aç"
            aria-label="Sol Menüyü Aç"
            className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              color: 'var(--accent-primary)',
            }}
          >
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Menü</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('study')}
            className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
          >
            <img
              src="/src/assets/images/akademikpusula_logo_1797185437164.jpg"
              alt="AkademikPusula logosu"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg shrink-0 object-cover"
              style={{ border: '1px solid var(--border-subtle)' }}
            />
            <span
              className="text-base font-bold font-display truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              AkademikPusula
            </span>
          </button>
        </div>
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <PWAInstallButton compact />
          {authReady && !firebaseUser ? (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <LogIn className="w-3.5 h-3.5" />
              Giriş Yap
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSection('settings')}
              className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 cursor-pointer max-w-[160px]"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {firebaseUser && (
                <Cloud className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-success-text)' }} />
              )}
              <span className="truncate">{community.profile.username}</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        <HybridNav
          mobileDrawerOpen={mobileDrawerOpen}
          onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-6 pb-8 lg:pb-10">
            {renderActiveModule()}
          </main>
          <AppFooter />
        </div>
      </div>

      {/* Zorunlu Kullanıcı Adı Kalkanı */}
      <ForceRenameShield />

      {/* Tema Uyumlu Toast Bildirimleri */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-20 lg:bottom-5 right-4 z-50 space-y-2 max-w-sm w-[calc(100vw-2rem)]"
          aria-live="polite"
        >
          {toasts.map((toast) => {
            const bg =
              toast.tone === 'success'
                ? 'var(--status-success-bg)'
                : toast.tone === 'error'
                  ? 'var(--status-error-bg)'
                  : toast.tone === 'warning'
                    ? 'var(--status-warn-bg)'
                    : 'var(--bg-elevated)';
            const border =
              toast.tone === 'success'
                ? 'var(--status-success-border)'
                : toast.tone === 'error'
                  ? 'var(--status-error-border)'
                  : toast.tone === 'warning'
                    ? 'var(--status-warn-border)'
                    : 'var(--border-strong)';
            const color =
              toast.tone === 'success'
                ? 'var(--status-success-text)'
                : toast.tone === 'error'
                  ? 'var(--status-error-text)'
                  : toast.tone === 'warning'
                    ? 'var(--status-warn-text)'
                    : 'var(--text-primary)';
            return (
              <div
                key={toast.id}
                className="px-4 py-3 rounded-lg text-xs font-medium flex items-start justify-between gap-2 shadow-sm"
                style={{
                  backgroundColor: bg,
                  border: `1px solid ${border}`,
                  color,
                }}
              >
                <span className="leading-relaxed">{toast.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Bildirimi kapat"
                  className="p-0.5 cursor-pointer shrink-0"
                  style={{ color }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
