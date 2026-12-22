import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Layers,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ActivityChartRange,
  buildActivityBuckets,
  computePeriodStats,
  computeProgressMetrics,
  StatsPeriod,
} from '../../core/poolEngine';

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return '—';
  }
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return '0 dk';
  if (safe < 60) return `${safe} sn`;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours} sa ${minutes} dk` : `${hours} sa`;
  }
  return seconds > 0 && minutes < 10 ? `${minutes} dk ${seconds} sn` : `${minutes} dk`;
}

const PERIOD_TABS: { id: StatsPeriod; label: string; shortLabel: string }[] = [
  { id: 'daily', label: 'Günlük (Bugün)', shortLabel: 'Bugün' },
  { id: 'weekly', label: 'Haftalık (7 Gün)', shortLabel: 'Haftalık' },
  { id: 'monthly', label: 'Aylık (30 Gün)', shortLabel: 'Aylık' },
  { id: 'all', label: 'Tüm Zamanlar', shortLabel: 'Tümü' },
];

const CHART_RANGES: { id: ActivityChartRange; label: string }[] = [
  { id: '7d', label: 'Son 7 Gün' },
  { id: '30d', label: 'Son 30 Gün' },
  { id: '6m', label: 'Son 6 Ay' },
];

export const ProgressModule: React.FC = () => {
  const {
    content,
    progress,
    telemetry,
    preferences,
    triggerStudyAction,
    loadDemoProgress,
    resetToCleanProgress,
  } = useApp();

  const [examFilter, setExamFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<StatsPeriod>('weekly');
  const [chartRange, setChartRange] = useState<ActivityChartRange>('7d');
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});

  const metrics = useMemo(
    () =>
      computeProgressMetrics(
        content,
        progress,
        telemetry,
        preferences.poolPolicy,
        examFilter,
        subjectFilter,
      ),
    [content, progress, telemetry, preferences.poolPolicy, examFilter, subjectFilter],
  );

  const periodStatsMap = useMemo(
    () => ({
      daily: computePeriodStats(progress.dailyActivity, 'daily'),
      weekly: computePeriodStats(progress.dailyActivity, 'weekly'),
      monthly: computePeriodStats(progress.dailyActivity, 'monthly'),
      all: computePeriodStats(progress.dailyActivity, 'all'),
    }),
    [progress.dailyActivity],
  );

  const activePeriodStats = periodStatsMap[selectedPeriod];

  const activityBuckets = useMemo(
    () => buildActivityBuckets(progress.dailyActivity, chartRange),
    [progress.dailyActivity, chartRange],
  );

  const maxSolvedBucket = Math.max(4, ...activityBuckets.map((b) => b.solved));

  const inspectedBucket = useMemo(() => {
    if (selectedBucketKey) {
      const found = activityBuckets.find((b) => b.key === selectedBucketKey);
      if (found) return found;
    }
    // Varsayılan olarak en son aktivite olan günü veya son çubuğu göster
    for (let i = activityBuckets.length - 1; i >= 0; i--) {
      if (activityBuckets[i].solved > 0) return activityBuckets[i];
    }
    return activityBuckets[activityBuckets.length - 1] ?? null;
  }, [activityBuckets, selectedBucketKey]);

  const recentActiveDays = useMemo(() => {
    const da = progress.dailyActivity ?? {};
    return Object.entries(da)
      .filter(([key, rec]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && rec && (rec.solvedCount ?? 0) > 0)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 10)
      .map(([dateKey, rec]) => {
        const correct = Math.max(0, rec.correctCount ?? 0);
        const wrong = Math.max(0, rec.wrongCount ?? 0);
        const solved = Math.max(correct + wrong, rec.solvedCount ?? 0);
        const accuracy = solved > 0 ? Math.round((correct / solved) * 100) : 0;
        const net = Number((correct - wrong / 4).toFixed(2));
        return {
          dateKey,
          label: new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('tr-TR', {
            day: '2-digit',
            month: 'short',
            weekday: 'short',
            timeZone: 'UTC',
          }),
          solved,
          correct,
          wrong,
          accuracy,
          net,
          timeSpentSeconds: Math.max(0, rec.timeSpentSeconds ?? 0),
        };
      });
  }, [progress.dailyActivity]);

  const handleSelectPeriod = (period: StatsPeriod) => {
    setSelectedPeriod(period);
    if (period === 'weekly' || period === 'daily') setChartRange('7d');
    else if (period === 'monthly') setChartRange('30d');
    else if (period === 'all') setChartRange('6m');
    setSelectedBucketKey(null);
  };

  const kpiCards = [
    {
      label: 'Çözülen Tekil Aktif Soru',
      value: `${metrics.totalUniqueSolvedActive} / ${metrics.totalActiveQuestions}`,
      sub: 'Emekli sorular payda dışıdır',
    },
    {
      label: 'Genel Doğruluk Oranı',
      value: `%${metrics.overallAccuracyPercent}`,
      sub: 'Tüm aktif denemeler',
    },
    {
      label: 'Aktif Çalışma Serisi',
      value: `${preferences.gamification.currentStreak} gün`,
      sub: `En uzun: ${preferences.gamification.longestStreak} gün`,
    },
    {
      label: 'Ortalama Çözüm Süresi',
      value: `${metrics.avgSolveTimeSeconds} sn`,
      sub: 'Soru başı ortalama',
    },
    {
      label: metrics.totalSubtopicsCount > 0 ? 'Çalışılan Konu' : 'Çalışılan Ünite',
      value:
        metrics.totalSubtopicsCount > 0
          ? `${metrics.studiedSubtopicsCount} / ${metrics.totalSubtopicsCount}`
          : `${metrics.studiedTopicsCount} / ${metrics.totalTopicsCount}`,
      sub:
        metrics.totalSubtopicsCount > 0
          ? `${metrics.studiedTopicsCount}/${metrics.totalTopicsCount} ünite · özet veya çözüm`
          : 'Özet veya soru çözümü',
    },
    {
      label: 'Hata Defterinde Bekleyen',
      value: `${metrics.mistakeBookCount}`,
      sub: 'Tekrar gerektiren aktif soru',
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Başlık + Sınav / Ders Filtreleri + Tek Tık Demo / Sıfır Başlangıç */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Analitik Hakimiyet Kokpiti · Günlük, Haftalık ve Aylık Performans Takibi
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
            Kişisel Durum Takibi
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sınav filtresi"
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Tüm Sınavlar</option>
            {content.exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Ders filtresi"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Tüm Dersler</option>
            {content.subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={
              metrics.totalUniqueSolvedActive > 0 ? resetToCleanProgress : loadDemoProgress
            }
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {metrics.totalUniqueSolvedActive > 0 ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                Sıfırla
              </>
            ) : (
              <>
                <Database className="w-3.5 h-3.5" />
                Demo Geçmişi Yükle
              </>
            )}
          </button>
        </div>
      </header>

      {/* DÖNEMSEL ÇALIŞMA İSTATİSTİKLERİ (Günlük · Haftalık · Aylık · Tüm Zamanlar) */}
      <section
        className="rounded-xl p-5 space-y-5"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Dönemsel Çalışma İstatistikleri
              </h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Günlük, haftalık, aylık ve tüm zamanlar bazında doğru, yanlış, KPSS net ve süre
              takibi.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap rounded-lg p-1 gap-1"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
            role="tablist"
            aria-label="İstatistik dönemi seçimi"
          >
            {PERIOD_TABS.map((tab) => {
              const active = selectedPeriod === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectPeriod(tab.id)}
                  className="min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                    color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Seçili Dönem Ana Kartları */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div
            className="rounded-lg p-3.5 space-y-1"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Çözülen ({activePeriodStats.label})
            </div>
            <div
              className="text-2xl font-bold font-mono-num"
              style={{ color: 'var(--text-primary)' }}
            >
              {activePeriodStats.solvedCount}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {selectedPeriod === 'daily'
                ? activePeriodStats.solvedCount > 0
                  ? 'Bugün aktif'
                  : 'Henüz çözüm yok'
                : `Günlük ort. ${activePeriodStats.avgSolvedPerDay} soru`}
            </div>
          </div>

          <div
            className="rounded-lg p-3.5 space-y-1"
            style={{
              backgroundColor: 'var(--status-success-bg)',
              border: '1px solid var(--status-success-border)',
            }}
          >
            <div
              className="text-xs flex items-center gap-1 font-medium"
              style={{ color: 'var(--status-success-text)' }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Doğru Sayısı
            </div>
            <div
              className="text-2xl font-bold font-mono-num"
              style={{ color: 'var(--status-success-text)' }}
            >
              {activePeriodStats.correctCount}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {activePeriodStats.accuracyPercent !== null
                ? `Başarı: %${activePeriodStats.accuracyPercent}`
                : 'Veri bekleniyor'}
            </div>
          </div>

          <div
            className="rounded-lg p-3.5 space-y-1"
            style={{
              backgroundColor: 'var(--status-error-bg)',
              border: '1px solid var(--status-error-border)',
            }}
          >
            <div
              className="text-xs flex items-center gap-1 font-medium"
              style={{ color: 'var(--status-error-text)' }}
            >
              <XCircle className="w-3.5 h-3.5" />
              Yanlış Sayısı
            </div>
            <div
              className="text-2xl font-bold font-mono-num"
              style={{ color: 'var(--status-error-text)' }}
            >
              {activePeriodStats.wrongCount}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {activePeriodStats.solvedCount > 0
                ? `Hata oranı: %${100 - (activePeriodStats.accuracyPercent ?? 0)}`
                : 'Veri bekleniyor'}
            </div>
          </div>

          <div
            className="rounded-lg p-3.5 space-y-1"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              KPSS Net (4Y 1D)
            </div>
            <div
              className="text-2xl font-bold font-mono-num"
              style={{ color: 'var(--accent-primary)' }}
            >
              {activePeriodStats.kpssNet}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {activePeriodStats.activeDays > 0
                ? `${activePeriodStats.activeDays} aktif çalışma günü`
                : 'Aktif gün yok'}
            </div>
          </div>

          <div
            className="rounded-lg p-3.5 space-y-1 col-span-2 sm:col-span-1"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Çalışma Süresi
            </div>
            <div
              className="text-2xl font-bold font-mono-num"
              style={{ color: 'var(--text-primary)' }}
            >
              {formatDuration(activePeriodStats.timeSpentSeconds)}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {activePeriodStats.avgSecondsPerQuestion > 0
                ? `Soru başı ~${activePeriodStats.avgSecondsPerQuestion} sn`
                : 'Süre kaydı yok'}
            </div>
          </div>
        </div>

        {/* Doğru / Yanlış Oran Çubuğu */}
        {activePeriodStats.solvedCount > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono-num">
              <span style={{ color: 'var(--status-success-text)' }}>
                Doğru: {activePeriodStats.correctCount} (%{activePeriodStats.accuracyPercent})
              </span>
              <span style={{ color: 'var(--status-error-text)' }}>
                Yanlış: {activePeriodStats.wrongCount} (%{100 - (activePeriodStats.accuracyPercent ?? 0)})
              </span>
            </div>
            <div
              className="h-2.5 rounded-full overflow-hidden flex"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div
                style={{
                  width: `${activePeriodStats.accuracyPercent ?? 0}%`,
                  backgroundColor: 'var(--status-success-text)',
                }}
              />
              <div
                style={{
                  width: `${100 - (activePeriodStats.accuracyPercent ?? 0)}%`,
                  backgroundColor: 'var(--status-error-text)',
                }}
              />
            </div>
          </div>
        )}

        {/* Dönemler Arası Özet Karşılaştırma Tablosu */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr
                style={{
                  borderBottom: '1px solid var(--border-strong)',
                  color: 'var(--text-muted)',
                }}
              >
                <th className="py-2 pr-3 font-semibold">Dönem</th>
                <th className="py-2 px-2 font-semibold text-right">Aktif Gün</th>
                <th className="py-2 px-2 font-semibold text-right">Çözülen</th>
                <th className="py-2 px-2 font-semibold text-right">Doğru</th>
                <th className="py-2 px-2 font-semibold text-right">Yanlış</th>
                <th className="py-2 px-2 font-semibold text-right">Net</th>
                <th className="py-2 px-2 font-semibold text-right">Başarı</th>
                <th className="py-2 pl-2 font-semibold text-right">Süre</th>
              </tr>
            </thead>
            <tbody>
              {PERIOD_TABS.map((tab) => {
                const st = periodStatsMap[tab.id];
                const isSelected = selectedPeriod === tab.id;
                return (
                  <tr
                    key={tab.id}
                    onClick={() => handleSelectPeriod(tab.id)}
                    className="cursor-pointer transition-colors"
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <td
                      className="py-2.5 pr-3 font-medium"
                      style={{
                        color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                    >
                      {tab.label}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono-num"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {tab.id === 'all' ? `${st.activeDays} gün` : `${st.activeDays}/${st.totalDaysInPeriod}`}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono-num font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {st.solvedCount}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono-num font-semibold"
                      style={{ color: 'var(--status-success-text)' }}
                    >
                      {st.correctCount}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono-num font-semibold"
                      style={{ color: 'var(--status-error-text)' }}
                    >
                      {st.wrongCount}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono-num"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      {st.kpssNet}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono-num"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {st.accuracyPercent !== null ? `%${st.accuracyPercent}` : '—'}
                    </td>
                    <td
                      className="py-2.5 pl-2 text-right font-mono-num whitespace-nowrap"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {formatDuration(st.timeSpentSeconds)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6 Üst Özet Kartı (Genel Havuz KPI) */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl p-4 space-y-1"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
              {card.label}
            </div>
            <div
              className="text-xl font-bold font-mono-num pt-1"
              style={{ color: 'var(--text-primary)' }}
            >
              {card.value}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {card.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Aktivite Grafiği (Doğru / Yanlış Yığılmış Çubuklar) + Zorluk & Bilişsel Kırılım */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Tema Uyumlu 7 Gün / 30 Gün / 6 Ay SVG Çalışma Aktivite Grafiği */}
        <section
          className="lg:col-span-7 rounded-xl p-5 flex flex-col justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Doğru / Yanlış Aktivite ve Başarı Trendi
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Yeşil bölüm doğru, kırmızı bölüm yanlış sayısını; sarı çizgi doğruluk yüzdesini
                gösterir. Detay için çubuğa dokunun.
              </p>
            </div>
            <div
              className="inline-flex rounded-lg p-0.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {CHART_RANGES.map((range) => (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => {
                    setChartRange(range.id);
                    setSelectedBucketKey(null);
                  }}
                  className="px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor:
                      chartRange === range.id ? 'var(--accent-primary)' : 'transparent',
                    color:
                      chartRange === range.id ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  }}
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>

          {/* Seçili Çubuk Detay Şeridi */}
          {inspectedBucket && (
            <div
              className="rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {inspectedBucket.fullLabel}
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono-num">
                <span style={{ color: 'var(--text-primary)' }}>
                  Toplam: <strong>{inspectedBucket.solved}</strong>
                </span>
                <span style={{ color: 'var(--status-success-text)' }}>
                  Doğru: <strong>{inspectedBucket.correct}</strong>
                </span>
                <span style={{ color: 'var(--status-error-text)' }}>
                  Yanlış: <strong>{inspectedBucket.wrong}</strong>
                </span>
                <span style={{ color: 'var(--accent-primary)' }}>
                  %{inspectedBucket.accuracy}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {formatDuration(inspectedBucket.timeSpentSeconds)}
                </span>
              </div>
            </div>
          )}

          <div className="ap-svg-canvas w-full overflow-x-auto">
            <svg
              viewBox="0 0 560 220"
              className="w-full h-auto"
              role="img"
              aria-label="Doğru ve yanlış soru çözüm aktivite grafiği"
            >
              {/* Yatay Kılavuz Çizgileri */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 180 - ratio * 150;
                return (
                  <g key={idx}>
                    <line
                      x1="36"
                      y1={y}
                      x2="540"
                      y2={y}
                      stroke="var(--chart-guide)"
                      strokeWidth="0.8"
                      strokeDasharray={idx === 0 ? undefined : '3 3'}
                    />
                    <text x="6" y={y + 4} fill="var(--text-muted)" fontSize="10">
                      {Math.round(ratio * maxSolvedBucket)}
                    </text>
                  </g>
                );
              })}

              {/* Yığılmış Doğru (yeşil) + Yanlış (kırmızı) Çubuklar */}
              {activityBuckets.map((pt, i) => {
                const plotWidth = 496;
                const step = plotWidth / Math.max(1, activityBuckets.length);
                const barW = Math.max(6, Math.min(34, step * 0.58));
                const x = 40 + i * step + (step - barW) / 2;
                const correctH = (pt.correct / maxSolvedBucket) * 150;
                const wrongH = (pt.wrong / maxSolvedBucket) * 150;
                const yCorrect = 180 - correctH;
                const yWrong = yCorrect - wrongH;
                const isSelected = inspectedBucket?.key === pt.key;
                const showLabel =
                  chartRange !== '30d' || i % 5 === 0 || i === activityBuckets.length - 1;

                return (
                  <g
                    key={pt.key}
                    onClick={() => setSelectedBucketKey(pt.key)}
                    className="cursor-pointer"
                  >
                    {/* Dokunma alanı kolaylığı */}
                    <rect
                      x={40 + i * step}
                      y="24"
                      width={step}
                      height="160"
                      fill={isSelected ? 'var(--accent-soft)' : 'transparent'}
                      opacity={isSelected ? '0.6' : '0'}
                      rx="4"
                    />
                    {pt.correct > 0 && (
                      <rect
                        x={x}
                        y={yCorrect}
                        width={barW}
                        height={Math.max(1, correctH)}
                        rx={pt.wrong > 0 ? '0' : '3'}
                        fill="var(--status-success-text)"
                        opacity={isSelected ? '0.95' : '0.78'}
                      >
                        <title>
                          {pt.fullLabel}: {pt.correct} doğru, {pt.wrong} yanlış (%{pt.accuracy})
                        </title>
                      </rect>
                    )}
                    {pt.wrong > 0 && (
                      <rect
                        x={x}
                        y={yWrong}
                        width={barW}
                        height={Math.max(1, wrongH)}
                        rx="2"
                        fill="var(--status-error-text)"
                        opacity={isSelected ? '0.95' : '0.82'}
                      >
                        <title>
                          {pt.fullLabel}: {pt.correct} doğru, {pt.wrong} yanlış (%{pt.accuracy})
                        </title>
                      </rect>
                    )}
                    {showLabel && (
                      <text
                        x={x + barW / 2}
                        y="200"
                        textAnchor="middle"
                        fill={isSelected ? 'var(--accent-primary)' : 'var(--text-secondary)'}
                        fontSize="10"
                        fontWeight={isSelected ? '600' : '400'}
                      >
                        {pt.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Doğruluk Yüzdesi Trend Çizgisi */}
              <polyline
                fill="none"
                stroke="var(--chart-curve-2)"
                strokeWidth="2.2"
                points={activityBuckets
                  .map((pt, i) => {
                    const step = 496 / Math.max(1, activityBuckets.length);
                    const cx = 40 + i * step + step / 2;
                    const cy = 180 - (pt.accuracy / 100) * 150;
                    return `${cx},${cy}`;
                  })
                  .join(' ')}
              />
            </svg>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: 'var(--status-success-text)' }}
                />
                Doğru
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: 'var(--status-error-text)' }}
                />
                Yanlış
              </span>
            </div>
            <span>Sarı/Kehribar çizgi: Başarı yüzdesi (%)</span>
          </div>

          {/* Son Aktif Günler Dökümü */}
          {recentActiveDays.length > 0 && (
            <div
              className="pt-3 space-y-2"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Son Aktif Günler Dökümü
              </div>
              <div className="max-h-44 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {recentActiveDays.map((day) => (
                  <div
                    key={day.dateKey}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {day.label}
                    </span>
                    <div className="flex items-center gap-3 font-mono-num">
                      <span style={{ color: 'var(--text-secondary)' }}>{day.solved} soru</span>
                      <span style={{ color: 'var(--status-success-text)' }}>{day.correct}D</span>
                      <span style={{ color: 'var(--status-error-text)' }}>{day.wrong}Y</span>
                      <span style={{ color: 'var(--accent-primary)' }}>%{day.accuracy}</span>
                      <span className="hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                        {formatDuration(day.timeSpentSeconds)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Zorluk ve Bilişsel Düzey Kırılımı */}
        <section
          className="lg:col-span-5 rounded-xl p-5 space-y-5"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="space-y-3">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Zorluk Düzeyi Kırılımı
            </h2>
            <div className="space-y-2.5">
              {metrics.difficultyBreakdown.map((item) => {
                const wrong = Math.max(0, item.attempts - item.correct);
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                      <span className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                        {item.accuracyPercent !== null ? (
                          <>
                            %{item.accuracyPercent} (
                            <span style={{ color: 'var(--status-success-text)' }}>
                              {item.correct}D
                            </span>
                            {' / '}
                            <span style={{ color: 'var(--status-error-text)' }}>{wrong}Y</span>)
                          </>
                        ) : (
                          'Veri yok'
                        )}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${item.accuracyPercent ?? 0}%`,
                          backgroundColor:
                            item.accuracyPercent !== null && item.accuracyPercent < 60
                              ? 'var(--status-error-text)'
                              : 'var(--chart-curve-1)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="pt-4 space-y-3"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Bilişsel Düzey Analizi
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Teorik bilgide mi yoksa grafik/analiz sorularında mı zorlandığınızı gösterir.
            </p>
            <div className="space-y-2.5">
              {metrics.cognitiveBreakdown.map((item) => {
                const wrong = Math.max(0, item.attempts - item.correct);
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                      <span className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                        {item.accuracyPercent !== null ? (
                          <>
                            %{item.accuracyPercent} (
                            <span style={{ color: 'var(--status-success-text)' }}>
                              {item.correct}D
                            </span>
                            {' / '}
                            <span style={{ color: 'var(--status-error-text)' }}>{wrong}Y</span>)
                          </>
                        ) : (
                          'Veri yok'
                        )}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${item.accuracyPercent ?? 0}%`,
                          backgroundColor: 'var(--chart-curve-2)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Öğrenme Fazlarına Göre Müfredat İlerlemesi */}
      {metrics.phaseSummaries.length > 0 && (
        <section
          className="rounded-xl p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Öğrenme Fazlarına Göre Müfredat İlerlemesi
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Müfredat kazanımları, tahmini çalışma süreleri ve aktif soru başarıları faz bazında
                izlenir.
              </p>
            </div>
            <span className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
              {metrics.phaseSummaries.length} Faz · {metrics.studiedSubtopicsCount}/
              {metrics.totalSubtopicsCount} konu çalışıldı
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {metrics.phaseSummaries.map((ph) => {
              const totalHours = (ph.totalEstimatedMinutes / 60).toFixed(1).replace('.0', '');
              return (
                <div
                  key={ph.phase}
                  className="rounded-lg p-4 space-y-2.5 flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="space-y-1">
                    <div
                      className="text-xs font-semibold leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {ph.phase}
                    </div>
                    <div
                      className="text-[11px] font-mono-num"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {ph.topicCount} ünite · {ph.subtopicCount} konu · ~{totalHours} sa
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      className="flex justify-between text-[11px] font-mono-num"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>
                        Konu: {ph.studiedSubtopicCount}/{ph.subtopicCount}
                      </span>
                      <span style={{ color: 'var(--accent-primary)' }}>
                        %{ph.curriculumCompletionPercent}
                      </span>
                    </div>
                    <div
                      className="h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-card)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${ph.curriculumCompletionPercent}%`,
                          backgroundColor: 'var(--accent-primary)',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between text-[11px] font-mono-num pt-1"
                    style={{
                      borderTop: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>
                      Soru: {ph.solvedUniqueActive}/{ph.activeTotal}
                    </span>
                    <strong
                      style={{
                        color:
                          ph.accuracyPercent === null
                            ? 'var(--text-muted)'
                            : ph.accuracyPercent < 60
                              ? 'var(--status-error-text)'
                              : 'var(--status-success-text)',
                      }}
                    >
                      {ph.accuracyPercent !== null ? `%${ph.accuracyPercent}` : '—'}
                    </strong>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Hiyerarşik Ders, Ünite ve Konu İlerleme Matrisi */}
      <section
        className="rounded-xl overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div
          className="px-5 py-4 flex flex-wrap items-center justify-between gap-2"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Hiyerarşik Ders, Ünite ve Konu İlerleme Matrisi
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Her ünitenin altındaki konuların ayrı özeti, ilerleme çubuğu ve başarı istatistiği
              listelenir. Başarı &lt; %60 ise &ldquo;Zayıf Konu&rdquo;, 14 günden uzun süredir
              çalışılmadıysa &ldquo;Tekrar Zamanı&rdquo; uyarısı atanır.
            </p>
          </div>
          {metrics.topicRows.some((r) => r.subtopics.length > 0) && (
            <button
              type="button"
              onClick={() => {
                const topicsWithSubs = metrics.topicRows.filter((r) => r.subtopics.length > 0);
                const anyExpanded = topicsWithSubs.some((r) => !collapsedTopics[r.topicId]);
                const next: Record<string, boolean> = {};
                for (const r of topicsWithSubs) {
                  next[r.topicId] = anyExpanded;
                }
                setCollapsedTopics(next);
              }}
              className="min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
              {metrics.topicRows
                .filter((r) => r.subtopics.length > 0)
                .some((r) => !collapsedTopics[r.topicId])
                ? 'Tüm Alt Konuları Daralt'
                : 'Tüm Alt Konuları Genişlet'}
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr
                className="text-xs"
                style={{
                  borderBottom: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                <th className="py-3 px-4 font-semibold">Ders / Ünite / Konu</th>
                <th className="py-3 px-3 font-semibold">Özet Durumu</th>
                <th className="py-3 px-3 font-semibold">Aktif İlerleme</th>
                <th className="py-3 px-3 font-semibold text-right">D / Y / Tekrar</th>
                <th className="py-3 px-3 font-semibold text-right">Başarı</th>
                <th className="py-3 px-3 font-semibold text-right">Ort. Süre</th>
                <th className="py-3 px-4 font-semibold text-right">Aksiyon</th>
              </tr>
            </thead>
            <tbody>
              {metrics.topicRows.map((row) => {
                const hasSubtopics = row.subtopics.length > 0;
                const isExpanded = hasSubtopics && !collapsedTopics[row.topicId];

                return (
                  <React.Fragment key={row.topicId}>
                    <tr
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        backgroundColor: hasSubtopics ? 'var(--bg-card)' : undefined,
                      }}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-2">
                          {hasSubtopics ? (
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedTopics((prev) => ({
                                  ...prev,
                                  [row.topicId]: !prev[row.topicId],
                                }))
                              }
                              aria-label={isExpanded ? 'Alt konuları daralt' : 'Alt konuları aç'}
                              className="mt-0.5 p-1 rounded cursor-pointer shrink-0"
                              style={{
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="w-5.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div
                              className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <span className="font-mono-num font-semibold">
                                Ünite {row.order}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{row.phase ?? row.subjectName}</span>
                              {row.totalSubtopicsCount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono-num">
                                    {row.studiedSubtopicsCount}/{row.totalSubtopicsCount} konu
                                  </span>
                                </>
                              )}
                              {row.sourceRef && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{row.sourceRef}</span>
                                </>
                              )}
                            </div>
                            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {row.title}
                            </div>
                            {(row.isWeakTopic || row.isDueForReview) && (
                              <div className="flex flex-wrap items-center gap-3 mt-1 text-xs font-medium">
                                {row.isWeakTopic && (
                                  <span
                                    className="inline-flex items-center gap-1"
                                    style={{ color: 'var(--status-error-text)' }}
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Zayıf Ünite
                                  </span>
                                )}
                                {row.isDueForReview && (
                                  <span
                                    className="inline-flex items-center gap-1"
                                    style={{ color: 'var(--status-warn-text)' }}
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    Tekrar Zamanı ({formatShortDate(row.lastStudiedAt)})
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-xs">
                        <div
                          className="font-medium"
                          style={{
                            color: row.summaryRead
                              ? 'var(--status-success-text)'
                              : 'var(--text-muted)',
                          }}
                        >
                          {row.summaryRead ? 'Özet Okundu' : 'Okunmadı'}
                        </div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {row.summaryRead ? formatShortDate(row.lastStudiedAt) : 'Henüz açılmadı'}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 min-w-[150px]">
                        <div className="flex justify-between text-xs font-mono-num mb-1">
                          <span style={{ color: 'var(--text-primary)' }}>
                            {row.solvedUniqueActive}/{row.activeTotal}
                          </span>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            %{row.completionPercent}
                          </span>
                        </div>
                        <div
                          className="h-2 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--bg-elevated)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${row.completionPercent}%`,
                              backgroundColor: 'var(--accent-primary)',
                            }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono-num text-xs whitespace-nowrap">
                        <span style={{ color: 'var(--status-success-text)' }}>
                          {row.correctCount}
                        </span>
                        {' / '}
                        <span style={{ color: 'var(--status-error-text)' }}>{row.wrongCount}</span>
                        {' / '}
                        <span style={{ color: 'var(--status-warn-text)' }}>
                          {row.reviewCount}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono-num font-semibold text-sm">
                        <span
                          style={{
                            color:
                              row.accuracyPercent === null
                                ? 'var(--text-muted)'
                                : row.accuracyPercent < 60
                                  ? 'var(--status-error-text)'
                                  : 'var(--status-success-text)',
                          }}
                        >
                          {row.accuracyPercent !== null ? `%${row.accuracyPercent}` : '—'}
                        </span>
                      </td>

                      <td
                        className="py-3.5 px-3 text-right font-mono-num text-xs"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {row.avgTimeSeconds > 0 ? `${row.avgTimeSeconds} sn` : '—'}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              triggerStudyAction({ type: 'open_summary', topicId: row.topicId })
                            }
                            className="min-h-[36px] px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            Özet
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerStudyAction({
                                type: 'start_topic_mistakes',
                                topicId: row.topicId,
                              })
                            }
                            className="min-h-[36px] px-2.5 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--accent-primary)',
                              color: 'var(--accent-contrast)',
                            }}
                          >
                            <Play className="w-3.5 h-3.5" />
                            Eksik/Yanlış Çöz
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Alt Konu (Konu) Satırları */}
                    {isExpanded &&
                      row.subtopics.map((st) => (
                        <tr
                          key={`${row.topicId}::${st.subtopicId}`}
                          style={{
                            borderBottom: '1px solid var(--border-subtle)',
                            backgroundColor: 'var(--bg-elevated)',
                          }}
                        >
                          <td className="py-2.5 pl-11 pr-4">
                            <div className="flex items-start gap-2">
                              <span
                                className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: st.isUnassignedBucket
                                    ? 'var(--text-muted)'
                                    : 'var(--accent-primary)',
                                }}
                              />
                              <div className="min-w-0">
                                <div
                                  className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium"
                                  style={{
                                    color: st.isUnassignedBucket
                                      ? 'var(--text-secondary)'
                                      : 'var(--text-primary)',
                                  }}
                                >
                                  {st.code && (
                                    <span
                                      className="font-mono-num font-semibold"
                                      style={{ color: 'var(--accent-primary)' }}
                                    >
                                      {st.code}
                                    </span>
                                  )}
                                  <span>{st.title}</span>
                                </div>
                                <div
                                  className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] mt-0.5"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {st.difficultyLabel && <span>{st.difficultyLabel}</span>}
                                  {st.difficultyLabel && <span aria-hidden="true">·</span>}
                                  {!st.isUnassignedBucket && (
                                    <span className="font-mono-num">{st.estimatedMinutes} dk</span>
                                  )}
                                  {st.sourceRef && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{st.sourceRef}</span>
                                    </>
                                  )}
                                </div>
                                {(st.learningObjectives || st.subtitle) && (
                                  <div
                                    className="text-[11px] truncate max-w-md mt-0.5"
                                    style={{ color: 'var(--text-secondary)' }}
                                    title={st.learningObjectives || st.subtitle}
                                  >
                                    {st.learningObjectives || st.subtitle}
                                  </div>
                                )}
                                {(st.isWeakTopic || st.isDueForReview) && (
                                  <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[11px] font-medium">
                                    {st.isWeakTopic && (
                                      <span
                                        className="inline-flex items-center gap-1"
                                        style={{ color: 'var(--status-error-text)' }}
                                      >
                                        <AlertTriangle className="w-3 h-3" />
                                        Zayıf Konu
                                      </span>
                                    )}
                                    {st.isDueForReview && (
                                      <span
                                        className="inline-flex items-center gap-1"
                                        style={{ color: 'var(--status-warn-text)' }}
                                      >
                                        <Clock className="w-3 h-3" />
                                        Tekrar ({formatShortDate(st.lastStudiedAt)})
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-[11px]">
                            {st.isUnassignedBucket ? (
                              <span style={{ color: 'var(--text-muted)' }}>Ünite Geneli</span>
                            ) : (
                              <>
                                <div
                                  className="font-medium"
                                  style={{
                                    color: st.summaryRead
                                      ? 'var(--status-success-text)'
                                      : 'var(--text-muted)',
                                  }}
                                >
                                  {st.summaryRead
                                    ? 'Çalışıldı'
                                    : st.hasSummary
                                      ? 'Özet Hazır'
                                      : 'Kazanım Hazır'}
                                </div>
                                <div style={{ color: 'var(--text-muted)' }}>
                                  {st.summaryRead
                                    ? formatShortDate(st.lastStudiedAt)
                                    : `${st.estimatedMinutes} dk plan`}
                                </div>
                              </>
                            )}
                          </td>

                          <td className="py-2.5 px-3 min-w-[150px]">
                            <div className="flex justify-between text-[11px] font-mono-num mb-1">
                              <span style={{ color: 'var(--text-primary)' }}>
                                {st.solvedUniqueActive}/{st.activeTotal}
                              </span>
                              <span style={{ color: 'var(--text-secondary)' }}>
                                %{st.completionPercent}
                              </span>
                            </div>
                            <div
                              className="h-1.5 rounded-full overflow-hidden"
                              style={{ backgroundColor: 'var(--bg-card)' }}
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${st.completionPercent}%`,
                                  backgroundColor:
                                    st.accuracyPercent !== null && st.accuracyPercent < 60
                                      ? 'var(--status-error-text)'
                                      : 'var(--accent-primary)',
                                }}
                              />
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono-num text-[11px] whitespace-nowrap">
                            <span style={{ color: 'var(--status-success-text)' }}>
                              {st.correctCount}
                            </span>
                            {' / '}
                            <span style={{ color: 'var(--status-error-text)' }}>
                              {st.wrongCount}
                            </span>
                            {' / '}
                            <span style={{ color: 'var(--status-warn-text)' }}>
                              {st.reviewCount}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-xs">
                            <span
                              style={{
                                color:
                                  st.accuracyPercent === null
                                    ? 'var(--text-muted)'
                                    : st.accuracyPercent < 60
                                      ? 'var(--status-error-text)'
                                      : 'var(--status-success-text)',
                              }}
                            >
                              {st.accuracyPercent !== null ? `%${st.accuracyPercent}` : '—'}
                            </span>
                          </td>

                          <td
                            className="py-2.5 px-3 text-right font-mono-num text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {st.avgTimeSeconds > 0 ? `${st.avgTimeSeconds} sn` : '—'}
                          </td>

                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!st.isUnassignedBucket && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerStudyAction({
                                      type: 'open_summary',
                                      topicId: row.topicId,
                                      subtopicId: st.subtopicId,
                                    })
                                  }
                                  className="min-h-[32px] px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                  style={{
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--border-subtle)',
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  <BookOpen className="w-3 h-3" />
                                  {st.hasSummary ? 'Özet' : 'Kazanım'}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={st.activeTotal === 0}
                                onClick={() =>
                                  triggerStudyAction({
                                    type: 'start_topic_mistakes',
                                    topicId: row.topicId,
                                    subtopicId: st.subtopicId,
                                  })
                                }
                                className="min-h-[32px] px-2.5 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  border: '1px solid var(--accent-primary)',
                                  color: 'var(--accent-primary)',
                                }}
                              >
                                <Play className="w-3 h-3" />
                                Konuyu Çöz
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
