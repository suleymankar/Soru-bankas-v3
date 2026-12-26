import { normalizeTurkishText } from './duplicateGuard';
import {
  createDemoProgressStore,
  createSeedCommunityStore,
  createSeedContentStore,
  createSeedPreferencesStore,
  createSeedTelemetryStore,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_POOL_POLICY,
} from '../data/seedData';
import type {
  ContentStore,
  PreferencesAndGamificationStore,
  ProgressStore,
  QuestionProgressRecord,
  SyncQueueItem,
  TelemetryStore,
  TopicDefinition,
  TopicProgressRecord,
  UserAndCommunityStore,
} from '../types';

export function isLegacyDuplicateUnit1Title(title: string): boolean {
  const norm = normalizeTurkishText(title);
  return norm.includes('temel iktisadi kavramlar') && norm.includes('uretim olanaklari');
}

/**
 * Mükerrer ve içerisinde hiç soru bulunmayan eski "Ünite 1: Temel İktisadi Kavramlar ve Üretim Olanakları"
 * başlığını güvenli biçimde temizler (sorusu olan hiçbir üniteye dokunulmaz).
 */
export function pruneEmptyDuplicateLegacyTopics(store: ContentStore): {
  content: ContentStore;
  removedTopicIds: string[];
} {
  if (!Array.isArray(store.topics) || store.topics.length <= 1) {
    return { content: store, removedTopicIds: [] };
  }

  const usedTopicIds = new Set(store.questions.map((q) => q.topicId));
  const usedSubtopicIds = new Set(
    store.questions.map((q) => q.subtopicId).filter((id): id is string => Boolean(id)),
  );

  const removedTopicIds: string[] = [];
  const nextTopics: TopicDefinition[] = [];

  for (const topic of store.topics) {
    const isTargetLegacyTitle = isLegacyDuplicateUnit1Title(topic.title);
    const hasQuestions = usedTopicIds.has(topic.id);
    const hasAnotherUnit1 = store.topics.some(
      (other) =>
        other.id !== topic.id &&
        other.subjectId === topic.subjectId &&
        (other.order === 1 || other.order === topic.order || other.id === 'mikro-u1'),
    );

    if (isTargetLegacyTitle && !hasQuestions && hasAnotherUnit1) {
      removedTopicIds.push(topic.id);
    } else {
      nextTopics.push(topic);
    }
  }

  if (removedTopicIds.length === 0) {
    return { content: store, removedTopicIds: [] };
  }

  const removedTopicSet = new Set(removedTopicIds);
  const removedSubtopicIds = new Set<string>();
  const nextSubtopics = (store.subtopics ?? []).filter((st) => {
    if (removedTopicSet.has(st.topicId) && !usedSubtopicIds.has(st.id)) {
      removedSubtopicIds.add(st.id);
      return false;
    }
    return true;
  });

  const nextSummaries = { ...store.summaries };
  for (const id of removedTopicSet) {
    delete nextSummaries[id];
  }
  for (const id of removedSubtopicIds) {
    delete nextSummaries[id];
  }

  return {
    content: {
      ...store,
      topics: nextTopics,
      subtopics: nextSubtopics,
      summaries: nextSummaries,
    },
    removedTopicIds,
  };
}

export function migrateContentStore(raw: Partial<ContentStore> | null): ContentStore {
  const seed = createSeedContentStore();
  if (!raw || !Array.isArray(raw.questions) || raw.questions.length === 0) {
    return seed;
  }
  const topics = Array.isArray(raw.topics) && raw.topics.length > 0 ? raw.topics : seed.topics;
  const topicIds = new Set(topics.map((t) => t.id));
  const fallbackSubtopics = seed.subtopics.filter((st) => topicIds.has(st.topicId));
  const subtopics = Array.isArray(raw.subtopics) ? raw.subtopics : fallbackSubtopics;

  const mergedSummaries = { ...(raw.summaries ?? seed.summaries) };
  if (!Array.isArray(raw.subtopics)) {
    for (const st of fallbackSubtopics) {
      if (!mergedSummaries[st.id] && seed.summaries[st.id]) {
        mergedSummaries[st.id] = seed.summaries[st.id];
      }
    }
  }

  const migrated: ContentStore = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exams: Array.isArray(raw.exams) && raw.exams.length > 0 ? raw.exams : seed.exams,
    subjects: Array.isArray(raw.subjects) && raw.subjects.length > 0 ? raw.subjects : seed.subjects,
    topics,
    subtopics,
    summaries: mergedSummaries,
    questions: raw.questions.map((q) => ({
      ...q,
      subtopicId:
        typeof q.subtopicId === 'string' && q.subtopicId.trim().length > 0
          ? q.subtopicId.trim()
          : undefined,
      questionType: q.questionType ?? 'multiple_choice',
      status: q.status ?? 'active',
      examTags: Array.isArray(q.examTags) && q.examTags.length > 0 ? q.examTags : ['kpss-a'],
      cognitiveLevel: q.cognitiveLevel ?? 'comprehension',
      initialDifficulty: q.initialDifficulty ?? 'medium',
      distractorAnalysis: q.distractorAnalysis ?? {},
      createdAt: q.createdAt ?? new Date().toISOString(),
      updatedAt: q.updatedAt ?? new Date().toISOString(),
    })),
    lastBatchId: raw.lastBatchId,
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };

  return pruneEmptyDuplicateLegacyTopics(migrated).content;
}

export function migrateProgressStore(raw: Partial<ProgressStore> | null): ProgressStore {
  if (!raw) {
    return createDemoProgressStore();
  }
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    questionProgress: raw.questionProgress ?? {},
    topicProgress: raw.topicProgress ?? {},
    dailyActivity: raw.dailyActivity ?? {},
    syncQueue: Array.isArray(raw.syncQueue) ? raw.syncQueue : [],
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export function migrateTelemetryStore(raw: Partial<TelemetryStore> | null): TelemetryStore {
  const seed = createSeedTelemetryStore();
  if (!raw) return seed;
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    questionTelemetry: raw.questionTelemetry ?? seed.questionTelemetry,
    feedbacks: Array.isArray(raw.feedbacks) ? raw.feedbacks : seed.feedbacks,
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export function migratePreferencesStore(
  raw: Partial<PreferencesAndGamificationStore> | null,
): PreferencesAndGamificationStore {
  const seed = createSeedPreferencesStore();
  if (!raw) return seed;
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    experienceMode: raw.experienceMode ?? seed.experienceMode,
    selectedPalette: raw.selectedPalette ?? seed.selectedPalette,
    studyPrefs: { ...seed.studyPrefs, ...(raw.studyPrefs ?? {}) },
    poolPolicy: {
      ...DEFAULT_POOL_POLICY,
      ...(raw.poolPolicy ?? {}),
      tiers: {
        free: { ...DEFAULT_POOL_POLICY.tiers.free, ...(raw.poolPolicy?.tiers?.free ?? {}) },
        premium: {
          ...DEFAULT_POOL_POLICY.tiers.premium,
          ...(raw.poolPolicy?.tiers?.premium ?? {}),
        },
      },
    },
    featureFlags: { ...seed.featureFlags, ...(raw.featureFlags ?? {}) },
    customThemeTokens: raw.customThemeTokens ?? {},
    customToneDictionary: raw.customToneDictionary ?? {},
    gamification: { ...seed.gamification, ...(raw.gamification ?? {}) },
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export function migrateCommunityStore(
  raw: Partial<UserAndCommunityStore> | null,
): UserAndCommunityStore {
  const seed = createSeedCommunityStore();
  if (!raw) return seed;
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profile: { ...seed.profile, ...(raw.profile ?? {}) },
    bannedWords: Array.isArray(raw.bannedWords) ? raw.bannedWords : seed.bannedWords,
    leaderboard: Array.isArray(raw.leaderboard) ? raw.leaderboard : seed.leaderboard,
    supportTickets: Array.isArray(raw.supportTickets) ? raw.supportTickets : seed.supportTickets,
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : seed.auditLogs,
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

/* ---------------- FIELD-LEVEL MERGE & SYNC QUEUE ---------------- */

export interface MergeSummary {
  mergedStore: ProgressStore;
  questionsAdded: number;
  questionsUpdatedFromBackup: number;
  questionsKeptLocalNewer: number;
  topicsMerged: number;
  daysMerged: number;
}

/**
 * Çoklu Cihaz Uyumlu Kayıpsız Birleştirme (Field-Level Merge):
 * Tüm dosyayı ezmek yerine soru ID bazında en güncel updatedAt değerine göre birleştirir.
 */
export function mergeProgressStores(
  localStore: ProgressStore,
  incomingRaw: Partial<ProgressStore>,
): MergeSummary {
  const incoming = migrateProgressStore(incomingRaw);
  const localQ = localStore.questionProgress ?? {};
  const incomingQ = incoming.questionProgress ?? {};

  const mergedQ: Record<string, QuestionProgressRecord> = { ...localQ };
  let questionsAdded = 0;
  let questionsUpdatedFromBackup = 0;
  let questionsKeptLocalNewer = 0;

  for (const [qId, incRec] of Object.entries(incomingQ)) {
    const locRec = mergedQ[qId];
    if (!locRec) {
      mergedQ[qId] = incRec;
      questionsAdded++;
    } else if ((incRec.updatedAt ?? '') > (locRec.updatedAt ?? '')) {
      mergedQ[qId] = {
        ...locRec,
        ...incRec,
        attempts: Math.max(locRec.attempts, incRec.attempts),
      };
      questionsUpdatedFromBackup++;
    } else {
      questionsKeptLocalNewer++;
    }
  }

  const localT = localStore.topicProgress ?? {};
  const incomingT = incoming.topicProgress ?? {};
  const mergedT: Record<string, TopicProgressRecord> = { ...localT };
  let topicsMerged = 0;

  for (const [tId, incTopic] of Object.entries(incomingT)) {
    const locTopic = mergedT[tId];
    if (!locTopic) {
      mergedT[tId] = incTopic;
      topicsMerged++;
    } else {
      const incomingIsNewer = (incTopic.lastStudiedAt ?? '') > (locTopic.lastStudiedAt ?? '');
      const mergedMarks =
        locTopic.itemMarks || incTopic.itemMarks
          ? incomingIsNewer
            ? { ...(locTopic.itemMarks ?? {}), ...(incTopic.itemMarks ?? {}) }
            : { ...(incTopic.itemMarks ?? {}), ...(locTopic.itemMarks ?? {}) }
          : undefined;
      mergedT[tId] = {
        summaryRead: locTopic.summaryRead || incTopic.summaryRead,
        summaryReadCount: Math.max(locTopic.summaryReadCount ?? 0, incTopic.summaryReadCount ?? 0),
        lastStudiedAt: incomingIsNewer ? incTopic.lastStudiedAt : locTopic.lastStudiedAt,
        notes: incomingIsNewer ? (incTopic.notes ?? locTopic.notes) : (locTopic.notes ?? incTopic.notes),
        itemMarks:
          mergedMarks && Object.keys(mergedMarks).length > 0 ? mergedMarks : undefined,
      };
      topicsMerged++;
    }
  }

  const localD = localStore.dailyActivity ?? {};
  const incomingD = incoming.dailyActivity ?? {};
  const mergedD = { ...localD };
  let daysMerged = 0;

  for (const [dayKey, incDay] of Object.entries(incomingD)) {
    const locDay = mergedD[dayKey];
    if (!locDay) {
      mergedD[dayKey] = incDay;
      daysMerged++;
    } else {
      mergedD[dayKey] = {
        solvedCount: Math.max(locDay.solvedCount, incDay.solvedCount),
        correctCount: Math.max(locDay.correctCount, incDay.correctCount),
        wrongCount: Math.max(locDay.wrongCount, incDay.wrongCount),
        timeSpentSeconds: Math.max(locDay.timeSpentSeconds, incDay.timeSpentSeconds),
      };
      daysMerged++;
    }
  }

  const syncQueue: SyncQueueItem[] = [
    ...(localStore.syncQueue ?? []),
    ...(incoming.syncQueue ?? []).filter(
      (item) => !(localStore.syncQueue ?? []).some((l) => l.id === item.id),
    ),
  ].slice(-100);

  return {
    mergedStore: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      questionProgress: mergedQ,
      topicProgress: mergedT,
      dailyActivity: mergedD,
      syncQueue,
      updatedAt: new Date().toISOString(),
    },
    questionsAdded,
    questionsUpdatedFromBackup,
    questionsKeptLocalNewer,
    topicsMerged,
    daysMerged,
  };
}

export function enqueueSyncItem(
  store: ProgressStore,
  type: SyncQueueItem['type'],
  entityId: string,
): SyncQueueItem[] {
  const next: SyncQueueItem = {
    id: `sq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    entityId,
    timestamp: new Date().toISOString(),
    synced: false,
  };
  return [...(store.syncQueue ?? []), next].slice(-100);
}
