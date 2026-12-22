import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Palette,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { runSystemHealthChecks } from '../../core/healthCheck';
import {
  ADULT_ACADEMIC_TONE,
  EDITABLE_THEME_TOKENS,
  PALETTES,
} from '../../themes/themeEngine';
import type { HealthCheckItem } from '../../types';

export const AdminThemeStudio: React.FC = () => {
  const { preferences, updatePreferences, setPalette, appendAuditLog, notify } = useApp();
  const activePalette = preferences.selectedPalette;
  const currentOverrides = preferences.customThemeTokens[activePalette] ?? {};

  const updateToken = (tokenKey: string, val: string) => {
    updatePreferences((prev) => ({
      ...prev,
      customThemeTokens: {
        ...prev.customThemeTokens,
        [activePalette]: {
          ...(prev.customThemeTokens[activePalette] ?? {}),
          [tokenKey]: val,
        },
      },
    }));
  };

  const resetPaletteTokens = () => {
    updatePreferences((prev) => {
      const next = { ...prev.customThemeTokens };
      delete next[activePalette];
      return { ...prev, customThemeTokens: next };
    });
    appendAuditLog('TEMA_SIFIRLA', activePalette, 'Palet belirteçleri varsayılana döndürüldü.');
    notify('Aktif palet belirteçleri varsayılana sıfırlandı.', 'info');
  };

  const updateToneKey = (key: string, val: string) => {
    updatePreferences((prev) => ({
      ...prev,
      customToneDictionary: {
        ...prev.customToneDictionary,
        [key]: val,
      },
    }));
  };

  const resetToneDictionary = () => {
    updatePreferences((prev) => ({ ...prev, customToneDictionary: {} }));
    appendAuditLog('SOZLUK_SIFIRLA', 'ToneDictionary', 'Metin sözlüğü varsayılana döndürüldü.');
    notify('Metin sözlüğü varsayılana döndürüldü.', 'info');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Canlı Renk Belirteçleri Düzenleyici */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Canlı Renk Belirteçleri ({PALETTES.find((p) => p.id === activePalette)?.name})
            </h3>
          </div>
          <button
            type="button"
            onClick={resetPaletteTokens}
            className="text-xs inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Varsayılana Dön
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPalette(p.id)}
              className="px-2.5 py-1 rounded text-xs cursor-pointer"
              style={{
                backgroundColor:
                  activePalette === p.id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                border: `1px solid ${
                  activePalette === p.id ? 'var(--accent-primary)' : 'var(--border-subtle)'
                }`,
                color: activePalette === p.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {p.shortName}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {EDITABLE_THEME_TOKENS.map((tok) => {
            const currentVal = currentOverrides[tok.key] ?? '';
            return (
              <div key={tok.key} className="flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {tok.label}
                  </div>
                  <div className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {tok.key}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={currentVal}
                    onChange={(e) => updateToken(tok.key, e.target.value)}
                    placeholder="Varsayılan"
                    className="w-28 px-2 py-1 rounded font-mono-num text-xs"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <span
                    className="w-6 h-6 rounded border shrink-0"
                    style={{
                      backgroundColor: `var(${tok.key})`,
                      borderColor: 'var(--border-strong)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ToneDictionary Metin Sözlüğü Düzenleyici */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Metin Sözlüğü Düzenleyicisi (ToneDictionary)
          </h3>
          <button
            type="button"
            onClick={resetToneDictionary}
            className="text-xs inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sıfırla
          </button>
        </div>

        <div className="space-y-3">
          {Object.entries(ADULT_ACADEMIC_TONE).map(([key, defaultVal]) => (
            <div key={key} className="space-y-1">
              <label className="block font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                t(&apos;{key}&apos;)
              </label>
              <input
                type="text"
                value={preferences.customToneDictionary[key] ?? defaultVal}
                onChange={(e) => updateToneKey(key, e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export const AdminAuditLogPanel: React.FC = () => {
  const { community } = useApp();

  return (
    <section
      className="rounded-xl overflow-hidden"
      style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
    >
      <div
        className="px-5 py-4 flex items-center gap-2"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <ClipboardList className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
        <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Moderatör ve Admin Denetim Kaydı (Audit Log)
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderBottom: '1px solid var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              <th className="py-2.5 px-4">Tarih</th>
              <th className="py-2.5 px-3">Yetkili</th>
              <th className="py-2.5 px-3">İşlem</th>
              <th className="py-2.5 px-3">Hedef</th>
              <th className="py-2.5 px-4">Açıklama</th>
            </tr>
          </thead>
          <tbody>
            {community.auditLogs.map((log) => (
              <tr key={log.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td className="py-2.5 px-4 font-mono-num whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                  {new Date(log.createdAt).toLocaleString('tr-TR')}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                  {log.actorName} ({log.actorRole})
                </td>
                <td className="py-2.5 px-3 font-mono-num font-semibold" style={{ color: 'var(--accent-primary)' }}>
                  {log.action}
                </td>
                <td className="py-2.5 px-3 font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {log.target}
                </td>
                <td className="py-2.5 px-4" style={{ color: 'var(--text-secondary)' }}>
                  {log.details}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export const AdminHealthCheckPanel: React.FC = () => {
  const { content, progress, telemetry, preferences, community, appendAuditLog } = useApp();
  const [results, setResults] = useState<HealthCheckItem[] | null>(null);

  const handleRunTests = () => {
    const report = runSystemHealthChecks({
      content,
      progress,
      telemetry,
      policy: preferences.poolPolicy,
      bannedWords: community.bannedWords,
    });
    setResults(report);
    const passedCount = report.filter((r) => r.passed).length;
    appendAuditLog(
      'SISTEM_SAGLIK_TESTI',
      `${passedCount}/${report.length}`,
      '9 maddelik otomatik mimari doğrulama çalıştırıldı.',
    );
  };

  const passedCount = results ? results.filter((r) => r.passed).length : 0;

  return (
    <section
      className="rounded-xl p-5 space-y-5"
      style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Dahili Sistem Sağlık Kontrolü (9 Mimari Sigorta)
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Tüm 5 veri kutusu, DuplicateGuard, Excel güvenlik filtresi, kalibrasyon politikası ve
            tema tokenları gerçek veriler üzerinde tek tıkla doğrulanır.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunTests}
          className="min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-primary)',
            color: 'var(--accent-contrast)',
          }}
        >
          <Activity className="w-4 h-4" />
          Sistem Sağlığını Test Et
        </button>
      </div>

      {results && (
        <div className="space-y-4">
          <div
            className="p-4 rounded-lg flex items-center justify-between"
            style={{
              backgroundColor:
                passedCount === results.length
                  ? 'var(--status-success-bg)'
                  : 'var(--status-error-bg)',
              border: `1px solid ${
                passedCount === results.length
                  ? 'var(--status-success-border)'
                  : 'var(--status-error-border)'
              }`,
              color:
                passedCount === results.length
                  ? 'var(--status-success-text)'
                  : 'var(--status-error-text)',
            }}
          >
            <span className="text-sm font-semibold">
              {passedCount === results.length
                ? 'Tüm mimari kurallar başarıyla doğrulandı.'
                : 'Bazı doğrulamalarda dikkat gerektiren sonuç var.'}
            </span>
            <span className="font-mono-num text-sm font-bold">
              {passedCount} / {results.length} GEÇTİ
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {results.map((item) => (
              <div
                key={item.id}
                className="rounded-lg p-4 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: `1px solid ${
                    item.passed ? 'var(--status-success-border)' : 'var(--status-error-border)'
                  }`,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.id}. {item.title}
                  </div>
                  {item.passed ? (
                    <span
                      className="inline-flex items-center gap-1 text-xs font-semibold shrink-0"
                      style={{ color: 'var(--status-success-text)' }}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      GEÇTİ
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 text-xs font-semibold shrink-0"
                      style={{ color: 'var(--status-error-text)' }}
                    >
                      <XCircle className="w-4 h-4" />
                      BAŞARISIZ
                    </span>
                  )}
                </div>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {item.summary}
                </p>
                <ul className="space-y-0.5 text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  {item.details.map((d, idx) => (
                    <li key={idx}>• {d}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
