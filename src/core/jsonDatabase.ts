import type {
  CognitiveLevel,
  ContentStore,
  DifficultyLevel,
  ExamDefinition,
  FeatureFlags,
  OptionKey,
  PoolMixingPolicy,
  Question,
  QuestionStatus,
  SubjectDefinition,
  SubtopicDefinition,
  TopicDefinition,
  TopicSummary,
} from '../types';
import { generateNextQuestionId, normalizeTurkishText } from './duplicateGuard';
import {
  ensureOtherTaxonomyForSubjects,
  getOtherSubtopicId,
  getOtherTopicId,
  isOtherTopicId,
} from './taxonomyImporter';
import { auditSvgMarkup } from './xlsxImporter';

export type JsonDatabaseImportMode = 'merge' | 'replace';

export interface ParsedJsonDatabasePackage {
  format: 'full_package' | 'content_store' | 'questions_only';
  exams?: ExamDefinition[];
  subjects?: SubjectDefinition[];
  topics?: TopicDefinition[];
  subtopics?: SubtopicDefinition[];
  summaries?: Record<string, TopicSummary>;
  questions: Question[];
  poolPolicy?: Partial<PoolMixingPolicy>;
  featureFlags?: Partial<FeatureFlags>;
  warnings: string[];
  newQuestionsCount: number;
  updatedQuestionsCount: number;
}

const VALID_OPTIONS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

function normalizeDifficulty(val: unknown): DifficultyLevel {
  if (val === 'easy' || val === 'medium' || val === 'hard') return val;
  return 'medium';
}

function normalizeCognitive(val: unknown): CognitiveLevel {
  if (
    val === 'knowledge' ||
    val === 'comprehension' ||
    val === 'application' ||
    val === 'analysis'
  ) {
    return val;
  }
  return 'comprehension';
}

function normalizeStatus(val: unknown): QuestionStatus {
  if (val === 'active' || val === 'flagged' || val === 'retired') return val;
  return 'active';
}

function normalizeCorrectOption(val: unknown): OptionKey {
  const upper = String(val ?? 'A').trim().toUpperCase().charAt(0);
  if (VALID_OPTIONS.includes(upper as OptionKey)) return upper as OptionKey;
  return 'A';
}

function normalizeQuestionItem(
  raw: Record<string, unknown>,
  existingQuestions: Question[],
  reservedIds: Set<string>,
  defaultSubjectId: string,
  defaultTopicId: string,
  warnings: string[],
  index: number,
): Question | null {
  const stem = String(raw.stem ?? '').trim();
  if (stem.length < 5) {
    warnings.push(`Soru #${index + 1}: Soru kökü boş veya çok kısa olduğu için atlandı.`);
    return null;
  }

  const rawOpts = (raw.options as Record<string, unknown> | undefined) ?? {};
  const options: Record<OptionKey, string> = {
    A: String(rawOpts.A ?? raw.optionA ?? '').trim(),
    B: String(rawOpts.B ?? raw.optionB ?? '').trim(),
    C: String(rawOpts.C ?? raw.optionC ?? '').trim(),
    D: String(rawOpts.D ?? raw.optionD ?? '').trim(),
    E: String(rawOpts.E ?? raw.optionE ?? '').trim(),
  };

  if (VALID_OPTIONS.some((k) => options[k].length === 0)) {
    warnings.push(`Soru #${index + 1}: A–E şıklarından biri boş olduğu için atlandı.`);
    return null;
  }

  const subjectId = String(raw.subjectId ?? defaultSubjectId).trim() || defaultSubjectId;
  const topicId = String(raw.topicId ?? defaultTopicId).trim() || defaultTopicId;

  let id = String(raw.id ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]+-[0-9]{4,}$/.test(id)) {
    id = generateNextQuestionId(subjectId, existingQuestions, reservedIds);
    warnings.push(`Soru #${index + 1}: Geçerli ID bulunamadı, otomatik ID (${id}) atandı.`);
  }
  reservedIds.add(id);

  let svgChart: string | undefined;
  if (typeof raw.svgChart === 'string' && raw.svgChart.trim().length > 0) {
    const audit = auditSvgMarkup(raw.svgChart);
    if (!audit.valid) {
      warnings.push(`Soru ${id}: Güvensiz SVG içeriği temizlendi (${audit.errors[0]}).`);
    } else {
      svgChart = audit.sanitizedThemeSvg ?? raw.svgChart.trim();
    }
  }

  const rawDist = (raw.distractorAnalysis as Record<string, unknown> | undefined) ?? {};
  const distractorAnalysis: Partial<Record<OptionKey, string>> = {};
  for (const k of VALID_OPTIONS) {
    if (typeof rawDist[k] === 'string' && rawDist[k].trim()) {
      distractorAnalysis[k] = rawDist[k].trim();
    }
  }

  const examTags = Array.isArray(raw.examTags)
    ? raw.examTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : typeof raw.examTags === 'string'
      ? raw.examTags
          .split(/[,;]/)
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      : ['kpss-a'];

  const now = new Date().toISOString();
  const subtopicId =
    typeof raw.subtopicId === 'string' && raw.subtopicId.trim().length > 0
      ? raw.subtopicId.trim()
      : undefined;
  return {
    id,
    subjectId,
    topicId,
    subtopicId,
    examTags: examTags.length > 0 ? examTags : ['kpss-a'],
    questionType: 'multiple_choice',
    status: normalizeStatus(raw.status),
    stem,
    svgChart,
    options,
    correctOption: normalizeCorrectOption(raw.correctOption),
    hint: String(raw.hint ?? ''),
    solution: String(raw.solution ?? ''),
    distractorAnalysis,
    initialDifficulty: normalizeDifficulty(raw.initialDifficulty),
    cognitiveLevel: normalizeCognitive(raw.cognitiveLevel),
    batchId: typeof raw.batchId === 'string' ? raw.batchId : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: now,
  };
}

/**
 * Parses and validates an exported AkademikPusula JSON database file
 * (supports full package `{ content, poolPolicy, featureFlags }`, direct `ContentStore`,
 * or `{ questions: [...] }` / `[...]`).
 */
export function parseJsonDatabaseText(
  rawText: string,
  currentContent: ContentStore,
): ParsedJsonDatabasePackage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSON dosyası okunamadı. Sözdizimini kontrol edin.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Geçersiz JSON veritabanı yapısı.');
  }

  const warnings: string[] = [];
  const obj = parsed as Record<string, unknown>;
  const existingIds = new Set(currentContent.questions.map((q) => q.id));
  const reservedIds = new Set<string>();

  const defaultSubjectId = currentContent.subjects[0]?.id ?? 'mikro';
  const defaultTopicId = currentContent.topics[0]?.id ?? 'mikro-u1';

  let format: ParsedJsonDatabasePackage['format'] = 'questions_only';
  let contentObj: Record<string, unknown> | null = null;
  let rawQuestions: unknown[] = [];

  if (obj.content && typeof obj.content === 'object') {
    format = 'full_package';
    contentObj = obj.content as Record<string, unknown>;
    rawQuestions = Array.isArray(contentObj.questions) ? contentObj.questions : [];
  } else if (Array.isArray(obj.questions) && (Array.isArray(obj.topics) || Array.isArray(obj.exams))) {
    format = 'content_store';
    contentObj = obj;
    rawQuestions = obj.questions;
  } else if (Array.isArray(parsed)) {
    format = 'questions_only';
    rawQuestions = parsed;
  } else if (Array.isArray(obj.questions)) {
    format = 'questions_only';
    rawQuestions = obj.questions;
  } else {
    throw new Error(
      'JSON içinde geçerli bir "content" veya "questions" verisi bulunamadı. Lütfen uygulamadan indirilen JSON paketini veya soru listesini seçin.',
    );
  }

  const questions: Question[] = [];
  for (let i = 0; i < rawQuestions.length; i++) {
    const item = rawQuestions[i];
    if (!item || typeof item !== 'object') continue;
    const normalized = normalizeQuestionItem(
      item as Record<string, unknown>,
      currentContent.questions,
      reservedIds,
      defaultSubjectId,
      defaultTopicId,
      warnings,
      i,
    );
    if (normalized) questions.push(normalized);
  }

  if (questions.length === 0 && !contentObj) {
    throw new Error('JSON dosyasında içe aktarılabilecek geçerli soru bulunamadı.');
  }

  const newQuestionsCount = questions.filter((q) => !existingIds.has(q.id)).length;
  const updatedQuestionsCount = questions.filter((q) => existingIds.has(q.id)).length;

  return {
    format,
    exams: Array.isArray(contentObj?.exams) ? (contentObj.exams as ExamDefinition[]) : undefined,
    subjects: Array.isArray(contentObj?.subjects)
      ? (contentObj.subjects as SubjectDefinition[])
      : undefined,
    topics: Array.isArray(contentObj?.topics) ? (contentObj.topics as TopicDefinition[]) : undefined,
    subtopics: Array.isArray(contentObj?.subtopics)
      ? (contentObj.subtopics as SubtopicDefinition[])
      : undefined,
    summaries:
      contentObj?.summaries && typeof contentObj.summaries === 'object'
        ? (contentObj.summaries as Record<string, TopicSummary>)
        : undefined,
    questions,
    poolPolicy:
      obj.poolPolicy && typeof obj.poolPolicy === 'object'
        ? (obj.poolPolicy as Partial<PoolMixingPolicy>)
        : undefined,
    featureFlags:
      obj.featureFlags && typeof obj.featureFlags === 'object'
        ? (obj.featureFlags as Partial<FeatureFlags>)
        : undefined,
    warnings,
    newQuestionsCount,
    updatedQuestionsCount,
  };
}

function mergeById<T extends { id: string }>(current: T[], incoming?: T[]): T[] {
  if (!incoming || incoming.length === 0) return current;
  const map = new Map<string, T>();
  for (const item of current) map.set(item.id, item);
  for (const item of incoming) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function resolveQuestionAgainstTaxonomy(
  q: Question,
  topics: TopicDefinition[],
  subtopics: SubtopicDefinition[],
  validSubjectIds: Set<string>,
  defaultSubjectId: string,
): { question: Question; routedToOther: boolean } {
  const topicsById = new Map(topics.map((t) => [t.id.toLowerCase(), t]));
  const topicsByTitle = new Map(topics.map((t) => [normalizeTurkishText(t.title), t]));
  const topicsByOrder = new Map(
    topics.filter((t) => !isOtherTopicId(t.id)).map((t) => [String(t.order), t]),
  );
  const subtopicsById = new Map(subtopics.map((st) => [st.id.toLowerCase(), st]));
  const subtopicsByCode = new Map(
    subtopics
      .filter((st) => Boolean(st.code))
      .map((st) => [st.code!.trim().toLowerCase(), st]),
  );

  const rawSubject = (q.subjectId || defaultSubjectId).trim().toLowerCase();
  const safeSubjectId = validSubjectIds.has(rawSubject) ? rawSubject : defaultSubjectId;

  const rawTopic = (q.topicId || '').trim();
  const rawSubtopic = (q.subtopicId || '').trim();

  let matchedTopic: TopicDefinition | undefined;
  if (rawTopic !== '') {
    matchedTopic =
      topicsById.get(rawTopic.toLowerCase()) ??
      topicsByTitle.get(normalizeTurkishText(rawTopic));
    if (!matchedTopic) {
      const unitNumMatch = normalizeTurkishText(rawTopic).match(/^(?:unite\s*)?(\d{1,3})$/);
      if (unitNumMatch) matchedTopic = topicsByOrder.get(unitNumMatch[1]);
    }
  }

  let matchedSubtopic: SubtopicDefinition | undefined;
  if (rawSubtopic !== '') {
    matchedSubtopic = subtopicsById.get(rawSubtopic.toLowerCase());
    if (!matchedSubtopic) {
      const codeMatch = normalizeTurkishText(rawSubtopic).match(/^(?:konu\s*)?(\d{1,2}\.\d{1,2})$/);
      if (codeMatch) {
        matchedSubtopic = subtopicsByCode.get(codeMatch[1]);
      }
    }
    if (!matchedSubtopic) {
      const normSub = normalizeTurkishText(rawSubtopic);
      const candidates = subtopics.filter(
        (st) =>
          normalizeTurkishText(st.title) === normSub &&
          (!matchedTopic || st.topicId === matchedTopic.id),
      );
      if (candidates.length === 1) {
        matchedSubtopic = candidates[0];
      }
    }
  }

  // If topicId was empty but subtopicId matched canonically, derive topic from subtopic
  if (!matchedTopic && rawTopic === '' && matchedSubtopic) {
    matchedTopic = topicsById.get(matchedSubtopic.topicId.toLowerCase());
  }

  // Check strict consistency: topic must exist, and if subtopicId was supplied it must exist & belong to topic
  const topicValid = Boolean(matchedTopic);
  const subtopicValid =
    rawSubtopic === '' ||
    Boolean(matchedSubtopic && matchedTopic && matchedSubtopic.topicId === matchedTopic.id);

  if (topicValid && subtopicValid && matchedTopic) {
    return {
      question: {
        ...q,
        subjectId: matchedSubtopic?.subjectId || matchedTopic.subjectId || safeSubjectId,
        topicId: matchedTopic.id,
        subtopicId: matchedSubtopic ? matchedSubtopic.id : undefined,
      },
      routedToOther: isOtherTopicId(matchedTopic.id),
    };
  }

  const targetSubject = matchedTopic?.subjectId || safeSubjectId;
  return {
    question: {
      ...q,
      subjectId: targetSubject,
      topicId: getOtherTopicId(targetSubject),
      subtopicId: getOtherSubtopicId(targetSubject),
    },
    routedToOther: true,
  };
}

/**
 * Counts how many questions in a parsed JSON package do not match the current canonical curriculum
 * and would be routed to the "Diğer" bucket when preserveTaxonomy is active.
 */
export function countJsonTaxonomyMismatches(
  questions: Question[],
  current: ContentStore,
): number {
  const validSubjectIds = new Set(current.subjects.map((s) => s.id));
  const defaultSubjectId = current.subjects[0]?.id ?? 'mikro';
  let count = 0;
  for (const q of questions) {
    const res = resolveQuestionAgainstTaxonomy(
      q,
      current.topics,
      current.subtopics ?? [],
      validSubjectIds,
      defaultSubjectId,
    );
    if (res.routedToOther && !isOtherTopicId(q.topicId)) {
      count++;
    }
  }
  return count;
}

/**
 * Applies a parsed JSON database package to ContentStore in either
 * merge (Upsert) or full replace mode while preserving schemaVersion.
 * When `preserveTaxonomy` is true (default), the existing unit/subtopic hierarchy
 * remains authoritative and any mismatched questions are routed to "Diğer".
 */
export function applyJsonDatabaseToContent(
  current: ContentStore,
  pkg: ParsedJsonDatabasePackage,
  mode: JsonDatabaseImportMode,
  options?: { preserveTaxonomy?: boolean },
): ContentStore {
  const preserveTaxonomy = options?.preserveTaxonomy ?? true;
  const now = new Date().toISOString();
  const batchId = `json-${now.slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`;

  let targetTopics: TopicDefinition[];
  let targetSubtopics: SubtopicDefinition[];

  if (preserveTaxonomy) {
    targetTopics = [...current.topics];
    targetSubtopics = [...(current.subtopics ?? [])];
  } else if (mode === 'replace') {
    targetTopics = pkg.topics && pkg.topics.length > 0 ? pkg.topics : current.topics;
    targetSubtopics = pkg.subtopics ? pkg.subtopics : current.subtopics ?? [];
  } else {
    targetTopics = mergeById(current.topics, pkg.topics);
    targetSubtopics = mergeById(current.subtopics ?? [], pkg.subtopics);
  }

  const nextExams =
    mode === 'replace'
      ? pkg.exams && pkg.exams.length > 0
        ? pkg.exams
        : current.exams
      : mergeById(current.exams, pkg.exams);
  const nextSubjects =
    mode === 'replace'
      ? pkg.subjects && pkg.subjects.length > 0
        ? pkg.subjects
        : current.subjects
      : mergeById(current.subjects, pkg.subjects);

  const validSubjectIds = new Set(nextSubjects.map((s) => s.id));
  const defaultSubjectId = nextSubjects[0]?.id ?? 'mikro';
  const subjectsNeedingOther = new Set<string>();

  const alignQuestion = (q: Question): Question => {
    if (!preserveTaxonomy) return q;
    const aligned = resolveQuestionAgainstTaxonomy(
      q,
      targetTopics,
      targetSubtopics,
      validSubjectIds,
      defaultSubjectId,
    );
    if (isOtherTopicId(aligned.question.topicId)) {
      subjectsNeedingOther.add(aligned.question.subjectId);
    }
    return aligned.question;
  };

  let nextQuestions: Question[];
  if (mode === 'replace') {
    nextQuestions = pkg.questions.map((q) => ({
      ...alignQuestion(q),
      batchId,
      updatedAt: now,
    }));
  } else {
    const existingMap = new Map(current.questions.map((q) => [q.id, q]));
    nextQuestions = [...current.questions];
    const indexMap = new Map(nextQuestions.map((q, idx) => [q.id, idx]));

    for (const rawQ of pkg.questions) {
      const q = alignQuestion(rawQ);
      const existing = existingMap.get(q.id);
      if (existing) {
        const idx = indexMap.get(q.id)!;
        nextQuestions[idx] = {
          ...existing,
          ...q,
          createdAt: existing.createdAt,
          batchId,
          updatedAt: now,
        };
      } else {
        nextQuestions.push({ ...q, batchId, updatedAt: now });
      }
    }
  }

  if (subjectsNeedingOther.size > 0) {
    const ensured = ensureOtherTaxonomyForSubjects(
      targetTopics,
      targetSubtopics,
      subjectsNeedingOther,
    );
    targetTopics = ensured.topics;
    targetSubtopics = ensured.subtopics;
  }

  return {
    ...current,
    exams: nextExams,
    subjects: nextSubjects,
    topics: targetTopics,
    subtopics: targetSubtopics,
    summaries:
      mode === 'replace'
        ? pkg.summaries
          ? { ...pkg.summaries }
          : current.summaries
        : pkg.summaries
          ? { ...current.summaries, ...pkg.summaries }
          : current.summaries,
    questions: nextQuestions,
    lastBatchId: batchId,
    updatedAt: now,
  };
}
