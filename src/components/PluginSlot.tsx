import React from 'react';
import { useApp } from '../context/AppContext';
import type { PluginSlotName } from '../types';

interface PluginSlotProps {
  name: PluginSlotName;
  context?: {
    answered?: boolean;
    isCorrect?: boolean;
    correctCount?: number;
    totalCount?: number;
  };
}

/**
 * Adaptive Shell Eklenti Yuvası (PluginSlot):
 * Yetişkin / Akademik (KPSS) modunda sade ve dikkat dağıtmayan akademik satır sunar;
 * gelecekteki Lise / İlköğretim deneyim modlarında rozet/mini oyun eklentilerine hazırdır.
 */
export const PluginSlot: React.FC<PluginSlotProps> = ({ name, context }) => {
  const { preferences } = useApp();
  const mode = preferences.experienceMode;

  if (name === 'question_footer_slot') {
    if (mode === 'adult_academic') {
      return (
        <div
          className="pt-3 mt-4 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            borderTop: '1px solid var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <span>Akademik KPSS Kabuğu · Eklenti Yuvası Hazır</span>
          <span className="font-mono-num">Seri: {preferences.gamification.currentStreak} gün</span>
        </div>
      );
    }
    return (
      <div
        className="pt-3 mt-4 text-xs flex items-center justify-between"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--accent-primary)',
        }}
      >
        <span>
          {context?.isCorrect
            ? 'Harika ilerleme — Seri puanın arttı.'
            : 'Denemeye devam et — Her soru yeni bir kazanım.'}
        </span>
        <span className="font-mono-num">
          Seri: {preferences.gamification.currentStreak} gün
        </span>
      </div>
    );
  }

  if (name === 'session_complete_slot') {
    if (mode === 'adult_academic') {
      return (
        <div
          className="mt-4 pt-3 text-xs flex items-center justify-between"
          style={{
            borderTop: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <span>Oturum telemetrisi ve durum takip matrisi güncellendi.</span>
          <span className="font-mono-num">
            En Uzun Seri: {preferences.gamification.longestStreak} gün
          </span>
        </div>
      );
    }
    return (
      <div
        className="mt-4 p-3 rounded-lg text-xs"
        style={{
          backgroundColor: 'var(--accent-soft)',
          color: 'var(--accent-primary)',
        }}
      >
        Oyunlaştırma Yuvası Aktif: {context?.correctCount ?? 0}/{context?.totalCount ?? 0} doğru
        tamamlandı.
      </div>
    );
  }

  return null;
};
