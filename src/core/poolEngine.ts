import { entitlementAdapter } from '../adapters';
import type {
  CalculatedDifficulty,
  CalibrationStatus,
  CognitiveLevel,
  ContentStore,
  CurriculumDifficultyLabel,
  DailyActivityRecord,
  DifficultyLevel,
  PoolMixingPolicy,
  ProgressStore,
  Question,
  QuestionTelemetryRecord,
  TelemetryStore,
  UserTier,
} from '../types';

export type StudyPoolFilter = 'all' | 'unsolved' | 'hard' | 'pure_rated' | 'mistakes';
export type StatsPeriod = 'daily' | 'weekly' | 'monthly' | 'all';
export type ActivityChartRange = '7d' | '30d' | '6m';
export const UNASSIGNED_SUBTOPIC_ID = '__unassigned__';

export interface AdaptiveDifficultyWeights {
  easy: number;
  medium: number;
  hard: number;
}

export interface TopicMasteryInfo {
  score: number; // 0..1
  stageLabel: string;
  weights: AdaptiveDifficultyWeights;
}

/**
 * Ünite bazlı öğrenme derecesi (0..1):
 * - Kapsam (%45) ve doğruluk (%55) oranını, ilk birkaç soruda ani sıçramayı önleyen
 *   güven katsayısıyla birleştirir; özet okuma küçük bir başlangıç katkısı sağlar.
 */
export function computeTopicMastery(
  topicId: string,
  allActiveQuestions: Question[],
  progress: ProgressStore,
): number {
  const qProgress = progress.questionProgress ?? {};
  const topicQs = allActiveQuestions.filter((q) => q.topicId === topicId);
  const totalActive = topicQs.length;
  const summaryBonus = progress.topicProgress?.[topicId]?.summaryRead ? 0.08 : 0;

  if (totalActive === 0) return summaryBonus;

  let solvedUnique = 0;
  let totalAttempts = 0;
  let totalCorrect = 0;

  for (const q of topicQs) {
    const rec = qProgress[q.id];
    if (!rec || rec.attempts <= 0) continue;
    solvedUnique++;
    totalAttempts += rec.attempts;
    totalCorrect += rec.correctCount;
  }

  if (totalAttempts === 0) return summaryBonus;

  const coverage = Math.min(1, solvedUnique / totalActive);
  const accuracy = Math.min(1, totalCorrect / totalAttempts);
  const confidenceTarget = Math.max(3, Math.min(8, Math.ceil(totalActive * 0.4)));
  const confidence = Math.min(1, solvedUnique / confidenceTarget);

  const raw = (0.45 * coverage + 0.55 * accuracy) * (0.35 + 0.65 * confidence) + summaryBonus;
  return Math.max(0, Math.min(1, raw));
}

/**
 * Ünite öğrenme derecesine göre hedef zorluk ağırlıkları:
 * - Başlangıçta (m ≈ 0): Kolay %68, Orta %24, Zor %8 (orta/zor seyrek ama baştan karışık)
 * - Gelişirken (m ≈ 0.5): Kolay %37, Orta %43, Zor %20
 * - Ustalıkta (m ≈ 1.0): Kolay %8, Orta %36, Zor %56
 */
export function getAdaptiveDifficultyWeights(mastery: number): AdaptiveDifficultyWeights {
  const m = Math.max(0, Math.min(1, mastery));
  const rawEasy = 0.68 * (1 - m) + 0.08 * m;
  const rawMedium = 0.24 + 0.26 * Math.sin(Math.PI * Math.min(1, m * 0.85));
  const rawHard = 0.08 + 0.48 * Math.pow(m, 1.15);
  const sum = rawEasy + rawMedium + rawHard || 1;
  return {
    easy: rawEasy / sum,
    medium: rawMedium / sum,
    hard: rawHard / sum,
  };
}

export function getTopicMasteryInfo(
  topicId: string,
  allActiveQuestions: Question[],
  progress: ProgressStore,
): TopicMasteryInfo {
  const score = computeTopicMastery(topicId, allActiveQuestions, progress);
  const weights = getAdaptiveDifficultyWeights(score);
  let stageLabel = 'Temel Ağırlıklı';
  if (score >= 0.75) stageLabel = 'İleri / Zor Ağırlıklı';
  else if (score >= 0.48) stageLabel = 'Orta-Zor Ağırlıklı';
  else if (score >= 0.22) stageLabel = 'Dengeli (Orta Artıyor)';
  return { score, stageLabel, weights };
}

export function computeSubtopicMastery(
  topicId: string,
  subtopicId: string,
  allActiveQuestions: Question[],
  progress: ProgressStore,
  knownSubtopicIds?: Set<string>,
): number {
  const qProgress = progress.questionProgress ?? {};
  const subtopicQs = allActiveQuestions.filter((q) => {
    if (q.topicId !== topicId) return false;
    if (subtopicId === UNASSIGNED_SUBTOPIC_ID) {
      return !q.subtopicId || (knownSubtopicIds ? !knownSubtopicIds.has(q.subtopicId) : false);
    }
    return q.subtopicId === subtopicId;
  });
  const totalActive = subtopicQs.length;
  const summaryBonus =
    subtopicId !== UNASSIGNED_SUBTOPIC_ID && progress.topicProgress?.[subtopicId]?.summaryRead
      ? 0.08
      : 0;

  if (totalActive === 0) return summaryBonus;

  let solvedUnique = 0;
  let totalAttempts = 0;
  let totalCorrect = 0;

  for (const q of subtopicQs) {
    const rec = qProgress[q.id];
    if (!rec || rec.attempts <= 0) continue;
    solvedUnique++;
    totalAttempts += rec.attempts;
    totalCorrect += rec.correctCount;
  }

  if (totalAttempts === 0) return summaryBonus;

  const coverage = Math.min(1, solvedUnique / totalActive);
  const accuracy = Math.min(1, totalCorrect / totalAttempts);
  const confidenceTarget = Math.max(2, Math.min(6, Math.ceil(totalActive * 0.4)));
  const confidence = Math.min(1, solvedUnique / confidenceTarget);

  const raw = (0.45 * coverage + 0.55 * accuracy) * (0.35 + 0.65 * confidence) + summaryBonus;
  return Math.max(0, Math.min(1, raw));
}

export function getSubtopicMasteryInfo(
  topicId: string,
  subtopicId: string,
  allActiveQuestions: Question[],
  progress: ProgressStore,
  knownSubtopicIds?: Set<string>,
): TopicMasteryInfo {
  const score = computeSubtopicMastery(
    topicId,
    subtopicId,
    allActiveQuestions,
    progress,
    knownSubtopicIds,
  );
  const weights = getAdaptiveDifficultyWeights(score);
  let stageLabel = 'Temel Ağırlıklı';
  if (score >= 0.75) stageLabel = 'İleri / Zor Ağırlıklı';
  else if (score >= 0.48) stageLabel = 'Orta-Zor Ağırlıklı';
  else if (score >= 0.22) stageLabel = 'Dengeli (Orta Artıyor)';
  return { score, stageLabel, weights };
}

/**
 * Ağırlıklı yerine koymasız örnekleme (Efraimidis–Spirakis):
 * Her ünite kendi öğrenme derecesine göre kolay/orta/zor oranını korur;
 * aynı zorluktaki sorular doğal olarak karışır ve hiçbir zaman ham ID sırasına takılmaz.
 */
function adaptiveShuffleTier(
  tierQuestions: Question[],
  topicMasteryMap: Map<string, number>,
  qTelemetry: Record<string, QuestionTelemetryRecord>,
  policy: PoolMixingPolicy,
  seedRandom: () => number,
): Question[] {
  if (tierQuestions.length <= 1) return [...tierQuestions];

  const totalN = tierQuestions.length;
  const topicCounts = new Map<string, number>();
  const topicDiffCounts = new Map<string, number>();

  for (const q of tierQuestions) {
    topicCounts.set(q.topicId, (topicCounts.get(q.topicId) ?? 0) + 1);
    const diff = getEffectiveDifficulty(q, qTelemetry[q.id], policy);
    const key = `${q.topicId}::${diff}`;
    topicDiffCounts.set(key, (topicDiffCounts.get(key) ?? 0) + 1);
  }

  const scored = tierQuestions.map((q) => {
    const mastery = topicMasteryMap.get(q.topicId) ?? 0;
    const weights = getAdaptiveDifficultyWeights(mastery);
    const diff = getEffectiveDifficulty(q, qTelemetry[q.id], policy);
    const diffWeight = weights[diff];
    const nTopic = topicCounts.get(q.topicId) ?? 1;
    const nTopicDiff = topicDiffCounts.get(`${q.topicId}::${diff}`) ?? 1;
    const itemWeight = Math.max(1e-6, (nTopic / totalN) * (diffWeight / nTopicDiff));
    const u = Math.max(1e-6, Math.min(0.999999, seedRandom()));
    const key = Math.pow(u, 1 / itemWeight);
    return { q, key };
  });

  scored.sort((a, b) => b.key - a.key);
  return scored.map((item) => item.q);
}

export function getCalibrationStatus(
  telemetry: QuestionTelemetryRecord | undefined,
  policy: PoolMixingPolicy,
): CalibrationStatus {
  const attempts = telemetry?.totalAttempts ?? 0;
  return attempts < policy.calibrationThreshold ? 'unrated' : 'rated';
}

export function calculateDynamicDifficulty(
  telemetry: QuestionTelemetryRecord | undefined,
  policy: PoolMixingPolicy,
): CalculatedDifficulty {
  if (!telemetry || telemetry.totalAttempts < policy.calibrationThreshold) {
    return 'unrated';
  }
  const errorRate =
    telemetry.totalAttempts > 0 ? telemetry.wrongCount / telemetry.totalAttempts : 0;
  if (errorRate >= policy.difficultyErrorThreshold) return 'hard';
  if (errorRate >= 0.35) return 'medium';
  return 'easy';
}

export function getEffectiveDifficulty(
  question: Question,
  telemetry: QuestionTelemetryRecord | undefined,
  policy: PoolMixingPolicy,
): DifficultyLevel {
  const calc = calculateDynamicDifficulty(telemetry, policy);
  return calc === 'unrated' ? question.initialDifficulty : calc;
}

export interface MixedPoolResult {
  questions: Question[];
  injectedUnratedIds: string[];
  fallbackNote?: string;
  pureRatedBlockedForFree?: boolean;
}

/**
 * PoolMixingPolicy Harmanlama ve Boş Havuz Koruması (Graceful Fallback):
 * - retired ve flagged sorular aktif havuzdan kesinlikle dışlanır.
 * - Ücretsiz kullanıcıda her N soruda 1 puanlanmamış soru blok içi rastgele pozisyona enjekte edilir.
 * - rated boşsa unrated'dan üretir; unrated tükenirse rated ile doldurur; asla kilitlenmez.
 */
export function buildStudyPool(params: {
  questions: Question[];
  progress: ProgressStore;
  telemetry: TelemetryStore;
  policy: PoolMixingPolicy;
  tier: UserTier;
  filter: StudyPoolFilter;
  topicId?: string;
  subtopicId?: string;
  knownSubtopicIdsForTopic?: Set<string>;
  examId?: string;
  seedRandom?: () => number;
}): MixedPoolResult {
  const {
    questions,
    progress,
    telemetry,
    policy,
    tier,
    filter,
    topicId,
    subtopicId,
    knownSubtopicIdsForTopic,
    examId,
    seedRandom = Math.random,
  } = params;

  const qProgress = progress.questionProgress ?? {};
  const qTelemetry = telemetry.questionTelemetry ?? {};

  // 1. Sadece aktif sorular (retired ve flagged KESİNLİKLE dışlanır)
  const allActiveQuestions = questions.filter((q) => q.status === 'active');

  // Ünite bazlı öğrenme derecelerini filtrelemeden önce tüm aktif havuz üzerinden hesapla
  const topicMasteryMap = new Map<string, number>();
  const seenTopics = new Set(allActiveQuestions.map((q) => q.topicId));
  seenTopics.forEach((tid) => {
    topicMasteryMap.set(tid, computeTopicMastery(tid, allActiveQuestions, progress));
  });

  let active = allActiveQuestions;

  if (examId && examId !== 'all') {
    active = active.filter((q) => q.examTags.includes(examId));
  }
  if (topicId && topicId !== 'all') {
    active = active.filter((q) => q.topicId === topicId);
  }
  if (subtopicId && subtopicId !== 'all') {
    if (subtopicId === UNASSIGNED_SUBTOPIC_ID) {
      active = active.filter(
        (q) =>
          !q.subtopicId ||
          (knownSubtopicIdsForTopic ? !knownSubtopicIdsForTopic.has(q.subtopicId) : false),
      );
    } else {
      active = active.filter((q) => q.subtopicId === subtopicId);
    }
    if (topicId && topicId !== 'all') {
      topicMasteryMap.set(
        topicId,
        computeSubtopicMastery(
          topicId,
          subtopicId,
          allActiveQuestions,
          progress,
          knownSubtopicIdsForTopic,
        ),
      );
    }
  }

  let pureRatedBlockedForFree = false;

  if (filter === 'unsolved') {
    active = active.filter((q) => !qProgress[q.id] || qProgress[q.id].attempts === 0);
  } else if (filter === 'hard') {
    active = active.filter((q) => {
      const eff = getEffectiveDifficulty(q, qTelemetry[q.id], policy);
      return eff === 'hard';
    });
  } else if (filter === 'mistakes') {
    active = active.filter((q) => {
      const rec = qProgress[q.id];
      return Boolean(rec && (rec.status === 'wrong' || rec.markedForReview));
    });
    const orderedMistakes = adaptiveShuffleTier(
      active,
      topicMasteryMap,
      qTelemetry,
      policy,
      seedRandom,
    );
    return { questions: orderedMistakes, injectedUnratedIds: [] };
  }

  // Öncelik katmanları (çözülmemişler → yanlış/işaretliler → önceden doğru çözülenler)
  // Her katman içinde ünite öğrenme derecesine göre uyarlanabilir zorluk karışımı uygulanır.
  const tierUnsolved: Question[] = [];
  const tierWrongOrMarked: Question[] = [];
  const tierSolvedCorrect: Question[] = [];

  for (const q of active) {
    const rec = qProgress[q.id];
    if (!rec || rec.attempts === 0) {
      tierUnsolved.push(q);
    } else if (rec.status === 'wrong' || rec.markedForReview) {
      tierWrongOrMarked.push(q);
    } else {
      tierSolvedCorrect.push(q);
    }
  }

  const orderedUnsolved = adaptiveShuffleTier(
    tierUnsolved,
    topicMasteryMap,
    qTelemetry,
    policy,
    seedRandom,
  );
  const orderedWrongOrMarked = adaptiveShuffleTier(
    tierWrongOrMarked,
    topicMasteryMap,
    qTelemetry,
    policy,
    seedRandom,
  );
  // Önceden doğru çözülenlerde de eski çözülenler ve uyarlanabilir zorluk dengelenir
  const orderedSolvedCorrect = adaptiveShuffleTier(
    tierSolvedCorrect,
    topicMasteryMap,
    qTelemetry,
    policy,
    seedRandom,
  );

  active = [...orderedUnsolved, ...orderedWrongOrMarked, ...orderedSolvedCorrect];

  const canPureRated = entitlementAdapter.canUsePureRatedFilter(tier, policy);
  const ratedPool = active.filter(
    (q) => getCalibrationStatus(qTelemetry[q.id], policy) === 'rated',
  );
  const unratedPool = active.filter(
    (q) => getCalibrationStatus(qTelemetry[q.id], policy) === 'unrated',
  );

  // Saf Puanlanmış Havuz isteği
  if (filter === 'pure_rated') {
    if (canPureRated) {
      if (ratedPool.length > 0) {
        return { questions: ratedPool, injectedUnratedIds: [] };
      }
      // Graceful fallback: rated havuzu boşsa unrated havuzundan kesintisiz devam et
      return {
        questions: unratedPool,
        injectedUnratedIds: unratedPool.map((q) => q.id),
        fallbackNote:
          'Puanlanmış havuzda bu filtreye uygun soru kalmadığı için kalibrasyon havuzundan kesintisiz test oluşturuldu.',
      };
    } else {
      pureRatedBlockedForFree = true;
    }
  }

  // Boş havuz koruması: rated tamamen boşsa unrated döndür
  if (ratedPool.length === 0) {
    return {
      questions: unratedPool,
      injectedUnratedIds: unratedPool.map((q) => q.id),
      pureRatedBlockedForFree,
      fallbackNote:
        unratedPool.length > 0
          ? 'Puanlanmış havuz boş olduğu için kalibrasyon soruları ile kesintisiz test oluşturuldu.'
          : undefined,
    };
  }

  // Unrated havuzu yoksa ana rated havuzunu kesintisiz döndür
  if (unratedPool.length === 0) {
    return {
      questions: ratedPool,
      injectedUnratedIds: [],
      pureRatedBlockedForFree,
    };
  }

  // Premium kullanıcı tüm sorular filtresindeyse doğrudan harmanlanmamış veya sırayla tüm aktif havuz
  // Ücretsiz (veya genel karışık havuz) için PoolMixingPolicy blok içi rastgele 1/N enjeksiyonu
  const blockSize = Math.max(2, policy.injectionBlockSize || 5);
  const result: Question[] = [];
  const injectedUnratedIds: string[] = [];

  const ratedQueue = [...ratedPool];
  const unratedQueue = [...unratedPool];

  while (ratedQueue.length > 0 || unratedQueue.length > 0) {
    const block: Question[] = [];
    const ratedCountTarget = Math.min(blockSize - 1, ratedQueue.length);

    for (let i = 0; i < ratedCountTarget; i++) {
      const nextRated = ratedQueue.shift();
      if (nextRated) block.push(nextRated);
    }

    if (unratedQueue.length > 0) {
      const nextUnrated = unratedQueue.shift()!;
      injectedUnratedIds.push(nextUnrated.id);
      // random_within_block: tahmin edilemeyen rastgele konum
      const insertIdx = Math.floor(seedRandom() * (block.length + 1));
      block.splice(insertIdx, 0, nextUnrated);
    } else if (ratedQueue.length > 0 && block.length < blockSize) {
      // Unrated tükendiyse enjeksiyon slotunu ana havuzdan doldur (Graceful Fallback)
      const filler = ratedQueue.shift();
      if (filler) block.push(filler);
    }

    result.push(...block);
  }

  return {
    questions: result,
    injectedUnratedIds,
    pureRatedBlockedForFree,
  };
}

/* ---------------- KİŞİSEL DURUM TAKİP HESAPLAMA MOTORU ---------------- */

export interface SubtopicMatrixRow {
  subtopicId: string;
  topicId: string;
  subjectId: string;
  order: number;
  code?: string;
  phase?: string;
  title: string;
  subtitle: string;
  learningObjectives?: string;
  prerequisites?: string[];
  difficultyLabel?: CurriculumDifficultyLabel;
  sourceRef?: string;
  estimatedMinutes: number;
  summaryRead: boolean;
  summaryReadCount: number;
  hasSummary: boolean;
  notes?: string;
  lastStudiedAt?: string;
  activeTotal: number;
  solvedUniqueActive: number;
  completionPercent: number;
  correctCount: number;
  wrongCount: number;
  reviewCount: number;
  accuracyPercent: number | null;
  avgTimeSeconds: number;
  isWeakTopic: boolean;
  isDueForReview: boolean;
  isUnassignedBucket?: boolean;
}

export interface TopicMatrixRow {
  topicId: string;
  subjectId: string;
  subjectName: string;
  order: number;
  phase?: string;
  phaseOrder?: number;
  estimatedMinutes: number;
  sourceRef?: string;
  title: string;
  summaryRead: boolean;
  summaryReadCount: number;
  lastStudiedAt?: string;
  activeTotal: number;
  solvedUniqueActive: number;
  completionPercent: number;
  correctCount: number;
  wrongCount: number;
  reviewCount: number;
  accuracyPercent: number | null;
  avgTimeSeconds: number;
  isWeakTopic: boolean;
  isDueForReview: boolean;
  subtopics: SubtopicMatrixRow[];
  studiedSubtopicsCount: number;
  totalSubtopicsCount: number;
}

export interface PhaseProgressSummary {
  phase: string;
  phaseOrder: number;
  topicCount: number;
  studiedTopicCount: number;
  subtopicCount: number;
  studiedSubtopicCount: number;
  totalEstimatedMinutes: number;
  completedEstimatedMinutes: number;
  activeTotal: number;
  solvedUniqueActive: number;
  completionPercent: number;
  curriculumCompletionPercent: number;
  accuracyPercent: number | null;
}

export interface BreakdownStat {
  key: string;
  label: string;
  attempts: number;
  correct: number;
  accuracyPercent: number | null;
}

export interface ProgressCockpitMetrics {
  totalUniqueSolvedActive: number;
  totalActiveQuestions: number;
  overallAccuracyPercent: number;
  avgSolveTimeSeconds: number;
  studiedTopicsCount: number;
  totalTopicsCount: number;
  studiedSubtopicsCount: number;
  totalSubtopicsCount: number;
  mistakeBookCount: number;
  phaseSummaries: PhaseProgressSummary[];
  topicRows: TopicMatrixRow[];
  difficultyBreakdown: BreakdownStat[];
  cognitiveBreakdown: BreakdownStat[];
}

const COGNITIVE_LABELS: Record<CognitiveLevel, string> = {
  knowledge: 'Bilgi',
  comprehension: 'Kavrama',
  application: 'Uygulama',
  analysis: 'Analiz',
};

const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  easy: 'Kolay',
  medium: 'Orta',
  hard: 'Zor / Eleyici',
};

/**
 * Kişisel Durum Takip Hesaplayıcısı:
 * - retired ve flagged sorular aktif paydaya ASLA dahil edilmez (%100+ veya NaN engellenir).
 * - Eski/eksik topicProgress veya dailyActivity alanlarında güvenli fallback (?? {}) kullanır.
 */
export function computeProgressMetrics(
  content: ContentStore,
  progress: ProgressStore,
  telemetry: TelemetryStore,
  policy: PoolMixingPolicy,
  examFilter: string = 'all',
  subjectFilter: string = 'all',
): ProgressCockpitMetrics {
  const qProgress = progress.questionProgress ?? {};
  const tProgress = progress.topicProgress ?? {};
  const qTelemetry = telemetry.questionTelemetry ?? {};

  const subjectsById = new Map(content.subjects.map((s) => [s.id, s]));

  const filteredTopics = content.topics.filter((topic) => {
    const subj = subjectsById.get(topic.subjectId);
    if (!subj) return false;
    if (subjectFilter !== 'all' && topic.subjectId !== subjectFilter) return false;
    if (examFilter !== 'all' && !subj.examTags.includes(examFilter)) return false;
    return true;
  });

  // Aktif sorular havuzu (retired ve flagged hariç!)
  const activeQuestions = content.questions.filter((q) => {
    if (q.status !== 'active') return false;
    if (subjectFilter !== 'all' && q.subjectId !== subjectFilter) return false;
    if (examFilter !== 'all' && !q.examTags.includes(examFilter)) return false;
    return true;
  });

  let totalUniqueSolvedActive = 0;
  let totalCorrectAttempts = 0;
  let totalAttempts = 0;
  let totalTimeSeconds = 0;
  let mistakeBookCount = 0;

  const diffAccum: Record<DifficultyLevel, { attempts: number; correct: number }> = {
    easy: { attempts: 0, correct: 0 },
    medium: { attempts: 0, correct: 0 },
    hard: { attempts: 0, correct: 0 },
  };

  const cogAccum: Record<CognitiveLevel, { attempts: number; correct: number }> = {
    knowledge: { attempts: 0, correct: 0 },
    comprehension: { attempts: 0, correct: 0 },
    application: { attempts: 0, correct: 0 },
    analysis: { attempts: 0, correct: 0 },
  };

  for (const q of activeQuestions) {
    const rec = qProgress[q.id];
    if (!rec || rec.attempts <= 0) continue;

    totalUniqueSolvedActive++;
    totalCorrectAttempts += rec.correctCount;
    totalAttempts += rec.attempts;
    totalTimeSeconds += rec.totalTimeSeconds ?? 0;

    if (rec.status === 'wrong' || rec.markedForReview) {
      mistakeBookCount++;
    }

    const effDiff = getEffectiveDifficulty(q, qTelemetry[q.id], policy);
    diffAccum[effDiff].attempts += rec.attempts;
    diffAccum[effDiff].correct += rec.correctCount;

    const cog = q.cognitiveLevel ?? 'comprehension';
    cogAccum[cog].attempts += rec.attempts;
    cogAccum[cog].correct += rec.correctCount;
  }

  const nowMs = Date.now();
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

  const allSubtopics = Array.isArray(content.subtopics) ? content.subtopics : [];

  const buildSubtopicRow = (
    subtopicId: string,
    topicId: string,
    subjectId: string,
    order: number,
    title: string,
    subtitle: string,
    estimatedMinutes: number,
    qs: Question[],
    isUnassignedBucket = false,
    meta?: {
      code?: string;
      phase?: string;
      learningObjectives?: string;
      prerequisites?: string[];
      difficultyLabel?: CurriculumDifficultyLabel;
      sourceRef?: string;
    },
  ): SubtopicMatrixRow => {
    const activeTotal = qs.length;
    let solvedUniqueActive = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let attempts = 0;
    let reviewCount = 0;
    let timeSum = 0;
    let latestSolvedIso: string | undefined;

    for (const q of qs) {
      const rec = qProgress[q.id];
      if (!rec || rec.attempts <= 0) continue;
      solvedUniqueActive++;
      correctCount += rec.correctCount;
      wrongCount += rec.wrongCount;
      attempts += rec.attempts;
      timeSum += rec.totalTimeSeconds ?? 0;
      if (rec.status === 'wrong' || rec.markedForReview) reviewCount++;
      if (!latestSolvedIso || rec.lastSolvedAt > latestSolvedIso) {
        latestSolvedIso = rec.lastSolvedAt;
      }
    }

    const stp = isUnassignedBucket ? undefined : tProgress[subtopicId];
    const summaryRead = Boolean(stp?.summaryRead);
    const summaryReadCount = stp?.summaryReadCount ?? 0;
    const hasSummary = !isUnassignedBucket && Boolean(content.summaries?.[subtopicId]);
    const notes = stp?.notes;
    const lastStudiedAt =
      stp?.lastStudiedAt && latestSolvedIso
        ? stp.lastStudiedAt > latestSolvedIso
          ? stp.lastStudiedAt
          : latestSolvedIso
        : stp?.lastStudiedAt ?? latestSolvedIso;

    const completionPercent =
      activeTotal > 0 ? Math.min(100, Math.round((solvedUniqueActive / activeTotal) * 100)) : 0;
    const accuracyPercent = attempts > 0 ? Math.round((correctCount / attempts) * 100) : null;
    const avgTimeSeconds = attempts > 0 ? Math.round(timeSum / attempts) : 0;
    const isWeakTopic = accuracyPercent !== null && accuracyPercent < 60;
    const isDueForReview = Boolean(
      lastStudiedAt && nowMs - new Date(lastStudiedAt).getTime() > FOURTEEN_DAYS_MS,
    );

    return {
      subtopicId,
      topicId,
      subjectId,
      order,
      code: meta?.code,
      phase: meta?.phase,
      title,
      subtitle,
      learningObjectives: meta?.learningObjectives,
      prerequisites: meta?.prerequisites,
      difficultyLabel: meta?.difficultyLabel,
      sourceRef: meta?.sourceRef,
      estimatedMinutes,
      summaryRead,
      summaryReadCount,
      hasSummary,
      notes,
      lastStudiedAt,
      activeTotal,
      solvedUniqueActive,
      completionPercent,
      correctCount,
      wrongCount,
      reviewCount,
      accuracyPercent,
      avgTimeSeconds,
      isWeakTopic,
      isDueForReview,
      isUnassignedBucket,
    };
  };

  const topicRows: TopicMatrixRow[] = filteredTopics
    .sort((a, b) => a.order - b.order)
    .map((topic) => {
      const topicActiveQs = activeQuestions.filter((q) => q.topicId === topic.id);
      const activeTotal = topicActiveQs.length;

      let solvedUniqueActive = 0;
      let topicCorrect = 0;
      let topicWrong = 0;
      let topicAttempts = 0;
      let topicReview = 0;
      let topicTime = 0;
      let latestSolvedIso: string | undefined;

      for (const q of topicActiveQs) {
        const rec = qProgress[q.id];
        if (!rec || rec.attempts <= 0) continue;
        solvedUniqueActive++;
        topicCorrect += rec.correctCount;
        topicWrong += rec.wrongCount;
        topicAttempts += rec.attempts;
        topicTime += rec.totalTimeSeconds ?? 0;
        if (rec.status === 'wrong' || rec.markedForReview) topicReview++;
        if (!latestSolvedIso || rec.lastSolvedAt > latestSolvedIso) {
          latestSolvedIso = rec.lastSolvedAt;
        }
      }

      const topicSubtopics = allSubtopics
        .filter((st) => st.topicId === topic.id)
        .sort((a, b) => a.order - b.order);
      const knownSubtopicIds = new Set(topicSubtopics.map((st) => st.id));

      const subtopicRows: SubtopicMatrixRow[] = topicSubtopics.map((st) =>
        buildSubtopicRow(
          st.id,
          topic.id,
          topic.subjectId,
          st.order,
          st.title,
          st.subtitle,
          st.estimatedMinutes,
          topicActiveQs.filter((q) => q.subtopicId === st.id),
          false,
          {
            code: st.code,
            phase: st.phase ?? topic.phase,
            learningObjectives: st.learningObjectives,
            prerequisites: st.prerequisites,
            difficultyLabel: st.difficultyLabel,
            sourceRef: st.sourceRef ?? topic.sourceRef,
          },
        ),
      );

      // Eğer ünite içinde alt konular tanımlıysa ve henüz alt konu atanmamış sorular da varsa,
      // hiçbir sorunun kaybolmaması için "Ünite Geneli (Atanmamış)" satırı ekle.
      if (topicSubtopics.length > 0) {
        const unassignedQs = topicActiveQs.filter(
          (q) => !q.subtopicId || !knownSubtopicIds.has(q.subtopicId),
        );
        if (unassignedQs.length > 0) {
          subtopicRows.push(
            buildSubtopicRow(
              UNASSIGNED_SUBTOPIC_ID,
              topic.id,
              topic.subjectId,
              topicSubtopics.length + 1,
              'Ünite Geneli (Alt Konu Atanmamış)',
              'Henüz belirli bir alt konuya eşlenmemiş ünite soruları',
              10,
              unassignedQs,
              true,
            ),
          );
        }
      }

      const studiedSubtopicsCount = subtopicRows.filter(
        (sr) => !sr.isUnassignedBucket && (sr.solvedUniqueActive > 0 || sr.summaryRead),
      ).length;
      const totalSubtopicsCount = topicSubtopics.length;

      const tp = tProgress[topic.id];
      const summaryRead =
        Boolean(tp?.summaryRead) ||
        (totalSubtopicsCount > 0 &&
          subtopicRows
            .filter((sr) => !sr.isUnassignedBucket)
            .every((sr) => sr.summaryRead));
      const summaryReadCount = tp?.summaryReadCount ?? 0;

      // En güncel çalışma zamanını ünite + alt konular arasında hesapla
      let lastStudiedAt =
        tp?.lastStudiedAt && latestSolvedIso
          ? tp.lastStudiedAt > latestSolvedIso
            ? tp.lastStudiedAt
            : latestSolvedIso
          : tp?.lastStudiedAt ?? latestSolvedIso;
      for (const sr of subtopicRows) {
        if (sr.lastStudiedAt && (!lastStudiedAt || sr.lastStudiedAt > lastStudiedAt)) {
          lastStudiedAt = sr.lastStudiedAt;
        }
      }

      // Aktif payda 0 ise güvenli 0%, asla >100 veya NaN olmaz
      const completionPercent =
        activeTotal > 0
          ? Math.min(100, Math.round((solvedUniqueActive / activeTotal) * 100))
          : 0;

      const accuracyPercent =
        topicAttempts > 0 ? Math.round((topicCorrect / topicAttempts) * 100) : null;

      const avgTimeSeconds =
        topicAttempts > 0 ? Math.round(topicTime / topicAttempts) : 0;

      const isWeakTopic = accuracyPercent !== null && accuracyPercent < 60;
      const isDueForReview = Boolean(
        lastStudiedAt && nowMs - new Date(lastStudiedAt).getTime() > FOURTEEN_DAYS_MS,
      );

      return {
        topicId: topic.id,
        subjectId: topic.subjectId,
        subjectName: subjectsById.get(topic.subjectId)?.name ?? topic.subjectId,
        order: topic.order,
        phase: topic.phase,
        phaseOrder: topic.phaseOrder,
        estimatedMinutes: topic.estimatedMinutes,
        sourceRef: topic.sourceRef,
        title: topic.title,
        summaryRead,
        summaryReadCount,
        lastStudiedAt,
        activeTotal,
        solvedUniqueActive,
        completionPercent,
        correctCount: topicCorrect,
        wrongCount: topicWrong,
        reviewCount: topicReview,
        accuracyPercent,
        avgTimeSeconds,
        isWeakTopic,
        isDueForReview,
        subtopics: subtopicRows,
        studiedSubtopicsCount,
        totalSubtopicsCount,
      };
    });

  const studiedTopicsCount = topicRows.filter(
    (r) => r.solvedUniqueActive > 0 || r.summaryRead || r.studiedSubtopicsCount > 0,
  ).length;
  const studiedSubtopicsCount = topicRows.reduce((sum, r) => sum + r.studiedSubtopicsCount, 0);
  const totalSubtopicsCount = topicRows.reduce((sum, r) => sum + r.totalSubtopicsCount, 0);

  // Öğrenme Fazı bazlı özetler
  const phaseBuckets = new Map<
    string,
    {
      phase: string;
      phaseOrder: number;
      topicCount: number;
      studiedTopicCount: number;
      subtopicCount: number;
      studiedSubtopicCount: number;
      totalEstimatedMinutes: number;
      completedEstimatedMinutes: number;
      activeTotal: number;
      solvedUniqueActive: number;
      correctCount: number;
      wrongCount: number;
    }
  >();

  for (const row of topicRows) {
    if (!row.phase) continue;
    const existing = phaseBuckets.get(row.phase) ?? {
      phase: row.phase,
      phaseOrder: row.phaseOrder ?? 99,
      topicCount: 0,
      studiedTopicCount: 0,
      subtopicCount: 0,
      studiedSubtopicCount: 0,
      totalEstimatedMinutes: 0,
      completedEstimatedMinutes: 0,
      activeTotal: 0,
      solvedUniqueActive: 0,
      correctCount: 0,
      wrongCount: 0,
    };
    existing.phaseOrder = Math.min(existing.phaseOrder, row.phaseOrder ?? 99);
    existing.topicCount += 1;
    if (row.solvedUniqueActive > 0 || row.summaryRead || row.studiedSubtopicsCount > 0) {
      existing.studiedTopicCount += 1;
    }
    const realSubs = row.subtopics.filter((s) => !s.isUnassignedBucket);
    existing.subtopicCount += realSubs.length;
    existing.studiedSubtopicCount += row.studiedSubtopicsCount;
    if (realSubs.length > 0) {
      for (const st of realSubs) {
        existing.totalEstimatedMinutes += st.estimatedMinutes;
        if (st.summaryRead || st.solvedUniqueActive > 0) {
          existing.completedEstimatedMinutes += st.estimatedMinutes;
        }
      }
    } else {
      existing.totalEstimatedMinutes += row.estimatedMinutes;
      if (row.summaryRead || row.solvedUniqueActive > 0) {
        existing.completedEstimatedMinutes += row.estimatedMinutes;
      }
    }
    existing.activeTotal += row.activeTotal;
    existing.solvedUniqueActive += row.solvedUniqueActive;
    existing.correctCount += row.correctCount;
    existing.wrongCount += row.wrongCount;
    phaseBuckets.set(row.phase, existing);
  }

  const phaseSummaries: PhaseProgressSummary[] = Array.from(phaseBuckets.values())
    .sort((a, b) => a.phaseOrder - b.phaseOrder || a.phase.localeCompare(b.phase, 'tr'))
    .map((b) => {
      const attempts = b.correctCount + b.wrongCount;
      return {
        phase: b.phase,
        phaseOrder: b.phaseOrder,
        topicCount: b.topicCount,
        studiedTopicCount: b.studiedTopicCount,
        subtopicCount: b.subtopicCount,
        studiedSubtopicCount: b.studiedSubtopicCount,
        totalEstimatedMinutes: b.totalEstimatedMinutes,
        completedEstimatedMinutes: b.completedEstimatedMinutes,
        activeTotal: b.activeTotal,
        solvedUniqueActive: b.solvedUniqueActive,
        completionPercent:
          b.activeTotal > 0 ? Math.min(100, Math.round((b.solvedUniqueActive / b.activeTotal) * 100)) : 0,
        curriculumCompletionPercent:
          b.subtopicCount > 0
            ? Math.min(100, Math.round((b.studiedSubtopicCount / b.subtopicCount) * 100))
            : 0,
        accuracyPercent: attempts > 0 ? Math.round((b.correctCount / attempts) * 100) : null,
      };
    });

  const overallAccuracyPercent =
    totalAttempts > 0 ? Math.round((totalCorrectAttempts / totalAttempts) * 100) : 0;

  const avgSolveTimeSeconds =
    totalAttempts > 0 ? Math.round(totalTimeSeconds / totalAttempts) : 0;

  const difficultyBreakdown: BreakdownStat[] = (['easy', 'medium', 'hard'] as DifficultyLevel[]).map(
    (k) => ({
      key: k,
      label: DIFFICULTY_LABELS[k],
      attempts: diffAccum[k].attempts,
      correct: diffAccum[k].correct,
      accuracyPercent:
        diffAccum[k].attempts > 0
          ? Math.round((diffAccum[k].correct / diffAccum[k].attempts) * 100)
          : null,
    }),
  );

  const cognitiveBreakdown: BreakdownStat[] = (
    ['knowledge', 'comprehension', 'application', 'analysis'] as CognitiveLevel[]
  ).map((k) => ({
    key: k,
    label: COGNITIVE_LABELS[k],
    attempts: cogAccum[k].attempts,
    correct: cogAccum[k].correct,
    accuracyPercent:
      cogAccum[k].attempts > 0
        ? Math.round((cogAccum[k].correct / cogAccum[k].attempts) * 100)
        : null,
  }));

  return {
    totalUniqueSolvedActive,
    totalActiveQuestions: activeQuestions.length,
    overallAccuracyPercent,
    avgSolveTimeSeconds,
    studiedTopicsCount,
    totalTopicsCount: topicRows.length,
    studiedSubtopicsCount,
    totalSubtopicsCount,
    mistakeBookCount,
    phaseSummaries,
    topicRows,
    difficultyBreakdown,
    cognitiveBreakdown,
  };
}

/* ---------------- DÖNEMSEL (GÜNLÜK / HAFTALIK / AYLIK) İSTATİSTİK MOTORU ---------------- */

export interface PeriodActivityStats {
  period: StatsPeriod;
  label: string;
  solvedCount: number;
  correctCount: number;
  wrongCount: number;
  timeSpentSeconds: number;
  accuracyPercent: number | null;
  kpssNet: number;
  activeDays: number;
  totalDaysInPeriod: number;
  avgSolvedPerDay: number;
  avgSecondsPerQuestion: number;
}

export interface ActivityChartBucket {
  key: string;
  label: string;
  fullLabel: string;
  solved: number;
  correct: number;
  wrong: number;
  accuracy: number;
  timeSpentSeconds: number;
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getDateKeyDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return toUtcDateKey(d);
}

export function computePeriodStats(
  dailyActivity: Record<string, DailyActivityRecord> | undefined,
  period: StatsPeriod,
): PeriodActivityStats {
  const da = dailyActivity ?? {};
  const labelMap: Record<StatsPeriod, string> = {
    daily: 'Bugün',
    weekly: 'Son 7 Gün',
    monthly: 'Son 30 Gün',
    all: 'Tüm Zamanlar',
  };

  let solvedCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let timeSpentSeconds = 0;
  let activeDays = 0;
  let totalDaysInPeriod = 1;

  if (period === 'all') {
    const entries = Object.entries(da);
    for (const [, rec] of entries) {
      if (!rec) continue;
      const c = Math.max(0, rec.correctCount ?? 0);
      const w = Math.max(0, rec.wrongCount ?? 0);
      const s = Math.max(c + w, rec.solvedCount ?? 0);
      solvedCount += s;
      correctCount += c;
      wrongCount += w;
      timeSpentSeconds += Math.max(0, rec.timeSpentSeconds ?? 0);
      if (s > 0) activeDays++;
    }
    totalDaysInPeriod = Math.max(1, activeDays);
  } else {
    const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
    totalDaysInPeriod = days;
    for (let i = 0; i < days; i++) {
      const key = getDateKeyDaysAgo(i);
      const rec = da[key];
      if (!rec) continue;
      const c = Math.max(0, rec.correctCount ?? 0);
      const w = Math.max(0, rec.wrongCount ?? 0);
      const s = Math.max(c + w, rec.solvedCount ?? 0);
      solvedCount += s;
      correctCount += c;
      wrongCount += w;
      timeSpentSeconds += Math.max(0, rec.timeSpentSeconds ?? 0);
      if (s > 0) activeDays++;
    }
  }

  const accuracyPercent =
    solvedCount > 0 ? Math.round((correctCount / solvedCount) * 100) : null;
  const kpssNet = Number((correctCount - wrongCount / 4).toFixed(2));
  const avgSolvedPerDay =
    totalDaysInPeriod > 0 ? Number((solvedCount / totalDaysInPeriod).toFixed(1)) : 0;
  const avgSecondsPerQuestion =
    solvedCount > 0 ? Math.round(timeSpentSeconds / solvedCount) : 0;

  return {
    period,
    label: labelMap[period],
    solvedCount,
    correctCount,
    wrongCount,
    timeSpentSeconds,
    accuracyPercent,
    kpssNet,
    activeDays,
    totalDaysInPeriod,
    avgSolvedPerDay,
    avgSecondsPerQuestion,
  };
}

export function buildActivityBuckets(
  dailyActivity: Record<string, DailyActivityRecord> | undefined,
  range: ActivityChartRange,
): ActivityChartBucket[] {
  const da = dailyActivity ?? {};
  const buckets: ActivityChartBucket[] = [];

  if (range === '6m') {
    const now = new Date();
    const monthTotals = new Map<
      string,
      { solved: number; correct: number; wrong: number; timeSpentSeconds: number }
    >();

    for (const [dateKey, rec] of Object.entries(da)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !rec) continue;
      const monthKey = dateKey.slice(0, 7);
      const curr = monthTotals.get(monthKey) ?? {
        solved: 0,
        correct: 0,
        wrong: 0,
        timeSpentSeconds: 0,
      };
      const c = Math.max(0, rec.correctCount ?? 0);
      const w = Math.max(0, rec.wrongCount ?? 0);
      const s = Math.max(c + w, rec.solvedCount ?? 0);
      curr.solved += s;
      curr.correct += c;
      curr.wrong += w;
      curr.timeSpentSeconds += Math.max(0, rec.timeSpentSeconds ?? 0);
      monthTotals.set(monthKey, curr);
    }

    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const agg = monthTotals.get(monthKey) ?? {
        solved: 0,
        correct: 0,
        wrong: 0,
        timeSpentSeconds: 0,
      };
      buckets.push({
        key: monthKey,
        label: d.toLocaleDateString('tr-TR', { month: 'short', timeZone: 'UTC' }),
        fullLabel: d.toLocaleDateString('tr-TR', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }),
        solved: agg.solved,
        correct: agg.correct,
        wrong: agg.wrong,
        accuracy: agg.solved > 0 ? Math.round((agg.correct / agg.solved) * 100) : 0,
        timeSpentSeconds: agg.timeSpentSeconds,
      });
    }
    return buckets;
  }

  const days = range === '7d' ? 7 : 30;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = toUtcDateKey(d);
    const rec = da[key];
    const correct = Math.max(0, rec?.correctCount ?? 0);
    const wrong = Math.max(0, rec?.wrongCount ?? 0);
    const solved = Math.max(correct + wrong, rec?.solvedCount ?? 0);
    const timeSpentSeconds = Math.max(0, rec?.timeSpentSeconds ?? 0);
    buckets.push({
      key,
      label:
        days === 7
          ? d.toLocaleDateString('tr-TR', { weekday: 'short', day: '2-digit', timeZone: 'UTC' })
          : d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }),
      fullLabel: d.toLocaleDateString('tr-TR', {
        day: '2-digit',
        month: 'long',
        weekday: 'short',
        timeZone: 'UTC',
      }),
      solved,
      correct,
      wrong,
      accuracy: solved > 0 ? Math.round((correct / solved) * 100) : 0,
      timeSpentSeconds,
    });
  }

  return buckets;
}
