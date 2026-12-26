import { calculateDynamicDifficulty } from './poolEngine';
import type {
  OptionKey,
  PoolMixingPolicy,
  Question,
  QuestionTelemetryRecord,
} from '../types';

const QUESTION_ID_REGEX = /^[a-z0-9-]+-[0-9]{4,}$/;
const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

export type TelemetryImportMode = 'replace_matched' | 'accumulate';

export type TelemetryImportSourceFormat =
  | 'analytics_report'
  | 'telemetry_store'
  | 'progress_store'
  | 'array'
  | 'record_map';

export interface ParsedTelemetryImportItem {
  record: QuestionTelemetryRecord;
  matchedInBank: boolean;
  questionTitlePreview?: string;
}

export interface ParsedTelemetryImportResult {
  sourceFormat: TelemetryImportSourceFormat;
  items: ParsedTelemetryImportItem[];
  matchedCount: number;
  unmatchedCount: number;
  zeroAttemptSkipped: number;
  invalidIdCount: number;
  totalAttemptsInFile: number;
  totalCorrectInFile: number;
  warnings: string[];
  errors: string[];
}

function toNonNegInt(value: unknown, max = 10_000_000): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.round(n));
}

function normalizeDistribution(
  rawDist: unknown,
  totalAttempts: number,
  correctCount: number,
  wrongCount: number,
  correctOption?: OptionKey,
): Record<OptionKey, number> {
  const dist: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };

  let hadValidRaw = false;
  if (rawDist && typeof rawDist === 'object' && !Array.isArray(rawDist)) {
    const obj = rawDist as Record<string, unknown>;
    for (const key of OPTION_KEYS) {
      const val = toNonNegInt(obj[key]);
      dist[key] = val;
      if (val > 0) hadValidRaw = true;
    }
  }

  if (!hadValidRaw && totalAttempts > 0) {
    const cOpt: OptionKey =
      correctOption && OPTION_KEYS.includes(correctOption) ? correctOption : 'A';
    const wOpt: OptionKey = cOpt === 'A' ? 'B' : 'A';
    dist[cOpt] = correctCount;
    dist[wOpt] = wrongCount;
  }

  const sum = dist.A + dist.B + dist.C + dist.D + dist.E;
  if (sum !== totalAttempts) {
    const diff = totalAttempts - sum;
    if (diff > 0) {
      const targetKey: OptionKey =
        correctOption && OPTION_KEYS.includes(correctOption) ? correctOption : 'A';
      dist[targetKey] += diff;
    } else {
      let remaining = -diff;
      for (const k of ['E', 'D', 'C', 'B', 'A'] as OptionKey[]) {
        const take = Math.min(dist[k], remaining);
        dist[k] -= take;
        remaining -= take;
      }
    }
  }

  return dist;
}

function extractRawEntry(
  questionIdRaw: string,
  rawObj: Record<string, unknown>,
  questionById: Map<string, Question>,
  policy: PoolMixingPolicy,
  nowIso: string,
): {
  record?: QuestionTelemetryRecord;
  invalidId?: boolean;
  zeroAttempt?: boolean;
} {
  const questionId = questionIdRaw.trim();
  if (!questionId || !QUESTION_ID_REGEX.test(questionId)) {
    return { invalidId: true };
  }

  const matchedQuestion = questionById.get(questionId);
  const rawCorrectOpt =
    typeof rawObj.correctOption === 'string' &&
    OPTION_KEYS.includes(rawObj.correctOption.toUpperCase() as OptionKey)
      ? (rawObj.correctOption.toUpperCase() as OptionKey)
      : matchedQuestion?.correctOption;

  const rawAttempts = toNonNegInt(
    rawObj.totalAttempts ?? rawObj.attempts ?? rawObj.solvedCount ?? 0,
  );
  let correctCount = toNonNegInt(rawObj.correctCount ?? rawObj.correct ?? 0);
  let wrongCount = toNonNegInt(rawObj.wrongCount ?? rawObj.wrong ?? 0);

  let totalAttempts = rawAttempts;
  if (totalAttempts === 0 && correctCount + wrongCount > 0) {
    totalAttempts = correctCount + wrongCount;
  }

  // Eğer yalnızca attempts ve accuracyPercent verilmişse doğru/yanlış sayısını türet
  if (totalAttempts > 0 && correctCount === 0 && wrongCount === 0) {
    const accPct = Number(rawObj.accuracyPercent ?? rawObj.accuracyRate);
    if (Number.isFinite(accPct) && accPct >= 0 && accPct <= 100) {
      correctCount = Math.min(totalAttempts, Math.round((totalAttempts * accPct) / 100));
      wrongCount = totalAttempts - correctCount;
    } else {
      const errPct = Number(rawObj.errorPercent ?? rawObj.errorRate);
      if (Number.isFinite(errPct) && errPct >= 0 && errPct <= 100) {
        wrongCount = Math.min(totalAttempts, Math.round((totalAttempts * errPct) / 100));
        correctCount = totalAttempts - wrongCount;
      }
    }
  }

  // correctCount + wrongCount == totalAttempts garantisi (Firestore kuralları için zorunlu)
  if (correctCount > totalAttempts) {
    totalAttempts = correctCount + wrongCount;
  }
  if (correctCount + wrongCount !== totalAttempts) {
    if (correctCount + wrongCount > totalAttempts) {
      totalAttempts = correctCount + wrongCount;
    } else {
      wrongCount = Math.max(0, totalAttempts - correctCount);
    }
  }

  if (totalAttempts === 0) {
    return { zeroAttempt: true };
  }

  const optionDistribution = normalizeDistribution(
    rawObj.optionDistribution,
    totalAttempts,
    correctCount,
    wrongCount,
    rawCorrectOpt,
  );

  const hintUsedCount = Math.min(totalAttempts, toNonNegInt(rawObj.hintUsedCount ?? 0));

  let avgTimeSeconds = toNonNegInt(rawObj.avgTimeSeconds ?? 0, 3600);
  if (avgTimeSeconds === 0 && typeof rawObj.totalTimeSeconds === 'number' && totalAttempts > 0) {
    avgTimeSeconds = Math.min(3600, Math.max(0, Math.round(rawObj.totalTimeSeconds / totalAttempts)));
  }

  const baseRecord: QuestionTelemetryRecord = {
    questionId,
    totalAttempts,
    correctCount,
    wrongCount,
    optionDistribution,
    hintUsedCount,
    avgTimeSeconds,
    calculatedDifficulty: 'unrated',
    updatedAt: typeof rawObj.updatedAt === 'string' && rawObj.updatedAt.length >= 10 ? rawObj.updatedAt : nowIso,
  };

  baseRecord.calculatedDifficulty = calculateDynamicDifficulty(baseRecord, policy);
  return { record: baseRecord };
}

/**
 * AkademikPusula İstatistik Raporu, TelemetryStore, ProgressStore veya özel JSON
 * formatındaki soru istatistiklerini çözümler ve Firestore uyumlu kayıtlara dönüştürür.
 */
export function parseTelemetryJsonText(
  rawText: string,
  questions: Question[],
  policy: PoolMixingPolicy,
): ParsedTelemetryImportResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const emptyResult = (err: string): ParsedTelemetryImportResult => ({
    sourceFormat: 'analytics_report',
    items: [],
    matchedCount: 0,
    unmatchedCount: 0,
    zeroAttemptSkipped: 0,
    invalidIdCount: 0,
    totalAttemptsInFile: 0,
    totalCorrectInFile: 0,
    warnings,
    errors: [err],
  });

  const cleanText = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return emptyResult('JSON içeriği boş. Lütfen bir dosya seçin veya JSON metni yapıştırın.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanText);
  } catch (err) {
    return emptyResult(
      `Geçersiz JSON sözdizimi: ${err instanceof Error ? err.message : 'Metin ayrıştırılamadı.'}`,
    );
  }

  const questionById = new Map<string, Question>();
  for (const q of questions) {
    questionById.set(q.id, q);
  }

  let sourceFormat: TelemetryImportSourceFormat = 'analytics_report';
  const rawPairs: Array<{ id: string; obj: Record<string, unknown> }> = [];

  if (Array.isArray(parsed)) {
    sourceFormat = 'array';
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const id = String(rec.questionId ?? rec.id ?? '').trim();
      rawPairs.push({ id, obj: rec });
    }
  } else if (parsed && typeof parsed === 'object') {
    const root = parsed as Record<string, unknown>;
    if (Array.isArray(root.questions)) {
      sourceFormat = 'analytics_report';
      for (const item of root.questions) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rec = item as Record<string, unknown>;
        const id = String(rec.questionId ?? rec.id ?? '').trim();
        rawPairs.push({ id, obj: rec });
      }
    } else if (
      root.questionTelemetry &&
      typeof root.questionTelemetry === 'object' &&
      !Array.isArray(root.questionTelemetry)
    ) {
      sourceFormat = 'telemetry_store';
      for (const [k, v] of Object.entries(root.questionTelemetry as Record<string, unknown>)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const rec = v as Record<string, unknown>;
        const id = String(rec.questionId ?? k).trim();
        rawPairs.push({ id, obj: rec });
      }
    } else if (
      root.questionProgress &&
      typeof root.questionProgress === 'object' &&
      !Array.isArray(root.questionProgress)
    ) {
      sourceFormat = 'progress_store';
      warnings.push(
        'Kişisel ilerleme yedeği (questionProgress) algılandı: soru çözüm sayıları genel soru istatistiklerine dönüştürüldü. Kişisel çözüm geçmişinizi geri yüklemek için ayrıca Ayarlar → Yedekleme bölümünü kullanabilirsiniz.',
      );
      for (const [k, v] of Object.entries(root.questionProgress as Record<string, unknown>)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const rec = v as Record<string, unknown>;
        rawPairs.push({ id: k.trim(), obj: rec });
      }
    } else {
      sourceFormat = 'record_map';
      for (const [k, v] of Object.entries(root)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const rec = v as Record<string, unknown>;
        const id = String(rec.questionId ?? rec.id ?? k).trim();
        rawPairs.push({ id, obj: rec });
      }
    }
  } else {
    return emptyResult('JSON kökü bir nesne veya dizi olmalıdır.');
  }

  if (rawPairs.length === 0) {
    return emptyResult(
      'JSON içinde aktarılacak soru istatistiği bulunamadı. Desteklenen alanlar: "questions" dizisi, "questionTelemetry" nesnesi veya soru ID anahtarlı liste.',
    );
  }

  const nowIso = new Date().toISOString();
  const deduped = new Map<string, ParsedTelemetryImportItem>();
  let invalidIdCount = 0;
  let zeroAttemptSkipped = 0;

  for (const { id, obj } of rawPairs) {
    const res = extractRawEntry(id, obj, questionById, policy, nowIso);
    if (res.invalidId) {
      invalidIdCount++;
      continue;
    }
    if (res.zeroAttempt || !res.record) {
      zeroAttemptSkipped++;
      continue;
    }
    const matchedQ = questionById.get(res.record.questionId);
    deduped.set(res.record.questionId, {
      record: res.record,
      matchedInBank: Boolean(matchedQ),
      questionTitlePreview: matchedQ?.stem,
    });
  }

  const items = Array.from(deduped.values());
  let matchedCount = 0;
  let unmatchedCount = 0;
  let totalAttemptsInFile = 0;
  let totalCorrectInFile = 0;

  for (const item of items) {
    if (item.matchedInBank) matchedCount++;
    else unmatchedCount++;
    totalAttemptsInFile += item.record.totalAttempts;
    totalCorrectInFile += item.record.correctCount;
  }

  if (items.length === 0) {
    return emptyResult(
      zeroAttemptSkipped > 0
        ? `Dosyadaki ${zeroAttemptSkipped} sorunun tamamı 0 çözümlü olduğu için aktarılacak veri bulunamadı.`
        : 'Geçerli soru ID formatına (ör. mikro-0001) sahip istatistik kaydı bulunamadı.',
    );
  }

  if (invalidIdCount > 0) {
    warnings.push(`${invalidIdCount} kayıt geçersiz soru ID formatı nedeniyle atlandı.`);
  }
  if (zeroAttemptSkipped > 0) {
    warnings.push(`${zeroAttemptSkipped} adet 0 çözümlü boş soru satırı atlandı.`);
  }
  if (unmatchedCount > 0) {
    warnings.push(
      `${unmatchedCount} istatistik kaydı mevcut soru bankasında henüz bulunmayan soru ID'lerine ait.`,
    );
  }

  return {
    sourceFormat,
    items,
    matchedCount,
    unmatchedCount,
    zeroAttemptSkipped,
    invalidIdCount,
    totalAttemptsInFile,
    totalCorrectInFile,
    warnings,
    errors,
  };
}

/**
 * Çözümlenen istatistikleri mevcut telemetri haritasıyla birleştirir ve
 * hem yeni tam haritayı hem de Firestore'a yazılacak değişen kayıtları döndürür.
 */
export function applyTelemetryImport(params: {
  existingMap: Record<string, QuestionTelemetryRecord>;
  parsed: ParsedTelemetryImportResult;
  mode: TelemetryImportMode;
  includeUnmatched: boolean;
  policy: PoolMixingPolicy;
}): {
  nextMap: Record<string, QuestionTelemetryRecord>;
  changedRecords: QuestionTelemetryRecord[];
} {
  const { existingMap, parsed, mode, includeUnmatched, policy } = params;
  const nextMap: Record<string, QuestionTelemetryRecord> = { ...existingMap };
  const changedRecords: QuestionTelemetryRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const item of parsed.items) {
    if (!includeUnmatched && !item.matchedInBank) continue;
    const inc = item.record;
    const prev = existingMap[inc.questionId];

    let finalRecord: QuestionTelemetryRecord;
    if (mode === 'accumulate' && prev && prev.totalAttempts > 0) {
      const totalAttempts = Math.min(10_000_000, prev.totalAttempts + inc.totalAttempts);
      const correctCount = Math.min(totalAttempts, prev.correctCount + inc.correctCount);
      const wrongCount = Math.max(0, totalAttempts - correctCount);
      const optionDistribution = normalizeDistribution(
        {
          A: (prev.optionDistribution?.A ?? 0) + (inc.optionDistribution?.A ?? 0),
          B: (prev.optionDistribution?.B ?? 0) + (inc.optionDistribution?.B ?? 0),
          C: (prev.optionDistribution?.C ?? 0) + (inc.optionDistribution?.C ?? 0),
          D: (prev.optionDistribution?.D ?? 0) + (inc.optionDistribution?.D ?? 0),
          E: (prev.optionDistribution?.E ?? 0) + (inc.optionDistribution?.E ?? 0),
        },
        totalAttempts,
        correctCount,
        wrongCount,
      );
      const hintUsedCount = Math.min(
        totalAttempts,
        (prev.hintUsedCount ?? 0) + (inc.hintUsedCount ?? 0),
      );
      const weightedSeconds =
        prev.avgTimeSeconds * prev.totalAttempts + inc.avgTimeSeconds * inc.totalAttempts;
      const avgTimeSeconds =
        totalAttempts > 0 ? Math.min(3600, Math.round(weightedSeconds / totalAttempts)) : 0;

      finalRecord = {
        questionId: inc.questionId,
        totalAttempts,
        correctCount,
        wrongCount,
        optionDistribution,
        hintUsedCount,
        avgTimeSeconds,
        calculatedDifficulty: 'unrated',
        updatedAt: nowIso,
      };
      finalRecord.calculatedDifficulty = calculateDynamicDifficulty(finalRecord, policy);
    } else {
      finalRecord = {
        ...inc,
        updatedAt: nowIso,
      };
      finalRecord.calculatedDifficulty = calculateDynamicDifficulty(finalRecord, policy);
    }

    nextMap[finalRecord.questionId] = finalRecord;
    changedRecords.push(finalRecord);
  }

  return { nextMap, changedRecords };
}

export function buildTelemetryJsonTemplate(questions: Question[]): Record<string, unknown> {
  const sampleIds = questions.slice(0, 2).map((q) => q.id);
  const firstId = sampleIds[0] ?? 'mikro-0001';
  const secondId = sampleIds[1] ?? 'mikro-0002';

  return {
    exportedAt: new Date().toISOString(),
    questions: [
      {
        questionId: firstId,
        attempts: 25,
        correctCount: 19,
        wrongCount: 6,
        optionDistribution: { A: 2, B: 19, C: 2, D: 1, E: 1 },
        hintUsedCount: 3,
        avgTimeSeconds: 42,
      },
      {
        questionId: secondId,
        attempts: 14,
        correctCount: 6,
        wrongCount: 8,
        optionDistribution: { A: 6, B: 4, C: 2, D: 1, E: 1 },
        hintUsedCount: 5,
        avgTimeSeconds: 61,
      },
    ],
  };
}
