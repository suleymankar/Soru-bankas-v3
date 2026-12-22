import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  HelpCircle,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  Settings,
  Slash,
  XCircle,
} from 'lucide-react';
import { KaTeXRenderer } from '../../components/KaTeXRenderer';
import { Modal } from '../../components/Modal';
import { PluginSlot } from '../../components/PluginSlot';
import {
  QuestionWhiteboard,
  createEmptyBoardState,
  type QuestionBoardState,
} from '../../components/QuestionWhiteboard';
import { SvgChartRenderer } from '../../components/SvgChartRenderer';
import { useApp } from '../../context/AppContext';
import { eventBus } from '../../core/eventBus';
import { getCalibrationStatus } from '../../core/poolEngine';
import type { AnswerRevealMode, FeedbackReason, OptionKey, Question } from '../../types';

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

interface QuestionRunnerProps {
  questions: Question[];
  mode: 'practice' | 'mistakes' | 'mock_exam';
  examId: string;
  sessionTitle: string;
  injectedUnratedIds?: string[];
  fallbackNote?: string;
  onExit: () => void;
}

function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const QuestionRunner: React.FC<QuestionRunnerProps> = ({
  questions,
  mode,
  examId,
  sessionTitle,
  injectedUnratedIds = [],
  fallbackNote,
  onExit,
}) => {
  const {
    content,
    progress,
    telemetry,
    preferences,
    saveQuestionProgress,
    updatePreferences,
    t,
    notify,
  } = useApp();
  const isMockExam = mode === 'mock_exam';
  const totalExamSeconds = Math.max(120, questions.length * 90);
  const answerRevealMode: AnswerRevealMode = preferences.studyPrefs.answerRevealMode ?? 'instant';

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, OptionKey>>({});
  const [pendingChoices, setPendingChoices] = useState<Record<string, OptionKey>>({});
  const [eliminatedMap, setEliminatedMap] = useState<Record<string, OptionKey[]>>({});
  const [hintShownMap, setHintShownMap] = useState<Record<string, boolean>>({});
  const [mockFlaggedMap, setMockFlaggedMap] = useState<Record<string, boolean>>({});
  const [questionElapsedMap, setQuestionElapsedMap] = useState<Record<string, number>>({});

  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(totalExamSeconds);
  const [questionTimer, setQuestionTimer] = useState(0);
  const [finished, setFinished] = useState(false);

  // Modallar
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<FeedbackReason>('wrong_question');
  const [reportNote, setReportNote] = useState('');
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [runnerSettingsOpen, setRunnerSettingsOpen] = useState(false);
  const [reviewQuestionId, setReviewQuestionId] = useState<string | null>(null);

  // Yan Yazı Tahtası & Not Defteri (soru bazında çizim ve notları oturum boyunca saklar)
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [whiteboardExpanded, setWhiteboardExpanded] = useState(false);
  const [boardsByQuestion, setBoardsByQuestion] = useState<Record<string, QuestionBoardState>>({});

  const longPressTimerRef = useRef<number | null>(null);
  const currentQuestion = questions[currentIndex];
  const flags = preferences.featureFlags;
  const policy = preferences.poolPolicy;

  const currentTopic = useMemo(
    () => (currentQuestion ? content.topics.find((tp) => tp.id === currentQuestion.topicId) : undefined),
    [content.topics, currentQuestion],
  );
  const currentSubtopic = useMemo(
    () =>
      currentQuestion?.subtopicId
        ? (content.subtopics ?? []).find((st) => st.id === currentQuestion.subtopicId)
        : undefined,
    [content.subtopics, currentQuestion],
  );

  const updateCurrentBoard = useCallback(
    (updater: (prev: QuestionBoardState) => QuestionBoardState) => {
      if (!currentQuestion) return;
      const qid = currentQuestion.id;
      setBoardsByQuestion((prev) => ({
        ...prev,
        [qid]: updater(prev[qid] ?? createEmptyBoardState()),
      }));
    },
    [currentQuestion],
  );

  // Süre sayacı
  useEffect(() => {
    if (finished || questions.length === 0) return;
    const interval = window.setInterval(() => {
      setSessionSeconds((s) => s + 1);
      setQuestionTimer((tVal) => tVal + 1);
      if (isMockExam) {
        setRemainingSeconds((rem) => {
          if (rem <= 1) {
            window.clearInterval(interval);
            return 0;
          }
          return rem - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [finished, isMockExam, questions.length]);

  const finishMockExam = useCallback(() => {
    if (finished) return;
    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;

    questions.forEach((q) => {
      const ans = selectedAnswers[q.id];
      if (!ans) {
        blankCount++;
        return;
      }
      const isCorrect = ans === q.correctOption;
      if (isCorrect) correctCount++;
      else wrongCount++;

      eventBus.emit('onQuestionAnswered', {
        questionId: q.id,
        topicId: q.topicId,
        subtopicId: q.subtopicId,
        examId,
        selectedOption: ans,
        isCorrect,
        elapsedSeconds: Math.max(
          policy.minValidSolveSeconds,
          questionElapsedMap[q.id] ?? Math.round(sessionSeconds / Math.max(1, questions.length)),
        ),
        hintUsed: false,
        markedForReview: !isCorrect || Boolean(mockFlaggedMap[q.id]),
      });
    });

    eventBus.emit('onSessionCompleted', {
      mode: 'mock_exam',
      examId,
      totalQuestions: questions.length,
      correctCount,
      wrongCount,
      blankCount,
      durationSeconds: sessionSeconds,
    });

    setConfirmFinishOpen(false);
    setFinished(true);
  }, [
    examId,
    finished,
    mockFlaggedMap,
    policy.minValidSolveSeconds,
    questionElapsedMap,
    questions,
    selectedAnswers,
    sessionSeconds,
  ]);

  // Süreli deneme 00:00 olunca otomatik bitir
  useEffect(() => {
    if (isMockExam && remainingSeconds === 0 && !finished && questions.length > 0) {
      notify('Deneme süresi doldu; yanıtlarınız otomatik değerlendirildi.', 'warning');
      finishMockExam();
    }
  }, [isMockExam, remainingSeconds, finished, questions.length, finishMockExam, notify]);

  const commitPracticeAnswer = useCallback(
    (option: OptionKey) => {
      if (!currentQuestion || finished || isMockExam) return;
      if (selectedAnswers[currentQuestion.id]) return;

      const isCorrect = option === currentQuestion.correctOption;
      setSelectedAnswers((prev) => ({ ...prev, [currentQuestion.id]: option }));
      setPendingChoices((prev) => {
        if (!(currentQuestion.id in prev)) return prev;
        const next = { ...prev };
        delete next[currentQuestion.id];
        return next;
      });

      eventBus.emit('onQuestionAnswered', {
        questionId: currentQuestion.id,
        topicId: currentQuestion.topicId,
        subtopicId: currentQuestion.subtopicId,
        examId,
        selectedOption: option,
        isCorrect,
        elapsedSeconds: Math.max(1, questionTimer),
        hintUsed: Boolean(hintShownMap[currentQuestion.id]),
      });

      if (isCorrect && questionTimer < policy.minValidSolveSeconds) {
        notify(
          `Çok hızlı yanıt (<${policy.minValidSolveSeconds} sn): Anti-spam kuralı gereği sıralama puanı eklenmedi.`,
          'info',
        );
      }
    },
    [
      currentQuestion,
      examId,
      finished,
      hintShownMap,
      isMockExam,
      notify,
      policy.minValidSolveSeconds,
      questionTimer,
      selectedAnswers,
    ],
  );

  const handleSelectOption = useCallback(
    (option: OptionKey) => {
      if (!currentQuestion || finished) return;

      if (isMockExam) {
        // Deneme modunda şık değiştirilebilir veya aynı şıkka tekrar tıklayıp boş bırakılabilir
        setSelectedAnswers((prev) => {
          const next = { ...prev };
          if (next[currentQuestion.id] === option) {
            delete next[currentQuestion.id];
          } else {
            next[currentQuestion.id] = option;
          }
          return next;
        });
        setQuestionElapsedMap((prev) => ({
          ...prev,
          [currentQuestion.id]: (prev[currentQuestion.id] ?? 0) + Math.max(1, questionTimer),
        }));
        setQuestionTimer(0);
        return;
      }

      // Pratik / Hata Defteri modunda zaten yanıtlandıysa kilitle
      if (selectedAnswers[currentQuestion.id]) return;

      if (answerRevealMode === 'confirm') {
        setPendingChoices((prev) => ({ ...prev, [currentQuestion.id]: option }));
        return;
      }

      commitPracticeAnswer(option);
    },
    [
      answerRevealMode,
      commitPracticeAnswer,
      currentQuestion,
      finished,
      isMockExam,
      questionTimer,
      selectedAnswers,
    ],
  );

  const handleConfirmPendingAnswer = useCallback(() => {
    if (!currentQuestion || finished || isMockExam) return;
    if (selectedAnswers[currentQuestion.id]) return;
    const pending = pendingChoices[currentQuestion.id];
    if (!pending) return;
    commitPracticeAnswer(pending);
  }, [
    commitPracticeAnswer,
    currentQuestion,
    finished,
    isMockExam,
    pendingChoices,
    selectedAnswers,
  ]);

  const handleChangeRevealMode = useCallback(
    (nextMode: AnswerRevealMode) => {
      updatePreferences((prev) => ({
        ...prev,
        studyPrefs: {
          ...prev.studyPrefs,
          answerRevealMode: nextMode,
        },
      }));
      if (nextMode === 'instant') {
        setPendingChoices({});
      }
      notify(
        nextMode === 'instant'
          ? 'Anında cevaplama modu açıldı.'
          : 'Önce şık seçip "Cevapla" ile onaylama modu açıldı.',
        'info',
      );
    },
    [notify, updatePreferences],
  );

  const toggleEliminateOption = useCallback(
    (option: OptionKey) => {
      if (!currentQuestion || !flags.enableOptionElimination) return;
      if (!isMockExam && selectedAnswers[currentQuestion.id]) return;

      setEliminatedMap((prev) => {
        const list = prev[currentQuestion.id] ?? [];
        const exists = list.includes(option);
        return {
          ...prev,
          [currentQuestion.id]: exists ? list.filter((k) => k !== option) : [...list, option],
        };
      });
    },
    [currentQuestion, flags.enableOptionElimination, isMockExam, selectedAnswers],
  );

  const toggleReviewBookmark = useCallback(() => {
    if (!currentQuestion) return;
    if (isMockExam) {
      setMockFlaggedMap((prev) => ({
        ...prev,
        [currentQuestion.id]: !prev[currentQuestion.id],
      }));
      return;
    }

    const currentMarked = Boolean(progress.questionProgress?.[currentQuestion.id]?.markedForReview);
    const nextMarked = !currentMarked;
    const now = new Date().toISOString();

    saveQuestionProgress(currentQuestion.id, (existing) => ({
      status: existing?.status ?? 'unseen',
      attempts: existing?.attempts ?? 0,
      correctCount: existing?.correctCount ?? 0,
      wrongCount: existing?.wrongCount ?? 0,
      markedForReview: nextMarked,
      totalTimeSeconds: existing?.totalTimeSeconds ?? 0,
      lastSolvedAt: existing?.lastSolvedAt ?? now,
      updatedAt: now,
    }));
    notify(
      nextMarked
        ? 'Soru Hata Defterine kaydedildi.'
        : 'Soru Hata Defteri işaretinden çıkarıldı.',
      'info',
    );
  }, [currentQuestion, isMockExam, notify, progress.questionProgress, saveQuestionProgress]);

  const handleMarkLearnedFromMistakes = useCallback(() => {
    if (!currentQuestion) return;
    const now = new Date().toISOString();
    saveQuestionProgress(currentQuestion.id, (existing) => ({
      status: 'correct',
      attempts: Math.max(1, existing?.attempts ?? 1),
      correctCount: Math.max(1, existing?.correctCount ?? 1),
      wrongCount: existing?.wrongCount ?? 0,
      markedForReview: false,
      totalTimeSeconds: existing?.totalTimeSeconds ?? 0,
      lastSolvedAt: existing?.lastSolvedAt ?? now,
      updatedAt: now,
    }));
    notify('Tebrikler! Soru "Öğrenildi" olarak Hata Defterinden çıkarıldı.', 'success');
  }, [currentQuestion, notify, saveQuestionProgress]);

  const goToIndex = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= questions.length) return;
      if (currentQuestion) {
        setQuestionElapsedMap((prev) => ({
          ...prev,
          [currentQuestion.id]: (prev[currentQuestion.id] ?? 0) + questionTimer,
        }));
      }
      setCurrentIndex(idx);
      setQuestionTimer(0);
    },
    [currentQuestion, questionTimer, questions.length],
  );

  const handleNextOrFinish = useCallback(() => {
    if (currentIndex < questions.length - 1) {
      goToIndex(currentIndex + 1);
    } else if (isMockExam) {
      setConfirmFinishOpen(true);
    } else {
      let correctCount = 0;
      let wrongCount = 0;
      let blankCount = 0;
      questions.forEach((q) => {
        const ans = selectedAnswers[q.id];
        if (!ans) blankCount++;
        else if (ans === q.correctOption) correctCount++;
        else wrongCount++;
      });
      eventBus.emit('onSessionCompleted', {
        mode,
        examId,
        totalQuestions: questions.length,
        correctCount,
        wrongCount,
        blankCount,
        durationSeconds: sessionSeconds,
      });
      setFinished(true);
    }
  }, [
    currentIndex,
    examId,
    goToIndex,
    isMockExam,
    mode,
    questions,
    selectedAnswers,
    sessionSeconds,
  ]);

  // Klavye kısayolları: A-E / 1-5 şık seçimi, H ipucu, F işaretle, Enter cevapla / sonraki soru
  useEffect(() => {
    if (
      !preferences.studyPrefs.enableKeyboardShortcuts ||
      finished ||
      reportModalOpen ||
      confirmFinishOpen ||
      runnerSettingsOpen
    ) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const key = e.key.toUpperCase();
      const numberMap: Record<string, OptionKey> = {
        '1': 'A',
        '2': 'B',
        '3': 'C',
        '4': 'D',
        '5': 'E',
      };

      if (OPTION_KEYS.includes(key as OptionKey)) {
        e.preventDefault();
        handleSelectOption(key as OptionKey);
      } else if (numberMap[key]) {
        e.preventDefault();
        handleSelectOption(numberMap[key]);
      } else if (key === 'H' && !isMockExam && flags.enableHints && currentQuestion) {
        e.preventDefault();
        setHintShownMap((prev) => ({
          ...prev,
          [currentQuestion.id]: !prev[currentQuestion.id],
        }));
      } else if (key === 'F') {
        e.preventDefault();
        toggleReviewBookmark();
      } else if (e.key === 'Enter') {
        if (
          !isMockExam &&
          currentQuestion &&
          !selectedAnswers[currentQuestion.id] &&
          answerRevealMode === 'confirm' &&
          pendingChoices[currentQuestion.id]
        ) {
          e.preventDefault();
          handleConfirmPendingAnswer();
        } else if (isMockExam || (currentQuestion && selectedAnswers[currentQuestion.id])) {
          e.preventDefault();
          handleNextOrFinish();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    answerRevealMode,
    confirmFinishOpen,
    currentQuestion,
    finished,
    flags.enableHints,
    handleConfirmPendingAnswer,
    handleNextOrFinish,
    handleSelectOption,
    isMockExam,
    pendingChoices,
    preferences.studyPrefs.enableKeyboardShortcuts,
    reportModalOpen,
    runnerSettingsOpen,
    selectedAnswers,
    toggleReviewBookmark,
  ]);

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQuestion) return;
    eventBus.emit('onQuestionReported', {
      questionId: currentQuestion.id,
      reason: reportReason,
      note: reportNote,
    });
    setReportModalOpen(false);
    setReportNote('');
    notify('Soru geri bildiriminiz Admin Telemetri Merkezine iletildi.', 'success');
  };

  const summaryStats = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let blank = 0;
    questions.forEach((q) => {
      const ans = selectedAnswers[q.id];
      if (!ans) blank++;
      else if (ans === q.correctOption) correct++;
      else wrong++;
    });
    const kpssNet = Number((correct - wrong / 4).toFixed(2));
    const answered = correct + wrong;
    const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    return { correct, wrong, blank, kpssNet, accuracy };
  }, [questions, selectedAnswers]);

  if (questions.length === 0) {
    return (
      <div
        className="rounded-xl p-8 text-center space-y-4 max-w-xl mx-auto"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
          Bu filtrede aktif soru bulunamadı
        </h2>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Farklı bir konu veya filtre seçerek çalışmaya devam edebilirsiniz.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 rounded-lg text-sm font-medium cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-primary)',
            color: 'var(--accent-contrast)',
          }}
        >
          Çalışma Paneline Dön
        </button>
      </div>
    );
  }

  /* ---------------- OTURUM / DENEME SONUÇ KARNESİ ---------------- */
  if (finished) {
    const reviewedQ = reviewQuestionId
      ? questions.find((q) => q.id === reviewQuestionId)
      : null;

    return (
      <div className="max-w-4xl space-y-6">
        <div
          className="rounded-xl p-6 space-y-5"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {isMockExam ? 'Süreli Deneme Sınavı Karnesi' : sessionTitle}
              </div>
              <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
                {isMockExam ? 'Deneme Sınavı Tamamlandı' : t('session_complete_title')}
              </h1>
              <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                {t('session_complete_subtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="min-h-[42px] px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Çalışma Paneline Dön
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div
              className="rounded-lg p-3.5"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Doğru</div>
              <div
                className="text-xl font-bold font-mono-num mt-1"
                style={{ color: 'var(--status-success-text)' }}
              >
                {summaryStats.correct}
              </div>
            </div>
            <div
              className="rounded-lg p-3.5"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Yanlış</div>
              <div
                className="text-xl font-bold font-mono-num mt-1"
                style={{ color: 'var(--status-error-text)' }}
              >
                {summaryStats.wrong}
              </div>
            </div>
            <div
              className="rounded-lg p-3.5"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Boş</div>
              <div className="text-xl font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
                {summaryStats.blank}
              </div>
            </div>
            <div
              className="rounded-lg p-3.5"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>KPSS Net</div>
              <div
                className="text-xl font-bold font-mono-num mt-1"
                style={{ color: 'var(--accent-primary)' }}
              >
                {summaryStats.kpssNet}
              </div>
            </div>
            <div
              className="rounded-lg p-3.5 col-span-2 sm:col-span-1"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Süre</div>
              <div className="text-xl font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
                {formatTime(sessionSeconds)}
              </div>
            </div>
          </div>

          <PluginSlot
            name="session_complete_slot"
            context={{ correctCount: summaryStats.correct, totalCount: questions.length }}
          />
        </div>

        {/* Soru Bazlı İnceleme Tablosu */}
        <div
          className="rounded-xl p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Soru Bazlı Çözüm İncelemesi
          </h2>
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {questions.map((q, idx) => {
              const userAns = selectedAnswers[q.id];
              const isOk = userAns === q.correctOption;
              const isBlank = !userAns;
              const expanded = reviewQuestionId === q.id;
              return (
                <div key={q.id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                        {idx + 1}. ({q.id})
                      </span>
                      <span className="text-sm truncate max-w-md" style={{ color: 'var(--text-primary)' }}>
                        {q.stem.slice(0, 90)}...
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs font-mono-num">
                      <span
                        style={{
                          color: isBlank
                            ? 'var(--text-muted)'
                            : isOk
                              ? 'var(--status-success-text)'
                              : 'var(--status-error-text)',
                        }}
                      >
                        {isBlank
                          ? `Boş (Doğru: ${q.correctOption})`
                          : isOk
                            ? `Doğru (${userAns})`
                            : `Yanlış (${userAns} → ${q.correctOption})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReviewQuestionId(expanded ? null : q.id)}
                        className="underline cursor-pointer"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        {expanded ? 'Kapat' : 'Çözümü Gör'}
                      </button>
                    </div>
                  </div>
                  {expanded && reviewedQ && (
                    <div
                      className="p-4 rounded-lg space-y-3 text-sm"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <KaTeXRenderer text={reviewedQ.stem} />
                      {reviewedQ.svgChart && <SvgChartRenderer svg={reviewedQ.svgChart} />}
                      <div style={{ color: 'var(--status-success-text)' }} className="text-xs font-semibold">
                        Doğru Cevap: {reviewedQ.correctOption} —{' '}
                        <KaTeXRenderer text={reviewedQ.options[reviewedQ.correctOption]} />
                      </div>
                      <div className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        <KaTeXRenderer text={reviewedQ.solution} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- AKTİF SORU ÇÖZÜM EKRANI ---------------- */
  const userChoice = selectedAnswers[currentQuestion.id];
  const answered = Boolean(userChoice) && !isMockExam;
  const pendingChoice = !isMockExam && !answered ? pendingChoices[currentQuestion.id] : undefined;
  const displayedChoice = answered || isMockExam ? userChoice : pendingChoice;
  const isCorrect = answered && userChoice === currentQuestion.correctOption;
  const eliminated = eliminatedMap[currentQuestion.id] ?? [];
  const showHint = Boolean(hintShownMap[currentQuestion.id]);
  const qProg = progress.questionProgress?.[currentQuestion.id];
  const isMarked = isMockExam
    ? Boolean(mockFlaggedMap[currentQuestion.id])
    : Boolean(qProg?.markedForReview);

  const qTel = telemetry.questionTelemetry?.[currentQuestion.id];
  const calibrationStatus = getCalibrationStatus(qTel, policy);
  const showCalibrationNotice =
    policy.showCalibrationBadge &&
    (calibrationStatus === 'unrated' || injectedUnratedIds.includes(currentQuestion.id));

  const currentBoardState =
    boardsByQuestion[currentQuestion.id] ?? createEmptyBoardState();
  const hasBoardContent =
    currentBoardState.strokes.length > 0 || currentBoardState.notes.trim().length > 0;

  return (
    <div
      className={`${
        whiteboardOpen ? 'max-w-[1440px] w-full' : 'max-w-5xl'
      } flex flex-col lg:flex-row items-start gap-4`}
    >
      {/* SOL / ANA SÜTUN: SORU ÇÖZÜM ALANI */}
      <div className="flex-1 min-w-0 w-full space-y-5">
      {/* Üst Oturum Çubuğu */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            Çıkış
          </button>
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {sessionTitle}
            </div>
            <div className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
              Soru {currentIndex + 1} / {questions.length} · {currentQuestion.id}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {preferences.studyPrefs.showTimer && (
            <div
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono-num font-semibold"
              style={{
                backgroundColor:
                  isMockExam && remainingSeconds <= 60
                    ? 'var(--status-error-bg)'
                    : 'var(--bg-card)',
                border: `1px solid ${
                  isMockExam && remainingSeconds <= 60
                    ? 'var(--status-error-border)'
                    : 'var(--border-subtle)'
                }`,
                color:
                  isMockExam && remainingSeconds <= 60
                    ? 'var(--status-error-text)'
                    : 'var(--text-primary)',
              }}
            >
              <Clock className="w-3.5 h-3.5" />
              {isMockExam ? `Kalan ${formatTime(remainingSeconds)}` : formatTime(questionTimer)}
            </div>
          )}

          <button
            type="button"
            onClick={() => setWhiteboardOpen((o) => !o)}
            aria-label={whiteboardOpen ? 'Yazı tahtasını gizle' : 'Yazı tahtasını aç'}
            title={whiteboardOpen ? 'Yazı tahtasını gizle' : 'Not ve grafik çizimi için yazı tahtasını aç'}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: whiteboardOpen ? 'var(--accent-soft)' : 'var(--bg-card)',
              border: `1px solid ${
                whiteboardOpen || hasBoardContent ? 'var(--accent-primary)' : 'var(--border-subtle)'
              }`,
              color: whiteboardOpen ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            {whiteboardOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PenTool className="w-4 h-4" />
            )}
            <span>Yazı Tahtası</span>
          </button>

          <button
            type="button"
            onClick={() => setRunnerSettingsOpen(true)}
            aria-label="Soru ekranı ayarları"
            title={
              answerRevealMode === 'instant'
                ? 'Cevaplama Modu: Anında Aç'
                : 'Cevaplama Modu: Önce Seç, Sonra Cevapla'
            }
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Ayarlar</span>
          </button>

          {isMockExam && (
            <button
              type="button"
              onClick={() => setConfirmFinishOpen(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Denemeyi Bitir
            </button>
          )}
        </div>
      </div>

      {/* Süreli Deneme Soru Paleti */}
      {isMockExam && (
        <div
          className="rounded-xl p-3 flex flex-wrap items-center gap-1.5"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          {questions.map((q, idx) => {
            const hasAns = Boolean(selectedAnswers[q.id]);
            const isCurr = idx === currentIndex;
            const flagged = Boolean(mockFlaggedMap[q.id]);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => goToIndex(idx)}
                className="min-w-[36px] min-h-[36px] px-2 rounded-md text-xs font-mono-num font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: isCurr
                    ? 'var(--accent-primary)'
                    : hasAns
                      ? 'var(--accent-soft)'
                      : 'var(--bg-elevated)',
                  color: isCurr
                    ? 'var(--accent-contrast)'
                    : hasAns
                      ? 'var(--accent-primary)'
                      : 'var(--text-secondary)',
                  border: flagged
                    ? '1px solid var(--status-warn-text)'
                    : '1px solid var(--border-subtle)',
                }}
                title={flagged ? 'İşaretli soru' : hasAns ? 'Yanıtlandı' : 'Boş'}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      )}

      {fallbackNote && (
        <div
          className="px-4 py-2.5 rounded-lg text-xs"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            border: '1px solid var(--status-warn-border)',
            color: 'var(--status-warn-text)',
          }}
        >
          {fallbackNote}
        </div>
      )}

      {/* Ana Soru Kartı */}
      <article
        className="rounded-xl p-5 sm:p-6 space-y-5"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        {/* Üst Metadata Satırı (Zero-Pill sade tipografi) */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3"
          style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-num">{currentQuestion.id}</span>
            {currentTopic && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  Ünite {currentTopic.order}
                  {currentSubtopic?.code ? ` · Konu ${currentSubtopic.code}` : ''}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {currentQuestion.initialDifficulty === 'hard'
                ? 'Zor'
                : currentQuestion.initialDifficulty === 'easy'
                  ? 'Kolay'
                  : 'Orta'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {currentQuestion.cognitiveLevel === 'analysis'
                ? 'Analiz'
                : currentQuestion.cognitiveLevel === 'application'
                  ? 'Uygulama'
                  : currentQuestion.cognitiveLevel === 'knowledge'
                    ? 'Bilgi'
                    : 'Kavrama'}
            </span>
            {showCalibrationNotice && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--accent-primary)' }} className="font-medium">
                  {t('calibration_badge')}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isMockExam && flags.enableHints && !answered && (
              <button
                type="button"
                onClick={() =>
                  setHintShownMap((prev) => ({
                    ...prev,
                    [currentQuestion.id]: !prev[currentQuestion.id],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: showHint ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  color: showHint ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {t('hint_button')} (H)
              </button>
            )}

            <button
              type="button"
              onClick={toggleReviewBookmark}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: isMarked ? 'var(--status-warn-bg)' : 'var(--bg-elevated)',
                color: isMarked ? 'var(--status-warn-text)' : 'var(--text-secondary)',
              }}
            >
              {isMarked ? (
                <BookmarkCheck className="w-3.5 h-3.5" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              {isMockExam
                ? isMarked
                  ? 'Kontrol İşaretli'
                  : 'Kontrol İçin İşaretle'
                : isMarked
                  ? t('review_marked')
                  : t('review_mark')}
            </button>
          </div>
        </div>

        {/* Varsa SVG Grafik */}
        {currentQuestion.svgChart && <SvgChartRenderer svg={currentQuestion.svgChart} />}

        {/* Soru Kökü */}
        <div
          className="text-base leading-relaxed font-medium"
          style={{ color: 'var(--text-primary)' }}
        >
          <KaTeXRenderer text={currentQuestion.stem} />
        </div>

        {/* İpucu Kutusu */}
        {!isMockExam && showHint && (
          <div
            className="rounded-lg p-3.5 text-sm leading-relaxed"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-primary)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="font-semibold mr-1.5" style={{ color: 'var(--accent-primary)' }}>
              İpucu:
            </span>
            <KaTeXRenderer text={currentQuestion.hint} />
          </div>
        )}

        {/* Şıklar (A-E) + Şık Eleme (Sağ Tık / Uzun Basma / Simge) */}
        <div className="space-y-2.5">
          {OPTION_KEYS.map((key) => {
            const isSelected = displayedChoice === key;
            const isRightOption = key === currentQuestion.correctOption;
            const isEliminated = eliminated.includes(key);

            let bg = 'var(--bg-elevated)';
            let border = 'var(--border-subtle)';
            let textColor = 'var(--text-primary)';

            if (answered) {
              if (isRightOption) {
                bg = 'var(--status-success-bg)';
                border = 'var(--status-success-border)';
                textColor = 'var(--status-success-text)';
              } else if (isSelected && !isRightOption) {
                bg = 'var(--status-error-bg)';
                border = 'var(--status-error-border)';
                textColor = 'var(--status-error-text)';
              }
            } else if (isSelected) {
              bg = 'var(--accent-soft)';
              border = 'var(--accent-primary)';
            }

            return (
              <div
                key={key}
                className="flex items-stretch gap-2"
                onContextMenu={(e) => {
                  if (flags.enableOptionElimination && (!answered || isMockExam)) {
                    e.preventDefault();
                    toggleEliminateOption(key);
                  }
                }}
                onTouchStart={() => {
                  if (!flags.enableOptionElimination || (answered && !isMockExam)) return;
                  longPressTimerRef.current = window.setTimeout(() => {
                    toggleEliminateOption(key);
                  }, 480);
                }}
                onTouchEnd={() => {
                  if (longPressTimerRef.current) {
                    window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                }}
              >
                <button
                  type="button"
                  onClick={() => handleSelectOption(key)}
                  disabled={answered}
                  className={`flex-1 min-h-[48px] px-4 py-3 rounded-lg flex items-start gap-3 text-left text-sm transition-colors ${
                    answered ? 'cursor-default' : 'cursor-pointer'
                  }`}
                  style={{
                    backgroundColor: bg,
                    border: `1px solid ${border}`,
                    color: textColor,
                    opacity: isEliminated && !answered && !isSelected ? 0.45 : 1,
                  }}
                >
                  <span
                    className="font-mono-num text-xs font-bold mt-0.5 w-5 shrink-0"
                    style={{
                      color:
                        answered && isRightOption
                          ? 'var(--status-success-text)'
                          : isSelected
                            ? 'var(--accent-primary)'
                            : 'var(--text-secondary)',
                    }}
                  >
                    {key})
                  </span>
                  <span className={`flex-1 leading-relaxed ${isEliminated && !answered ? 'line-through' : ''}`}>
                    <KaTeXRenderer text={currentQuestion.options[key]} />
                  </span>
                  {answered && isRightOption && (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  {answered && isSelected && !isRightOption && (
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                </button>

                {flags.enableOptionElimination && (!answered || isMockExam) && (
                  <button
                    type="button"
                    onClick={() => toggleEliminateOption(key)}
                    title={isEliminated ? 'Elemeyi geri al' : 'Şıkkı ele (sağ tık)'}
                    aria-label={`Şık ${key} ele`}
                    className="min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center cursor-pointer shrink-0"
                    style={{
                      backgroundColor: isEliminated ? 'var(--bg-primary)' : 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      color: isEliminated ? 'var(--status-error-text)' : 'var(--text-muted)',
                    }}
                  >
                    <Slash className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Klavye ve Eleme Yardım Satırı */}
        {!answered && (
          <div className="text-xs flex flex-wrap items-center justify-between gap-2" style={{ color: 'var(--text-muted)' }}>
            <span>
              Kısayollar: A–E veya 1–5 seç
              {!isMockExam && answerRevealMode === 'confirm' ? ' · Enter ile cevapla' : ''} · Sağ tık / simge ile şık ele
              {!isMockExam && flags.enableHints ? ' · H ipucu' : ''}
            </span>
            {isMockExam && (
              <span>Seçili şıkka tekrar tıklayarak soruyu boş bırakabilirsiniz.</span>
            )}
            {!isMockExam && answerRevealMode === 'confirm' && (
              <span>Şıkkı seçip "Cevapla" butonuna basın.</span>
            )}
          </div>
        )}

        {/* Anlık Çözüm ve Çeldirici Analizi (Pratik ve Hata Defteri Modu) */}
        {answered && (
          <div className="space-y-4 pt-2">
            <div
              className="rounded-lg p-4 flex flex-wrap items-center justify-between gap-3"
              style={{
                backgroundColor: isCorrect ? 'var(--status-success-bg)' : 'var(--status-error-bg)',
                border: `1px solid ${
                  isCorrect ? 'var(--status-success-border)' : 'var(--status-error-border)'
                }`,
                color: isCorrect ? 'var(--status-success-text)' : 'var(--status-error-text)',
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {isCorrect ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{isCorrect ? t('feedback_correct') : t('feedback_wrong')}</span>
              </div>

              {mode === 'mistakes' && isCorrect && (
                <button
                  type="button"
                  onClick={handleMarkLearnedFromMistakes}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--status-success-text)',
                    color: 'var(--bg-primary)',
                  }}
                >
                  Öğrenildi — Listeden Çıkar
                </button>
              )}
            </div>

            <div
              className="rounded-lg p-4 space-y-2"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="text-xs font-semibold" style={{ color: 'var(--accent-primary)' }}>
                Adım Adım Çözüm Kanıtı
              </div>
              <div className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                <KaTeXRenderer text={currentQuestion.solution} />
              </div>
            </div>

            {Object.keys(currentQuestion.distractorAnalysis ?? {}).length > 0 && (
              <div
                className="rounded-lg p-4 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Çeldirici Analizi (Neden Diğer Şıklar Yanlış?)
                </div>
                <div className="space-y-1.5 text-xs leading-relaxed">
                  {OPTION_KEYS.filter(
                    (k) => k !== currentQuestion.correctOption && currentQuestion.distractorAnalysis[k],
                  ).map((k) => (
                    <div key={k} className="flex items-start gap-2" style={{ color: 'var(--text-secondary)' }}>
                      <span className="font-mono-num font-bold shrink-0" style={{ color: 'var(--text-primary)' }}>
                        {k})
                      </span>
                      <KaTeXRenderer text={currentQuestion.distractorAnalysis[k] ?? ''} />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {(currentSubtopic || currentTopic) && (
              <div
                className="rounded-lg p-4 space-y-1.5"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    Müfredat Kazanımı & Kaynak
                  </span>
                  <span className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    {currentSubtopic?.phase ?? currentTopic?.phase ?? ''}
                    {currentSubtopic?.difficultyLabel
                      ? ` · ${currentSubtopic.difficultyLabel}`
                      : ''}
                    {currentSubtopic?.sourceRef ?? currentTopic?.sourceRef
                      ? ` · ${currentSubtopic?.sourceRef ?? currentTopic?.sourceRef}`
                      : ''}
                  </span>
                </div>
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {currentTopic ? `Ünite ${currentTopic.order}: ${currentTopic.title}` : ''}
                  {currentSubtopic
                    ? ` › ${currentSubtopic.code ? `${currentSubtopic.code} ` : ''}${currentSubtopic.title}`
                    : ''}
                </div>
                {(currentSubtopic?.learningObjectives || currentSubtopic?.subtitle) && (
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {currentSubtopic.learningObjectives || currentSubtopic.subtitle}
                  </p>
                )}
                {currentSubtopic?.prerequisites && currentSubtopic.prerequisites.length > 0 && (
                  <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    Ön Koşul Konular: {currentSubtopic.prerequisites.join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Alt Aksiyonlar: Önceki / Bildir / Sonraki */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 pt-3"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goToIndex(currentIndex - 1)}
              disabled={currentIndex === 0}
              className="min-h-[42px] px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ArrowLeft className="w-4 h-4" />
              Önceki
            </button>

            {flags.enableQuestionReporting && !isMockExam && (
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="min-h-[42px] px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <Flag className="w-3.5 h-3.5" />
                {t('report_button')}
              </button>
            )}
          </div>

          {!isMockExam && !answered && answerRevealMode === 'confirm' ? (
            <button
              type="button"
              onClick={handleConfirmPendingAnswer}
              disabled={!pendingChoice}
              className="min-h-[42px] px-5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Check className="w-4 h-4" />
              Cevapla
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNextOrFinish}
              disabled={!isMockExam && !answered}
              className="min-h-[42px] px-5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              {currentIndex === questions.length - 1
                ? isMockExam
                  ? 'Denemeyi Bitir'
                  : 'Oturumu Tamamla'
                : 'Sonraki Soru'}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <PluginSlot
          name="question_footer_slot"
          context={{ answered, isCorrect }}
        />
      </article>
      </div>

      {/* SAĞ KENAR: YAZI TAHTASI GENİŞLETME BUTONU (KAPALIYKEN, MASAÜSTÜ/TABLET) */}
      {!whiteboardOpen && (
        <aside
          className="hidden lg:flex flex-col items-center shrink-0 sticky top-14"
          aria-label="Yazı tahtasını aç"
        >
          <button
            type="button"
            onClick={() => setWhiteboardOpen(true)}
            title="Not almak ve grafik çizmek için yazı tahtasını aç"
            aria-label="Yazı tahtasını genişlet"
            className="min-w-[46px] py-4 px-2.5 rounded-xl flex flex-col items-center gap-2.5 text-xs font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: `1px solid ${hasBoardContent ? 'var(--accent-primary)' : 'var(--border-strong)'}`,
              color: hasBoardContent ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            <PanelRightOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <span
              className="whitespace-nowrap tracking-wide"
              style={{ writingMode: 'vertical-rl' }}
            >
              Yazı Tahtası
            </span>
          </button>
        </aside>
      )}

      {/* SAĞ PANEL: SORUNUN HEMEN YANINDA GENİŞLETİLEBİLİR YAZI TAHTASI (MASAÜSTÜ) */}
      {whiteboardOpen && (
        <aside
          className={`hidden lg:block shrink-0 sticky top-4 h-[calc(100vh-5rem)] min-h-[540px] ${
            whiteboardExpanded ? 'lg:w-[54%] xl:w-[58%]' : 'lg:w-[400px] xl:w-[460px]'
          }`}
          aria-label="Yan yazı tahtası paneli"
        >
          <QuestionWhiteboard
            questionId={currentQuestion.id}
            questionLabel={`Soru ${currentIndex + 1} · ${currentQuestion.id}`}
            palette={preferences.selectedPalette}
            boardState={currentBoardState}
            onChangeState={updateCurrentBoard}
            expanded={whiteboardExpanded}
            onToggleExpanded={() => setWhiteboardExpanded((prev) => !prev)}
            onClose={() => setWhiteboardOpen(false)}
          />
        </aside>
      )}

      {/* MOBİL / DİKEY TABLET TAM EKRAN YAZI TAHTASI ÇEKMECESİ */}
      {whiteboardOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 p-3 flex flex-col"
          style={{ backgroundColor: 'var(--overlay-backdrop)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Yazı tahtası"
        >
          <div className="flex-1 min-h-0">
            <QuestionWhiteboard
              questionId={currentQuestion.id}
              questionLabel={`Soru ${currentIndex + 1} · ${currentQuestion.id}`}
              palette={preferences.selectedPalette}
              boardState={currentBoardState}
              onChangeState={updateCurrentBoard}
              expanded={false}
              onToggleExpanded={() => {}}
              onClose={() => setWhiteboardOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Soru Bildir Modalı */}
      <Modal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title={`Soru Bildirimi (${currentQuestion.id})`}
        subtitle="Bildiriminiz Admin Telemetri ve Geri Bildirim Merkezine doğrudan iletilir."
      >
        <form onSubmit={handleSubmitReport} className="space-y-4">
          <div className="space-y-2">
            {(
              [
                ['wrong_question', 'Hatalı Soru / Cevap Anahtarı'],
                ['insufficient_solution', 'Çözüm Açıklaması Yetersiz'],
                ['high_quality', 'Çok Kaliteli / ÖSYM Düzeyinde'],
              ] as [FeedbackReason, string][]
            ).map(([val, label]) => (
              <label
                key={val}
                className="flex items-center gap-2.5 p-2.5 rounded-lg cursor-pointer text-sm"
                style={{
                  backgroundColor:
                    reportReason === val ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  border: `1px solid ${
                    reportReason === val ? 'var(--accent-primary)' : 'var(--border-subtle)'
                  }`,
                }}
              >
                <input
                  type="radio"
                  name="reportReason"
                  checked={reportReason === val}
                  onChange={() => setReportReason(val)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Kısa Not (Opsiyonel)
            </label>
            <textarea
              rows={3}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Gözleminizi kısaca paylaşabilirsiniz..."
              className="w-full px-3 py-2 rounded-lg text-sm"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportModalOpen(false)}
              className="px-4 py-2 rounded-lg text-sm cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Bildirimi Gönder
            </button>
          </div>
        </form>
      </Modal>

      {/* Deneme Bitirme Onay Modalı */}
      <Modal
        open={confirmFinishOpen}
        onClose={() => setConfirmFinishOpen(false)}
        title="Deneme Sınavını Bitir"
        subtitle="Yanıtlarınız KPSS net formülü (Doğru - Yanlış / 4) ile değerlendirilecektir."
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmFinishOpen(false)}
              className="px-4 py-2 rounded-lg text-sm cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Devam Et
            </button>
            <button
              type="button"
              onClick={finishMockExam}
              className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Sınavı Değerlendir
            </button>
          </>
        }
      >
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Toplam <strong style={{ color: 'var(--text-primary)' }}>{questions.length}</strong> sorudan{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {Object.keys(selectedAnswers).length}
          </strong>{' '}
          tanesini yanıtladınız,{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {questions.length - Object.keys(selectedAnswers).length}
          </strong>{' '}
          soru boş görünüyor. Sınavı tamamlamak istiyor musunuz?
        </p>
      </Modal>

      {/* Soru Ekranı Hızlı Ayarlar Modalı */}
      <Modal
        open={runnerSettingsOpen}
        onClose={() => setRunnerSettingsOpen(false)}
        title="Soru Çözüm Ayarları"
        subtitle="Cevaplama davranışını ve ekran tercihlerinizi anında değiştirin."
        footer={
          <button
            type="button"
            onClick={() => setRunnerSettingsOpen(false)}
            className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            Kapat
          </button>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Cevaplama Modu
            </div>
            {(
              [
                [
                  'instant',
                  'Şıkka dokununca hemen aç',
                  'Bir şıkka dokunduğunuz anda cevap ve çözüm açılır, soru anında kaydedilir.',
                ],
                [
                  'confirm',
                  'Önce seç, "Cevapla" ile aç',
                  'Önce şıkkı işaretleyip değiştirebilirsiniz. "Cevapla" butonuna basınca cevap açılır ve kaydedilir.',
                ],
              ] as [AnswerRevealMode, string, string][]
            ).map(([modeKey, title, desc]) => {
              const active = answerRevealMode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => handleChangeRevealMode(modeKey)}
                  className="w-full text-left p-3.5 rounded-lg space-y-1 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                    >
                      {title}
                    </span>
                    {active && (
                      <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    )}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {desc}
                  </p>
                </button>
              );
            })}
            {isMockExam && (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Not: Süreli deneme sınavında yanıtlar sınav sonunda değerlendirilir; bu ayar pratik ve hata defteri modlarında geçerlidir.
              </p>
            )}
          </div>

          <label
            className="flex items-center justify-between gap-3 p-3 rounded-lg cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Kronometreyi Göster
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Üst çubukta soru süre sayacını göster
              </div>
            </div>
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
          </label>
        </div>
      </Modal>
    </div>
  );
};
