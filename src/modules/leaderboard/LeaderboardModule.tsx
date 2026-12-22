import React, { useMemo, useState } from 'react';
import { ShieldCheck, Trophy } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const LeaderboardModule: React.FC = () => {
  const { content, community, preferences } = useApp();
  const [examId, setExamId] = useState<string>('kpss-a');
  const [tab, setTab] = useState<'weekly' | 'overall'>('weekly');

  const rankedEntries = useMemo(() => {
    const filtered = community.leaderboard.filter((e) => e.examId === examId);
    return filtered.sort((a, b) =>
      tab === 'weekly' ? b.weeklyScore - a.weeklyScore : b.overallScore - a.overallScore,
    );
  }, [community.leaderboard, examId, tab]);

  const myIndex = rankedEntries.findIndex((e) => e.userId === community.profile.userId);
  const myRank = myIndex >= 0 ? myIndex + 1 : null;
  const percentile =
    myRank && rankedEntries.length > 0
      ? Math.max(1, Math.round((myRank / rankedEntries.length) * 100))
      : null;

  return (
    <div className="space-y-6 max-w-4xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Sınav Bazlı Performans Sıralaması · Sıfır Mesajlaşma Politikası
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
            Liderlik Tablosu
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sınav seç"
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            {content.exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>

          <div
            className="inline-flex rounded-lg p-0.5"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setTab('weekly')}
              className="px-3 py-1.5 rounded text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: tab === 'weekly' ? 'var(--accent-primary)' : 'transparent',
                color: tab === 'weekly' ? 'var(--accent-contrast)' : 'var(--text-secondary)',
              }}
            >
              Haftalık
            </button>
            <button
              type="button"
              onClick={() => setTab('overall')}
              className="px-3 py-1.5 rounded text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: tab === 'overall' ? 'var(--accent-primary)' : 'transparent',
                color: tab === 'overall' ? 'var(--accent-contrast)' : 'var(--text-secondary)',
              }}
            >
              Genel & Yüzdelik Dilim
            </button>
          </div>
        </div>
      </header>

      {/* Kendi Konum Özeti */}
      <section
        className="rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <Trophy className="w-6 h-6 shrink-0" style={{ color: 'var(--accent-primary)' }} />
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {community.profile.username}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {myRank
                ? `${tab === 'weekly' ? 'Haftalık' : 'Genel'} Sıra: #${myRank} / ${rankedEntries.length} · Üst %${percentile} dilim`
                : 'Bu sınavda henüz puanlanmış çözüm kaydınız yok.'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--status-success-text)' }} />
          <span>
            Puan = Doğru × Zorluk Katsayısı · Anti-spam (&ge;
            {preferences.poolPolicy.minValidSolveSeconds} sn)
          </span>
        </div>
      </section>

      {/* Tablo (Profil tıklaması veya mesajlaşma kesinlikle yok) */}
      <section
        className="rounded-xl overflow-hidden"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        {rankedEntries.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            Bu sınav için henüz sıralama kaydı oluşmadı.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr
                  className="text-xs"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderBottom: '1px solid var(--border-strong)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="py-3 px-4 font-semibold w-16">Sıra</th>
                  <th className="py-3 px-4 font-semibold">Aday</th>
                  <th className="py-3 px-4 font-semibold text-right">Çözülen</th>
                  <th className="py-3 px-4 font-semibold text-right">Doğruluk</th>
                  <th className="py-3 px-4 font-semibold text-right">
                    {tab === 'weekly' ? 'Haftalık Puan' : 'Genel Puan'}
                  </th>
                  {tab === 'overall' && (
                    <th className="py-3 px-4 font-semibold text-right">Dilim</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rankedEntries.map((entry, idx) => {
                  const isMe = entry.userId === community.profile.userId;
                  const rowPercentile = Math.max(
                    1,
                    Math.round(((idx + 1) / rankedEntries.length) * 100),
                  );
                  return (
                    <tr
                      key={`${entry.userId}-${entry.examId}`}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        backgroundColor: isMe ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <td className="py-3 px-4 font-mono-num font-semibold" style={{ color: 'var(--text-primary)' }}>
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-medium" style={{ color: 'var(--text-primary)' }}>
                        {entry.username}
                        {isMe && (
                          <span className="ml-2 text-xs font-normal" style={{ color: 'var(--accent-primary)' }}>
                            (Siz)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                        {entry.solvedCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                        %{entry.accuracyPercent}
                      </td>
                      <td
                        className="py-3 px-4 text-right font-mono-num font-bold"
                        style={{ color: isMe ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                      >
                        {tab === 'weekly' ? entry.weeklyScore : entry.overallScore}
                      </td>
                      {tab === 'overall' && (
                        <td className="py-3 px-4 text-right font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                          Üst %{rowPercentile}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
