import React, { useMemo, useState } from 'react';
import { BookmarkX, CheckCircle2, Play } from 'lucide-react';
import { KaTeXRenderer } from '../../components/KaTeXRenderer';
import { useApp } from '../../context/AppContext';
import { QuestionRunner } from './QuestionRunner';

export const MistakeBookModule: React.FC = () => {
  const { content, progress, preferences, saveQuestionProgress, notify } = useApp();
  const [runningSession, setRunningSession] = useState(false);

  const mistakeQuestions = useMemo(() => {
    const qp = progress.questionProgress ?? {};
    return content.questions.filter((q) => {
      if (q.status !== 'active') return false;
      const rec = qp[q.id];
      return Boolean(rec && (rec.status === 'wrong' || rec.markedForReview));
    });
  }, [content.questions, progress.questionProgress]);

  const topicsById = useMemo(
    () => new Map(content.topics.map((t) => [t.id, t.title])),
    [content.topics],
  );

  const handleMarkLearned = (questionId: string) => {
    const existing = progress.questionProgress?.[questionId];
    if (!existing) return;
    const now = new Date().toISOString();
    saveQuestionProgress(questionId, (prev) => ({
      status: 'correct',
      attempts: prev?.attempts ?? existing.attempts,
      correctCount: prev?.correctCount ?? existing.correctCount,
      wrongCount: prev?.wrongCount ?? existing.wrongCount,
      markedForReview: false,
      totalTimeSeconds: prev?.totalTimeSeconds ?? existing.totalTimeSeconds,
      lastSolvedAt: prev?.lastSolvedAt ?? existing.lastSolvedAt ?? now,
      updatedAt: now,
    }));
    notify(`${questionId} "Öğrenildi" olarak Hata Defterinden çıkarıldı ve kaydedildi.`, 'success');
  };

  if (runningSession) {
    return (
      <QuestionRunner
        questions={mistakeQuestions}
        mode="mistakes"
        examId={preferences.studyPrefs.defaultExamId || 'kpss-a'}
        sessionTitle="Akıllı Hata Defteri Tekrarı"
        onExit={() => setRunningSession(false)}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Kişisel Tekrar Havuzu · Yanlış ve İşaretli Sorular
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
            Akıllı Hata Defteri
          </h1>
        </div>

        {mistakeQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => setRunningSession(true)}
            className="min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Play className="w-4 h-4" />
            Hata Defterini Çöz ({mistakeQuestions.length})
          </button>
        )}
      </header>

      {mistakeQuestions.length === 0 ? (
        <div
          className="rounded-xl p-8 text-center space-y-2"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <BookmarkX className="w-8 h-8 mx-auto" style={{ color: 'var(--status-success-text)' }} />
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Hata Defteriniz Tertemiz
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Yanlış yaptığınız veya tekrar için işaretlediğiniz aktif sorular burada otomatik toplanır.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {mistakeQuestions.map((q) => {
            const rec = progress.questionProgress?.[q.id];
            return (
              <div
                key={q.id}
                className="rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-mono-num">{q.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{topicsById.get(q.topicId) ?? q.topicId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num" style={{ color: 'var(--status-error-text)' }}>
                      {rec?.wrongCount ?? 0} yanlış / {rec?.attempts ?? 0} deneme
                    </span>
                  </div>
                  <div className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    <KaTeXRenderer text={q.stem} />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleMarkLearned(q.id)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--status-success-bg)',
                    border: '1px solid var(--status-success-border)',
                    color: 'var(--status-success-text)',
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Öğrenildi / Çıkar
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
