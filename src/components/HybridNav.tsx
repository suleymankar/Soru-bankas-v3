import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  BookmarkX,
  Cloud,
  Headphones,
  LayoutGrid,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { countAllFlaggedNoteItems } from '../core/noteHelpers';
import type { AppSection } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

const SIDEBAR_STORAGE_KEY = 'ap_sidebar_collapsed_v1';

interface NavItem {
  id: AppSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
  countHint?: number;
}

interface HybridNavProps {
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
}

export const HybridNav: React.FC<HybridNavProps> = ({
  mobileDrawerOpen,
  onCloseMobileDrawer,
}) => {
  const {
    activeSection,
    setActiveSection,
    community,
    preferences,
    progress,
    authReady,
    firebaseUser,
    cloudRole,
    cloudSyncState,
    signInWithGoogle,
    signOutGoogle,
  } = useApp();
  const { role, tier, username } = community.profile;
  const flags = preferences.featureFlags;

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? 'true' : 'false');
    } catch {
      // Depolama kullanılamıyorsa sessizce geç
    }
  }, [sidebarCollapsed]);

  // Mobil/tablet çekmece açıkken ESC ile kapat
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobileDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen, onCloseMobileDrawer]);

  const isVerifiedAdmin = Boolean(firebaseUser && cloudRole === 'admin');
  const isVerifiedModeratorOrAdmin = Boolean(
    firebaseUser && (cloudRole === 'admin' || cloudRole === 'moderator'),
  );

  const mistakeCount = Object.values(progress.questionProgress ?? {}).filter(
    (r) => r.status === 'wrong' || r.markedForReview,
  ).length;

  const { totalReview: flaggedNoteCount } = countAllFlaggedNoteItems(progress);

  const openTicketCount = community.supportTickets.filter(
    (t) => t.status === 'open' || t.status === 'escalated',
  ).length;

  const allItems: NavItem[] = [
    {
      id: 'study',
      label: 'Çalışma & Test',
      shortLabel: 'Çalışma',
      icon: BookOpen,
      visible: true,
    },
    {
      id: 'notes',
      label: 'Ders Notları',
      shortLabel: 'Notlar',
      icon: BookMarked,
      visible: true,
      countHint: flaggedNoteCount > 0 ? flaggedNoteCount : undefined,
    },
    {
      id: 'mistakes',
      label: 'Hata Defteri',
      shortLabel: 'Hatalar',
      icon: BookmarkX,
      visible: flags.enableMistakeBook,
      countHint: mistakeCount > 0 ? mistakeCount : undefined,
    },
    {
      id: 'progress',
      label: 'Durum Takibi',
      shortLabel: 'Durum',
      icon: BarChart3,
      visible: flags.enableProgressCockpit,
    },
    {
      id: 'leaderboard',
      label: 'Sıralama',
      shortLabel: 'Sıralama',
      icon: Trophy,
      visible: flags.enableLeaderboard,
    },
    {
      id: 'support',
      label: 'Destek Merkezi',
      shortLabel: 'Destek',
      icon: Headphones,
      visible: flags.enableSupportCenter && (!isVerifiedModeratorOrAdmin || role === 'student'),
    },
    {
      id: 'moderator',
      label: 'Moderatör Masası',
      shortLabel: 'Moderatör',
      icon: ShieldCheck,
      visible: isVerifiedModeratorOrAdmin && (role === 'moderator' || role === 'admin'),
      countHint: openTicketCount > 0 ? openTicketCount : undefined,
    },
    {
      id: 'admin',
      label: 'Admin Stüdyosu',
      shortLabel: 'Admin',
      icon: LayoutGrid,
      visible: isVerifiedAdmin && role === 'admin',
    },
    {
      id: 'settings',
      label: 'Ayarlar',
      shortLabel: 'Ayarlar',
      icon: Settings,
      visible: true,
    },
  ];

  const items = allItems.filter((item) => item.visible);

  // Mobilde alt sekme çubuğu en fazla 5 ana öğe ile sıkışmadan 44px+ hedef sunar
  const mobileItems = items.slice(0, 5);

  const renderSidebarBody = (onCollapse: () => void, closeAfterSelect: boolean) => (
    <>
      <div
        className="px-4 py-4 flex items-center justify-between gap-2"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/src/assets/images/akademikpusula_logo_1797185437164.jpg"
            alt="AkademikPusula logosu"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl shrink-0 object-cover"
            style={{ border: '1px solid var(--border-subtle)' }}
          />
          <div className="min-w-0">
            <div
              className="text-base font-bold tracking-tight font-display whitespace-nowrap truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              AkademikPusula
            </div>
            <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              KPSS A · Mikro İktisat
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onCollapse}
          title="Menüyü Gizle (Odak Modu)"
          aria-label="Menüyü Gizle"
          className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                if (closeAfterSelect) onCloseMobileDrawer();
              }}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 text-sm font-medium transition-colors cursor-pointer text-left"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
              aria-current={active ? 'page' : undefined}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.countHint !== undefined && (
                <span
                  className="text-xs font-mono-num shrink-0"
                  style={{
                    color: active ? 'var(--accent-primary)' : 'var(--text-muted)',
                  }}
                >
                  {item.countHint}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div
        className="px-4 py-4 text-xs space-y-3"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <div className="space-y-1">
          <div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
            {username}
          </div>
          <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <span>{tier === 'premium' ? 'Premium Paket' : 'Ücretsiz Paket'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              Seri {preferences.gamification.currentStreak}g
            </span>
          </div>
        </div>

        {authReady && (
          firebaseUser ? (
            <div
              className="p-2.5 rounded-lg space-y-2"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Cloud
                  className="w-3.5 h-3.5 shrink-0"
                  style={{
                    color:
                      cloudSyncState === 'synced'
                        ? 'var(--status-success-text)'
                        : cloudSyncState === 'error'
                          ? 'var(--status-error-text)'
                          : 'var(--accent-primary)',
                  }}
                />
                <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                  {firebaseUser.email ?? firebaseUser.displayName ?? 'Google Hesabı'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void signOutGoogle()}
                className="w-full min-h-[34px] px-2.5 py-1.5 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <LogOut className="w-3.5 h-3.5" />
                Oturumu Kapat
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <LogIn className="w-3.5 h-3.5" />
              Google ile Giriş Yap
            </button>
          )
        )}
        <PWAInstallButton />
      </div>
    </>
  );

  return (
    <>
      {/* MASAÜSTÜ SOL YAN MENÜ: GİZLENDİĞİNDE SOL ÜSTTE GENİŞLETME BUTONU */}
      {sidebarCollapsed ? (
        <div className="hidden lg:flex flex-col items-start shrink-0 pt-5 pl-2">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title="Sol Menüyü Genişlet"
            aria-label="Sol Menüyü Genişlet"
            className="sticky top-4 min-w-[44px] py-3.5 px-2.5 rounded-xl flex flex-col items-center gap-2 text-xs font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            <PanelLeftOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <span
              className="whitespace-nowrap tracking-wide"
              style={{ writingMode: 'vertical-rl' }}
            >
              Menü
            </span>
          </button>
        </div>
      ) : (
        /* MASAÜSTÜ SOL YAN MENÜ (GENİŞLETİLMİŞ 256px) */
        <aside
          className="hidden lg:flex lg:flex-col lg:w-64 shrink-0 min-h-[calc(100vh-44px)]"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRight: '1px solid var(--border-subtle)',
          }}
          aria-label="Ana menü"
        >
          {renderSidebarBody(() => setSidebarCollapsed(true), false)}
        </aside>
      )}

      {/* MOBİL / TABLET / DAR PENCERE GENİŞLETİLEBİLİR SOL MENÜ ÇEKMECESİ */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          style={{ backgroundColor: 'var(--overlay-backdrop)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Sol menü"
          onClick={onCloseMobileDrawer}
        >
          <aside
            className="w-72 max-w-[84vw] h-full flex flex-col shadow-xl"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderRight: '1px solid var(--border-strong)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarBody(onCloseMobileDrawer, true)}
          </aside>
        </div>
      )}

      {/* MOBİL / TABLET ALT GEZİNME ÇUBUĞU (safe-area-inset + 44x44 dokunma hedefleri) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 safe-bottom"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderTop: '1px solid var(--border-subtle)',
        }}
        aria-label="Mobil alt gezinme"
      >
        <div className="grid grid-cols-5">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className="min-h-[54px] px-1 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer"
                style={{
                  color: active ? 'var(--accent-primary)' : 'var(--text-muted)',
                }}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
