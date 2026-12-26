import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  isLegacyDuplicateUnit1Title,
  mergeProgressStores,
  pruneEmptyDuplicateLegacyTopics,
} from '../core/migrations';
import { sanitizeNoteItemMarks } from '../core/noteHelpers';
import { calculateDynamicDifficulty } from '../core/poolEngine';
import {
  OperationType,
  db,
  getUserCandidateEmails,
  handleFirestoreError,
  isBootstrappedAdminEmail,
  isQuotaExceededError,
} from '../firebase';

const QUESTION_ID_REGEX = /^[a-z0-9-]+-[0-9]{4,}$/;
const CLOUD_SYNC_META_KEY = 'ap_cloud_sync_meta_v1';
const LEGACY_UNIT1_CLEANUP_KEY = 'ap_cleanup_legacy_u1_v1';
const QUOTA_COOLDOWN_SESSION_KEY = 'ap_firestore_quota_cooldown_until_v1';
const QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const PUBLIC_SYNC_TTL_MS = 5 * 60 * 1000;
const USER_HYDRATION_TTL_MS = 5 * 60 * 1000;
const QUESTIONS_FORCE_REFRESH_TTL_MS = 30 * 60 * 1000;
const ADMIN_ANALYTICS_CACHE_TTL_MS = 5 * 60 * 1000;

function hasCompletedLegacyUnit1Cleanup(): boolean {
  try {
    return window.localStorage.getItem(LEGACY_UNIT1_CLEANUP_KEY) === 'done';
  } catch {
    return false;
  }
}

function markLegacyUnit1CleanupDone(): void {
  try {
    window.localStorage.setItem(LEGACY_UNIT1_CLEANUP_KEY, 'done');
  } catch {
    // ignore storage errors
  }
}

interface CloudSyncMeta {
  catalogUpdatedAt?: string;
  catalogLastBatchId?: string;
  questionsScope?: 'active' | 'all';
  questionsSyncedAt?: number;
  questionsCount?: number;
  publicSyncedAt?: number;
  userSyncedAtByUid?: Record<string, number>;
}

let quotaCooldownUntil = 0;
let quotaWarnLoggedThisSession = false;

// In-memory question diff caches to avoid re-reading & rewriting unchanged questions on admin edits
const knownCloudCreatedAtMap = new Map<string, unknown>();
const knownCloudQuestionIds = new Set<string>();
const knownCloudQuestionSigMap = new Map<string, string>();
let knownCloudQuestionsFullyScanned = false;
let adminContentPushQueue: Promise<unknown> = Promise.resolve();
let cachedAdminAnalytics: { snapshot: AdminCloudAnalyticsSnapshot; fetchedAtMs: number } | null = null;

function readSyncMeta(): CloudSyncMeta {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CLOUD_SYNC_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CloudSyncMeta;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSyncMeta(patch: Partial<CloudSyncMeta>): void {
  if (typeof window === 'undefined') return;
  try {
    const next: CloudSyncMeta = { ...readSyncMeta(), ...patch };
    window.localStorage.setItem(CLOUD_SYNC_META_KEY, JSON.stringify(next));
  } catch {
    // Depolama doluysa sessizce geç
  }
}

function markUserSyncedNow(uid: string): void {
  const prev = readSyncMeta();
  writeSyncMeta({
    userSyncedAtByUid: {
      ...(prev.userSyncedAtByUid ?? {}),
      [uid]: Date.now(),
    },
  });
}

export function isFirestoreQuotaCooldownActive(): boolean {
  if (quotaCooldownUntil > Date.now()) return true;
  if (typeof window !== 'undefined') {
    try {
      const stored = Number(window.sessionStorage.getItem(QUOTA_COOLDOWN_SESSION_KEY) ?? '0');
      if (Number.isFinite(stored) && stored > Date.now()) {
        quotaCooldownUntil = stored;
        return true;
      }
    } catch {
      // sessionStorage kullanılamıyorsa geç
    }
  }
  return false;
}

export function markFirestoreQuotaExhausted(): void {
  quotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(QUOTA_COOLDOWN_SESSION_KEY, String(quotaCooldownUntil));
    } catch {
      // sessionStorage kullanılamıyorsa geç
    }
  }
  if (!quotaWarnLoggedThisSession) {
    quotaWarnLoggedThisSession = true;
    console.warn(
      'Firestore günlük ücretsiz okuma/yazma kotası doldu; uygulama yerel önbellek ile çalışmaya devam ediyor.',
    );
  }
}

export function resetFirestoreQuotaCooldown(): void {
  quotaCooldownUntil = 0;
  quotaWarnLoggedThisSession = false;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(QUOTA_COOLDOWN_SESSION_KEY);
    } catch {
      // sessionStorage kullanılamıyorsa geç
    }
  }
}

function computeQuestionSignature(q: Question): string {
  return JSON.stringify([
    q.id,
    q.subjectId,
    q.topicId,
    q.subtopicId ?? '',
    q.status,
    q.stem,
    q.svgChart ?? '',
    q.options,
    q.correctOption,
    q.hint,
    q.solution,
    q.distractorAnalysis,
    q.initialDifficulty,
    q.cognitiveLevel,
    q.examTags,
    q.batchId ?? '',
  ]);
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '').toLowerCase();
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission_denied')
  );
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '').toLowerCase();
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return code.includes('not-found') || msg.includes('no document to update') || msg.includes('not_found');
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (utf8Encoder) return utf8Encoder.encode(str).length;
  return unescape(encodeURIComponent(str)).length;
}

/**
 * Truncates a string so its UTF-8 byte size never exceeds Firestore Rules' `.size()` limit
 * (important for Turkish multi-byte characters like ğ, ü, ş, ı, ö, ç).
 */
function truncateUtf8Bytes(str: string, maxBytes: number): string {
  if (utf8ByteLength(str) <= maxBytes) return str;
  let low = 0;
  let high = str.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (utf8ByteLength(str.slice(0, mid)) <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return str.slice(0, low);
}
import type {
  AuditLogEntry,
  ContentStore,
  DailyActivityRecord,
  ExperienceMode,
  LeaderboardEntry,
  OptionKey,
  PaletteId,
  PoolMixingPolicy,
  PreferencesAndGamificationStore,
  ProgressStore,
  Question,
  QuestionFeedback,
  QuestionProgressRecord,
  QuestionTelemetryRecord,
  SupportTicket,
  TelemetryStore,
  TopicProgressRecord,
  UserAndCommunityStore,
  UserProfile,
  UserRole,
} from '../types';

function tsToIso(value: unknown, fallback = new Date().toISOString()): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length >= 10) {
    return value;
  }
  return fallback;
}

/**
 * Recursively strips `undefined` properties (which Firestore rejects) while preserving
 * Firestore FieldValue/Timestamp sentinels.
 */
function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Timestamp) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

/**
 * Firestore forbids nested arrays (e.g., comparisonTable.rows: string[][]).
 * Convert rows to `{ cells: string[] }[]` on write and back to `string[][]` on read.
 */
function serializeSummariesForFirestore(
  summaries: ContentStore['summaries'],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [topicId, summary] of Object.entries(summaries ?? {})) {
    if (!summary || typeof summary !== 'object') continue;
    const rawTable = summary.comparisonTable;
    const safeTable = rawTable
      ? {
          headers: Array.isArray(rawTable.headers) ? rawTable.headers.map(String) : [],
          rows: Array.isArray(rawTable.rows)
            ? rawTable.rows.map((row) => ({
                cells: Array.isArray(row) ? row.map(String) : [],
              }))
            : [],
        }
      : { headers: [], rows: [] };

    out[topicId] = stripUndefinedDeep({
      topicId: summary.topicId || topicId,
      mentalModels: Array.isArray(summary.mentalModels) ? summary.mentalModels.map(String) : [],
      keyFormulas: Array.isArray(summary.keyFormulas) ? summary.keyFormulas : [],
      comparisonTable: safeTable,
      osymTraps: Array.isArray(summary.osymTraps) ? summary.osymTraps : [],
      quickChecks: Array.isArray(summary.quickChecks) ? summary.quickChecks : [],
      updatedAt: summary.updatedAt || new Date().toISOString(),
    });
  }
  return out;
}

function deserializeSummariesFromFirestore(
  rawSummaries: unknown,
): ContentStore['summaries'] | null {
  if (!rawSummaries || typeof rawSummaries !== 'object') return null;
  const entries = Object.entries(rawSummaries as Record<string, unknown>);
  if (entries.length === 0) return null;

  const out: ContentStore['summaries'] = {};
  for (const [topicId, val] of entries) {
    if (!val || typeof val !== 'object') continue;
    const s = val as Record<string, unknown>;
    const rawTable = (s.comparisonTable as Record<string, unknown> | undefined) ?? {};
    const rawRows = Array.isArray(rawTable.rows) ? rawTable.rows : [];
    const rows: string[][] = rawRows.map((row) => {
      if (Array.isArray(row)) return row.map(String);
      if (row && typeof row === 'object' && Array.isArray((row as { cells?: unknown[] }).cells)) {
        return ((row as { cells: unknown[] }).cells).map(String);
      }
      return [];
    });

    out[topicId] = {
      topicId: typeof s.topicId === 'string' ? s.topicId : topicId,
      mentalModels: Array.isArray(s.mentalModels) ? s.mentalModels.map(String) : [],
      keyFormulas: Array.isArray(s.keyFormulas)
        ? (s.keyFormulas as ContentStore['summaries'][string]['keyFormulas'])
        : [],
      comparisonTable: {
        headers: Array.isArray(rawTable.headers) ? rawTable.headers.map(String) : [],
        rows,
      },
      osymTraps: Array.isArray(s.osymTraps)
        ? (s.osymTraps as ContentStore['summaries'][string]['osymTraps'])
        : [],
      quickChecks: Array.isArray(s.quickChecks)
        ? (s.quickChecks as ContentStore['summaries'][string]['quickChecks'])
        : [],
      updatedAt: tsToIso(s.updatedAt),
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeUsername(raw: string | null | undefined, uid: string): string {
  const base = (raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9_çğıöşüÇĞİÖŞÜ-]/g, '');
  if (base.length >= 3 && base.length <= 32) return base;
  if (base.length > 32) return base.slice(0, 32);
  return `Aday_${uid.slice(0, 6)}`;
}

function normalizeTelemetryPayload(rec: QuestionTelemetryRecord) {
  const dist = {
    A: Math.max(0, Math.round(rec.optionDistribution?.A ?? 0)),
    B: Math.max(0, Math.round(rec.optionDistribution?.B ?? 0)),
    C: Math.max(0, Math.round(rec.optionDistribution?.C ?? 0)),
    D: Math.max(0, Math.round(rec.optionDistribution?.D ?? 0)),
    E: Math.max(0, Math.round(rec.optionDistribution?.E ?? 0)),
  };
  const totalAttempts = Math.max(0, Math.round(rec.totalAttempts ?? 0));
  const distSum = dist.A + dist.B + dist.C + dist.D + dist.E;
  if (distSum !== totalAttempts) {
    const diff = totalAttempts - distSum;
    if (diff > 0) {
      dist.A += diff;
    } else {
      let remaining = -diff;
      for (const k of ['E', 'D', 'C', 'B', 'A'] as OptionKey[]) {
        const take = Math.min(dist[k], remaining);
        dist[k] -= take;
        remaining -= take;
      }
    }
  }
  const correctCount = Math.min(totalAttempts, Math.max(0, Math.round(rec.correctCount ?? 0)));
  const wrongCount = Math.max(0, totalAttempts - correctCount);
  const hintUsedCount = Math.min(totalAttempts, Math.max(0, Math.round(rec.hintUsedCount ?? 0)));
  const avgTimeSeconds = Math.min(3600, Math.max(0, Math.round(rec.avgTimeSeconds ?? 0)));

  return {
    questionId: rec.questionId,
    totalAttempts,
    correctCount,
    wrongCount,
    optionDistribution: dist,
    hintUsedCount,
    avgTimeSeconds,
    calculatedDifficulty: rec.calculatedDifficulty,
    updatedAt: serverTimestamp(),
  };
}

function isSafeSvgForRules(svg: string): boolean {
  if (utf8ByteLength(svg) > 20000) return false;
  if (/<\s*script/i.test(svg)) return false;
  if (/javascript:/i.test(svg)) return false;
  if (/\son[a-z]+\s*=/i.test(svg)) return false;
  return true;
}

function isValidQuestionForCloud(q: Question): boolean {
  if (!q.id || q.id.length < 6 || q.id.length > 64 || !QUESTION_ID_REGEX.test(q.id)) {
    return false;
  }
  if (!q.stem || q.stem.trim().length < 5) return false;
  return true;
}

function sanitizeDistractorAnalysis(
  raw: Question['distractorAnalysis'] | unknown,
): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (['A', 'B', 'C', 'D', 'E'].includes(k) && typeof v === 'string' && v.trim().length > 0) {
      out[k] = truncateUtf8Bytes(v.trim(), 1000);
    }
  }
  return out;
}

function buildSanitizedQuestionMutableFields(
  q: Question,
  options?: { omitSubtopicId?: boolean; useDeleteFieldForEmptyOptional?: boolean },
): Record<string, unknown> {
  const cleanTags = (Array.isArray(q.examTags) ? q.examTags : [])
    .map((t) => truncateUtf8Bytes(String(t).trim().toLowerCase(), 40))
    .filter(Boolean)
    .slice(0, 20);
  const safeStem = truncateUtf8Bytes(q.stem.trim(), 4000);
  const base: Record<string, unknown> = {
    id: q.id,
    subjectId: truncateUtf8Bytes(String(q.subjectId || 'mikro').trim(), 64) || 'mikro',
    topicId: truncateUtf8Bytes(String(q.topicId || 'mikro-u1').trim(), 64) || 'mikro-u1',
    examTags: cleanTags.length > 0 ? cleanTags : ['kpss-a'],
    questionType: 'multiple_choice',
    status: q.status === 'flagged' || q.status === 'retired' ? q.status : 'active',
    stem: safeStem.length >= 5 ? safeStem : `${safeStem}.....`.slice(0, 5),
    options: {
      A: truncateUtf8Bytes(String(q.options?.A ?? '-').trim(), 1000) || '-',
      B: truncateUtf8Bytes(String(q.options?.B ?? '-').trim(), 1000) || '-',
      C: truncateUtf8Bytes(String(q.options?.C ?? '-').trim(), 1000) || '-',
      D: truncateUtf8Bytes(String(q.options?.D ?? '-').trim(), 1000) || '-',
      E: truncateUtf8Bytes(String(q.options?.E ?? '-').trim(), 1000) || '-',
    },
    correctOption: ['A', 'B', 'C', 'D', 'E'].includes(q.correctOption) ? q.correctOption : 'A',
    hint: truncateUtf8Bytes(String(q.hint ?? ''), 1500),
    solution: truncateUtf8Bytes(String(q.solution ?? ''), 5000),
    distractorAnalysis: sanitizeDistractorAnalysis(q.distractorAnalysis),
    initialDifficulty:
      q.initialDifficulty === 'easy' || q.initialDifficulty === 'hard'
        ? q.initialDifficulty
        : 'medium',
    cognitiveLevel:
      q.cognitiveLevel === 'knowledge' ||
      q.cognitiveLevel === 'application' ||
      q.cognitiveLevel === 'analysis'
        ? q.cognitiveLevel
        : 'comprehension',
    updatedAt: serverTimestamp(),
  };

  if (!options?.omitSubtopicId) {
    const trimmedSubtopic = typeof q.subtopicId === 'string' ? q.subtopicId.trim() : '';
    if (trimmedSubtopic.length > 0) {
      base.subtopicId = truncateUtf8Bytes(trimmedSubtopic, 64);
    } else if (options?.useDeleteFieldForEmptyOptional) {
      base.subtopicId = deleteField();
    }
  }

  const trimmedSvg = typeof q.svgChart === 'string' ? q.svgChart.trim() : '';
  if (trimmedSvg.length > 0 && isSafeSvgForRules(trimmedSvg)) {
    base.svgChart = trimmedSvg;
  } else if (options?.useDeleteFieldForEmptyOptional) {
    base.svgChart = deleteField();
  }

  const trimmedBatch = typeof q.batchId === 'string' ? q.batchId.trim() : '';
  if (trimmedBatch.length > 0) {
    base.batchId = truncateUtf8Bytes(trimmedBatch, 80);
  } else if (options?.useDeleteFieldForEmptyOptional) {
    base.batchId = deleteField();
  }

  return base;
}

function sanitizeQuestionForCreate(
  q: Question,
  options?: { omitSubtopicId?: boolean },
) {
  return {
    ...buildSanitizedQuestionMutableFields(q, {
      omitSubtopicId: options?.omitSubtopicId,
      useDeleteFieldForEmptyOptional: false,
    }),
    createdAt: serverTimestamp(),
  };
}

function sanitizeQuestionForPatch(
  q: Question,
  options?: { omitSubtopicId?: boolean },
) {
  // Omitting `createdAt` in batch.update preserves resource.data.createdAt identically,
  // guaranteeing `data.createdAt == resource.data.createdAt` in firestore.rules.
  return buildSanitizedQuestionMutableFields(q, {
    omitSubtopicId: options?.omitSubtopicId,
    useDeleteFieldForEmptyOptional: true,
  });
}

function mapDocToQuestion(d: QueryDocumentSnapshot): Question {
  const raw = d.data();
  const subtopicId =
    typeof raw.subtopicId === 'string' && raw.subtopicId.trim().length > 0
      ? raw.subtopicId.trim()
      : undefined;
  return {
    id: String(raw.id ?? d.id),
    subjectId: String(raw.subjectId ?? 'mikro'),
    topicId: String(raw.topicId ?? 'mikro-u1'),
    subtopicId,
    examTags: Array.isArray(raw.examTags) ? raw.examTags : ['kpss-a'],
    questionType: 'multiple_choice',
    status: raw.status === 'flagged' || raw.status === 'retired' ? raw.status : 'active',
    stem: String(raw.stem ?? ''),
    svgChart: typeof raw.svgChart === 'string' ? raw.svgChart : undefined,
    options: raw.options as Question['options'],
    correctOption: raw.correctOption as OptionKey,
    hint: String(raw.hint ?? ''),
    solution: String(raw.solution ?? ''),
    distractorAnalysis:
      typeof raw.distractorAnalysis === 'object' && raw.distractorAnalysis
        ? raw.distractorAnalysis
        : {},
    initialDifficulty:
      raw.initialDifficulty === 'easy' || raw.initialDifficulty === 'hard'
        ? raw.initialDifficulty
        : 'medium',
    cognitiveLevel:
      raw.cognitiveLevel === 'knowledge' ||
      raw.cognitiveLevel === 'application' ||
      raw.cognitiveLevel === 'analysis'
        ? raw.cognitiveLevel
        : 'comprehension',
    batchId: typeof raw.batchId === 'string' ? raw.batchId : undefined,
    createdAt: tsToIso(raw.createdAt),
    updatedAt: tsToIso(raw.updatedAt),
  };
}

async function fetchAllCloudQuestions(includeNonActive: boolean): Promise<{
  questions: Question[];
  createdAtMap: Map<string, unknown>;
}> {
  const PAGE_SIZE = 250;
  const MAX_PAGES = 40;
  const questions: Question[] = [];
  const createdAtMap = new Map<string, unknown>();
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

  if (includeNonActive) {
    knownCloudQuestionIds.clear();
  }

  for (let page = 0; page < MAX_PAGES; page++) {
    const qRef: Query<DocumentData> = includeNonActive
      ? lastDoc
        ? query(collection(db, 'questions'), orderBy(documentId()), startAfter(lastDoc), limit(PAGE_SIZE))
        : query(collection(db, 'questions'), orderBy(documentId()), limit(PAGE_SIZE))
      : lastDoc
        ? query(
            collection(db, 'questions'),
            where('status', '==', 'active'),
            startAfter(lastDoc),
            limit(PAGE_SIZE),
          )
        : query(collection(db, 'questions'), where('status', '==', 'active'), limit(PAGE_SIZE));

    const snaps = await getDocs(qRef);
    if (snaps.empty) break;
    for (const d of snaps.docs) {
      const mapped = mapDocToQuestion(d);
      questions.push(mapped);
      const createdAtVal = d.data().createdAt;
      createdAtMap.set(d.id, createdAtVal);
      knownCloudCreatedAtMap.set(d.id, createdAtVal);
      knownCloudQuestionIds.add(d.id);
      knownCloudQuestionSigMap.set(d.id, computeQuestionSignature(mapped));
    }
    if (snaps.docs.length < PAGE_SIZE) break;
    lastDoc = snaps.docs[snaps.docs.length - 1];
  }

  if (includeNonActive) {
    knownCloudQuestionsFullyScanned = true;
  }

  return { questions, createdAtMap };
}

export interface CloudRoleInfo {
  role: UserRole;
  matchedBootstrappedEmail: boolean;
  emailVerified: boolean;
  resolvedEmail: string | null;
}

async function ensureBootstrappedAdminDoc(user: User, email: string): Promise<void> {
  try {
    const adminRef = doc(db, 'admins', user.uid);
    const snap = await getDoc(adminRef);
    if (!snap.exists()) {
      await setDoc(adminRef, {
        userId: user.uid,
        email: email.toLowerCase(),
        grantedBy: 'bootstrap',
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal: bootstrapped email already grants full admin access in firestore.rules
  }
}

export async function resolveCloudRoleDetailed(
  user: User,
  forceRefreshToken = false,
): Promise<CloudRoleInfo> {
  let tokenEmail: string | null = null;
  let tokenEmailVerified = false;

  try {
    const tokenRes = await user.getIdTokenResult(forceRefreshToken);
    if (typeof tokenRes.claims.email === 'string') {
      tokenEmail = tokenRes.claims.email;
    }
    tokenEmailVerified = tokenRes.claims.email_verified === true;
  } catch {
    // Ignore token read failure offline
  }

  const candidateEmails = Array.from(
    new Set([...getUserCandidateEmails(user), ...(tokenEmail ? [tokenEmail] : [])]),
  );
  const matchedEmail = candidateEmails.find((e) => isBootstrappedAdminEmail(e)) ?? null;
  const resolvedEmail = matchedEmail ?? tokenEmail ?? user.email ?? candidateEmails[0] ?? null;
  let emailVerified = Boolean(user.emailVerified || tokenEmailVerified);

  // If this is the bootstrapped admin email but cached auth state says unverified, reload once
  if (matchedEmail && !emailVerified && !forceRefreshToken) {
    try {
      await user.reload();
      const freshToken = await user.getIdTokenResult(true);
      emailVerified = Boolean(user.emailVerified || freshToken.claims.email_verified === true);
    } catch {
      // Offline or reload failed
    }
  }

  if (matchedEmail && emailVerified) {
    void ensureBootstrappedAdminDoc(user, matchedEmail);
    return {
      role: 'admin',
      matchedBootstrappedEmail: true,
      emailVerified: true,
      resolvedEmail: matchedEmail,
    };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return {
        role: 'admin',
        matchedBootstrappedEmail: Boolean(matchedEmail),
        emailVerified,
        resolvedEmail,
      };
    }
  } catch {
    // Non-admin or unavailable
  }

  try {
    const modSnap = await getDoc(doc(db, 'moderators', user.uid));
    if (modSnap.exists()) {
      return {
        role: 'moderator',
        matchedBootstrappedEmail: Boolean(matchedEmail),
        emailVerified,
        resolvedEmail,
      };
    }
  } catch {
    // Non-moderator
  }

  return {
    role: 'student',
    matchedBootstrappedEmail: Boolean(matchedEmail),
    emailVerified,
    resolvedEmail,
  };
}

export async function resolveCloudRole(user: User): Promise<UserRole> {
  const info = await resolveCloudRoleDetailed(user);
  return info.role;
}

export interface PublicCloudContentResult {
  hasCloudData: boolean;
  content: ContentStore;
  preferences: PreferencesAndGamificationStore;
  bannedWords: string[];
  quotaExceeded?: boolean;
}

/**
 * Loads published curriculum catalog, platform config, and active questions
 * for unauthenticated visitors so tablets, phones, and previews show live questions
 * immediately even before signing in. Uses catalog version gating so unchanged
 * questions are served from localStorage with 0 question reads.
 */
export async function hydratePublicContentFromFirebase(params: {
  localContent: ContentStore;
  localPreferences: PreferencesAndGamificationStore;
  localBannedWords: string[];
}): Promise<PublicCloudContentResult> {
  const { localContent, localPreferences, localBannedWords } = params;
  let nextContent: ContentStore = { ...localContent };
  let nextPrefs: PreferencesAndGamificationStore = { ...localPreferences };
  let bannedWords = [...localBannedWords];
  let hasCloudData = false;

  if (isFirestoreQuotaCooldownActive()) {
    return {
      hasCloudData: false,
      content: nextContent,
      preferences: nextPrefs,
      bannedWords,
      quotaExceeded: true,
    };
  }

  const meta = readSyncMeta();
  if (
    meta.publicSyncedAt &&
    Date.now() - meta.publicSyncedAt < PUBLIC_SYNC_TTL_MS &&
    localContent.questions.length > 0
  ) {
    return {
      hasCloudData: false,
      content: nextContent,
      preferences: nextPrefs,
      bannedWords,
    };
  }

  try {
    const cfgSnap = await getDoc(doc(db, 'platformConfig', 'primary'));
    if (cfgSnap.exists()) {
      hasCloudData = true;
      const data = cfgSnap.data();
      nextPrefs = {
        ...nextPrefs,
        poolPolicy: {
          ...nextPrefs.poolPolicy,
          ...(typeof data.poolPolicy === 'object' && data.poolPolicy ? data.poolPolicy : {}),
        },
        featureFlags: {
          ...nextPrefs.featureFlags,
          ...(typeof data.featureFlags === 'object' && data.featureFlags ? data.featureFlags : {}),
        },
        customThemeTokens:
          typeof data.customThemeTokens === 'object' && data.customThemeTokens
            ? data.customThemeTokens
            : nextPrefs.customThemeTokens,
        customToneDictionary:
          typeof data.customToneDictionary === 'object' && data.customToneDictionary
            ? data.customToneDictionary
            : nextPrefs.customToneDictionary,
      };
      if (Array.isArray(data.bannedWords)) {
        bannedWords = data.bannedWords.filter((w): w is string => typeof w === 'string');
      }
    }
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return {
        hasCloudData,
        content: nextContent,
        preferences: nextPrefs,
        bannedWords,
        quotaExceeded: true,
      };
    }
    // Ignore public config read errors offline
  }

  let cloudCatalogUpdatedAt = '';
  let cloudCatalogLastBatchId = '';
  try {
    const catalogSnap = await getDoc(doc(db, 'catalog', 'primary'));
    if (catalogSnap.exists()) {
      hasCloudData = true;
      const data = catalogSnap.data();
      cloudCatalogUpdatedAt = tsToIso(data.updatedAt, '');
      cloudCatalogLastBatchId = typeof data.lastBatchId === 'string' ? data.lastBatchId : '';
      nextContent = {
        ...nextContent,
        schemaVersion:
          typeof data.schemaVersion === 'number' ? data.schemaVersion : nextContent.schemaVersion,
        exams: Array.isArray(data.exams) && data.exams.length > 0 ? data.exams : nextContent.exams,
        subjects:
          Array.isArray(data.subjects) && data.subjects.length > 0
            ? data.subjects
            : nextContent.subjects,
        topics:
          Array.isArray(data.topics) && data.topics.length > 0 ? data.topics : nextContent.topics,
        subtopics: Array.isArray(data.subtopics)
          ? data.subtopics
          : nextContent.subtopics ?? [],
        summaries:
          deserializeSummariesFromFirestore(data.summaries) ?? nextContent.summaries,
        lastBatchId: cloudCatalogLastBatchId || nextContent.lastBatchId,
        updatedAt: cloudCatalogUpdatedAt || nextContent.updatedAt,
      };
    }
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return {
        hasCloudData,
        content: nextContent,
        preferences: nextPrefs,
        bannedWords,
        quotaExceeded: true,
      };
    }
    // Ignore public catalog read errors offline
  }

  const catalogVersionUnchanged =
    Boolean(cloudCatalogUpdatedAt) &&
    meta.catalogUpdatedAt === cloudCatalogUpdatedAt &&
    (meta.catalogLastBatchId ?? '') === cloudCatalogLastBatchId &&
    Boolean(meta.questionsSyncedAt) &&
    localContent.questions.length > 0;

  if (!catalogVersionUnchanged) {
    try {
      const { questions: cloudQuestions } = await fetchAllCloudQuestions(false);
      if (cloudQuestions.length > 0) {
        hasCloudData = true;
        const cloudIds = new Set(cloudQuestions.map((q) => q.id));
        // Preserve any locally imported unsynced questions on this device until synced
        const localUnsynced = localContent.questions.filter(
          (q) => !cloudIds.has(q.id) && Boolean(q.batchId),
        );
        nextContent = {
          ...nextContent,
          questions: [...cloudQuestions, ...localUnsynced],
        };
        writeSyncMeta({
          catalogUpdatedAt: cloudCatalogUpdatedAt || meta.catalogUpdatedAt,
          catalogLastBatchId: cloudCatalogLastBatchId || meta.catalogLastBatchId,
          questionsScope: meta.questionsScope === 'all' ? 'all' : 'active',
          questionsSyncedAt: Date.now(),
          questionsCount: cloudQuestions.length,
          publicSyncedAt: Date.now(),
        });
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        markFirestoreQuotaExhausted();
        return {
          hasCloudData,
          content: nextContent,
          preferences: nextPrefs,
          bannedWords,
          quotaExceeded: true,
        };
      }
      // Ignore public questions read errors offline
    }
  } else {
    writeSyncMeta({ publicSyncedAt: Date.now() });
  }

  const cleanedPublic = pruneEmptyDuplicateLegacyTopics(nextContent).content;

  return {
    hasCloudData,
    content: cleanedPublic,
    preferences: nextPrefs,
    bannedWords,
  };
}

export interface CloudHydrationResult {
  cloudRole: UserRole;
  roleInfo: CloudRoleInfo;
  profile: UserProfile;
  content: ContentStore;
  progress: ProgressStore;
  telemetry: TelemetryStore;
  preferences: PreferencesAndGamificationStore;
  leaderboard: LeaderboardEntry[];
  supportTickets: SupportTicket[];
  auditLogs: AuditLogEntry[];
  bannedWords: string[];
  mergedProgressStats: {
    questionsAdded: number;
    questionsUpdatedFromBackup: number;
  };
  recoveredLocalQuestionsCount: number;
  syncErrors: string[];
  quotaExceeded?: boolean;
  servedFromCache?: boolean;
}

/**
 * Loads bounded cloud state on Google Sign-In, bootstraps empty catalog/config
 * when an admin signs in for the first time, and performs lossless Field-Level
 * Merge on ProgressStore. Uses catalog-version caching, rapid-refresh throttling,
 * and a quota-exceeded circuit breaker so free-tier read units are strictly conserved.
 */
export async function hydrateFromFirebase(params: {
  user: User;
  localContent: ContentStore;
  localProgress: ProgressStore;
  localTelemetry: TelemetryStore;
  localPreferences: PreferencesAndGamificationStore;
  localCommunity: UserAndCommunityStore;
  forceRefreshToken?: boolean;
  preResolvedRoleInfo?: CloudRoleInfo;
}): Promise<CloudHydrationResult> {
  const {
    user,
    localContent,
    localProgress,
    localTelemetry,
    localPreferences,
    localCommunity,
    forceRefreshToken = false,
    preResolvedRoleInfo,
  } = params;

  if (forceRefreshToken) {
    resetFirestoreQuotaCooldown();
  }

  const roleInfo =
    preResolvedRoleInfo ?? (await resolveCloudRoleDetailed(user, forceRefreshToken));
  const cloudRole = roleInfo.role;
  const isModOrAdmin = cloudRole === 'admin' || cloudRole === 'moderator';
  const syncErrors: string[] = [];
  let quotaExceeded = false;

  const baseProfile: UserProfile = {
    ...localCommunity.profile,
    userId: user.uid,
    role: cloudRole,
    username: sanitizeUsername(user.displayName ?? localCommunity.profile.username, user.uid),
  };

  // Quota circuit breaker: avoid firing doomed reads while daily free-tier quota is exhausted
  if (isFirestoreQuotaCooldownActive()) {
    return {
      cloudRole,
      roleInfo,
      profile: baseProfile,
      content: localContent,
      progress: localProgress,
      telemetry: localTelemetry,
      preferences: localPreferences,
      leaderboard: localCommunity.leaderboard,
      supportTickets: localCommunity.supportTickets,
      auditLogs: localCommunity.auditLogs,
      bannedWords: localCommunity.bannedWords,
      mergedProgressStats: { questionsAdded: 0, questionsUpdatedFromBackup: 0 },
      recoveredLocalQuestionsCount: 0,
      syncErrors: ['Quota limit exceeded'],
      quotaExceeded: true,
      servedFromCache: true,
    };
  }

  const syncMeta = readSyncMeta();
  const lastUserSyncAt = syncMeta.userSyncedAtByUid?.[user.uid] ?? 0;
  const hasPendingLocalSync = (localProgress.syncQueue?.length ?? 0) > 0;
  const scopeMatches =
    !isModOrAdmin || syncMeta.questionsScope === 'all';

  const needsAdminLegacyUnit1Cleanup =
    cloudRole === 'admin' && !hasCompletedLegacyUnit1Cleanup();

  // Same-device rapid reload fast-path: if hydrated < 5 min ago and no pending local queue, reuse cache (0 reads)
  if (
    !forceRefreshToken &&
    !hasPendingLocalSync &&
    !needsAdminLegacyUnit1Cleanup &&
    scopeMatches &&
    lastUserSyncAt > 0 &&
    Date.now() - lastUserSyncAt < USER_HYDRATION_TTL_MS &&
    localContent.questions.length > 0
  ) {
    return {
      cloudRole,
      roleInfo,
      profile: baseProfile,
      content: localContent,
      progress: localProgress,
      telemetry: localTelemetry,
      preferences: localPreferences,
      leaderboard: localCommunity.leaderboard,
      supportTickets: localCommunity.supportTickets,
      auditLogs: localCommunity.auditLogs,
      bannedWords: localCommunity.bannedWords,
      mergedProgressStats: { questionsAdded: 0, questionsUpdatedFromBackup: 0 },
      recoveredLocalQuestionsCount: 0,
      syncErrors: [],
      servedFromCache: true,
    };
  }

  const recordSyncError = (label: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (isQuotaExceededError(err)) {
      quotaExceeded = true;
      markFirestoreQuotaExhausted();
      if (syncErrors.length === 0) {
        syncErrors.push(msg);
      }
      return;
    }
    console.error(`Firestore sync warning (${label}):`, msg);
    syncErrors.push(msg);
  };

  // 1. Load or create /users/{uid}
  const userRef = doc(db, 'users', user.uid);
  let profile: UserProfile = baseProfile;
  let mergedPrefs: PreferencesAndGamificationStore = { ...localPreferences };

  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const data = userSnap.data();
      profile = {
        userId: user.uid,
        username: typeof data.username === 'string' ? data.username : profile.username,
        role: cloudRole,
        tier: data.tier === 'premium' ? 'premium' : 'free',
        status: data.status === 'restricted' ? 'restricted' : 'active',
        forceRename: Boolean(data.forceRename),
        forceRenameReason:
          typeof data.forceRenameReason === 'string' && data.forceRenameReason.length > 0
            ? data.forceRenameReason
            : undefined,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
      mergedPrefs = {
        ...mergedPrefs,
        selectedPalette: (data.selectedPalette as PaletteId) ?? mergedPrefs.selectedPalette,
        experienceMode: (data.experienceMode as ExperienceMode) ?? mergedPrefs.experienceMode,
        studyPrefs: {
          ...mergedPrefs.studyPrefs,
          ...(typeof data.studyPrefs === 'object' && data.studyPrefs ? data.studyPrefs : {}),
        },
        gamification: {
          ...mergedPrefs.gamification,
          ...(typeof data.gamification === 'object' && data.gamification ? data.gamification : {}),
        },
      };
      // If a bootstrapped admin previously created their user doc with role: 'student', upgrade it
      if (cloudRole === 'admin' && data.role !== 'admin') {
        try {
          await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
        } catch {
          // Non-fatal: cloudRole is already resolved to 'admin'
        }
      }
    } else {
      const createPayload = {
        userId: user.uid,
        email: roleInfo.resolvedEmail ?? user.email ?? `${user.uid}@users.akademikpusula.local`,
        username: profile.username,
        role: cloudRole === 'admin' ? 'admin' : 'student',
        tier: 'free',
        status: 'active',
        forceRename: false,
        selectedPalette: localPreferences.selectedPalette,
        experienceMode: localPreferences.experienceMode,
        studyPrefs: localPreferences.studyPrefs,
        gamification: localPreferences.gamification,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, createPayload);
    }
  } catch (err) {
    recordSyncError(`users/${user.uid}`, err);
  }

  // 2. Load PlatformConfig (/platformConfig/primary) & Catalog (/catalog/primary)
  let bannedWords = [...localCommunity.bannedWords];
  let nextContent: ContentStore = { ...localContent };

  if (!quotaExceeded) {
    try {
      const cfgSnap = await getDoc(doc(db, 'platformConfig', 'primary'));
      if (cfgSnap.exists()) {
        const data = cfgSnap.data();
        mergedPrefs = {
          ...mergedPrefs,
          poolPolicy: {
            ...mergedPrefs.poolPolicy,
            ...(typeof data.poolPolicy === 'object' && data.poolPolicy ? data.poolPolicy : {}),
          },
          featureFlags: {
            ...mergedPrefs.featureFlags,
            ...(typeof data.featureFlags === 'object' && data.featureFlags ? data.featureFlags : {}),
          },
          customThemeTokens:
            typeof data.customThemeTokens === 'object' && data.customThemeTokens
              ? data.customThemeTokens
              : mergedPrefs.customThemeTokens,
          customToneDictionary:
            typeof data.customToneDictionary === 'object' && data.customToneDictionary
              ? data.customToneDictionary
              : mergedPrefs.customToneDictionary,
        };
        if (Array.isArray(data.bannedWords)) {
          bannedWords = data.bannedWords.filter((w): w is string => typeof w === 'string');
        }
      } else if (cloudRole === 'admin') {
        await pushAdminPlatformConfig(mergedPrefs, bannedWords);
      }
    } catch (err) {
      recordSyncError('platformConfig/primary', err);
    }
  }

  let cloudCatalogUpdatedAt = '';
  let cloudCatalogLastBatchId = '';
  let cloudCatalogHasSubtopics = false;
  if (!quotaExceeded) {
    try {
      const catalogSnap = await getDoc(doc(db, 'catalog', 'primary'));
      if (catalogSnap.exists()) {
        const data = catalogSnap.data();
        cloudCatalogUpdatedAt = tsToIso(data.updatedAt, '');
        cloudCatalogLastBatchId = typeof data.lastBatchId === 'string' ? data.lastBatchId : '';
        cloudCatalogHasSubtopics = Array.isArray(data.subtopics);
        nextContent = {
          ...nextContent,
          schemaVersion:
            typeof data.schemaVersion === 'number' ? data.schemaVersion : nextContent.schemaVersion,
          exams: Array.isArray(data.exams) && data.exams.length > 0 ? data.exams : nextContent.exams,
          subjects:
            Array.isArray(data.subjects) && data.subjects.length > 0
              ? data.subjects
              : nextContent.subjects,
          topics:
            Array.isArray(data.topics) && data.topics.length > 0 ? data.topics : nextContent.topics,
          subtopics: Array.isArray(data.subtopics)
            ? data.subtopics
            : nextContent.subtopics ?? [],
          summaries:
            deserializeSummariesFromFirestore(data.summaries) ?? nextContent.summaries,
          lastBatchId: cloudCatalogLastBatchId || nextContent.lastBatchId,
          updatedAt: cloudCatalogUpdatedAt || nextContent.updatedAt,
        };
      } else if (cloudRole === 'admin') {
        await pushAdminCatalog(nextContent);
      }
    } catch (err) {
      recordSyncError('catalog/primary', err);
    }
  }

  // 3. Load Questions ONLY when catalog version changed, scope changed, or cache is stale
  let recoveredLocalQuestionsCount = 0;
  const catalogVersionMatchesCache =
    Boolean(cloudCatalogUpdatedAt) &&
    syncMeta.catalogUpdatedAt === cloudCatalogUpdatedAt &&
    (syncMeta.catalogLastBatchId ?? '') === cloudCatalogLastBatchId &&
    scopeMatches &&
    Boolean(syncMeta.questionsSyncedAt) &&
    localContent.questions.length > 0;
  const shouldFetchQuestions =
    !catalogVersionMatchesCache ||
    (forceRefreshToken &&
      Date.now() - (syncMeta.questionsSyncedAt ?? 0) > QUESTIONS_FORCE_REFRESH_TTL_MS);

  if (!quotaExceeded && shouldFetchQuestions) {
    try {
      const { questions: rawCloudQuestions } = await fetchAllCloudQuestions(isModOrAdmin);
      if (rawCloudQuestions.length > 0) {
        const localById = new Map(localContent.questions.map((q) => [q.id, q]));
        const cloudHasAnySubtopicId = rawCloudQuestions.some((q) => Boolean(q.subtopicId));
        // Veritabanı kuralları henüz subtopicId alanına açılmadıysa yerel alt konu eşlemelerini koru
        const cloudQuestions =
          !cloudCatalogHasSubtopics && !cloudHasAnySubtopicId
            ? rawCloudQuestions.map((cq) => {
                const localMatch = localById.get(cq.id);
                return localMatch?.subtopicId
                  ? { ...cq, subtopicId: localMatch.subtopicId }
                  : cq;
              })
            : rawCloudQuestions;

        const cloudIds = new Set(cloudQuestions.map((q) => q.id));
        if (!isModOrAdmin) {
          const localNonActive = localContent.questions.filter(
            (q) => q.status !== 'active' && !cloudIds.has(q.id),
          );
          nextContent = { ...nextContent, questions: [...cloudQuestions, ...localNonActive] };
        } else if (cloudRole === 'admin') {
          // Recover any locally added/imported questions on this device that never reached cloud
          const unsyncedLocalQuestions = localContent.questions.filter((q) => {
            if (cloudIds.has(q.id)) return false;
            if (!isValidQuestionForCloud(q)) return false;
            const hasUnsyncedBatch = Boolean(q.batchId) && q.batchId !== cloudCatalogLastBatchId;
            const isNewerThanCloud =
              Boolean(cloudCatalogUpdatedAt) && q.updatedAt > cloudCatalogUpdatedAt;
            return hasUnsyncedBatch || isNewerThanCloud;
          });

          // Also merge any local topics/subtopics added on this device that aren't in cloud yet
          // (never resurrect empty duplicate legacy Unit 1)
          const cloudTopicIds = new Set(nextContent.topics.map((t) => t.id));
          const usedLocalTopicIds = new Set(localContent.questions.map((q) => q.topicId));
          const unsyncedLocalTopics = localContent.topics.filter(
            (t) =>
              !cloudTopicIds.has(t.id) &&
              !(isLegacyDuplicateUnit1Title(t.title) && !usedLocalTopicIds.has(t.id)),
          );
          const cloudSubtopicIds = new Set((nextContent.subtopics ?? []).map((st) => st.id));
          const unsyncedLocalSubtopics = (localContent.subtopics ?? []).filter(
            (st) => !cloudSubtopicIds.has(st.id),
          );

          if (unsyncedLocalQuestions.length > 0 || unsyncedLocalTopics.length > 0) {
            recoveredLocalQuestionsCount = unsyncedLocalQuestions.length;
            nextContent = {
              ...nextContent,
              topics: [...nextContent.topics, ...unsyncedLocalTopics],
              subtopics: [...(nextContent.subtopics ?? []), ...unsyncedLocalSubtopics],
              questions: [...cloudQuestions, ...unsyncedLocalQuestions],
              lastBatchId: localContent.lastBatchId ?? nextContent.lastBatchId,
              updatedAt: new Date().toISOString(),
            };
            await pushAdminContentFull(nextContent);
          } else {
            nextContent = {
              ...nextContent,
              subtopics: [...(nextContent.subtopics ?? []), ...unsyncedLocalSubtopics],
              questions: cloudQuestions,
            };
          }
        } else {
          nextContent = { ...nextContent, questions: cloudQuestions };
        }

        writeSyncMeta({
          catalogUpdatedAt: cloudCatalogUpdatedAt || syncMeta.catalogUpdatedAt,
          catalogLastBatchId: cloudCatalogLastBatchId || syncMeta.catalogLastBatchId,
          questionsScope: isModOrAdmin ? 'all' : 'active',
          questionsSyncedAt: Date.now(),
          questionsCount: nextContent.questions.length,
        });
      } else if (cloudRole === 'admin') {
        await pushAdminContentFull(localContent);
        try {
          await bootstrapTelemetryOnly(localContent.questions, localTelemetry.questionTelemetry);
        } catch (telErr) {
          recordSyncError('telemetry-bootstrap', telErr);
        }
        recoveredLocalQuestionsCount = localContent.questions.length;
      }
    } catch (err) {
      recordSyncError('questions', err);
    }
  }

  // Mükerrer boş eski "Ünite 1: Temel İktisadi Kavramlar ve Üretim Olanakları" başlığını temizle ve yönetici ise buluta yaz
  const prunedCatalog = pruneEmptyDuplicateLegacyTopics(nextContent);
  if (prunedCatalog.removedTopicIds.length > 0) {
    nextContent = {
      ...prunedCatalog.content,
      updatedAt: new Date().toISOString(),
    };
    if (cloudRole === 'admin' && !quotaExceeded) {
      try {
        await pushAdminCatalog(nextContent);
        writeSyncMeta({
          catalogUpdatedAt: nextContent.updatedAt,
          catalogLastBatchId: nextContent.lastBatchId ?? syncMeta.catalogLastBatchId,
        });
        markLegacyUnit1CleanupDone();
      } catch (err) {
        recordSyncError('catalog/primary-cleanup', err);
      }
    }
  } else if (cloudRole === 'admin' && !quotaExceeded) {
    markLegacyUnit1CleanupDone();
  }

  // 4. Load User Isolated Progress subcollections & perform Lossless Field-Level Merge
  const cloudQuestionProgress: Record<string, QuestionProgressRecord> = {};
  const cloudTopicProgress: Record<string, TopicProgressRecord> = {};
  const cloudDailyActivity: Record<string, DailyActivityRecord> = {};
  let progressLoadedFromCloud = false;

  if (!quotaExceeded) {
    try {
      const [qpSnaps, tpSnaps, daSnaps] = await Promise.all([
        getDocs(query(collection(db, 'users', user.uid, 'questionProgress'), limit(2000))),
        getDocs(query(collection(db, 'users', user.uid, 'topicProgress'), limit(300))),
        getDocs(query(collection(db, 'users', user.uid, 'dailyActivity'), limit(365))),
      ]);
      progressLoadedFromCloud = true;

      qpSnaps.forEach((d) => {
        const r = d.data();
        cloudQuestionProgress[d.id] = {
          status: r.status === 'correct' || r.status === 'wrong' ? r.status : 'unseen',
          attempts: Number(r.attempts ?? 0),
          correctCount: Number(r.correctCount ?? 0),
          wrongCount: Number(r.wrongCount ?? 0),
          markedForReview: Boolean(r.markedForReview),
          totalTimeSeconds: Number(r.totalTimeSeconds ?? 0),
          lastSolvedAt: tsToIso(r.lastSolvedAt),
          updatedAt: tsToIso(r.updatedAt),
        };
      });

      tpSnaps.forEach((d) => {
        const r = d.data();
        cloudTopicProgress[d.id] = {
          summaryRead: Boolean(r.summaryRead),
          summaryReadCount: Number(r.summaryReadCount ?? 0),
          lastStudiedAt: tsToIso(r.lastStudiedAt),
          notes: typeof r.notes === 'string' ? r.notes : undefined,
          itemMarks: sanitizeNoteItemMarks(r.itemMarks),
        };
      });

      daSnaps.forEach((d) => {
        const r = d.data();
        cloudDailyActivity[d.id] = {
          solvedCount: Number(r.solvedCount ?? 0),
          correctCount: Number(r.correctCount ?? 0),
          wrongCount: Number(r.wrongCount ?? 0),
          timeSpentSeconds: Number(r.timeSpentSeconds ?? 0),
        };
      });
    } catch (err) {
      recordSyncError(`users/${user.uid}/progress`, err);
    }
  }

  const mergeRes = progressLoadedFromCloud
    ? mergeProgressStores(localProgress, {
        questionProgress: cloudQuestionProgress,
        topicProgress: cloudTopicProgress,
        dailyActivity: cloudDailyActivity,
      })
    : {
        mergedStore: localProgress,
        questionsAdded: 0,
        questionsUpdatedFromBackup: 0,
      };

  // Push any local-only or newer-local progress items up to Firestore in batches
  if (!quotaExceeded && progressLoadedFromCloud) {
    try {
      await pushMergedProgressDelta(
        user.uid,
        mergeRes.mergedStore,
        cloudQuestionProgress,
        cloudTopicProgress,
        cloudDailyActivity,
      );
    } catch (err) {
      recordSyncError(`users/${user.uid}/progress-push`, err);
    }
  }

  // 5. Load Telemetry & Feedbacks
  const nextQuestionTelemetry: Record<string, QuestionTelemetryRecord> = {
    ...localTelemetry.questionTelemetry,
  };
  let nextFeedbacks: QuestionFeedback[] = [...localTelemetry.feedbacks];

  if (!quotaExceeded) {
    try {
      const telSnaps = await getDocs(query(collection(db, 'telemetry'), limit(250)));
      telSnaps.forEach((d) => {
        const r = d.data();
        nextQuestionTelemetry[d.id] = {
          questionId: d.id,
          totalAttempts: Number(r.totalAttempts ?? 0),
          correctCount: Number(r.correctCount ?? 0),
          wrongCount: Number(r.wrongCount ?? 0),
          optionDistribution: r.optionDistribution as Record<OptionKey, number>,
          hintUsedCount: Number(r.hintUsedCount ?? 0),
          avgTimeSeconds: Number(r.avgTimeSeconds ?? 0),
          calculatedDifficulty: r.calculatedDifficulty as QuestionTelemetryRecord['calculatedDifficulty'],
          updatedAt: tsToIso(r.updatedAt),
        };
      });
    } catch (err) {
      recordSyncError('telemetry', err);
    }
  }

  if (!quotaExceeded) {
    try {
      const fbQuery = isModOrAdmin
        ? query(collection(db, 'feedbacks'), limit(100))
        : query(collection(db, 'feedbacks'), where('userId', '==', user.uid), limit(100));
      const fbSnaps = await getDocs(fbQuery);
      if (!fbSnaps.empty) {
        nextFeedbacks = fbSnaps.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            questionId: String(r.questionId ?? ''),
            userId: String(r.userId ?? ''),
            username: String(r.username ?? ''),
            reason: r.reason as QuestionFeedback['reason'],
            note: typeof r.note === 'string' ? r.note : undefined,
            status: r.status as QuestionFeedback['status'],
            createdAt: tsToIso(r.createdAt),
          };
        });
      }
    } catch (err) {
      recordSyncError('feedbacks', err);
    }
  }

  // 6. Load Leaderboard, Support Tickets, and (if Admin) Audit Logs
  let leaderboard: LeaderboardEntry[] = [...localCommunity.leaderboard];
  let supportTickets: SupportTicket[] = [...localCommunity.supportTickets];
  let auditLogs: AuditLogEntry[] = [...localCommunity.auditLogs];

  if (!quotaExceeded) {
    try {
      const lbSnaps = await getDocs(query(collection(db, 'leaderboard'), limit(100)));
      if (!lbSnaps.empty) {
        const cloudLb: LeaderboardEntry[] = lbSnaps.docs.map((d) => {
          const r = d.data();
          return {
            userId: String(r.userId ?? ''),
            username: String(r.username ?? ''),
            examId: String(r.examId ?? 'kpss-a'),
            weeklyScore: Number(r.weeklyScore ?? 0),
            overallScore: Number(r.overallScore ?? 0),
            solvedCount: Number(r.solvedCount ?? 0),
            accuracyPercent: Number(r.accuracyPercent ?? 0),
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        leaderboard = cloudLb;
      }
    } catch (err) {
      recordSyncError('leaderboard', err);
    }
  }

  if (!quotaExceeded) {
    try {
      const tkQuery = isModOrAdmin
        ? query(collection(db, 'supportTickets'), limit(100))
        : query(collection(db, 'supportTickets'), where('userId', '==', user.uid), limit(100));
      const tkSnaps = await getDocs(tkQuery);
      if (!tkSnaps.empty) {
        supportTickets = tkSnaps.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            userId: String(r.userId ?? ''),
            username: String(r.username ?? ''),
            category: r.category as SupportTicket['category'],
            subject: String(r.subject ?? ''),
            status: r.status as SupportTicket['status'],
            escalatedToAdmin: Boolean(r.escalatedToAdmin),
            metadata: r.metadata as SupportTicket['metadata'],
            messages: Array.isArray(r.messages) ? r.messages : [],
            createdAt: tsToIso(r.createdAt),
            updatedAt: tsToIso(r.updatedAt),
          };
        });
      }
    } catch (err) {
      recordSyncError('supportTickets', err);
    }
  }

  if (!quotaExceeded && cloudRole === 'admin') {
    try {
      const audSnaps = await getDocs(query(collection(db, 'auditLogs'), limit(100)));
      if (!audSnaps.empty) {
        auditLogs = audSnaps.docs
          .map((d) => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              actorRole: r.actorRole as AuditLogEntry['actorRole'],
              actorName: String(r.actorName ?? ''),
              action: String(r.action ?? ''),
              target: String(r.target ?? ''),
              details: String(r.details ?? ''),
              createdAt: tsToIso(r.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
    } catch (err) {
      recordSyncError('auditLogs', err);
    }
  }

  if (!quotaExceeded && syncErrors.length === 0) {
    markUserSyncedNow(user.uid);
  }

  return {
    cloudRole,
    roleInfo,
    profile,
    content: nextContent,
    progress: quotaExceeded ? mergeRes.mergedStore : { ...mergeRes.mergedStore, syncQueue: [] },
    telemetry: {
      ...localTelemetry,
      questionTelemetry: nextQuestionTelemetry,
      feedbacks: nextFeedbacks,
      updatedAt: new Date().toISOString(),
    },
    preferences: mergedPrefs,
    leaderboard,
    supportTickets,
    auditLogs,
    bannedWords,
    mergedProgressStats: {
      questionsAdded: mergeRes.questionsAdded,
      questionsUpdatedFromBackup: mergeRes.questionsUpdatedFromBackup,
    },
    recoveredLocalQuestionsCount,
    syncErrors,
    quotaExceeded,
  };
}

async function bootstrapTelemetryOnly(
  questions: Question[],
  telemetryMap: Record<string, QuestionTelemetryRecord>,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const q of questions.slice(0, 200)) {
      if (!QUESTION_ID_REGEX.test(q.id)) continue;
      const tel = telemetryMap[q.id];
      if (tel) {
        batch.set(doc(db, 'telemetry', q.id), normalizeTelemetryPayload(tel));
        count++;
      }
      if (count >= 400) break;
    }
    if (count > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'telemetry');
  }
}

async function pushMergedProgressDelta(
  uid: string,
  merged: ProgressStore,
  cloudQp: Record<string, QuestionProgressRecord>,
  cloudTp: Record<string, TopicProgressRecord>,
  cloudDa: Record<string, DailyActivityRecord>,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    let ops = 0;

    for (const [qid, rec] of Object.entries(merged.questionProgress ?? {})) {
      if (!QUESTION_ID_REGEX.test(qid)) continue;
      const cloudRec = cloudQp[qid];
      if (!cloudRec || rec.updatedAt > cloudRec.updatedAt) {
        const correctCount = Math.max(0, Math.round(rec.correctCount ?? 0));
        const wrongCount = Math.max(0, Math.round(rec.wrongCount ?? 0));
        const attempts = Math.max(correctCount + wrongCount, Math.round(rec.attempts ?? 0));
        batch.set(doc(db, 'users', uid, 'questionProgress', qid), {
          questionId: qid,
          status: rec.status === 'correct' || rec.status === 'wrong' ? rec.status : 'unseen',
          attempts,
          correctCount,
          wrongCount,
          markedForReview: Boolean(rec.markedForReview),
          totalTimeSeconds: Math.min(1000000, Math.max(0, Math.round(rec.totalTimeSeconds ?? 0))),
          lastSolvedAt: tsToIso(rec.lastSolvedAt),
          updatedAt: serverTimestamp(),
        });
        ops++;
        if (ops >= 400) break;
      }
    }

    for (const [tid, rec] of Object.entries(merged.topicProgress ?? {})) {
      if (ops >= 420) break;
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(tid)) continue;
      const cloudRec = cloudTp[tid];
      if (!cloudRec || rec.lastStudiedAt > cloudRec.lastStudiedAt) {
        const payload: Record<string, unknown> = {
          topicId: tid,
          summaryRead: Boolean(rec.summaryRead),
          summaryReadCount: Math.max(0, Math.round(rec.summaryReadCount ?? 0)),
          lastStudiedAt: tsToIso(rec.lastStudiedAt),
          updatedAt: serverTimestamp(),
        };
        if (rec.notes && rec.notes.trim().length > 0) {
          payload.notes = rec.notes.slice(0, 2000);
        }
        const safeMarks = sanitizeNoteItemMarks(rec.itemMarks);
        if (safeMarks) {
          payload.itemMarks = safeMarks;
        }
        batch.set(doc(db, 'users', uid, 'topicProgress', tid), payload);
        ops++;
      }
    }

    for (const [dateKey, rec] of Object.entries(merged.dailyActivity ?? {})) {
      if (ops >= 450) break;
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateKey)) continue;
      const cloudRec = cloudDa[dateKey];
      if (!cloudRec || rec.solvedCount > cloudRec.solvedCount) {
        const correctCount = Math.max(0, Math.round(rec.correctCount));
        const wrongCount = Math.max(0, Math.round(rec.wrongCount));
        const solvedCount = correctCount + wrongCount;
        batch.set(doc(db, 'users', uid, 'dailyActivity', dateKey), {
          dateKey,
          solvedCount,
          correctCount,
          wrongCount,
          timeSpentSeconds: Math.min(86400, Math.max(0, Math.round(rec.timeSpentSeconds))),
          updatedAt: serverTimestamp(),
        });
        ops++;
      }
    }

    if (ops > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/questionProgress`);
  }
}

/* ---------------- TARGETED REALTIME / DEBOUNCED WRITERS ---------------- */

export async function pushUserProfileAndPrefs(
  uid: string,
  profile: UserProfile,
  prefs: PreferencesAndGamificationStore,
): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const path = `users/${uid}`;
  try {
    const patch: Record<string, unknown> = {
      username: sanitizeUsername(profile.username, uid),
      selectedPalette: prefs.selectedPalette,
      experienceMode: prefs.experienceMode,
      studyPrefs: prefs.studyPrefs,
      gamification: prefs.gamification,
      forceRename: Boolean(profile.forceRename),
      updatedAt: serverTimestamp(),
    };
    if (!profile.forceRename) {
      patch.forceRenameReason = '';
    }
    await updateDoc(doc(db, 'users', uid), patch);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pushQuestionProgress(
  uid: string,
  questionId: string,
  rec: QuestionProgressRecord,
): Promise<void> {
  if (!QUESTION_ID_REGEX.test(questionId)) return;
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Quota limit exceeded');
  }
  const path = `users/${uid}/questionProgress/${questionId}`;
  try {
    const correctCount = Math.min(10000, Math.max(0, Math.round(rec.correctCount ?? 0)));
    const wrongCount = Math.min(10000, Math.max(0, Math.round(rec.wrongCount ?? 0)));
    const attempts = Math.min(
      10000,
      Math.max(correctCount + wrongCount, Math.round(rec.attempts ?? 0)),
    );
    await setDoc(doc(db, 'users', uid, 'questionProgress', questionId), {
      questionId,
      status: rec.status === 'correct' || rec.status === 'wrong' ? rec.status : 'unseen',
      attempts,
      correctCount,
      wrongCount,
      markedForReview: Boolean(rec.markedForReview),
      totalTimeSeconds: Math.min(1000000, Math.max(0, Math.round(rec.totalTimeSeconds ?? 0))),
      lastSolvedAt: tsToIso(rec.lastSolvedAt),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushTopicProgress(
  uid: string,
  topicId: string,
  rec: TopicProgressRecord,
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(topicId)) return;
  if (isFirestoreQuotaCooldownActive()) return;
  const path = `users/${uid}/topicProgress/${topicId}`;
  try {
    const payload: Record<string, unknown> = {
      topicId,
      summaryRead: Boolean(rec.summaryRead),
      summaryReadCount: Math.max(0, Math.round(rec.summaryReadCount)),
      lastStudiedAt: rec.lastStudiedAt,
      updatedAt: serverTimestamp(),
    };
    if (rec.notes && rec.notes.trim().length > 0) {
      payload.notes = rec.notes.slice(0, 2000);
    }
    const safeMarks = sanitizeNoteItemMarks(rec.itemMarks);
    if (safeMarks) {
      payload.itemMarks = safeMarks;
    }
    await setDoc(doc(db, 'users', uid, 'topicProgress', topicId), payload);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushDailyActivity(
  uid: string,
  dateKey: string,
  rec: DailyActivityRecord,
): Promise<void> {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateKey)) return;
  if (isFirestoreQuotaCooldownActive()) return;
  const path = `users/${uid}/dailyActivity/${dateKey}`;
  try {
    const correctCount = Math.max(0, Math.round(rec.correctCount));
    const wrongCount = Math.max(0, Math.round(rec.wrongCount));
    await setDoc(doc(db, 'users', uid, 'dailyActivity', dateKey), {
      dateKey,
      solvedCount: correctCount + wrongCount,
      correctCount,
      wrongCount,
      timeSpentSeconds: Math.min(86400, Math.max(0, Math.round(rec.timeSpentSeconds))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function incrementCloudTelemetry(params: {
  questionId: string;
  selectedOption: OptionKey;
  isCorrect: boolean;
  elapsedSeconds: number;
  hintUsed: boolean;
  policy: PoolMixingPolicy;
}): Promise<void> {
  const { questionId, selectedOption, isCorrect, elapsedSeconds, hintUsed, policy } = params;
  if (!QUESTION_ID_REGEX.test(questionId)) return;
  if (isFirestoreQuotaCooldownActive()) return;
  const path = `telemetry/${questionId}`;
  const ref = doc(db, 'telemetry', questionId);
  try {
    const snap = await getDoc(ref);
    const clampedElapsed = Math.min(3600, Math.max(1, Math.round(elapsedSeconds)));
    if (!snap.exists()) {
      const dist: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
      dist[selectedOption] = 1;
      const draft: QuestionTelemetryRecord = {
        questionId,
        totalAttempts: 1,
        correctCount: isCorrect ? 1 : 0,
        wrongCount: isCorrect ? 0 : 1,
        optionDistribution: dist,
        hintUsedCount: hintUsed ? 1 : 0,
        avgTimeSeconds: clampedElapsed,
        calculatedDifficulty: 'unrated',
        updatedAt: new Date().toISOString(),
      };
      draft.calculatedDifficulty = calculateDynamicDifficulty(draft, policy);
      await setDoc(ref, {
        ...draft,
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = snap.data();
      const prevTotal = Number(prev.totalAttempts ?? 0);
      const prevCorrect = Number(prev.correctCount ?? 0);
      const prevWrong = Number(prev.wrongCount ?? 0);
      const prevHint = Number(prev.hintUsedCount ?? 0);
      const prevAvg = Number(prev.avgTimeSeconds ?? 0);
      const prevDist = (prev.optionDistribution ?? {
        A: 0,
        B: 0,
        C: 0,
        D: 0,
        E: 0,
      }) as Record<OptionKey, number>;

      const totalAttempts = prevTotal + 1;
      const nextDist: Record<OptionKey, number> = {
        A: Number(prevDist.A ?? 0),
        B: Number(prevDist.B ?? 0),
        C: Number(prevDist.C ?? 0),
        D: Number(prevDist.D ?? 0),
        E: Number(prevDist.E ?? 0),
      };
      nextDist[selectedOption] += 1;

      const draft: QuestionTelemetryRecord = {
        questionId,
        totalAttempts,
        correctCount: prevCorrect + (isCorrect ? 1 : 0),
        wrongCount: prevWrong + (isCorrect ? 0 : 1),
        optionDistribution: nextDist,
        hintUsedCount: prevHint + (hintUsed ? 1 : 0),
        avgTimeSeconds: Math.min(
          3600,
          Math.max(0, Math.round((prevAvg * prevTotal + clampedElapsed) / totalAttempts)),
        ),
        calculatedDifficulty: 'unrated',
        updatedAt: new Date().toISOString(),
      };
      draft.calculatedDifficulty = calculateDynamicDifficulty(draft, policy);

      await updateDoc(ref, {
        totalAttempts: draft.totalAttempts,
        correctCount: draft.correctCount,
        wrongCount: draft.wrongCount,
        optionDistribution: draft.optionDistribution,
        hintUsedCount: draft.hintUsedCount,
        avgTimeSeconds: draft.avgTimeSeconds,
        calculatedDifficulty: draft.calculatedDifficulty,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushLeaderboardScore(
  uid: string,
  entry: LeaderboardEntry,
  isAdmin: boolean,
): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const entryId = `${uid}_${entry.examId}`;
  const path = `leaderboard/${entryId}`;
  const ref = doc(db, 'leaderboard', entryId);
  try {
    const snap = await getDoc(ref);
    const username = sanitizeUsername(entry.username, uid);
    if (!snap.exists()) {
      const cap = isAdmin ? 1000000 : 300;
      await setDoc(ref, {
        entryId,
        userId: uid,
        username,
        examId: entry.examId,
        weeklyScore: Math.min(cap, Math.max(0, Math.round(entry.weeklyScore))),
        overallScore: Math.min(cap, Math.max(0, Math.round(entry.overallScore))),
        solvedCount: Math.max(0, Math.round(entry.solvedCount)),
        accuracyPercent: Math.min(100, Math.max(0, Math.round(entry.accuracyPercent))),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = snap.data();
      const prevWeekly = Number(prev.weeklyScore ?? 0);
      const prevOverall = Number(prev.overallScore ?? 0);
      const prevSolved = Number(prev.solvedCount ?? 0);

      const nextWeekly = isAdmin
        ? Math.max(0, Math.round(entry.weeklyScore))
        : Math.min(prevWeekly + 300, Math.max(prevWeekly, Math.round(entry.weeklyScore)));
      const nextOverall = isAdmin
        ? Math.max(0, Math.round(entry.overallScore))
        : Math.min(prevOverall + 300, Math.max(prevOverall, Math.round(entry.overallScore)));
      const nextSolved = isAdmin
        ? Math.max(0, Math.round(entry.solvedCount))
        : Math.min(prevSolved + 20, Math.max(prevSolved, Math.round(entry.solvedCount)));

      await updateDoc(ref, {
        username,
        weeklyScore: nextWeekly,
        overallScore: nextOverall,
        solvedCount: nextSolved,
        accuracyPercent: Math.min(100, Math.max(0, Math.round(entry.accuracyPercent))),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushNewFeedback(uid: string, fb: QuestionFeedback): Promise<void> {
  const path = `feedbacks/${fb.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: fb.id,
      questionId: fb.questionId,
      userId: uid,
      username: sanitizeUsername(fb.username, uid),
      reason: fb.reason,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (fb.note && fb.note.trim().length > 0) {
      payload.note = fb.note.trim().slice(0, 1000);
    }
    await setDoc(doc(db, 'feedbacks', fb.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function pushNewSupportTicket(uid: string, ticket: SupportTicket): Promise<void> {
  const path = `supportTickets/${ticket.id}`;
  try {
    await setDoc(doc(db, 'supportTickets', ticket.id), {
      id: ticket.id,
      userId: uid,
      username: sanitizeUsername(ticket.username, uid),
      category: ticket.category,
      subject: ticket.subject.slice(0, 140),
      status: 'open',
      escalatedToAdmin: false,
      metadata: ticket.metadata,
      messages: ticket.messages.slice(0, 1),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function pushSupportTicketUpdate(
  ticket: SupportTicket,
  isModOrAdmin: boolean,
): Promise<void> {
  const path = `supportTickets/${ticket.id}`;
  try {
    const ref = doc(db, 'supportTickets', ticket.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (isModOrAdmin) {
      await updateDoc(ref, {
        messages: ticket.messages.slice(0, 100),
        status: ticket.status,
        escalatedToAdmin: Boolean(ticket.escalatedToAdmin),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        messages: ticket.messages.slice(0, 100),
        status: ticket.status === 'resolved' ? 'resolved' : 'open',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pushAuditLog(uid: string, entry: AuditLogEntry): Promise<void> {
  if (entry.actorRole !== 'admin' && entry.actorRole !== 'moderator') return;
  const path = `auditLogs/${entry.id}`;
  try {
    await setDoc(doc(db, 'auditLogs', entry.id), {
      id: entry.id,
      actorUid: uid,
      actorRole: entry.actorRole,
      actorName: entry.actorName.slice(0, 64),
      action: entry.action.slice(0, 80),
      target: entry.target.slice(0, 120),
      details: entry.details.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function pushAdminCatalog(content: ContentStore): Promise<void> {
  const path = 'catalog/primary';
  const basePayload: Record<string, unknown> = {
    catalogId: 'primary',
    schemaVersion: Math.max(1, Math.min(100, Math.round(content.schemaVersion || 1))),
    exams: stripUndefinedDeep(content.exams.slice(0, 50)),
    subjects: stripUndefinedDeep(content.subjects.slice(0, 100)),
    topics: stripUndefinedDeep(content.topics.slice(0, 500)),
    summaries: serializeSummariesForFirestore(content.summaries),
    updatedAt: serverTimestamp(),
  };
  if (content.lastBatchId && content.lastBatchId.trim().length > 0) {
    basePayload.lastBatchId = truncateUtf8Bytes(content.lastBatchId.trim(), 80);
  }
  const normalizedSubtopics = stripUndefinedDeep((content.subtopics ?? []).slice(0, 2000));
  const fullPayload: Record<string, unknown> = {
    ...basePayload,
    subtopics: normalizedSubtopics,
  };

  try {
    await setDoc(doc(db, 'catalog', 'primary'), fullPayload);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      console.warn(
        'Firestore catalog/primary tam yükleme yetki hatası verdi; alt konular hariç yedek katalog yüklemesi deneniyor.',
      );
      try {
        await setDoc(doc(db, 'catalog', 'primary'), basePayload);
        return;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushAdminPlatformConfig(
  prefs: PreferencesAndGamificationStore,
  bannedWords: string[],
): Promise<void> {
  const path = 'platformConfig/primary';
  try {
    await setDoc(doc(db, 'platformConfig', 'primary'), {
      configId: 'primary',
      schemaVersion: Math.max(1, Math.min(100, Math.round(prefs.schemaVersion || 1))),
      experienceMode: prefs.experienceMode,
      poolPolicy: stripUndefinedDeep(prefs.poolPolicy),
      featureFlags: stripUndefinedDeep(prefs.featureFlags),
      bannedWords: bannedWords.slice(0, 500),
      customThemeTokens: stripUndefinedDeep(prefs.customThemeTokens ?? {}),
      customToneDictionary: stripUndefinedDeep(prefs.customToneDictionary ?? {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface AdminContentPushResult {
  uploadedCount: number;
  skippedCount: number;
  deletedCount: number;
}

async function runPushAdminContentFull(
  content: ContentStore,
  options?: { pruneRemoved?: boolean },
): Promise<AdminContentPushResult> {
  await pushAdminCatalog(content);
  let uploadedCount = 0;
  let skippedCount = 0;
  let deletedCount = 0;

  try {
    // Always ensure we have an authoritative scan of ALL cloud questions (active + flagged + retired)
    // before choosing between batch.update (preserves createdAt) and batch.set (create).
    if (options?.pruneRemoved || !knownCloudQuestionsFullyScanned) {
      await fetchAllCloudQuestions(true);
    }

    const validQuestions: Question[] = [];
    const changedQuestions: Question[] = [];
    for (const q of content.questions) {
      if (isValidQuestionForCloud(q)) {
        validQuestions.push(q);
        const sig = computeQuestionSignature(q);
        if (options?.pruneRemoved || knownCloudQuestionSigMap.get(q.id) !== sig) {
          changedQuestions.push(q);
        }
      } else {
        skippedCount++;
      }
    }

    // Chunked batches of up to 200 docs (writes only new/modified questions to conserve quota)
    let omitSubtopicIdFallback = false;
    let refreshedOnceForDrift = false;
    for (let i = 0; i < changedQuestions.length; i += 200) {
      const slice = changedQuestions.slice(i, i + 200);
      const commitSlice = async (omitSubtopic: boolean) => {
        const batch = writeBatch(db);
        for (const q of slice) {
          const ref = doc(db, 'questions', q.id);
          if (knownCloudQuestionIds.has(q.id)) {
            // Update without modifying createdAt so firestore.rules createdAt immutability always passes
            batch.update(ref, sanitizeQuestionForPatch(q, { omitSubtopicId: omitSubtopic }));
          } else {
            batch.set(ref, sanitizeQuestionForCreate(q, { omitSubtopicId: omitSubtopic }));
          }
        }
        await batch.commit();
      };

      const sliceHasSubtopic = slice.some((q) => Boolean(q.subtopicId));
      try {
        await commitSlice(omitSubtopicIdFallback);
      } catch (batchErr) {
        // Recover once if local knownCloudQuestionIds drifted from Firestore (e.g., concurrent tab/device edit)
        if (!refreshedOnceForDrift && (isPermissionDeniedError(batchErr) || isNotFoundError(batchErr))) {
          refreshedOnceForDrift = true;
          await fetchAllCloudQuestions(true);
          try {
            await commitSlice(omitSubtopicIdFallback);
          } catch (retryErr) {
            if (!omitSubtopicIdFallback && sliceHasSubtopic && isPermissionDeniedError(retryErr)) {
              omitSubtopicIdFallback = true;
              console.warn(
                'Firestore questions kuralı "subtopicId" alanını reddetti; sorular subtopicId hariç yayınlanıyor.',
              );
              await commitSlice(true);
            } else {
              throw retryErr;
            }
          }
        } else if (!omitSubtopicIdFallback && sliceHasSubtopic && isPermissionDeniedError(batchErr)) {
          omitSubtopicIdFallback = true;
          console.warn(
            'Firestore questions kuralı "subtopicId" alanını reddetti; sorular subtopicId hariç yayınlanıyor.',
          );
          await commitSlice(true);
        } else {
          throw batchErr;
        }
      }

      uploadedCount += slice.length;
      for (const q of slice) {
        knownCloudQuestionIds.add(q.id);
        if (!omitSubtopicIdFallback || !q.subtopicId) {
          knownCloudQuestionSigMap.set(q.id, computeQuestionSignature(q));
        }
      }
    }

    // In explicit full-replace mode, remove cloud docs that are no longer in content.questions
    if (options?.pruneRemoved) {
      const nextIds = new Set(validQuestions.map((q) => q.id));
      const toDelete = Array.from(knownCloudQuestionIds).filter((id) => !nextIds.has(id));
      for (let i = 0; i < toDelete.length; i += 200) {
        const slice = toDelete.slice(i, i + 200);
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, 'questions', id));
          deletedCount++;
        }
        await batch.commit();
        for (const id of slice) {
          knownCloudQuestionIds.delete(id);
          knownCloudCreatedAtMap.delete(id);
          knownCloudQuestionSigMap.delete(id);
        }
      }
    }

    writeSyncMeta({
      catalogUpdatedAt: content.updatedAt,
      catalogLastBatchId: content.lastBatchId ?? '',
      questionsScope: 'all',
      questionsSyncedAt: Date.now(),
      questionsCount: validQuestions.length,
    });

    return { uploadedCount, skippedCount, deletedCount };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
    }
    handleFirestoreError(err, OperationType.WRITE, 'questions');
  }
}

export function pushAdminContentFull(
  content: ContentStore,
  options?: { pruneRemoved?: boolean },
): Promise<AdminContentPushResult> {
  const nextRun = adminContentPushQueue
    .catch(() => undefined)
    .then(() => runPushAdminContentFull(content, options));
  adminContentPushQueue = nextRun.catch(() => undefined);
  return nextRun;
}

export async function deleteCloudAccountData(uid: string): Promise<void> {
  try {
    const subcollections = ['questionProgress', 'topicProgress', 'dailyActivity'] as const;
    for (const sub of subcollections) {
      const snaps = await getDocs(query(collection(db, 'users', uid, sub), limit(500)));
      if (!snaps.empty) {
        const batch = writeBatch(db);
        snaps.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    const lbSnaps = await getDocs(
      query(collection(db, 'leaderboard'), where('userId', '==', uid), limit(50)),
    );
    if (!lbSnaps.empty) {
      const batch = writeBatch(db);
      lbSnaps.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

/* ---------------- ADMIN KULLANICI & SORU İSTATİSTİKLERİ ---------------- */

export interface AdminUserStatRow {
  userId: string;
  username: string;
  email: string;
  role: UserRole;
  tier: 'free' | 'premium';
  status: 'active' | 'restricted';
  hasSolvedAny: boolean;
  totalSolved: number;
  uniqueQuestionsSolved: number;
  correctCount: number;
  wrongCount: number;
  accuracyPercent: number | null;
  kpssNet: number;
  timeSpentSeconds: number;
  activeDays: number;
  todaySolved: number;
  last7dSolved: number;
  last30dSolved: number;
  currentStreak: number;
  longestStreak: number;
  lastActiveDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCloudAnalyticsSnapshot {
  totalRegisteredUsers: number;
  activeSolversCount: number;
  activeTodayUsers: number;
  activeLast7dUsers: number;
  activeLast30dUsers: number;
  totalPlatformAttempts: number;
  totalPlatformCorrect: number;
  totalPlatformWrong: number;
  platformAccuracyPercent: number | null;
  totalPlatformStudySeconds: number;
  users: AdminUserStatRow[];
  questionTelemetry: Record<string, QuestionTelemetryRecord>;
  fetchedAt: string;
}

function utcDateKeyOffset(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

/**
 * Admin Stüdyosu için tek seferlik (quota dostu) canlı bulut istatistik okuyucusu:
 * - Kayıtlı tüm kullanıcıları (`users`), sıralama kayıtlarını (`leaderboard`),
 *   tüm soru telemetrilerini (`telemetry`) ve her kullanıcının günlük aktivite / tekil soru
 *   özetlerini okur.
 */
export async function fetchAdminCloudAnalytics(
  forceRefresh = false,
): Promise<AdminCloudAnalyticsSnapshot> {
  if (forceRefresh) {
    resetFirestoreQuotaCooldown();
  }
  if (
    !forceRefresh &&
    cachedAdminAnalytics &&
    Date.now() - cachedAdminAnalytics.fetchedAtMs < ADMIN_ANALYTICS_CACHE_TTL_MS
  ) {
    return cachedAdminAnalytics.snapshot;
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Quota limit exceeded');
  }

  let usersSnap;
  let leaderboardSnap;
  let telemetrySnap;
  let adminsSnap;
  let moderatorsSnap;
  try {
    [usersSnap, leaderboardSnap, telemetrySnap, adminsSnap, moderatorsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(500))),
      getDocs(query(collection(db, 'leaderboard'), limit(500))),
      getDocs(query(collection(db, 'telemetry'), limit(500))),
      getDocs(query(collection(db, 'admins'), limit(200))).catch(() => null),
      getDocs(query(collection(db, 'moderators'), limit(200))).catch(() => null),
    ]);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
    }
    throw err;
  }

  const adminUidSet = new Set<string>();
  const moderatorUidSet = new Set<string>();
  adminsSnap?.forEach((d) => adminUidSet.add(d.id));
  moderatorsSnap?.forEach((d) => moderatorUidSet.add(d.id));

  // Leaderboard verilerini userId bazında topla
  const lbByUser = new Map<
    string,
    { solvedCount: number; accuracyPercent: number; overallScore: number }
  >();
  leaderboardSnap.forEach((d) => {
    const data = d.data();
    const uid = typeof data.userId === 'string' ? data.userId : '';
    if (!uid) return;
    const prev = lbByUser.get(uid);
    const solved = typeof data.solvedCount === 'number' ? data.solvedCount : 0;
    const acc = typeof data.accuracyPercent === 'number' ? data.accuracyPercent : 0;
    const score = typeof data.overallScore === 'number' ? data.overallScore : 0;
    if (!prev || solved > prev.solvedCount) {
      lbByUser.set(uid, { solvedCount: solved, accuracyPercent: acc, overallScore: score });
    }
  });

  // Global soru telemetrisini topla
  const questionTelemetry: Record<string, QuestionTelemetryRecord> = {};
  telemetrySnap.forEach((d) => {
    const r = d.data();
    const dist = (r.optionDistribution ?? {}) as Partial<Record<OptionKey, number>>;
    questionTelemetry[d.id] = {
      questionId: d.id,
      totalAttempts: typeof r.totalAttempts === 'number' ? r.totalAttempts : 0,
      correctCount: typeof r.correctCount === 'number' ? r.correctCount : 0,
      wrongCount: typeof r.wrongCount === 'number' ? r.wrongCount : 0,
      optionDistribution: {
        A: typeof dist.A === 'number' ? dist.A : 0,
        B: typeof dist.B === 'number' ? dist.B : 0,
        C: typeof dist.C === 'number' ? dist.C : 0,
        D: typeof dist.D === 'number' ? dist.D : 0,
        E: typeof dist.E === 'number' ? dist.E : 0,
      },
      hintUsedCount: typeof r.hintUsedCount === 'number' ? r.hintUsedCount : 0,
      avgTimeSeconds: typeof r.avgTimeSeconds === 'number' ? r.avgTimeSeconds : 0,
      calculatedDifficulty:
        r.calculatedDifficulty === 'easy' ||
        r.calculatedDifficulty === 'medium' ||
        r.calculatedDifficulty === 'hard'
          ? r.calculatedDifficulty
          : 'unrated',
      updatedAt: tsToIso(r.updatedAt),
    };
  });

  const todayKey = utcDateKeyOffset(0);
  const cutoff7d = utcDateKeyOffset(6);
  const cutoff30d = utcDateKeyOffset(29);

  const userDocs = usersSnap.docs;
  const userRows: AdminUserStatRow[] = [];

  // Quota ve performans dostu: kullanıcı alt koleksiyonlarını 8'erli gruplarla oku (en fazla 100 kullanıcı)
  const MAX_DETAILED_USERS = 100;
  const CHUNK_SIZE = 8;

  for (let i = 0; i < userDocs.length; i += CHUNK_SIZE) {
    const slice = userDocs.slice(i, i + CHUNK_SIZE);
    const chunkRows = await Promise.all(
      slice.map(async (userDoc, offsetIdx) => {
        const globalIdx = i + offsetIdx;
        const uid = userDoc.id;
        const data = userDoc.data();
        const gam = (data.gamification ?? {}) as {
          currentStreak?: number;
          longestStreak?: number;
          lastActiveDate?: string;
        };
        const lb = lbByUser.get(uid);

        let totalSolved = 0;
        let correctCount = 0;
        let wrongCount = 0;
        let timeSpentSeconds = 0;
        let activeDays = 0;
        let todaySolved = 0;
        let last7dSolved = 0;
        let last30dSolved = 0;
        let latestActivityKey: string | undefined;
        let uniqueQuestionsSolved = 0;

        if (globalIdx < MAX_DETAILED_USERS) {
          try {
            const [daSnap, qpCountSnap] = await Promise.all([
              getDocs(query(collection(db, 'users', uid, 'dailyActivity'), limit(365))),
              getCountFromServer(
                query(collection(db, 'users', uid, 'questionProgress'), where('attempts', '>', 0)),
              ),
            ]);

            uniqueQuestionsSolved = qpCountSnap.data().count ?? 0;

            daSnap.forEach((dayDoc) => {
              const dr = dayDoc.data();
              const dk = dayDoc.id;
              const c = typeof dr.correctCount === 'number' ? Math.max(0, dr.correctCount) : 0;
              const w = typeof dr.wrongCount === 'number' ? Math.max(0, dr.wrongCount) : 0;
              const s = Math.max(
                c + w,
                typeof dr.solvedCount === 'number' ? Math.max(0, dr.solvedCount) : 0,
              );
              const tSec =
                typeof dr.timeSpentSeconds === 'number' ? Math.max(0, dr.timeSpentSeconds) : 0;
              totalSolved += s;
              correctCount += c;
              wrongCount += w;
              timeSpentSeconds += tSec;
              if (s > 0) {
                activeDays++;
                if (!latestActivityKey || dk > latestActivityKey) {
                  latestActivityKey = dk;
                }
                if (dk === todayKey) todaySolved += s;
                if (dk >= cutoff7d) last7dSolved += s;
                if (dk >= cutoff30d) last30dSolved += s;
              }
            });
          } catch {
            // Alt koleksiyon okunamazsa leaderboard verisine düş
          }
        }

        const effectiveSolved = Math.max(totalSolved, lb?.solvedCount ?? 0, uniqueQuestionsSolved);
        const hasSolvedAny = effectiveSolved > 0;
        const accuracyPercent =
          totalSolved > 0
            ? Math.round((correctCount / totalSolved) * 100)
            : lb && lb.solvedCount > 0
              ? lb.accuracyPercent
              : null;
        const kpssNet =
          totalSolved > 0 ? Number((correctCount - wrongCount / 4).toFixed(2)) : 0;

        const lastActiveDate =
          latestActivityKey ??
          (typeof gam.lastActiveDate === 'string' && gam.lastActiveDate.length >= 10
            ? gam.lastActiveDate
            : undefined);

        const rawEmail = typeof data.email === 'string' ? data.email : '—';
        const effectiveRole: UserRole =
          adminUidSet.has(uid) || isBootstrappedAdminEmail(rawEmail)
            ? 'admin'
            : moderatorUidSet.has(uid)
              ? 'moderator'
              : data.role === 'admin' || data.role === 'moderator'
                ? data.role
                : 'student';

        return {
          userId: uid,
          username: typeof data.username === 'string' ? data.username : uid.slice(0, 12),
          email: rawEmail,
          role: effectiveRole,
          tier: data.tier === 'premium' ? ('premium' as const) : ('free' as const),
          status: data.status === 'restricted' ? ('restricted' as const) : ('active' as const),
          hasSolvedAny,
          totalSolved: effectiveSolved,
          uniqueQuestionsSolved: Math.max(uniqueQuestionsSolved, lb?.solvedCount ?? 0),
          correctCount,
          wrongCount,
          accuracyPercent,
          kpssNet,
          timeSpentSeconds,
          activeDays,
          todaySolved,
          last7dSolved,
          last30dSolved,
          currentStreak: typeof gam.currentStreak === 'number' ? gam.currentStreak : 0,
          longestStreak: typeof gam.longestStreak === 'number' ? gam.longestStreak : 0,
          lastActiveDate,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } satisfies AdminUserStatRow;
      }),
    );
    userRows.push(...chunkRows);
  }

  userRows.sort((a, b) => {
    if (b.totalSolved !== a.totalSolved) return b.totalSolved - a.totalSolved;
    return b.createdAt.localeCompare(a.createdAt);
  });

  let activeSolversCount = 0;
  let activeTodayUsers = 0;
  let activeLast7dUsers = 0;
  let activeLast30dUsers = 0;
  let totalPlatformAttempts = 0;
  let totalPlatformCorrect = 0;
  let totalPlatformWrong = 0;
  let totalPlatformStudySeconds = 0;

  for (const u of userRows) {
    if (u.hasSolvedAny) activeSolversCount++;
    if (u.todaySolved > 0) activeTodayUsers++;
    if (u.last7dSolved > 0) activeLast7dUsers++;
    if (u.last30dSolved > 0) activeLast30dUsers++;
    totalPlatformAttempts += u.totalSolved;
    totalPlatformCorrect += u.correctCount;
    totalPlatformWrong += u.wrongCount;
    totalPlatformStudySeconds += u.timeSpentSeconds;
  }

  const judgedTotal = totalPlatformCorrect + totalPlatformWrong;
  const platformAccuracyPercent =
    judgedTotal > 0 ? Math.round((totalPlatformCorrect / judgedTotal) * 100) : null;

  const snapshotResult: AdminCloudAnalyticsSnapshot = {
    totalRegisteredUsers: userRows.length,
    activeSolversCount,
    activeTodayUsers,
    activeLast7dUsers,
    activeLast30dUsers,
    totalPlatformAttempts,
    totalPlatformCorrect,
    totalPlatformWrong,
    platformAccuracyPercent,
    totalPlatformStudySeconds,
    users: userRows,
    questionTelemetry,
    fetchedAt: new Date().toISOString(),
  };
  cachedAdminAnalytics = { snapshot: snapshotResult, fetchedAtMs: Date.now() };
  return snapshotResult;
}

export interface UpdateCloudUserPermissionsParams {
  adminUid: string;
  targetUserId: string;
  targetEmail: string;
  role: UserRole;
  tier: 'free' | 'premium';
  status: 'active' | 'restricted';
}

/**
 * Updates an existing user's role, tier, and account status in Cloud Firestore
 * and keeps the trusted RBAC collections (`admins/{uid}`, `moderators/{uid}`)
 * synchronized according to firestore.rules.
 */
export async function updateCloudUserPermissions(
  params: UpdateCloudUserPermissionsParams,
): Promise<void> {
  const { adminUid, targetUserId, targetEmail, role, tier, status } = params;

  if (!targetUserId || targetUserId.length > 128) {
    throw new Error('Geçersiz kullanıcı kimliği.');
  }
  if (targetUserId === adminUid && role !== 'admin') {
    throw new Error('Kendi yönetici yetkinizi kaldıramazsınız.');
  }
  if (targetUserId === adminUid && status !== 'active') {
    throw new Error('Kendi hesabınızı kısıtlayamazsınız.');
  }
  if (isBootstrappedAdminEmail(targetEmail) && (role !== 'admin' || status !== 'active')) {
    throw new Error('Ana yönetici hesabının yetkisi veya erişimi kaldırılamaz.');
  }

  const userRef = doc(db, 'users', targetUserId);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) {
    throw new Error('Kullanıcı kaydı Firestore veritabanında bulunamadı.');
  }
  const existingData = userSnap.data();
  const authoritativeEmail =
    typeof existingData.email === 'string' && existingData.email.includes('@')
      ? existingData.email.trim().toLowerCase()
      : targetEmail.trim().toLowerCase();

  if (isBootstrappedAdminEmail(authoritativeEmail) && (role !== 'admin' || status !== 'active')) {
    throw new Error('Ana yönetici hesabının yetkisi veya erişimi kaldırılamaz.');
  }

  // 1. Update users/{targetUserId} (preserves userId, email, createdAt per firestore.rules)
  try {
    await updateDoc(userRef, {
      role,
      tier,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
  }

  // 2. Sync trusted RBAC registry docs (admins/{uid} and moderators/{uid} disallow update, only create/delete)
  const adminDocRef = doc(db, 'admins', targetUserId);
  const modDocRef = doc(db, 'moderators', targetUserId);
  const safeEmailForRole = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authoritativeEmail)
    ? authoritativeEmail
    : `${targetUserId}@users.akademikpusula.local`;

  const [adminSnap, modSnap] = await Promise.all([getDoc(adminDocRef), getDoc(modDocRef)]);

  if (role === 'admin') {
    if (!adminSnap.exists()) {
      try {
        await setDoc(adminDocRef, {
          userId: targetUserId,
          email: safeEmailForRole,
          grantedBy: adminUid,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${targetUserId}`);
      }
    }
    if (modSnap.exists()) {
      try {
        await deleteDoc(modDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `moderators/${targetUserId}`);
      }
    }
  } else if (role === 'moderator') {
    if (!modSnap.exists()) {
      try {
        await setDoc(modDocRef, {
          userId: targetUserId,
          email: safeEmailForRole,
          grantedBy: adminUid,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `moderators/${targetUserId}`);
      }
    }
    if (adminSnap.exists() && targetUserId !== adminUid) {
      try {
        await deleteDoc(adminDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${targetUserId}`);
      }
    }
  } else {
    // student
    if (adminSnap.exists() && targetUserId !== adminUid) {
      try {
        await deleteDoc(adminDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${targetUserId}`);
      }
    }
    if (modSnap.exists()) {
      try {
        await deleteDoc(modDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `moderators/${targetUserId}`);
      }
    }
  }
}

/**
 * Admin Stüdyosu'ndan JSON ile içe aktarılan soru istatistiklerini Firestore `telemetry/{questionId}`
 * koleksiyonuna 400'lük toplu paketler hâlinde yazar ve canlı analitik önbelleğini yeniler.
 */
export async function pushAdminTelemetryBulk(
  records: QuestionTelemetryRecord[],
): Promise<{ uploadedCount: number; skippedInvalidCount: number }> {
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Firestore günlük ücretsiz kotası dolu; istatistikler yalnızca bu cihazda kaydedildi.');
  }

  const validRecords: QuestionTelemetryRecord[] = [];
  let skippedInvalidCount = 0;

  for (const rec of records) {
    if (!rec?.questionId || !QUESTION_ID_REGEX.test(rec.questionId)) {
      skippedInvalidCount++;
      continue;
    }
    validRecords.push(rec);
  }

  if (validRecords.length === 0) {
    return { uploadedCount: 0, skippedInvalidCount };
  }

  const CHUNK_SIZE = 400;
  let uploadedCount = 0;

  try {
    for (let i = 0; i < validRecords.length; i += CHUNK_SIZE) {
      const slice = validRecords.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const rec of slice) {
        batch.set(doc(db, 'telemetry', rec.questionId), normalizeTelemetryPayload(rec));
      }
      await batch.commit();
      uploadedCount += slice.length;
    }
    cachedAdminAnalytics = null;
    return { uploadedCount, skippedInvalidCount };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExhausted();
    }
    handleFirestoreError(err, OperationType.WRITE, 'telemetry');
  }
}



