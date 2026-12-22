import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Database, Palette, RotateCcw, Shield, UserCheck } from 'lucide-react';
import { platformAdapter } from '../adapters';
import { useApp } from '../context/AppContext';
import { PALETTES } from '../themes/themeEngine';
import type { UserRole, UserTier } from '../types';

export const DevRoleBar: React.FC = () => {
  const {
    community,
    preferences,
    progress,
    firebaseUser,
    cloudRole,
    switchRole,
    switchTier,
    setPalette,
    loadDemoProgress,
    resetToCleanProgress,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);

  // Yalnızca doğrulanmış bulut yöneticilerine görünür
  if (!platformAdapter.enableAdminStudio || !firebaseUser || cloudRole !== 'admin') {
    return null;
  }

  const { role, tier } = community.profile;
  const solvedCount = Object.keys(progress.questionProgress ?? {}).length;

  const roles: { id: UserRole; label: string }[] = [
    { id: 'student', label: 'Öğrenci' },
    { id: 'moderator', label: 'Moderatör' },
    { id: 'admin', label: 'Admin' },
  ];

  const tiers: { id: UserTier; label: string }[] = [
    { id: 'free', label: 'Ücretsiz' },
    { id: 'premium', label: 'Premium' },
  ];

  if (collapsed) {
    return (
      <div
        className="w-full px-4 py-1 flex items-center justify-between text-xs safe-top"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <span className="truncate">
          Yönetici Görünümü · {roles.find((r) => r.id === role)?.label} /{' '}
          {tier === 'premium' ? 'Premium' : 'Ücretsiz'}
        </span>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          style={{ color: 'var(--accent-primary)' }}
        >
          Aç <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="w-full px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs safe-top"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderBottom: '1px solid var(--border-subtle)',
        color: 'var(--text-secondary)',
      }}
    >
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span
          className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap"
          style={{ color: 'var(--text-primary)' }}
        >
          <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
          Yönetici Görünümü
        </span>

        {/* Rol Değiştirici */}
        <div
          className="inline-flex items-center rounded-md p-0.5"
          style={{ backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-subtle)' }}
          role="group"
          aria-label="Rol değiştirici"
        >
          {roles.map((r) => {
            const active = role === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => switchRole(r.id)}
                className="px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                  color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                }}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        {/* Paket Değiştirici */}
        <div
          className="inline-flex items-center rounded-md p-0.5"
          style={{ backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-subtle)' }}
          role="group"
          aria-label="Paket değiştirici"
        >
          {tiers.map((tItem) => {
            const active = tier === tItem.id;
            return (
              <button
                key={tItem.id}
                type="button"
                onClick={() => switchTier(tItem.id)}
                className="px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {tItem.label}
              </button>
            );
          })}
        </div>

        {/* Hızlı Demo / Sıfır Başlangıç Geçişi */}
        <div className="hidden md:inline-flex items-center gap-1.5">
          {solvedCount > 0 ? (
            <button
              type="button"
              onClick={resetToCleanProgress}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Kişisel Durum Takip verisini sıfır başlangıç durumuna döndür"
            >
              <RotateCcw className="w-3 h-3" />
              Sıfır Başlangıç
            </button>
          ) : (
            <button
              type="button"
              onClick={loadDemoProgress}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--accent-primary)',
              }}
            >
              <Database className="w-3 h-3" />
              Demo Geçmiş Yükle
            </button>
          )}
        </div>
      </div>

      {/* Sağ Taraf: Tek Tık Palet Seçici + Daralt */}
      <div className="flex items-center gap-2">
        <div className="inline-flex items-center gap-1" aria-label="Hızlı renk paleti">
          <Palette className="w-3.5 h-3.5 hidden sm:block" style={{ color: 'var(--text-muted)' }} />
          {PALETTES.map((p) => {
            const active = preferences.selectedPalette === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPalette(p.id)}
                className="px-2 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  border: active ? '1px solid var(--accent-primary)' : '1px solid transparent',
                }}
              >
                {p.shortName}
              </button>
            );
          })}
        </div>

        <span
          className="hidden lg:inline-flex items-center gap-1 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <UserCheck className="w-3.5 h-3.5" />
          {community.profile.username}
        </span>

        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="Simülasyon çubuğunu gizle"
          className="p-1 rounded cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
