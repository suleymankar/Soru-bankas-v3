import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  Info,
  Layers,
  Lock,
  Play,
  Sparkles,
} from 'lucide-react';
import { entitlementAdapter } from '../../adapters';
import { useApp } from '../../context/AppContext';
import {
  buildStudyPool,
  computeProgressMetrics,
  getSubtopicMasteryInfo,
  getTopicMasteryInfo,
  StudyPoolFilter,
  UNASSIGNED_SUBTOPIC_ID,
  type TopicMatrixRow,
} from '../../core/poolEngine';
import type { Question } from '../../types';
import { QuestionRunner } from './QuestionRunner';
import { TopicSummaryView } from './TopicSummaryView';

interface ActiveSession {
  mode: 'practice' | 'mistakes' | 'mock_exam';
  questions: Question[];
  title: string;
  injectedUnratedIds: string[];
  fallbackNote?: string;
}

interface SummaryTarget {
  topicId: string;
  subtopicId?: string;
}

interface SubjectAccordionGroup {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  subjectDescription: string;
  topics: TopicMatrixRow[];
  totalTopics: number;
  studiedTopics: number;
  totalSubtopics: number;
  studiedSubtopics: number;
  activeTotal: number;
  solvedUniqueActive: number;
  completionPercent: number;
  correctCount: number;
  wrongCount: number;
  reviewCount: number;
  accuracyPercent: number | null;
  weakTopicCount: number;
  dueReviewCount: number;
}

export const StudyModule: React.FC = () => {
  const {
    content,
    progress,
    telemetry,
    preferences,
    community,
    pendingStudyAction,
    clearPendingStudyAction,
    notify,
  } = useApp();

  const [selectedExamId, setSelectedExamId] = useState<string>(
    preferences.studyPrefs.defaultExamId || 'kpss-a',
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');
  const [selectedSubtopicId, setSelectedSubtopicId] = useState<string>('all');
  const [selectedFilter, setSelectedFilter] = useState<StudyPoolFilter>('unsolved');
  const [selectedPhase, setSelectedPhase] = useState<string>('all');
  const [openSummaryTarget, setOpenSummaryTarget] = useState<SummaryTarget | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);

  // Ders, Ünite ve Alt Konu açılır pencere (akordeon) durumları
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [expandedTopics, setExpandedTopics] = useState<Record<string, boolean>>({});

  const policy = preferences.poolPolicy;
  const tier = community.profile.tier;
  const canPureRated = entitlementAdapter.canUsePureRatedFilter(tier, policy);

  const activeQuestions = useMemo(
    () => content.questions.filter((q) => q.status === 'active'),
    [content.questions],
  );

  const allSubtopics = useMemo(
    () => (Array.isArray(content.subtopics) ? content.subtopics : []),
    [content.subtopics],
  );

  const subtopicsForSelectedTopic = useMemo(() => {
    if (selectedTopicId === 'all') return [];
    return allSubtopics
      .filter((st) => st.topicId === selectedTopicId)
      .sort((a, b) => a.order - b.order);
  }, [allSubtopics, selectedTopicId]);

  const metrics = useMemo(
    () => computeProgressMetrics(content, progress, telemetry, policy, selectedExamId, 'all'),
    [content, progress, telemetry, policy, selectedExamId],
  );

  const subtopicLookupByCode = useMemo(() => {
    const map = new Map<
      string,
      { topicId: string; subtopicId: string; title: string; studied: boolean }
    >();
    for (const row of metrics.topicRows) {
      for (const st of row.subtopics) {
        if (st.isUnassignedBucket || !st.code) continue;
        map.set(st.code.trim(), {
          topicId: row.topicId,
          subtopicId: st.subtopicId,
          title: st.title,
          studied: st.summaryRead || st.solvedUniqueActive > 0,
        });
      }
    }
    return map;
  }, [metrics.topicRows]);

  // Ders bazlı gruplama ve ünite/alt konu ilerleme toplamları
  const subjectGroups = useMemo<SubjectAccordionGroup[]>(() => {
    const subjectsForExam = content.subjects.filter(
      (s) => selectedExamId === 'all' || s.examTags.includes(selectedExamId),
    );
    const rowsBySubject = new Map<string, TopicMatrixRow[]>();
    for (const row of metrics.topicRows) {
      const list = rowsBySubject.get(row.subjectId) ?? [];
      list.push(row);
      rowsBySubject.set(row.subjectId, list);
    }

    return subjectsForExam.map((subj) => {
      const topics = rowsBySubject.get(subj.id) ?? [];
      let activeTotal = 0;
      let solvedUniqueActive = 0;
      let correctCount = 0;
      let wrongCount = 0;
      let reviewCount = 0;
      let studiedTopics = 0;
      let totalSubtopics = 0;
      let studiedSubtopics = 0;
      let weakTopicCount = 0;
      let dueReviewCount = 0;

      for (const t of topics) {
        activeTotal += t.activeTotal;
        solvedUniqueActive += t.solvedUniqueActive;
        correctCount += t.correctCount;
        wrongCount += t.wrongCount;
        reviewCount += t.reviewCount;
        totalSubtopics += t.totalSubtopicsCount;
        studiedSubtopics += t.studiedSubtopicsCount;
        if (t.solvedUniqueActive > 0 || t.summaryRead || t.studiedSubtopicsCount > 0) {
          studiedTopics++;
        }
        if (t.isWeakTopic) weakTopicCount++;
        if (t.isDueForReview) dueReviewCount++;
      }

      const completionPercent =
        activeTotal > 0 ? Math.min(100, Math.round((solvedUniqueActive / activeTotal) * 100)) : 0;
      const attempts = correctCount + wrongCount;
      const accuracyPercent = attempts > 0 ? Math.round((correctCount / attempts) * 100) : null;

      return {
        subjectId: subj.id,
        subjectName: subj.name,
        subjectCode: subj.code,
        subjectDescription: subj.description,
        topics,
        totalTopics: topics.length,
        studiedTopics,
        totalSubtopics,
        studiedSubtopics,
        activeTotal,
        solvedUniqueActive,
        completionPercent,
        correctCount,
        wrongCount,
        reviewCount,
        accuracyPercent,
        weakTopicCount,
        dueReviewCount,
      };
    });
  }, [content.subjects, metrics.topicRows, selectedExamId]);

  const toggleSubject = (subjectId: string) => {
    setExpandedSubjects((prev) => ({ ...prev, [subjectId]: !prev[subjectId] }));
  };

  const toggleTopic = (topicId: string) => {
    setExpandedTopics((prev) => ({ ...prev, [topicId]: !prev[topicId] }));
  };

  const allSubjectsExpanded =
    subjectGroups.length > 0 && subjectGroups.every((g) => Boolean(expandedSubjects[g.subjectId]));

  const handleToggleAllSubjects = () => {
    const nextState = !allSubjectsExpanded;
    const nextMap: Record<string, boolean> = {};
    for (const g of subjectGroups) {
      nextMap[g.subjectId] = nextState;
    }
    setExpandedSubjects(nextMap);
    if (!nextState) {
      setExpandedTopics({});
    }
  };

  const openSummary = (topicId: string, subtopicId?: string) => {
    const topicExists = content.topics.some((t) => t.id === topicId);
    if (!topicExists) {
      notify('Seçili ünite bulunamadı.', 'warning');
      return;
    }
    if (subtopicId && subtopicId !== UNASSIGNED_SUBTOPIC_ID) {
      const subExists = allSubtopics.some((st) => st.id === subtopicId);
      if (subExists) {
        setOpenSummaryTarget({ topicId, subtopicId });
        return;
      }
    }
    setOpenSummaryTarget({ topicId });
  };

  // Durum Takip ekranından gelen tek tık aksiyonlarını karşıla (ünite veya alt konu)
  useEffect(() => {
    if (!pendingStudyAction) return;
    if (pendingStudyAction.type === 'open_summary') {
      openSummary(pendingStudyAction.topicId, pendingStudyAction.subtopicId);
    } else if (pendingStudyAction.type === 'start_topic_mistakes') {
      const topic = content.topics.find((t) => t.id === pendingStudyAction.topicId);
      const subtopic = pendingStudyAction.subtopicId
        ? allSubtopics.find((st) => st.id === pendingStudyAction.subtopicId)
        : undefined;
      const knownSubIds = new Set(
        allSubtopics.filter((st) => st.topicId === pendingStudyAction.topicId).map((st) => st.id),
      );
      const qProgress = progress.questionProgress ?? {};
      const adaptivePool = buildStudyPool({
        questions: content.questions,
        progress,
        telemetry,
        policy,
        tier,
        filter: 'all',
        topicId: pendingStudyAction.topicId,
        subtopicId: pendingStudyAction.subtopicId,
        knownSubtopicIdsForTopic: knownSubIds,
        examId: selectedExamId,
      });
      const targetQs = adaptivePool.questions.filter((q) => {
        const rec = qProgress[q.id];
        return !rec || rec.attempts === 0 || rec.status === 'wrong' || rec.markedForReview;
      });
      const fallbackQs = targetQs.length > 0 ? targetQs : adaptivePool.questions;
      if (fallbackQs.length === 0) {
        notify('Bu kapsamda çözülecek aktif soru bulunamadı.', 'warning');
      } else {
        const label = subtopic
          ? `${topic?.title ?? 'Ünite'} › ${subtopic.title}`
          : pendingStudyAction.subtopicId === UNASSIGNED_SUBTOPIC_ID
            ? `${topic?.title ?? 'Ünite'} › Ünite Geneli`
            : (topic?.title ?? 'Ünite');
        setActiveSession({
          mode: 'practice',
          questions: fallbackQs,
          title: `${label} — Eksik ve Yanlışlar`,
          injectedUnratedIds: adaptivePool.injectedUnratedIds,
        });
      }
    } else if (pendingStudyAction.type === 'start_topic_test') {
      const topic = content.topics.find((t) => t.id === pendingStudyAction.topicId);
      const subtopic = pendingStudyAction.subtopicId
        ? allSubtopics.find((st) => st.id === pendingStudyAction.subtopicId)
        : undefined;
      const knownSubIds = new Set(
        allSubtopics.filter((st) => st.topicId === pendingStudyAction.topicId).map((st) => st.id),
      );
      const adaptivePool = buildStudyPool({
        questions: content.questions,
        progress,
        telemetry,
        policy,
        tier,
        filter: 'all',
        topicId: pendingStudyAction.topicId,
        subtopicId: pendingStudyAction.subtopicId,
        knownSubtopicIdsForTopic: knownSubIds,
        examId: selectedExamId,
      });
      if (adaptivePool.questions.length === 0) {
        notify('Bu başlıkta henüz aktif soru bulunmuyor.', 'warning');
      } else {
        const label = subtopic
          ? `${topic?.title ?? 'Ünite'} › ${subtopic.title}`
          : (topic?.title ?? 'Ünite');
        setActiveSession({
          mode: 'practice',
          questions: adaptivePool.questions,
          title: `${label} — Konu Testi`,
          injectedUnratedIds: adaptivePool.injectedUnratedIds,
        });
      }
    }
    clearPendingStudyAction();
  }, [
    pendingStudyAction,
    clearPendingStudyAction,
    content.questions,
    content.topics,
    allSubtopics,
    policy,
    progress,
    selectedExamId,
    telemetry,
    tier,
    notify,
  ]);

  const startTest = (
    overrideTopicId?: string,
    overrideFilter?: StudyPoolFilter,
    mode: 'practice' | 'mock_exam' = 'practice',
    overrideSubjectId?: string,
    overrideSubtopicId?: string,
  ) => {
    const topicId = overrideTopicId ?? selectedTopicId;
    const subtopicId =
      overrideSubtopicId !== undefined
        ? overrideSubtopicId
        : overrideTopicId !== undefined
          ? 'all'
          : selectedSubtopicId;
    const filter = overrideFilter ?? selectedFilter;

    const scopedQuestions = overrideSubjectId
      ? content.questions.filter((q) => q.subjectId === overrideSubjectId)
      : content.questions;

    const knownSubIdsForTopic =
      topicId && topicId !== 'all'
        ? new Set(allSubtopics.filter((st) => st.topicId === topicId).map((st) => st.id))
        : undefined;

    let pool = buildStudyPool({
      questions: scopedQuestions,
      progress,
      telemetry,
      policy,
      tier,
      filter,
      topicId,
      subtopicId,
      knownSubtopicIdsForTopic: knownSubIdsForTopic,
      examId: selectedExamId,
    });

    if (pool.pureRatedBlockedForFree) {
      notify(
        `Ücretsiz pakette her ${policy.injectionBlockSize} soruda 1 yeni kalibrasyon sorusu harmanlanır. Saf puanlanmış havuz Premium paket kapsamındadır.`,
        'info',
      );
    }

    if (pool.questions.length === 0 && filter === 'unsolved') {
      const allPool = buildStudyPool({
        questions: scopedQuestions,
        progress,
        telemetry,
        policy,
        tier,
        filter: 'all',
        topicId,
        subtopicId,
        knownSubtopicIdsForTopic: knownSubIdsForTopic,
        examId: selectedExamId,
      });
      if (allPool.questions.length > 0) {
        pool = {
          ...allPool,
          fallbackNote:
            'Bu kapsamdaki tüm aktif soruları çözdünüz. Tekrar amaçlı tüm havuz açıldı.',
        };
        notify('Bu kapsamdaki tüm soruları tamamladınız; tekrar testi açıldı.', 'info');
      }
    }

    if (pool.questions.length === 0) {
      notify('Seçili filtrede çözülecek aktif soru bulunamadı.', 'warning');
      return;
    }

    const subjectName = overrideSubjectId
      ? content.subjects.find((s) => s.id === overrideSubjectId)?.name
      : undefined;

    const topicTitle =
      topicId === 'all'
        ? subjectName
          ? `${subjectName} Karma`
          : 'Tüm Dersler Karma'
        : content.topics.find((t) => t.id === topicId)?.title ?? 'Ünite Testi';

    const subtopicTitle =
      subtopicId && subtopicId !== 'all'
        ? subtopicId === UNASSIGNED_SUBTOPIC_ID
          ? 'Ünite Geneli'
          : allSubtopics.find((st) => st.id === subtopicId)?.title
        : undefined;

    const fullScopeTitle = subtopicTitle ? `${topicTitle} › ${subtopicTitle}` : topicTitle;

    setActiveSession({
      mode,
      questions: pool.questions,
      title: mode === 'mock_exam' ? `${fullScopeTitle} — Süreli Deneme` : fullScopeTitle,
      injectedUnratedIds: pool.injectedUnratedIds,
      fallbackNote: pool.fallbackNote,
    });
  };

  if (activeSession) {
    return (
      <QuestionRunner
        questions={activeSession.questions}
        mode={activeSession.mode}
        examId={selectedExamId}
        sessionTitle={activeSession.title}
        injectedUnratedIds={activeSession.injectedUnratedIds}
        fallbackNote={activeSession.fallbackNote}
        onExit={() => setActiveSession(null)}
      />
    );
  }

  if (openSummaryTarget) {
    const topic = content.topics.find((t) => t.id === openSummaryTarget.topicId);
    const subtopic = openSummaryTarget.subtopicId
      ? allSubtopics.find((st) => st.id === openSummaryTarget.subtopicId)
      : undefined;
    const summaryKey = subtopic ? subtopic.id : openSummaryTarget.topicId;
    const summary = content.summaries[summaryKey];
    if (topic) {
      return (
        <TopicSummaryView
          topic={topic}
          subtopic={subtopic}
          summary={summary}
          onBack={() => setOpenSummaryTarget(null)}
          onSelectSubtopic={(tId, sId) => setOpenSummaryTarget({ topicId: tId, subtopicId: sId })}
          onStartTopicTest={(tId, stId) => {
            setOpenSummaryTarget(null);
            startTest(tId, 'unsolved', 'practice', undefined, stId ?? 'all');
          }}
        />
      );
    }
  }

  const filterButtons: { id: StudyPoolFilter; label: string; premiumHint?: boolean }[] = [
    { id: 'unsolved', label: 'Çözülmemişler' },
    { id: 'all', label: 'Tüm Sorular' },
    { id: 'hard', label: 'Zor / Eleyici' },
    { id: 'pure_rated', label: 'Puanlanmış Havuz', premiumHint: !canPureRated },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Üst Başlık ve Sınav Seçici */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Evrensel Sınav Çekirdeği · {subjectGroups.length} Ders · {metrics.totalTopicsCount} Ünite
            {metrics.totalSubtopicsCount > 0 ? ` · ${metrics.totalSubtopicsCount} Konu` : ''}
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
            Çalışma Masası ve Konu Ağacı
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="ap-exam-select"
            className="text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            Sınav:
          </label>
          <select
            id="ap-exam-select"
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium"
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
        </div>
      </header>

      {/* Hızlı Filtreli Test ve Süreli Deneme Başlatıcı */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Hızlı Test ve Deneme Başlatıcı
          </h2>
          <div className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
            Aktif Havuz: {metrics.totalActiveQuestions} soru · Tamamlanan:{' '}
            {metrics.totalUniqueSolvedActive}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className={subtopicsForSelectedTopic.length > 0 ? 'md:col-span-3 space-y-1' : 'md:col-span-4 space-y-1'}>
            <label
              className="block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Ünite Kapsamı
            </label>
            <select
              value={selectedTopicId}
              onChange={(e) => {
                setSelectedTopicId(e.target.value);
                setSelectedSubtopicId('all');
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="all">Tüm Ders ve Üniteler</option>
              {[...content.topics]
                .sort((a, b) => a.order - b.order)
                .map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    Ünite {topic.order}. {topic.title}
                  </option>
                ))}
            </select>
          </div>

          {subtopicsForSelectedTopic.length > 0 && (
            <div className="md:col-span-3 space-y-1">
              <label
                className="block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Alt Konu (Mikro Adım)
              </label>
              <select
                value={selectedSubtopicId}
                onChange={(e) => setSelectedSubtopicId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="all">Tüm Ünite Konuları</option>
                {subtopicsForSelectedTopic.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.code ? `${st.code} · ` : `${st.order}. `}
                    {st.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={subtopicsForSelectedTopic.length > 0 ? 'md:col-span-6 space-y-1' : 'md:col-span-8 space-y-1'}>
            <span
              className="block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Soru Havuzu Filtresi
            </span>
            <div className="flex flex-wrap gap-1.5">
              {filterButtons.map((btn) => {
                const active = selectedFilter === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setSelectedFilter(btn.id)}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {btn.premiumHint && <Lock className="w-3.5 h-3.5" />}
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {selectedFilter === 'pure_rated' && !canPureRated && (
          <div
            className="p-3 rounded-lg flex items-start gap-2.5 text-xs"
            style={{
              backgroundColor: 'var(--status-warn-bg)',
              border: '1px solid var(--status-warn-border)',
              color: 'var(--status-warn-text)',
            }}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Kalibrasyon Politikası:</strong> Ücretsiz pakette yeni soruların zorluğunu
              ölçebilmek için her {policy.injectionBlockSize} soruda 1 puanlanmamış soru blok içine
              rastgele harmanlanır. Yalnızca puanlanmış havuzu seçmek için üst çubuktan Premium
              paketini deneyebilirsiniz.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => startTest(undefined, undefined, 'practice')}
            className="min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Play className="w-4 h-4" />
            Pratik Testi Başlat
          </button>

          {preferences.featureFlags.enableTimedMockExam && (
            <button
              type="button"
              onClick={() => startTest(undefined, 'all', 'mock_exam')}
              className="min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Clock className="w-4 h-4" />
              Süreli Deneme Sınavı Başlat
            </button>
          )}
        </div>
      </section>

      {/* 3 SEVİYELİ AÇILIR AĞAÇ: DERS → ÜNİTE → KONU (HER KONUNUN AYRI ÖZETİ, İLERLEMESİ VE İSTATİSTİĞİ) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Dersler, Üniteler ve Konu Ağacı
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Ders → Ünite → Konu yapısında her konunun ayrı özeti, ilerleme çubuğu ve başarı
              istatistiğini görüntüleyip doğrudan çalışabilirsiniz.
            </p>
          </div>

          {subjectGroups.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAllSubjects}
              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {allSubjectsExpanded ? 'Tüm Dersleri Kapat' : 'Tüm Dersleri Aç'}
            </button>
          )}
        </div>

        <div className="space-y-3">
          {subjectGroups.map((group) => {
            const isSubjectOpen = Boolean(expandedSubjects[group.subjectId]);
            const remainingInSubject = Math.max(0, group.activeTotal - group.solvedUniqueActive);

            return (
              <div
                key={group.subjectId}
                className="rounded-xl overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: `1px solid ${
                    isSubjectOpen ? 'var(--border-strong)' : 'var(--border-subtle)'
                  }`,
                }}
              >
                {/* SEVİYE 1: DERS BAŞLIĞI */}
                <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => toggleSubject(group.subjectId)}
                    aria-expanded={isSubjectOpen}
                    className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer"
                  >
                    <span
                      className="mt-0.5 p-1 rounded-md shrink-0"
                      style={{
                        backgroundColor: isSubjectOpen ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        color: isSubjectOpen ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {isSubjectOpen ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <FolderOpen
                          className="w-4 h-4 shrink-0"
                          style={{ color: 'var(--accent-primary)' }}
                        />
                        <h3
                          className="text-base font-bold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {group.subjectName}
                        </h3>
                        <span
                          className="text-xs font-mono-num"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          · {group.studiedTopics}/{group.totalTopics} ünite
                          {group.totalSubtopics > 0
                            ? ` · ${group.studiedSubtopics}/${group.totalSubtopics} konu`
                            : ''}
                        </span>
                        {group.weakTopicCount > 0 && (
                          <span
                            className="text-xs font-semibold"
                            style={{ color: 'var(--status-error-text)' }}
                          >
                            · {group.weakTopicCount} zayıf ünite
                          </span>
                        )}
                      </div>

                      {/* Ders Toplam İlerleme Çubuğu ve Özet Rakamlar */}
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <div className="flex-1 min-w-[160px] max-w-xs space-y-1">
                          <div
                            className="flex justify-between text-xs font-mono-num"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span>
                              İlerleme: {group.solvedUniqueActive}/{group.activeTotal} soru
                            </span>
                            <span style={{ color: 'var(--accent-primary)' }}>
                              %{group.completionPercent}
                            </span>
                          </div>
                          <div
                            className="h-2 rounded-full overflow-hidden"
                            style={{ backgroundColor: 'var(--bg-elevated)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${group.completionPercent}%`,
                                backgroundColor: 'var(--accent-primary)',
                              }}
                            />
                          </div>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-3 text-xs font-mono-num"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span>
                            Doğruluk:{' '}
                            <strong
                              style={{
                                color:
                                  group.accuracyPercent === null
                                    ? 'var(--text-muted)'
                                    : group.accuracyPercent < 60
                                      ? 'var(--status-error-text)'
                                      : 'var(--status-success-text)',
                              }}
                            >
                              {group.accuracyPercent !== null ? `%${group.accuracyPercent}` : '—'}
                            </strong>
                          </span>
                          <span>
                            <span style={{ color: 'var(--status-success-text)' }}>
                              {group.correctCount}D
                            </span>
                            {' / '}
                            <span style={{ color: 'var(--status-error-text)' }}>
                              {group.wrongCount}Y
                            </span>
                          </span>
                          {group.reviewCount > 0 && (
                            <span style={{ color: 'var(--status-warn-text)' }}>
                              Hata Defteri: {group.reviewCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 pl-9 md:pl-0">
                    <button
                      type="button"
                      onClick={() =>
                        startTest(
                          'all',
                          remainingInSubject > 0 ? 'unsolved' : 'all',
                          'practice',
                          group.subjectId,
                        )
                      }
                      className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      <Play className="w-3.5 h-3.5" />
                      {remainingInSubject > 0 && group.solvedUniqueActive > 0
                        ? `Dersten Devam (${remainingInSubject})`
                        : 'Dersi Çöz'}
                    </button>
                  </div>
                </div>

                {/* SEVİYE 2: ÜNİTELER AÇILIR LİSTESİ (FAZ FİLTRESİ VE KAZANIM DETAYLARIYLA) */}
                {isSubjectOpen && (() => {
                  const subjectPhases = Array.from(
                    new Map(
                      group.topics
                        .filter((t) => Boolean(t.phase))
                        .map((t) => [t.phase!, t.phaseOrder ?? 99]),
                    ).entries(),
                  )
                    .sort((a, b) => a[1] - b[1])
                    .map(([phase]) => phase);

                  const activePhaseFilter =
                    selectedPhase !== 'all' && subjectPhases.includes(selectedPhase)
                      ? selectedPhase
                      : 'all';

                  const visibleTopics =
                    activePhaseFilter === 'all'
                      ? group.topics
                      : group.topics.filter((t) => t.phase === activePhaseFilter);

                  let lastRenderedPhase: string | undefined;

                  return (
                    <div
                      className="px-4 sm:px-5 pb-4 pt-3 space-y-3"
                      style={{
                        borderTop: '1px solid var(--border-subtle)',
                        backgroundColor: 'var(--bg-primary)',
                      }}
                    >
                      {subjectPhases.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5 pb-1">
                          <button
                            type="button"
                            onClick={() => setSelectedPhase('all')}
                            className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                            style={{
                              backgroundColor:
                                activePhaseFilter === 'all'
                                  ? 'var(--accent-soft)'
                                  : 'var(--bg-card)',
                              border: `1px solid ${
                                activePhaseFilter === 'all'
                                  ? 'var(--accent-primary)'
                                  : 'var(--border-subtle)'
                              }`,
                              color:
                                activePhaseFilter === 'all'
                                  ? 'var(--accent-primary)'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            Tüm Fazlar ({group.totalTopics} Ünite)
                          </button>
                          {subjectPhases.map((phaseName) => {
                            const active = activePhaseFilter === phaseName;
                            const phaseTopics = group.topics.filter((t) => t.phase === phaseName);
                            const phaseStudiedSubs = phaseTopics.reduce(
                              (sum, t) => sum + t.studiedSubtopicsCount,
                              0,
                            );
                            const phaseTotalSubs = phaseTopics.reduce(
                              (sum, t) => sum + t.totalSubtopicsCount,
                              0,
                            );
                            return (
                              <button
                                key={phaseName}
                                type="button"
                                onClick={() => setSelectedPhase(phaseName)}
                                className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                                style={{
                                  backgroundColor: active
                                    ? 'var(--accent-soft)'
                                    : 'var(--bg-card)',
                                  border: `1px solid ${
                                    active ? 'var(--accent-primary)' : 'var(--border-subtle)'
                                  }`,
                                  color: active
                                    ? 'var(--accent-primary)'
                                    : 'var(--text-secondary)',
                                }}
                              >
                                {phaseName} ({phaseStudiedSubs}/{phaseTotalSubs})
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {visibleTopics.length === 0 ? (
                        <p className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
                          Bu kapsamda aktif ünite bulunmuyor.
                        </p>
                      ) : (
                        visibleTopics.map((row) => {
                          const topicDef = content.topics.find((t) => t.id === row.topicId);
                          const hasUnitSummary = Boolean(content.summaries[row.topicId]);
                          const masteryInfo = getTopicMasteryInfo(
                            row.topicId,
                            activeQuestions,
                            progress,
                          );
                          const isTopicOpen = Boolean(expandedTopics[row.topicId]);
                          const remainingInTopic = Math.max(
                            0,
                            row.activeTotal - row.solvedUniqueActive,
                          );
                          const knownSubtopicIds = new Set(
                            row.subtopics
                              .filter((st) => !st.isUnassignedBucket)
                              .map((st) => st.subtopicId),
                          );

                          const showPhaseDivider =
                            activePhaseFilter === 'all' &&
                            Boolean(row.phase) &&
                            row.phase !== lastRenderedPhase;
                          if (row.phase) {
                            lastRenderedPhase = row.phase;
                          }

                          const phaseMeta = showPhaseDivider
                            ? metrics.phaseSummaries.find((p) => p.phase === row.phase)
                            : undefined;

                          return (
                            <React.Fragment key={row.topicId}>
                              {showPhaseDivider && (
                                <div
                                  className="flex flex-wrap items-center justify-between gap-2 pt-2 pb-1 text-xs"
                                  style={{ borderBottom: '1px solid var(--border-subtle)' }}
                                >
                                  <span
                                    className="font-semibold"
                                    style={{ color: 'var(--accent-primary)' }}
                                  >
                                    {row.phase}
                                  </span>
                                  {phaseMeta && (
                                    <span
                                      className="font-mono-num"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {phaseMeta.topicCount} ünite ·{' '}
                                      {phaseMeta.studiedSubtopicCount}/{phaseMeta.subtopicCount}{' '}
                                      konu · ~{Math.round(phaseMeta.totalEstimatedMinutes / 60)}{' '}
                                      saat
                                    </span>
                                  )}
                                </div>
                              )}

                              <div
                                className="rounded-lg overflow-hidden"
                                style={{
                                  backgroundColor: 'var(--bg-card)',
                                  border: `1px solid ${
                                    isTopicOpen ? 'var(--accent-primary)' : 'var(--border-subtle)'
                                  }`,
                                }}
                              >
                                {/* Ünite Açılır Başlığı */}
                                <button
                                  type="button"
                                  onClick={() => toggleTopic(row.topicId)}
                                  aria-expanded={isTopicOpen}
                                  className="w-full p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left cursor-pointer"
                                >
                                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                    <span
                                      className="mt-0.5 shrink-0"
                                      style={{
                                        color: isTopicOpen
                                          ? 'var(--accent-primary)'
                                          : 'var(--text-muted)',
                                      }}
                                    >
                                      {isTopicOpen ? (
                                        <ChevronDown className="w-4 h-4" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4" />
                                      )}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div
                                        className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        <span className="font-mono-num font-semibold">
                                          Ünite {row.order}
                                        </span>
                                        {row.totalSubtopicsCount > 0 && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-mono-num">
                                              {row.studiedSubtopicsCount}/{row.totalSubtopicsCount}{' '}
                                              konu
                                            </span>
                                          </>
                                        )}
                                        {row.estimatedMinutes > 0 && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-mono-num">
                                              ~{row.estimatedMinutes} dk
                                            </span>
                                          </>
                                        )}
                                        {row.sourceRef && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span>{row.sourceRef}</span>
                                          </>
                                        )}
                                        {row.isWeakTopic && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span
                                              className="font-semibold"
                                              style={{ color: 'var(--status-error-text)' }}
                                            >
                                              Zayıf Ünite
                                            </span>
                                          </>
                                        )}
                                        {row.isDueForReview && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span
                                              className="font-semibold"
                                              style={{ color: 'var(--status-warn-text)' }}
                                            >
                                              Tekrar Zamanı
                                            </span>
                                          </>
                                        )}
                                      </div>
                                      <div
                                        className="text-sm font-semibold"
                                        style={{ color: 'var(--text-primary)' }}
                                      >
                                        {row.title}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Ünite İlerleme Özeti */}
                                  <div className="flex flex-wrap items-center gap-4 pl-6 sm:pl-0 shrink-0">
                                    <div className="w-32 space-y-1">
                                      <div
                                        className="flex justify-between text-[11px] font-mono-num"
                                        style={{ color: 'var(--text-secondary)' }}
                                      >
                                        <span>
                                          {row.solvedUniqueActive}/{row.activeTotal}
                                        </span>
                                        <span>%{row.completionPercent}</span>
                                      </div>
                                      <div
                                        className="h-1.5 rounded-full overflow-hidden"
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
                                    </div>

                                    <div className="text-xs font-mono-num min-w-[74px] text-right">
                                      <span style={{ color: 'var(--text-muted)' }}>Başarı </span>
                                      <strong
                                        style={{
                                          color:
                                            row.accuracyPercent === null
                                              ? 'var(--text-muted)'
                                              : row.accuracyPercent < 60
                                                ? 'var(--status-error-text)'
                                                : 'var(--status-success-text)',
                                        }}
                                      >
                                        {row.accuracyPercent !== null
                                          ? `%${row.accuracyPercent}`
                                          : '—'}
                                      </strong>
                                    </div>
                                  </div>
                                </button>

                                {/* Ünite Açılır Paneli: Ünite Kazanımı + Aksiyonlar + SEVİYE 3 KONULAR */}
                                {isTopicOpen && (
                                  <div
                                    className="px-4 pb-4 pt-3 space-y-4"
                                    style={{
                                      borderTop: '1px solid var(--border-subtle)',
                                      backgroundColor: 'var(--bg-elevated)',
                                    }}
                                  >
                                    {topicDef?.subtitle && (
                                      <p
                                        className="text-xs leading-relaxed"
                                        style={{ color: 'var(--text-secondary)' }}
                                      >
                                        {topicDef.subtitle}
                                      </p>
                                    )}

                                    {/* Ünite Toplam İstatistik Şeridi */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                      <div
                                        className="rounded-md p-2.5"
                                        style={{
                                          backgroundColor: 'var(--bg-card)',
                                          border: '1px solid var(--border-subtle)',
                                        }}
                                      >
                                        <div style={{ color: 'var(--text-muted)' }}>
                                          Ünite Doğru / Yanlış
                                        </div>
                                        <div className="font-mono-num font-semibold mt-0.5">
                                          <span style={{ color: 'var(--status-success-text)' }}>
                                            {row.correctCount}D
                                          </span>
                                          {' / '}
                                          <span style={{ color: 'var(--status-error-text)' }}>
                                            {row.wrongCount}Y
                                          </span>
                                        </div>
                                      </div>

                                      <div
                                        className="rounded-md p-2.5"
                                        style={{
                                          backgroundColor: 'var(--bg-card)',
                                          border: '1px solid var(--border-subtle)',
                                        }}
                                      >
                                        <div style={{ color: 'var(--text-muted)' }}>
                                          Hata Defteri
                                        </div>
                                        <div
                                          className="font-mono-num font-semibold mt-0.5"
                                          style={{ color: 'var(--status-warn-text)' }}
                                        >
                                          {row.reviewCount} soru
                                        </div>
                                      </div>

                                      <div
                                        className="rounded-md p-2.5"
                                        style={{
                                          backgroundColor: 'var(--bg-card)',
                                          border: '1px solid var(--border-subtle)',
                                        }}
                                      >
                                        <div style={{ color: 'var(--text-muted)' }}>Ort. Süre</div>
                                        <div
                                          className="font-mono-num font-semibold mt-0.5"
                                          style={{ color: 'var(--text-primary)' }}
                                        >
                                          {row.avgTimeSeconds > 0
                                            ? `${row.avgTimeSeconds} sn`
                                            : '—'}
                                        </div>
                                      </div>

                                      <div
                                        className="rounded-md p-2.5"
                                        style={{
                                          backgroundColor: 'var(--bg-card)',
                                          border: '1px solid var(--border-subtle)',
                                        }}
                                      >
                                        <div style={{ color: 'var(--text-muted)' }}>
                                          Zorluk Akışı
                                        </div>
                                        <div
                                          className="font-semibold mt-0.5 truncate"
                                          style={{ color: 'var(--text-primary)' }}
                                        >
                                          {masteryInfo.stageLabel}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Ünite Geneli Aksiyonları */}
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openSummary(row.topicId)}
                                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                        style={{
                                          backgroundColor: 'var(--bg-card)',
                                          border: '1px solid var(--border-strong)',
                                          color: 'var(--text-primary)',
                                        }}
                                      >
                                        <BookOpen className="w-3.5 h-3.5" />
                                        {hasUnitSummary
                                          ? 'Ünite Kazanım & Özeti'
                                          : 'Ünite Planı & Notlar'}
                                      </button>

                                      <button
                                        type="button"
                                        disabled={row.activeTotal === 0}
                                        onClick={() =>
                                          startTest(
                                            row.topicId,
                                            remainingInTopic > 0 ? 'unsolved' : 'all',
                                            'practice',
                                          )
                                        }
                                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                                        style={{
                                          backgroundColor: 'var(--accent-primary)',
                                          color: 'var(--accent-contrast)',
                                        }}
                                      >
                                        <Sparkles className="w-3.5 h-3.5" />
                                        {row.activeTotal === 0
                                          ? 'Henüz Soru Eklenmedi'
                                          : row.solvedUniqueActive > 0 && remainingInTopic > 0
                                            ? `Üniteden Devam (${remainingInTopic})`
                                            : `Tüm Üniteyi Çöz (${row.activeTotal})`}
                                      </button>

                                      {preferences.featureFlags.enableTimedMockExam &&
                                        row.activeTotal > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => startTest(row.topicId, 'all', 'mock_exam')}
                                            className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                            style={{
                                              backgroundColor: 'var(--bg-card)',
                                              border: '1px solid var(--border-subtle)',
                                              color: 'var(--text-secondary)',
                                            }}
                                          >
                                            <Clock className="w-3.5 h-3.5" />
                                            Ünite Denemesi
                                          </button>
                                        )}
                                    </div>

                                    {/* SEVİYE 3: ÜNİTE İÇİ ALT KONULAR (KAZANIM + ÖN KOŞUL + İLERLEME + İSTATİSTİK) */}
                                    {row.subtopics.length > 0 && (
                                      <div
                                        className="pt-3 space-y-2"
                                        style={{ borderTop: '1px solid var(--border-subtle)' }}
                                      >
                                        <div
                                          className="flex items-center gap-1.5 text-xs font-semibold"
                                          style={{ color: 'var(--text-secondary)' }}
                                        >
                                          <Layers
                                            className="w-3.5 h-3.5"
                                            style={{ color: 'var(--accent-primary)' }}
                                          />
                                          <span>
                                            Ünite Konuları ve Kazanımlar (
                                            {row.studiedSubtopicsCount}/{row.totalSubtopicsCount}{' '}
                                            çalışıldı)
                                          </span>
                                        </div>

                                        <div className="space-y-2">
                                          {row.subtopics.map((st) => {
                                            const remainingInSub = Math.max(
                                              0,
                                              st.activeTotal - st.solvedUniqueActive,
                                            );
                                            const subMastery = getSubtopicMasteryInfo(
                                              row.topicId,
                                              st.subtopicId,
                                              activeQuestions,
                                              progress,
                                              knownSubtopicIds,
                                            );
                                            const prereqList = (st.prerequisites ?? []).filter(
                                              (c) => c.trim() && c.trim().toLowerCase() !== 'yok',
                                            );

                                            return (
                                              <div
                                                key={st.subtopicId}
                                                className="rounded-lg p-3.5 space-y-2.5"
                                                style={{
                                                  backgroundColor: 'var(--bg-card)',
                                                  border: '1px solid var(--border-subtle)',
                                                }}
                                              >
                                                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                                                  <div className="min-w-0 flex-1 space-y-1">
                                                    <div
                                                      className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]"
                                                      style={{ color: 'var(--text-muted)' }}
                                                    >
                                                      <span
                                                        className="font-mono-num font-semibold"
                                                        style={{ color: 'var(--accent-primary)' }}
                                                      >
                                                        {st.isUnassignedBucket
                                                          ? 'Genel'
                                                          : `Konu ${st.code ?? `${row.order}.${st.order}`}`}
                                                      </span>
                                                      {st.difficultyLabel && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span>{st.difficultyLabel}</span>
                                                        </>
                                                      )}
                                                      {!st.isUnassignedBucket && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span className="font-mono-num">
                                                            {st.estimatedMinutes} dk
                                                          </span>
                                                        </>
                                                      )}
                                                      {st.sourceRef && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span>{st.sourceRef}</span>
                                                        </>
                                                      )}
                                                      {!st.isUnassignedBucket && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span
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
                                                          </span>
                                                        </>
                                                      )}
                                                      {st.notes && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span
                                                            className="inline-flex items-center gap-0.5"
                                                            style={{
                                                              color: 'var(--accent-primary)',
                                                            }}
                                                          >
                                                            <FileText className="w-3 h-3" />
                                                            Notlu
                                                          </span>
                                                        </>
                                                      )}
                                                      {st.isWeakTopic && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span
                                                            className="font-semibold"
                                                            style={{
                                                              color: 'var(--status-error-text)',
                                                            }}
                                                          >
                                                            Zayıf Konu
                                                          </span>
                                                        </>
                                                      )}
                                                      {st.isDueForReview && (
                                                        <>
                                                          <span aria-hidden="true">·</span>
                                                          <span
                                                            className="font-semibold"
                                                            style={{
                                                              color: 'var(--status-warn-text)',
                                                            }}
                                                          >
                                                            Tekrar Zamanı
                                                          </span>
                                                        </>
                                                      )}
                                                    </div>

                                                    <div
                                                      className="text-sm font-semibold"
                                                      style={{ color: 'var(--text-primary)' }}
                                                    >
                                                      {st.title}
                                                    </div>

                                                    {(st.learningObjectives || st.subtitle) && (
                                                      <p
                                                        className="text-xs leading-relaxed"
                                                        style={{ color: 'var(--text-secondary)' }}
                                                      >
                                                        {st.learningObjectives ? (
                                                          <>
                                                            <span
                                                              className="font-medium"
                                                              style={{
                                                                color: 'var(--text-primary)',
                                                              }}
                                                            >
                                                              Kazanım:{' '}
                                                            </span>
                                                            {st.learningObjectives}
                                                          </>
                                                        ) : (
                                                          st.subtitle
                                                        )}
                                                      </p>
                                                    )}

                                                    {prereqList.length > 0 && (
                                                      <div
                                                        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] pt-0.5"
                                                        style={{ color: 'var(--text-muted)' }}
                                                      >
                                                        <span>Ön Koşul:</span>
                                                        {prereqList.map((code) => {
                                                          const ref = subtopicLookupByCode.get(
                                                            code.trim(),
                                                          );
                                                          if (ref) {
                                                            return (
                                                              <button
                                                                key={code}
                                                                type="button"
                                                                onClick={() =>
                                                                  openSummary(
                                                                    ref.topicId,
                                                                    ref.subtopicId,
                                                                  )
                                                                }
                                                                title={`${code} ${ref.title}`}
                                                                className="inline-flex items-center gap-1 font-mono-num underline decoration-dotted cursor-pointer"
                                                                style={{
                                                                  color: ref.studied
                                                                    ? 'var(--status-success-text)'
                                                                    : 'var(--text-secondary)',
                                                                }}
                                                              >
                                                                {ref.studied && (
                                                                  <CheckCircle2 className="w-3 h-3" />
                                                                )}
                                                                {code}
                                                              </button>
                                                            );
                                                          }
                                                          return (
                                                            <span
                                                              key={code}
                                                              className="font-mono-num"
                                                            >
                                                              {code}
                                                            </span>
                                                          );
                                                        })}
                                                      </div>
                                                    )}
                                                  </div>

                                                  {/* Konu Aksiyon Butonları */}
                                                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                                    {!st.isUnassignedBucket && (
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          openSummary(row.topicId, st.subtopicId)
                                                        }
                                                        className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                                        style={{
                                                          backgroundColor: 'var(--bg-elevated)',
                                                          border: '1px solid var(--border-strong)',
                                                          color: 'var(--text-primary)',
                                                        }}
                                                      >
                                                        <BookOpen className="w-3.5 h-3.5" />
                                                        {st.hasSummary
                                                          ? 'Kazanım & Özet'
                                                          : 'Kazanım & Not'}
                                                      </button>
                                                    )}

                                                    <button
                                                      type="button"
                                                      disabled={st.activeTotal === 0}
                                                      onClick={() =>
                                                        startTest(
                                                          row.topicId,
                                                          remainingInSub > 0 ? 'unsolved' : 'all',
                                                          'practice',
                                                          undefined,
                                                          st.subtopicId,
                                                        )
                                                      }
                                                      className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                                                      style={{
                                                        backgroundColor: 'var(--accent-soft)',
                                                        border: '1px solid var(--accent-primary)',
                                                        color: 'var(--accent-primary)',
                                                      }}
                                                    >
                                                      <Play className="w-3.5 h-3.5" />
                                                      {st.activeTotal === 0
                                                        ? 'Soru Yok'
                                                        : st.solvedUniqueActive > 0 &&
                                                            remainingInSub > 0
                                                          ? `Kalanları Çöz (${remainingInSub})`
                                                          : `Konuyu Çöz (${st.activeTotal})`}
                                                    </button>
                                                  </div>
                                                </div>

                                                {/* Konu İlerleme Çubuğu ve Ayrıntılı İstatistikler */}
                                                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 pt-1">
                                                  <div className="flex-1 min-w-[160px] max-w-xs space-y-1">
                                                    <div
                                                      className="flex justify-between text-[11px] font-mono-num"
                                                      style={{ color: 'var(--text-secondary)' }}
                                                    >
                                                      <span>
                                                        İlerleme: {st.solvedUniqueActive}/
                                                        {st.activeTotal} soru
                                                      </span>
                                                      <span
                                                        style={{ color: 'var(--accent-primary)' }}
                                                      >
                                                        %{st.completionPercent}
                                                      </span>
                                                    </div>
                                                    <div
                                                      className="h-1.5 rounded-full overflow-hidden"
                                                      style={{
                                                        backgroundColor: 'var(--bg-elevated)',
                                                      }}
                                                    >
                                                      <div
                                                        className="h-full rounded-full transition-all"
                                                        style={{
                                                          width: `${st.completionPercent}%`,
                                                          backgroundColor: 'var(--accent-primary)',
                                                        }}
                                                      />
                                                    </div>
                                                  </div>

                                                  <div
                                                    className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num"
                                                    style={{ color: 'var(--text-secondary)' }}
                                                  >
                                                    <span>
                                                      Başarı:{' '}
                                                      <strong
                                                        style={{
                                                          color:
                                                            st.accuracyPercent === null
                                                              ? 'var(--text-muted)'
                                                              : st.accuracyPercent < 60
                                                                ? 'var(--status-error-text)'
                                                                : 'var(--status-success-text)',
                                                        }}
                                                      >
                                                        {st.accuracyPercent !== null
                                                          ? `%${st.accuracyPercent}`
                                                          : '—'}
                                                      </strong>
                                                    </span>
                                                    <span>
                                                      <span
                                                        style={{
                                                          color: 'var(--status-success-text)',
                                                        }}
                                                      >
                                                        {st.correctCount}D
                                                      </span>
                                                      {' / '}
                                                      <span
                                                        style={{
                                                          color: 'var(--status-error-text)',
                                                        }}
                                                      >
                                                        {st.wrongCount}Y
                                                      </span>
                                                    </span>
                                                    {st.reviewCount > 0 && (
                                                      <span
                                                        style={{ color: 'var(--status-warn-text)' }}
                                                      >
                                                        Tekrar: {st.reviewCount}
                                                      </span>
                                                    )}
                                                    <span>
                                                      Ort. Süre:{' '}
                                                      {st.avgTimeSeconds > 0
                                                        ? `${st.avgTimeSeconds} sn`
                                                        : '—'}
                                                    </span>
                                                    <span
                                                      className="hidden sm:inline"
                                                      style={{ color: 'var(--text-muted)' }}
                                                    >
                                                      · {subMastery.stageLabel}
                                                    </span>
                                                  </div>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </React.Fragment>
                          );
                        })
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
