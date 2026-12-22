import React, { useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Plus, Radar, Sliders, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { calculateDynamicDifficulty } from '../../core/poolEngine';
import type { FeatureFlags, OptionKey } from '../../types';

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

const FLAG_LABELS: Record<keyof FeatureFlags, string> = {
  enableLeaderboard: 'Sınav Sıralaması Modülü',
  enableSupportCenter: 'Öğrenci Destek Merkezi',
  enableMistakeBook: 'Akıllı Hata Defteri',
  enableProgressCockpit: 'Kişisel Durum Takip Ekranı',
  enableTimedMockExam: 'Süreli Deneme Sınavı Modu',
  enableQuestionReporting: 'Soru Bildirim Butonu',
  enableHints: 'Soru İpucu Kutusu',
  enableOptionElimination: 'Şık Eleme (Üstünü Çizme)',
};

export const AdminPolicyCockpit: React.FC = () => {
  const { preferences, community, updatePreferences, updateCommunity, appendAuditLog, notify } =
    useApp();
  const [newBannedWord, setNewBannedWord] = useState('');
  const policy = preferences.poolPolicy;

  const updatePolicyField = <K extends keyof typeof policy>(key: K, value: (typeof policy)[K]) => {
    updatePreferences((prev) => ({
      ...prev,
      poolPolicy: { ...prev.poolPolicy, [key]: value },
    }));
    appendAuditLog('POLITIKA_GUNCELLE', String(key), `Yeni değer: ${String(value)}`);
  };

  const toggleFlag = (flagKey: keyof FeatureFlags) => {
    const nextVal = !preferences.featureFlags[flagKey];
    updatePreferences((prev) => ({
      ...prev,
      featureFlags: { ...prev.featureFlags, [flagKey]: nextVal },
    }));
    appendAuditLog('OZELLIK_SALTER', flagKey, nextVal ? 'Açıldı' : 'Kapatıldı');
  };

  const handleAddBannedWord = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newBannedWord.trim().toLowerCase();
    if (clean.length < 3) return;
    if (community.bannedWords.includes(clean)) {
      notify('Bu kelime zaten yasaklı listede.', 'warning');
      return;
    }
    updateCommunity((prev) => ({
      ...prev,
      bannedWords: [...prev.bannedWords, clean],
    }));
    appendAuditLog('YASAKLI_KELIME_EKLE', clean, 'UsernameGuard listesine eklendi.');
    setNewBannedWord('');
    notify(`"${clean}" yasaklı kelimeler listesine eklendi.`, 'success');
  };

  const handleRemoveBannedWord = (word: string) => {
    updateCommunity((prev) => ({
      ...prev,
      bannedWords: prev.bannedWords.filter((w) => w !== word),
    }));
    appendAuditLog('YASAKLI_KELIME_SIL', word, 'UsernameGuard listesinden çıkarıldı.');
  };

  return (
    <div className="space-y-5">
      {/* PoolMixingPolicy Parametreleri */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Merkezi Kalibrasyon Politikası (PoolMixingPolicy)
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Kalibrasyon Eşiği (Çözüm Sayısı)
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={policy.calibrationThreshold}
              onChange={(e) =>
                updatePolicyField('calibrationThreshold', Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-mono-num"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Canlı test için 1&apos;e çekebilirsiniz (varsayılan: 50).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Zor Soru Hata Eşiği (%)
            </label>
            <input
              type="number"
              min={30}
              max={95}
              value={Math.round(policy.difficultyErrorThreshold * 100)}
              onChange={(e) =>
                updatePolicyField(
                  'difficultyErrorThreshold',
                  Math.min(0.95, Math.max(0.3, (Number(e.target.value) || 65) / 100)),
                )
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-mono-num"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Yanlış oranı bu eşiği aşarsa soru otomatik &ldquo;Zor&rdquo; olur.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Enjeksiyon Blok Boyutu (1 / N)
            </label>
            <select
              value={policy.injectionBlockSize}
              onChange={(e) =>
                updatePolicyField('injectionBlockSize', Number(e.target.value) as 5 | 10 | 20)
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-mono-num"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value={5}>Her 5 soruda 1</option>
              <option value={10}>Her 10 soruda 1</option>
              <option value={20}>Her 20 soruda 1</option>
            </select>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Blok içinde rastgele konuma yerleştirilir.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Kalibrasyon Görünürlüğü
            </label>
            <button
              type="button"
              onClick={() => updatePolicyField('showCalibrationBadge', !policy.showCalibrationBadge)}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: policy.showCalibrationBadge
                  ? 'var(--accent-soft)'
                  : 'var(--bg-elevated)',
                border: `1px solid ${
                  policy.showCalibrationBadge ? 'var(--accent-primary)' : 'var(--border-strong)'
                }`,
                color: policy.showCalibrationBadge
                  ? 'var(--accent-primary)'
                  : 'var(--text-primary)',
              }}
            >
              {policy.showCalibrationBadge
                ? 'Şeffaf Mod (Rozet Açık)'
                : 'Kör Mod (Rozet Gizli)'}
            </button>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Şeffaf modda &ldquo;Yeni Soru — İlk Puanlayanlardan Ol&rdquo; görünür.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Özellik Şalterleri (FeatureFlags) */}
        <section
          className="rounded-xl p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Özellik Şalterleri (Feature Flags)
          </h3>
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {(Object.keys(FLAG_LABELS) as (keyof FeatureFlags)[]).map((key) => {
              const enabled = preferences.featureFlags[key];
              return (
                <div key={key} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <span style={{ color: 'var(--text-primary)' }}>{FLAG_LABELS[key]}</span>
                  <button
                    type="button"
                    onClick={() => toggleFlag(key)}
                    className="px-3 py-1 rounded text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: enabled
                        ? 'var(--status-success-bg)'
                        : 'var(--bg-elevated)',
                      border: `1px solid ${
                        enabled ? 'var(--status-success-border)' : 'var(--border-subtle)'
                      }`,
                      color: enabled ? 'var(--status-success-text)' : 'var(--text-muted)',
                    }}
                  >
                    {enabled ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Yasaklı Kelimeler (UsernameGuard) */}
        <section
          className="rounded-xl p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Yasaklı Kelimeler Listesi (UsernameGuard)
          </h3>
          <form onSubmit={handleAddBannedWord} className="flex gap-2">
            <input
              type="text"
              value={newBannedWord}
              onChange={(e) => setNewBannedWord(e.target.value)}
              placeholder="Yeni yasaklı kelime..."
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg text-sm"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              Ekle
            </button>
          </form>

          <div className="flex flex-wrap gap-2 pt-1">
            {community.bannedWords.map((word) => (
              <div
                key={word}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <span className="font-mono-num">{word}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveBannedWord(word)}
                  aria-label={`${word} sil`}
                  className="cursor-pointer"
                  style={{ color: 'var(--status-error-text)' }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export const AdminTelemetryCenter: React.FC<{
  onEditQuestion: (questionId: string) => void;
}> = ({ onEditQuestion }) => {
  const { content, telemetry, preferences, updateTelemetry } = useApp();
  const policy = preferences.poolPolicy;

  const hardestList = useMemo(() => {
    return content.questions
      .filter((q) => q.status === 'active')
      .map((q) => {
        const tel = telemetry.questionTelemetry?.[q.id];
        const attempts = tel?.totalAttempts ?? 0;
        const errorRate = attempts > 0 ? Math.round(((tel?.wrongCount ?? 0) / attempts) * 100) : 0;
        const calcDiff = calculateDynamicDifficulty(tel, policy);

        // Yanlış şık yığılma (çeldirici anomalisi) kontrolü
        let topWrongOption: OptionKey | null = null;
        let topWrongShare = 0;
        if (tel && attempts >= 10) {
          for (const k of OPTION_KEYS) {
            if (k === q.correctOption) continue;
            const share = Math.round(((tel.optionDistribution[k] ?? 0) / attempts) * 100);
            if (share > topWrongShare) {
              topWrongShare = share;
              topWrongOption = k;
            }
          }
        }

        return {
          q,
          attempts,
          errorRate,
          calcDiff,
          topWrongOption,
          topWrongShare,
          isAnomaly: topWrongShare >= 35,
        };
      })
      .sort((a, b) => b.errorRate - a.errorRate);
  }, [content.questions, policy, telemetry.questionTelemetry]);

  const anomalies = hardestList.filter((item) => item.isAnomaly);

  const markFeedbackResolved = (fbId: string) => {
    updateTelemetry((prev) => ({
      ...prev,
      feedbacks: prev.feedbacks.map((f) => (f.id === fbId ? { ...f, status: 'resolved' } : f)),
    }));
  };

  return (
    <div className="space-y-5">
      {/* Öğrenci Soru Bildirimleri Kutusu */}
      <section
        className="rounded-xl p-5 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Öğrenci Soru Bildirimleri ({telemetry.feedbacks.length})
        </h3>
        {telemetry.feedbacks.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Henüz soru bildirimi bulunmuyor.
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {telemetry.feedbacks.map((fb) => (
              <div
                key={fb.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onEditQuestion(fb.questionId)}
                      className="font-mono-num font-bold underline inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      {fb.questionId}
                      <ExternalLink className="w-3 h-3" />
                    </button>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
                    <span style={{ color: 'var(--text-primary)' }} className="font-medium">
                      {fb.reason === 'wrong_question'
                        ? 'Hatalı Soru'
                        : fb.reason === 'insufficient_solution'
                          ? 'Çözüm Yetersiz'
                          : 'Çok Kaliteli'}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>· {fb.username}</span>
                  </div>
                  {fb.note && <p style={{ color: 'var(--text-secondary)' }}>{fb.note}</p>}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEditQuestion(fb.questionId)}
                    className="px-3 py-1.5 rounded text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Soruyu Düzenle
                  </button>
                  {fb.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => markFeedbackResolved(fb.id)}
                      className="px-2.5 py-1.5 rounded text-xs cursor-pointer"
                      style={{
                        backgroundColor: 'var(--status-success-bg)',
                        color: 'var(--status-success-text)',
                      }}
                    >
                      Çözüldü İşaretle
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* En Zor / Eleyici Sorular */}
        <section
          className="rounded-xl p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            En Zor ve Eleyici Sorular (Dinamik Telemetri)
          </h3>
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {hardestList.slice(0, 6).map((item) => (
              <div key={item.q.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onEditQuestion(item.q.id)}
                    className="font-mono-num font-semibold underline cursor-pointer"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    {item.q.id}
                  </button>
                  <div className="truncate max-w-xs" style={{ color: 'var(--text-secondary)' }}>
                    {item.q.stem}
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div
                    className="font-bold"
                    style={{
                      color:
                        item.errorRate >= policy.difficultyErrorThreshold * 100
                          ? 'var(--status-error-text)'
                          : 'var(--text-primary)',
                    }}
                  >
                    %{item.errorRate} hata
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>
                    {item.attempts} çözüm · {item.calcDiff}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Çeldirici Anomalisi Radarı */}
        <section
          className="rounded-xl p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4" style={{ color: 'var(--status-warn-text)' }} />
            <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Çeldirici Anomalisi Radarı (&ge;%35 Yanlış Yığılma)
            </h3>
          </div>
          {anomalies.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Anormal yanlış şık yığılması tespit edilmedi.
            </p>
          ) : (
            <div className="space-y-2.5">
              {anomalies.map((item) => (
                <div
                  key={item.q.id}
                  className="p-3 rounded-lg flex items-start justify-between gap-3 text-xs"
                  style={{
                    backgroundColor: 'var(--status-warn-bg)',
                    border: '1px solid var(--status-warn-border)',
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--status-warn-text)' }}>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span className="font-mono-num">{item.q.id}</span>
                      <span>
                        — Yanlış Şık {item.topWrongOption} (%{item.topWrongShare} yığılma)
                      </span>
                    </div>
                    <p style={{ color: 'var(--text-primary)' }}>
                      Doğru şık {item.q.correctOption}, ancak adayların %{item.topWrongShare}&apos;i{' '}
                      {item.topWrongOption} şıkkına yönelmiş. Çeldirici veya cevap anahtarı kontrol
                      edilebilir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditQuestion(item.q.id)}
                    className="px-2.5 py-1 rounded text-xs font-semibold cursor-pointer shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    İncele
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
