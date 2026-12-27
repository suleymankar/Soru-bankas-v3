import * as XLSX from 'xlsx';
import type {
  CognitiveLevel,
  ContentStore,
  DifficultyLevel,
  ImportValidatedRow,
  OptionKey,
  Question,
  QuestionStatus,
} from '../types';
import {
  computeContentFingerprint,
  DuplicateGuardIndex,
  normalizeTurkishText,
} from './duplicateGuard';
import {
  getOtherSubtopicId,
  getOtherTopicId,
  isOtherSubtopicId,
  isOtherTopicId,
} from './taxonomyImporter';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

/* ---------------- SVG GÜVENLİK (XSS), TEMA VE KATEX DENETÇİSİ ---------------- */

export interface SvgAuditResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedThemeSvg?: string;
}

export function auditSvgMarkup(svgRaw: string): SvgAuditResult {
  const trimmed = svgRaw.trim();
  if (!trimmed) return { valid: true, errors: [], warnings: [] };

  const errors: string[] = [];
  const warnings: string[] = [];

  // Kesin XSS engelleri
  if (/<script[\s>]/i.test(trimmed)) {
    errors.push('SVG içinde <script> etiketi tespit edildi (XSS güvenlik engeli).');
  }
  if (/\son[a-z]+\s*=/i.test(trimmed)) {
    errors.push('SVG içinde satır içi olay işleyici (onload/onerror/onclick vb.) yasaktır.');
  }
  if (/javascript\s*:/i.test(trimmed)) {
    errors.push('SVG içinde javascript: protokolü tespit edildi.');
  }
  if (/<(iframe|object|embed|foreignObject)[\s>]/i.test(trimmed)) {
    errors.push('SVG içinde gömülü harici nesne etiketi yasaktır.');
  }

  // Yapısal SVG kontrolü
  if (!/^<svg[\s>]/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) {
    errors.push('Geçersiz SVG yapısı: <svg ...> ile başlayıp </svg> ile bitmelidir.');
  }

  // Sabit siyah/beyaz tema uyumsuzluğu uyarısı ve otomatik dönüştürme önerisi
  const hasHardcodedInk =
    /(stroke|fill)\s*=\s*["']\s*(#000|#000000|black|#fff|#ffffff|white)\s*["']/i.test(trimmed);

  let sanitizedThemeSvg: string | undefined;
  if (hasHardcodedInk) {
    warnings.push(
      'SVG içinde sabit siyah/beyaz renk bulundu; koyu/açık tema uyumu için currentColor/tema değişkenine dönüştürülmesi önerilir.',
    );
    sanitizedThemeSvg = trimmed
      .replace(
        /(stroke|fill)\s*=\s*["']\s*(#000|#000000|black)\s*["']/gi,
        '$1="var(--chart-axis)"',
      )
      .replace(
        /(stroke|fill)\s*=\s*["']\s*(#fff|#ffffff|white)\s*["']/gi,
        '$1="var(--bg-card)"',
      );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    sanitizedThemeSvg,
  };
}

/**
 * KaTeX $ dengesini kontrol eder (kaçışlı \$ karakterlerini hariç tutar).
 */
export function hasBalancedKatexDelimiters(text: string): boolean {
  if (!text || !text.includes('$')) return true;
  // Kaçışlı \$ temizle
  const cleaned = text.replace(/\\\$/g, '');
  // Önce blok $$...$$ çiftlerini say
  const blockMatches = cleaned.match(/\$\$/g);
  if (blockMatches && blockMatches.length % 2 !== 0) return false;
  const withoutBlocks = cleaned.replace(/\$\$/g, '');
  const singleMatches = withoutBlocks.match(/\$/g);
  if (singleMatches && singleMatches.length % 2 !== 0) return false;
  return true;
}

/* ---------------- BAŞLIK VE DEĞER NORMALİZASYONU ---------------- */

const HEADER_ALIASES: Record<string, string> = {
  id: 'id',
  soruid: 'id',
  kod: 'id',
  subjectid: 'subjectId',
  dersid: 'subjectId',
  ders: 'subjectId',
  derskodu: 'subjectId',
  topicid: 'topicId',
  uniteid: 'topicId',
  uniteno: 'topicId',
  uniteadi: 'topicId',
  konuid: 'topicId',
  unite: 'topicId',
  konu: 'topicId',
  subtopicid: 'subtopicId',
  altkonuid: 'subtopicId',
  altkonu: 'subtopicId',
  altkonukodu: 'subtopicId',
  altkonubasligi: 'subtopicId',
  altkonubasligimikroadim: 'subtopicId',
  konukodu: 'subtopicId',
  subtopic: 'subtopicId',
  examtags: 'examTags',
  sinavlar: 'examTags',
  sinavetiketleri: 'examTags',
  stem: 'stem',
  soru: 'stem',
  sorukoku: 'stem',
  sorumetni: 'stem',
  question: 'stem',
  a: 'optionA',
  optiona: 'optionA',
  sika: 'optionA',
  seceneka: 'optionA',
  b: 'optionB',
  optionb: 'optionB',
  sikb: 'optionB',
  secenekb: 'optionB',
  c: 'optionC',
  optionc: 'optionC',
  sikc: 'optionC',
  secenekc: 'optionC',
  d: 'optionD',
  optiond: 'optionD',
  sikd: 'optionD',
  secenekd: 'optionD',
  e: 'optionE',
  optione: 'optionE',
  sike: 'optionE',
  seceneke: 'optionE',
  correct: 'correctOption',
  correctoption: 'correctOption',
  dogru: 'correctOption',
  dogrusik: 'correctOption',
  cevap: 'correctOption',
  dogrucevap: 'correctOption',
  hint: 'hint',
  ipucu: 'hint',
  solution: 'solution',
  cozum: 'solution',
  aciklama: 'solution',
  difficulty: 'initialDifficulty',
  initialdifficulty: 'initialDifficulty',
  zorluk: 'initialDifficulty',
  cognitivelevel: 'cognitiveLevel',
  bilisselduzey: 'cognitiveLevel',
  bilissel: 'cognitiveLevel',
  status: 'status',
  durum: 'status',
  svgchart: 'svgChart',
  svg: 'svgChart',
  grafik: 'svgChart',
  distractora: 'distractorA',
  celdiricia: 'distractorA',
  distractorb: 'distractorB',
  celdiricib: 'distractorB',
  distractorc: 'distractorC',
  celdiricic: 'distractorC',
  distractord: 'distractorD',
  celdiricid: 'distractorD',
  distractore: 'distractorE',
  celdiricie: 'distractorE',
};

function normalizeHeaderKey(header: string): string {
  const compact = normalizeTurkishText(header).replace(/\s+/g, '');
  return HEADER_ALIASES[compact] ?? header.trim();
}

function cleanCorrectOption(raw: string): OptionKey | null {
  const match = raw
    .trim()
    .toUpperCase()
    .replace(/[).:\-\s]/g, '')
    .match(/^[A-E]$/);
  return match ? (match[0] as OptionKey) : null;
}

function normalizeDifficulty(raw: string): DifficultyLevel {
  const norm = normalizeTurkishText(raw);
  if (norm === 'easy' || norm === 'kolay' || norm === '1') return 'easy';
  if (norm === 'hard' || norm === 'zor' || norm === 'eleyici' || norm === '3') return 'hard';
  return 'medium';
}

function normalizeCognitive(raw: string): CognitiveLevel {
  const norm = normalizeTurkishText(raw);
  if (norm === 'knowledge' || norm === 'bilgi') return 'knowledge';
  if (norm === 'application' || norm === 'uygulama') return 'application';
  if (norm === 'analysis' || norm === 'analiz') return 'analysis';
  return 'comprehension';
}

function normalizeStatus(raw: string): QuestionStatus {
  const norm = normalizeTurkishText(raw);
  if (norm === 'flagged' || norm === 'askida') return 'flagged';
  if (norm === 'retired' || norm === 'emekli') return 'retired';
  return 'active';
}

function parseExamTags(raw: string): string[] {
  if (!raw.trim()) return ['kpss-a'];
  const parts = raw
    .split(/[,;|]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return parts.length > 0 ? Array.from(new Set(parts)) : ['kpss-a'];
}

function looksLikeAccidentalExcelDate(val: string): boolean {
  // Excel sıklıkla "1-2", "1/2" veya "10-May" gibi oran/aralıkları tarihe çevirir
  return (
    /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(val) ||
    /^\d{1,2}-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Oca|Sub|Mar|Nis|May|Haz|Tem|Agu|Eyl|Eki|Kas|Ara)/i.test(
      val,
    )
  );
}

/* ---------------- WORKBOOK / CSV / TSV OKUMA ---------------- */

export interface ParsedSheetResult {
  sheetNames: string[];
  selectedSheet: string;
  rows: Record<string, string>[];
}

export function parseWorkbookArrayBuffer(
  buffer: ArrayBuffer,
  preferredSheet?: string,
): ParsedSheetResult {
  const wb = XLSX.read(buffer, { type: 'array', raw: false, codepage: 65001 });
  const sheetNames = wb.SheetNames;
  const selectedSheet =
    preferredSheet && sheetNames.includes(preferredSheet)
      ? preferredSheet
      : sheetNames.find((n) => {
          const norm = normalizeTurkishText(n);
          return norm.includes('soru') || norm.includes('esleme');
        }) ?? sheetNames[0];

  const sheet = wb.Sheets[selectedSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });

  return {
    sheetNames,
    selectedSheet,
    rows: matrixToNormalizedRows(matrix),
  };
}

export function parseDelimitedText(text: string): Record<string, string>[] {
  const cleanText = text.replace(/^\uFEFF/, '').trim();
  if (!cleanText) return [];

  // Sekme (Google E-Tablolar yapıştırma) veya noktalı virgül/virgül otomatik algılama
  const firstLine = cleanText.split(/\r?\n/)[0] ?? '';
  const isTsv = firstLine.includes('\t');

  if (isTsv) {
    const lines = cleanText.split(/\r?\n/);
    const matrix = lines.map((line) => line.split('\t').map((cell) => cell.trim()));
    return matrixToNormalizedRows(matrix);
  }

  // CSV için SheetJS UTF-8 güvenli ayrıştırma
  const wb = XLSX.read(cleanText, { type: 'string', raw: false });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });
  return matrixToNormalizedRows(matrix);
}

function matrixToNormalizedRows(matrix: unknown[][]): Record<string, string>[] {
  if (matrix.length < 2) return [];
  const rawHeaders = matrix[0].map((cell) => String(cell ?? '').trim());
  const normalizedHeaders = rawHeaders.map(normalizeHeaderKey);

  const records: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rowArr = matrix[i] ?? [];
    const obj: Record<string, string> = {};
    let hasAnyValue = false;

    for (let col = 0; col < normalizedHeaders.length; col++) {
      const key = normalizedHeaders[col];
      if (!key) continue;
      // KRİTİK: "0" falsy değeri asla boş sayılmaz!
      const val = String(rowArr[col] ?? '').trim();
      obj[key] = val;
      if (val !== '') hasAnyValue = true;
    }

    // Biçimlendirilmiş gizli boş satırlar sessizce elenir
    if (hasAnyValue) {
      records.push(obj);
    }
  }
  return records;
}

/* ---------------- DOĞRULAMA + DUPLICATEGUARD + UPSERT BORU HATTI ---------------- */

export interface ImportValidationParams {
  rawRows: Record<string, string>[];
  content: ContentStore;
  upsertMode: boolean;
  defaultSubjectId?: string;
  lockedTopicId?: string;
  lockedSubtopicId?: string;
  requireSubtopic?: boolean;
}

export interface ImportValidationProgress {
  phase: 'parsing' | 'indexing' | 'validating';
  phaseLabel: string;
  processed: number;
  total: number;
  percent: number;
  validSoFar: number;
  warningSoFar: number;
  errorSoFar: number;
  duplicateSoFar: number;
}

class FastQuestionIdAllocator {
  private existingIds = new Set<string>();
  private maxSeqByPrefix = new Map<string, number>();

  constructor(existingQuestions: Question[]) {
    for (let i = 0; i < existingQuestions.length; i++) {
      this.registerId(existingQuestions[i].id);
    }
  }

  registerId(id: string): void {
    if (!id) return;
    this.existingIds.add(id);
    const dashIdx = id.lastIndexOf('-');
    if (dashIdx > 0) {
      const prefix = id.slice(0, dashIdx + 1);
      const tail = id.slice(dashIdx + 1);
      if (/^\d+$/.test(tail)) {
        const num = parseInt(tail, 10);
        const prevMax = this.maxSeqByPrefix.get(prefix) ?? 0;
        if (num > prevMax) {
          this.maxSeqByPrefix.set(prefix, num);
        }
      }
    }
  }

  allocate(subjectId: string, reservedIds: Set<string>): string {
    const cleanSubject = normalizeTurkishText(subjectId).replace(/\s+/g, '-') || 'genel';
    const prefix = `${cleanSubject}-`;
    let nextNum = (this.maxSeqByPrefix.get(prefix) ?? 0) + 1;
    let candidate = `${prefix}${String(nextNum).padStart(4, '0')}`;

    while (this.existingIds.has(candidate) || reservedIds.has(candidate)) {
      nextNum++;
      candidate = `${prefix}${String(nextNum).padStart(4, '0')}`;
    }

    this.maxSeqByPrefix.set(prefix, nextNum);
    this.existingIds.add(candidate);
    return candidate;
  }
}

function createValidationRunner(params: ImportValidationParams) {
  const {
    content,
    upsertMode,
    defaultSubjectId = 'mikro',
    lockedTopicId = '',
    lockedSubtopicId = '',
    requireSubtopic = false,
  } = params;

  const existingById = new Map(content.questions.map((q) => [q.id, q]));
  const validSubjectIds = new Set(content.subjects.map((s) => s.id));
  const topicsById = new Map(content.topics.map((t) => [t.id, t]));
  const topicsByLowerId = new Map(content.topics.map((t) => [t.id.toLowerCase(), t]));
  const topicsByTitle = new Map(content.topics.map((t) => [normalizeTurkishText(t.title), t]));
  const validTopicIds = new Set(content.topics.map((t) => t.id));
  const allSubtopics = content.subtopics ?? [];
  const subtopicsById = new Map(allSubtopics.map((st) => [st.id, st]));
  const subtopicsByLowerId = new Map(allSubtopics.map((st) => [st.id.toLowerCase(), st]));
  const canonicalSubtopicCountByTopic = new Map<string, number>();
  const subtopicsByNormalizedTitle = new Map<string, typeof allSubtopics>();
  for (const st of allSubtopics) {
    if (!isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id)) {
      canonicalSubtopicCountByTopic.set(
        st.topicId,
        (canonicalSubtopicCountByTopic.get(st.topicId) ?? 0) + 1,
      );
    }
    const normTitle = normalizeTurkishText(st.title);
    const bucket = subtopicsByNormalizedTitle.get(normTitle);
    if (bucket) {
      bucket.push(st);
    } else {
      subtopicsByNormalizedTitle.set(normTitle, [st]);
    }
  }

  const topicsByOrder = new Map(
    content.topics.filter((t) => !isOtherTopicId(t.id)).map((t) => [String(t.order), t]),
  );
  const subtopicsByCode = new Map(
    allSubtopics
      .filter((st) => Boolean(st.code))
      .map((st) => [st.code!.trim().toLowerCase(), st]),
  );

  const findTopic = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const direct =
      topicsById.get(trimmed) ??
      topicsByLowerId.get(trimmed.toLowerCase()) ??
      topicsByTitle.get(normalizeTurkishText(trimmed));
    if (direct) return direct;
    const unitNumMatch = normalizeTurkishText(trimmed).match(/^(?:unite\s*)?(\d{1,3})$/);
    if (unitNumMatch) {
      return topicsByOrder.get(unitNumMatch[1]);
    }
    return undefined;
  };

  const findSubtopic = (raw: string, preferredTopicId?: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const byId = subtopicsById.get(trimmed) ?? subtopicsByLowerId.get(trimmed.toLowerCase());
    if (byId) return byId;
    const codeMatch = normalizeTurkishText(trimmed).match(/^(?:konu\s*)?(\d{1,2}\.\d{1,2})$/);
    if (codeMatch) {
      const byCode = subtopicsByCode.get(codeMatch[1]);
      if (byCode && (!preferredTopicId || byCode.topicId === preferredTopicId)) {
        return byCode;
      }
      if (byCode) return byCode;
    }
    const norm = normalizeTurkishText(trimmed);
    const candidates = subtopicsByNormalizedTitle.get(norm);
    if (!candidates || candidates.length === 0) return undefined;
    if (!preferredTopicId) {
      return candidates.length === 1 ? candidates[0] : undefined;
    }
    const filtered = candidates.filter((st) => st.topicId === preferredTopicId);
    return filtered.length === 1 ? filtered[0] : undefined;
  };

  const lockedSubObj = lockedSubtopicId ? subtopicsById.get(lockedSubtopicId) : undefined;
  const lockedTopicObj = lockedSubObj
    ? topicsById.get(lockedSubObj.topicId)
    : lockedTopicId
      ? topicsById.get(lockedTopicId)
      : undefined;

  const existingByFingerprint = new Map<string, Question[]>();
  for (const q of content.questions) {
    const fp = computeContentFingerprint(q.stem, q.options);
    const bucket = existingByFingerprint.get(fp);
    if (bucket) {
      bucket.push(q);
    } else {
      existingByFingerprint.set(fp, [q]);
    }
  }

  const seenRawIdsInFile = new Set<string>();
  const upsertTargetRowById = new Map<string, number>();
  const reservedIds = new Set<string>();
  const duplicateIndex = new DuplicateGuardIndex();
  const idAllocator = new FastQuestionIdAllocator(content.questions);
  const now = new Date().toISOString();

  const validateOneRow = (rawRow: Record<string, string>, index: number): ImportValidatedRow => {
    const rowNumber = index + 2; // Excel'de 1. satır başlık
    const errors: string[] = [];
    const warnings: string[] = [];

    const rawId = String(rawRow.id ?? '').trim();
    const rawSubjectId = String(rawRow.subjectId ?? '').trim().toLowerCase();
    const rawTopicId = String(rawRow.topicId ?? '').trim();
    const rawSubtopicId = String(rawRow.subtopicId ?? '').trim();
    const stem = String(rawRow.stem ?? '').trim();
    const optA = String(rawRow.optionA ?? '').trim();
    const optB = String(rawRow.optionB ?? '').trim();
    const optC = String(rawRow.optionC ?? '').trim();
    const optD = String(rawRow.optionD ?? '').trim();
    const optE = String(rawRow.optionE ?? '').trim();
    const options: Record<OptionKey, string> = { A: optA, B: optB, C: optC, D: optD, E: optE };

    const existingForRawId = rawId !== '' ? existingById.get(rawId) : undefined;
    const isClearSubtopicToken =
      rawSubtopicId === '-' ||
      normalizeTurkishText(rawSubtopicId) === 'temizle' ||
      normalizeTurkishText(rawSubtopicId) === 'clear';

    // Hafif Konu Eşleme Satırı Algılama (Sadece ID + subtopicId / topicId içeren toplu tablo güncellemesi)
    const isMappingOnlyRow = Boolean(
      existingForRawId &&
        stem === '' &&
        optA === '' &&
        optB === '' &&
        optC === '' &&
        optD === '' &&
        optE === '' &&
        (rawSubtopicId !== '' ||
          rawTopicId !== '' ||
          Object.prototype.hasOwnProperty.call(rawRow, 'subtopicId')),
    );

    if (isMappingOnlyRow && existingForRawId) {
      if (seenRawIdsInFile.has(rawId) || upsertTargetRowById.has(rawId)) {
        errors.push(`Dosya içinde mükerrer ID tespit edildi: "${rawId}".`);
      } else {
        seenRawIdsInFile.add(rawId);
        upsertTargetRowById.set(rawId, rowNumber);
      }

      if (existingForRawId.status === 'retired') {
        errors.push(`Emekli (retired) soru ID'si ("${rawId}") güncellenemez.`);
      }

      let targetTopicId = rawTopicId || existingForRawId.topicId;
      let targetSubjectId = existingForRawId.subjectId;
      let orphanTopic: { subjectId: string; topicId: string } | undefined;
      let orphanSubtopic: { topicId: string; subtopicId: string } | undefined;
      let resolvedSubtopicId: string | undefined = existingForRawId.subtopicId;

      if (isClearSubtopicToken) {
        resolvedSubtopicId = '';
      } else if (rawSubtopicId !== '') {
        const matchedSub = findSubtopic(rawSubtopicId);
        if (matchedSub) {
          resolvedSubtopicId = matchedSub.id;
          targetTopicId = matchedSub.topicId;
          targetSubjectId = matchedSub.subjectId;
        } else {
          resolvedSubtopicId = undefined;
          orphanSubtopic = {
            topicId: validTopicIds.has(targetTopicId) ? targetTopicId : existingForRawId.topicId,
            subtopicId: rawSubtopicId,
          };
          warnings.push(
            `Alt konu kodu "${rawSubtopicId}" sistemde bulunamadı. Mevcut bir alt konuya eşleyebilir veya yeni alt konu açabilirsiniz.`,
          );
        }
      }

      const resolvedTopicObj = findTopic(targetTopicId);
      if (resolvedTopicObj) {
        targetTopicId = resolvedTopicObj.id;
        targetSubjectId = resolvedTopicObj.subjectId;
      } else {
        orphanTopic = { subjectId: targetSubjectId, topicId: targetTopicId || 'belirsiz-unite' };
        warnings.push(
          `Ünite kodu "${targetTopicId || '(boş)'}" sistemde bulunamadı. Mevcut bir üniteye eşleyebilirsiniz.`,
        );
      }

      const changedFields: string[] = [];
      if (!orphanTopic && targetTopicId !== existingForRawId.topicId) {
        changedFields.push('Ünite');
      }
      const nextSubCompare = isClearSubtopicToken
        ? ''
        : resolvedSubtopicId ?? rawSubtopicId ?? (existingForRawId.subtopicId ?? '');
      if (nextSubCompare !== (existingForRawId.subtopicId ?? '')) {
        changedFields.push(isClearSubtopicToken ? 'Alt Konu (Temizle)' : 'Alt Konu');
      }

      let userDecision: 'skip' | 'force_add' | 'pending' | undefined;
      if (
        changedFields.length === 0 &&
        !orphanTopic &&
        !orphanSubtopic &&
        errors.length === 0
      ) {
        warnings.push('Değişiklik yok — Atlandı.');
        userDecision = 'skip';
      }

      reservedIds.add(rawId);
      const severity =
        errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';

      return {
        rowNumber,
        rawId,
        assignedId: rawId,
        mode: 'upsert',
        matchedBy: 'id',
        isSubtopicMappingOnly: true,
        severity,
        errors,
        warnings,
        duplicateInfo: { type: 'none', similarity: 0 },
        userDecision,
        orphanTopic,
        resolvedTopicId: orphanTopic ? undefined : targetTopicId,
        orphanSubtopic,
        resolvedSubtopicId,
        changedFields,
        rawRow,
        question: {
          ...existingForRawId,
          subjectId: targetSubjectId,
          topicId: orphanTopic ? existingForRawId.topicId : targetTopicId,
          subtopicId: isClearSubtopicToken
            ? undefined
            : resolvedSubtopicId || existingForRawId.subtopicId,
        },
      };
    }

    // Eşleştirme Önceliği (Upsert Modu): 1) id doluysa id ile, 2) id boşsa normalize stem + şık parmak izi ile
    let mode: 'insert' | 'upsert' = 'insert';
    let matchedExisting: Question | undefined;
    let matchedBy: 'id' | 'content' | undefined;
    let duplicateUpsertTargetRow: number | undefined;
    let duplicateUpsertTargetId: string | undefined;
    let assignedId = '';

    if (rawId !== '') {
      if (seenRawIdsInFile.has(rawId) || upsertTargetRowById.has(rawId)) {
        errors.push(`Dosya içinde mükerrer ID tespit edildi: "${rawId}".`);
      } else {
        seenRawIdsInFile.add(rawId);
      }

      if (existingForRawId) {
        if (upsertMode) {
          mode = 'upsert';
          matchedExisting = existingForRawId;
          matchedBy = 'id';
          assignedId = rawId;
          upsertTargetRowById.set(rawId, rowNumber);
        } else {
          errors.push(
            `"${rawId}" ID'si havuzda zaten mevcut. Güncellemek için "Mevcut soruları güncelle (Upsert)" modunu açın veya ID sütununu boş bırakın.`,
          );
        }
      }
    } else if (upsertMode && stem !== '') {
      const fp = computeContentFingerprint(stem, options);
      const candidates = existingByFingerprint.get(fp);
      if (candidates && candidates.length > 0) {
        const candidate = candidates.find((q) => q.status !== 'retired') ?? candidates[0];
        const prevRow = upsertTargetRowById.get(candidate.id);
        if (prevRow !== undefined || seenRawIdsInFile.has(candidate.id)) {
          duplicateUpsertTargetRow = prevRow ?? rowNumber;
          duplicateUpsertTargetId = candidate.id;
        } else {
          mode = 'upsert';
          matchedExisting = candidate;
          matchedBy = 'content';
          assignedId = candidate.id;
          upsertTargetRowById.set(candidate.id, rowNumber);
        }
      }
    }

    // Müfredat Baskın Çözümleme (Upsert'te boş bırakılan ünite/alt konu mevcut değerini korur)
    const effectiveRawTopicId =
      rawTopicId !== '' ? rawTopicId : matchedExisting ? matchedExisting.topicId : '';
    const matchedTopicFromRaw = !lockedTopicObj ? findTopic(effectiveRawTopicId) : lockedTopicObj;
    const matchedSubtopicFromRaw = lockedSubObj
      ? lockedSubObj
      : rawSubtopicId !== '' && !isClearSubtopicToken
        ? findSubtopic(rawSubtopicId, matchedTopicFromRaw?.id)
        : undefined;

    const effectiveMatchedTopic =
      matchedTopicFromRaw ??
      (rawTopicId === '' && matchedSubtopicFromRaw
        ? topicsById.get(matchedSubtopicFromRaw.topicId)
        : undefined);

    const safeSubjectId =
      lockedSubObj?.subjectId ||
      lockedTopicObj?.subjectId ||
      matchedSubtopicFromRaw?.subjectId ||
      effectiveMatchedTopic?.subjectId ||
      (validSubjectIds.has(rawSubjectId)
        ? rawSubjectId
        : matchedExisting?.subjectId || defaultSubjectId);

    const subjectId = safeSubjectId;

    const correctOpt = cleanCorrectOption(String(rawRow.correctOption ?? ''));
    const hint = String(rawRow.hint ?? '').trim();
    const solution = String(rawRow.solution ?? '').trim();
    const svgChart = String(rawRow.svgChart ?? '').trim();
    const rawExamTags = String(rawRow.examTags ?? '').trim();
    const rawDifficulty = String(rawRow.initialDifficulty ?? '').trim();
    const rawCognitive = String(rawRow.cognitiveLevel ?? '').trim();
    const rawStatus = String(rawRow.status ?? '').trim();

    const examTags =
      rawExamTags !== ''
        ? parseExamTags(rawExamTags)
        : matchedExisting
          ? matchedExisting.examTags
          : ['kpss-a'];
    const initialDifficulty =
      rawDifficulty !== ''
        ? normalizeDifficulty(rawDifficulty)
        : matchedExisting
          ? matchedExisting.initialDifficulty
          : 'medium';
    const cognitiveLevel =
      rawCognitive !== ''
        ? normalizeCognitive(rawCognitive)
        : matchedExisting
          ? matchedExisting.cognitiveLevel
          : 'comprehension';
    const status =
      rawStatus !== ''
        ? normalizeStatus(rawStatus)
        : matchedExisting
          ? matchedExisting.status
          : 'active';

    const effectiveHint =
      hint !== ''
        ? hint
        : matchedExisting
          ? matchedExisting.hint
          : 'Sorudaki temel iktisadi tanımı ve formül ilişkisini hatırlayın.';
    const effectiveSolution =
      solution !== ''
        ? solution
        : matchedExisting
          ? matchedExisting.solution
          : 'Doğru seçenek akademik kaynaklara göre belirlenmiştir.';

    // 1. Zorunlu alan kontrolleri ("0" boş sayılmaz -> val === '')
    if (stem === '') errors.push('Soru kökü (stem) boş olamaz.');
    for (const key of OPTION_KEYS) {
      if (options[key] === '') {
        errors.push(`Şık ${key} boş olamaz.`);
      } else if (looksLikeAccidentalExcelDate(options[key])) {
        warnings.push(
          `Şık ${key} ("${options[key]}") Excel tarafından yanlışlıkla tarihe dönüştürülmüş olabilir.`,
        );
      }
    }
    if (!correctOpt) {
      errors.push('Doğru şık A, B, C, D veya E olmalıdır.');
    }
    if (solution === '' && (!matchedExisting || matchedExisting.solution.trim() === '')) {
      warnings.push('Çözüm açıklaması boş; öğrenci geri bildirimi için doldurulması önerilir.');
    }

    // 2. Retired soru koruma ve yeni ID format kontrolü
    if (matchedExisting) {
      if (matchedExisting.status === 'retired') {
        const explicitlyPreservingRetired = rawStatus !== '' && status === 'retired';
        const coreContentChanged =
          stem !== matchedExisting.stem ||
          (correctOpt ?? matchedExisting.correctOption) !== matchedExisting.correctOption ||
          OPTION_KEYS.some((k) => options[k] !== matchedExisting.options[k]);

        if (!explicitlyPreservingRetired || coreContentChanged) {
          errors.push(
            `Emekli (retired) soru ID'si ("${matchedExisting.id}") üzerine yazma kesinlikle yasaktır.`,
          );
        }
      }
    } else if (rawId !== '' && !existingForRawId) {
      const expectedPattern = new RegExp(`^${subjectId}-\\d{4,}$`);
      if (expectedPattern.test(rawId) && !reservedIds.has(rawId)) {
        assignedId = rawId;
      } else {
        warnings.push(
          `ID üretme yetkisi uygulamada olduğu için "${rawId}" yerine sıradaki güvenli ID otomatik atanacak.`,
        );
      }
    }

    // 3. Müfredat Baskın Referans Bütünlüğü
    let orphanTopic: { subjectId: string; topicId: string } | undefined;
    let orphanSubtopic: { topicId: string; subtopicId: string } | undefined;
    let resolvedTopicId: string | undefined;
    let resolvedSubtopicId: string | undefined;
    let routedToOther = false;
    let otherReason: string | undefined;

    if (rawSubjectId !== '' && !validSubjectIds.has(rawSubjectId) && !lockedTopicObj) {
      warnings.push(`Ders kodu "${rawSubjectId}" mevcut derslerde yok; "${subjectId}" olarak bağlandı.`);
    }

    if (lockedSubObj && lockedTopicObj) {
      resolvedTopicId = lockedTopicObj.id;
      resolvedSubtopicId = lockedSubObj.id;
    } else if (lockedTopicObj) {
      resolvedTopicId = lockedTopicObj.id;
      if (isClearSubtopicToken) {
        resolvedSubtopicId = '';
      } else if (rawSubtopicId !== '') {
        const subInLocked = findSubtopic(rawSubtopicId, lockedTopicObj.id);
        if (subInLocked && subInLocked.topicId === lockedTopicObj.id) {
          resolvedSubtopicId = subInLocked.id;
        } else {
          orphanSubtopic = { topicId: lockedTopicObj.id, subtopicId: rawSubtopicId };
          routedToOther = true;
          otherReason = `Alt başlık "${rawSubtopicId}" seçili ünitede ("${lockedTopicObj.title}") bulunamadı`;
          resolvedTopicId = getOtherTopicId(subjectId);
          resolvedSubtopicId = getOtherSubtopicId(subjectId);
          warnings.push(
            `${otherReason} → Otomatik "Diğer" başlığına kaydedilecek (isterseniz sağdan eşleyebilirsiniz).`,
          );
        }
      } else if (matchedExisting && matchedExisting.topicId === lockedTopicObj.id) {
        resolvedSubtopicId = matchedExisting.subtopicId;
      } else if (
        requireSubtopic &&
        (canonicalSubtopicCountByTopic.get(lockedTopicObj.id) ?? 0) > 0
      ) {
        orphanSubtopic = { topicId: lockedTopicObj.id, subtopicId: '(boş)' };
        routedToOther = true;
        otherReason = `Alt başlık boş bırakılmış`;
        resolvedTopicId = getOtherTopicId(subjectId);
        resolvedSubtopicId = getOtherSubtopicId(subjectId);
        warnings.push(
          `Alt başlık boş → Otomatik "Diğer" başlığına kaydedilecek (isterseniz sağdan eşleyebilirsiniz).`,
        );
      }
    } else {
      if (!effectiveMatchedTopic) {
        if (matchedExisting && rawTopicId === '') {
          resolvedTopicId = matchedExisting.topicId;
          resolvedSubtopicId = isClearSubtopicToken ? '' : matchedExisting.subtopicId;
        } else {
          orphanTopic = { subjectId, topicId: rawTopicId || 'belirsiz-unite' };
          routedToOther = true;
          otherReason = `Ünite kodu "${rawTopicId || '(boş)'}" müfredatta bulunamadı`;
          resolvedTopicId = getOtherTopicId(subjectId);
          resolvedSubtopicId = getOtherSubtopicId(subjectId);
          warnings.push(
            `${otherReason} → Müfredat değişmez; soru otomatik "Diğer" başlığına kaydedilecek.`,
          );
        }
      } else {
        resolvedTopicId = effectiveMatchedTopic.id;
        if (isClearSubtopicToken) {
          resolvedSubtopicId = '';
        } else if (rawSubtopicId !== '') {
          if (
            matchedSubtopicFromRaw &&
            matchedSubtopicFromRaw.topicId === effectiveMatchedTopic.id
          ) {
            resolvedSubtopicId = matchedSubtopicFromRaw.id;
          } else {
            orphanSubtopic = {
              topicId: effectiveMatchedTopic.id,
              subtopicId: rawSubtopicId,
            };
            routedToOther = true;
            otherReason = matchedSubtopicFromRaw
              ? `Alt başlık "${rawSubtopicId}" farklı bir üniteye ("${matchedSubtopicFromRaw.topicId}") ait`
              : `Alt başlık "${rawSubtopicId}" müfredatta bulunamadı`;
            resolvedTopicId = getOtherTopicId(subjectId);
            resolvedSubtopicId = getOtherSubtopicId(subjectId);
            warnings.push(
              `${otherReason} → Müfredat değişmez; soru otomatik "Diğer" başlığına kaydedilecek.`,
            );
          }
        } else if (matchedExisting && effectiveMatchedTopic.id === matchedExisting.topicId) {
          // Upsert sırasında subtopicId boş bırakılırsa mevcut alt konu korunur
          resolvedSubtopicId = matchedExisting.subtopicId;
        } else if (
          requireSubtopic &&
          (canonicalSubtopicCountByTopic.get(effectiveMatchedTopic.id) ?? 0) > 0
        ) {
          orphanSubtopic = {
            topicId: effectiveMatchedTopic.id,
            subtopicId: '(boş)',
          };
          routedToOther = true;
          otherReason = `"${effectiveMatchedTopic.title}" ünitesi için alt başlık boş bırakılmış`;
          resolvedTopicId = getOtherTopicId(subjectId);
          resolvedSubtopicId = getOtherSubtopicId(subjectId);
          warnings.push(
            `${otherReason} → Otomatik "Diğer" başlığına kaydedilecek (isterseniz sağdan eşleyebilirsiniz).`,
          );
        }
      }
    }

    // 4. SVG Güvenlik (XSS) ve Tema denetimi
    if (svgChart !== '') {
      const svgAudit = auditSvgMarkup(svgChart);
      errors.push(...svgAudit.errors);
      warnings.push(...svgAudit.warnings);
    }

    // 5. KaTeX $ denge denetimi
    const katexFields: [string, string][] = [
      ['Soru kökü', stem],
      ['Çözüm', solution],
      ['İpucu', hint],
      ...OPTION_KEYS.map((k): [string, string] => [`Şık ${k}`, options[k]]),
    ];
    for (const [label, text] of katexFields) {
      if (!hasBalancedKatexDelimiters(text)) {
        errors.push(`${label} alanında kapanmayan KaTeX "$" işareti bulundu.`);
      }
    }

    const distractorAnalysis: Partial<Record<OptionKey, string>> = {};
    for (const k of OPTION_KEYS) {
      const dVal = String(rawRow[`distractor${k}`] ?? '').trim();
      if (dVal) distractorAnalysis[k] = dVal;
    }

    let changedFields: string[] | undefined;
    let isUnchangedUpsert = false;
    if (mode === 'upsert' && matchedExisting) {
      changedFields = computeChangedFields(matchedExisting, {
        subjectId,
        topicId: resolvedTopicId || matchedExisting.topicId,
        subtopicId:
          resolvedSubtopicId !== undefined
            ? resolvedSubtopicId
            : (matchedExisting.subtopicId ?? ''),
        examTags,
        stem,
        options,
        correctOption: correctOpt ?? matchedExisting.correctOption,
        hint: effectiveHint,
        solution: effectiveSolution,
        distractorAnalysis,
        initialDifficulty,
        cognitiveLevel,
        status,
        svgChart: svgChart || undefined,
      });

      if (
        changedFields.length === 0 &&
        !routedToOther &&
        !orphanTopic &&
        !orphanSubtopic &&
        errors.length === 0
      ) {
        isUnchangedUpsert = true;
        warnings.push(
          matchedExisting.status === 'retired'
            ? 'Emekli (retired) soru değişmedi — Atlandı.'
            : 'Değişiklik yok — Atlandı.',
        );
      }
    }

    // 6. DuplicateGuard 3 kademeli indeksli kontrol
    const duplicateInfo =
      duplicateUpsertTargetRow !== undefined
        ? {
            type: 'exact_in_batch' as const,
            similarity: 1,
            matchedQuestionId: duplicateUpsertTargetId,
            matchedRowNumber: duplicateUpsertTargetRow,
          }
        : stem !== ''
          ? duplicateIndex.evaluate({
              stem,
              options,
              ignoreQuestionId: mode === 'upsert' ? assignedId : undefined,
            })
          : { type: 'none' as const, similarity: 0 };

    if (duplicateInfo.type === 'retired_match') {
      errors.push(
        `Emekli (retired) soru sızma engeli: Bu soru geçmişte iptal edilen "${duplicateInfo.matchedQuestionId}" ile birebir aynı; yeni ID ile eklenemez.`,
      );
    } else if (duplicateInfo.type === 'exact_content') {
      warnings.push(
        `Mükerrer — Atlandı: Havuzdaki "${duplicateInfo.matchedQuestionId}" ile içerik parmak izi %100 aynı (şık sırasından bağımsız).`,
      );
    } else if (duplicateInfo.type === 'exact_in_batch') {
      warnings.push(
        `Paket İçi Mükerrer — Atlandı: Bu dosyadaki ${duplicateInfo.matchedRowNumber}. satır ile birebir aynı.`,
      );
    } else if (duplicateInfo.type === 'high_similarity') {
      const pct = Math.round(duplicateInfo.similarity * 100);
      warnings.push(
        `Yüksek Benzerlik (%${pct}) — ${
          duplicateInfo.matchedQuestionId ?? `Satır ${duplicateInfo.matchedRowNumber}`
        }${
          duplicateInfo.matchedStatus === 'retired' ? ' [EMEKLI]' : ''
        } ile yan yana inceleyip onay verin.`,
      );
    }

    // 7. Benzersiz ve hatasız satıra ID rezervasyonu & batch içi mükerrer indeksleme
    const isAutoSkipDuplicate =
      duplicateInfo.type === 'exact_content' ||
      duplicateInfo.type === 'exact_in_batch' ||
      duplicateInfo.type === 'retired_match';

    if (mode === 'insert' && errors.length === 0 && !isAutoSkipDuplicate) {
      if (!assignedId) {
        assignedId = idAllocator.allocate(subjectId, reservedIds);
      } else {
        idAllocator.registerId(assignedId);
      }
      reservedIds.add(assignedId);
      duplicateIndex.addBatchItem({
        rowNumber,
        stem,
        options,
        assignedId,
      });
    } else if (mode === 'upsert' && assignedId) {
      reservedIds.add(assignedId);
      if (errors.length === 0 && !isAutoSkipDuplicate && stem !== '') {
        duplicateIndex.addBatchItem({
          rowNumber,
          stem,
          options,
          assignedId,
        });
      }
    }

    const severity =
      errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';

    return {
      rowNumber,
      rawId,
      assignedId,
      mode,
      matchedBy,
      severity,
      errors,
      warnings,
      duplicateInfo,
      userDecision:
        duplicateInfo.type === 'high_similarity'
          ? 'pending'
          : isAutoSkipDuplicate || isUnchangedUpsert
            ? 'skip'
            : undefined,
      orphanTopic,
      resolvedTopicId,
      orphanSubtopic,
      resolvedSubtopicId,
      routedToOther,
      otherReason,
      changedFields,
      rawRow,
      question: {
        id: assignedId,
        subjectId,
        topicId: resolvedTopicId || getOtherTopicId(subjectId),
        subtopicId:
          resolvedSubtopicId && resolvedSubtopicId !== '' ? resolvedSubtopicId : undefined,
        examTags,
        questionType: 'multiple_choice',
        status,
        stem,
        svgChart: svgChart || undefined,
        options,
        correctOption: correctOpt ?? 'A',
        hint: effectiveHint,
        solution: effectiveSolution,
        distractorAnalysis,
        initialDifficulty,
        cognitiveLevel,
        createdAt: matchedExisting ? matchedExisting.createdAt : now,
        updatedAt: now,
      },
    };
  };

  return { duplicateIndex, validateOneRow };
}

export function validateImportRows(params: ImportValidationParams): ImportValidatedRow[] {
  const { duplicateIndex, validateOneRow } = createValidationRunner(params);
  for (let i = 0; i < params.content.questions.length; i++) {
    duplicateIndex.addExistingQuestion(params.content.questions[i]);
  }
  const validated: ImportValidatedRow[] = [];
  for (let i = 0; i < params.rawRows.length; i++) {
    validated.push(validateOneRow(params.rawRows[i], i));
  }
  return validated;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/**
 * Tarayıcıyı dondurmadan parçalı (time-sliced) doğrulama yürütür.
 * Her ~20 ms dilimde ana iş parçacığına nefes aldırır ve canlı ilerleme raporu gönderir.
 */
export async function validateImportRowsAsync(
  params: ImportValidationParams & {
    onProgress?: (progress: ImportValidationProgress) => void;
    signal?: AbortSignal;
  },
): Promise<{ rows: ImportValidatedRow[]; aborted: boolean }> {
  const { rawRows, content, onProgress, signal } = params;
  const { duplicateIndex, validateOneRow } = createValidationRunner(params);

  const existingTotal = content.questions.length;
  const incomingTotal = rawRows.length;
  const SLICE_BUDGET_MS = 20;

  // Faz 1: Mevcut soru havuzunu indeksle (parçalı)
  if (existingTotal > 0) {
    onProgress?.({
      phase: 'indexing',
      phaseLabel: `Mevcut ${existingTotal} soru mükerrer kontrolü için indeksleniyor...`,
      processed: 0,
      total: existingTotal,
      percent: 5,
      validSoFar: 0,
      warningSoFar: 0,
      errorSoFar: 0,
      duplicateSoFar: 0,
    });
    await yieldToMainThread();

    let sliceStart = performance.now();
    for (let i = 0; i < existingTotal; i++) {
      if (signal?.aborted) {
        return { rows: [], aborted: true };
      }
      duplicateIndex.addExistingQuestion(content.questions[i]);

      if (i % 50 === 49 && performance.now() - sliceStart >= SLICE_BUDGET_MS) {
        const idxPct = 5 + Math.round(((i + 1) / existingTotal) * 20); // %5 -> %25
        onProgress?.({
          phase: 'indexing',
          phaseLabel: `Mevcut soru havuzu indeksleniyor (${i + 1} / ${existingTotal})...`,
          processed: i + 1,
          total: existingTotal,
          percent: idxPct,
          validSoFar: 0,
          warningSoFar: 0,
          errorSoFar: 0,
          duplicateSoFar: 0,
        });
        await yieldToMainThread();
        sliceStart = performance.now();
      }
    }
  }

  // Faz 2: Gelen satırları doğrula ve benzerlik kontrolü yap (parçalı)
  const validated: ImportValidatedRow[] = [];
  let validSoFar = 0;
  let warningSoFar = 0;
  let errorSoFar = 0;
  let duplicateSoFar = 0;

  onProgress?.({
    phase: 'validating',
    phaseLabel: `Sorular denetleniyor (0 / ${incomingTotal})...`,
    processed: 0,
    total: incomingTotal,
    percent: 25,
    validSoFar: 0,
    warningSoFar: 0,
    errorSoFar: 0,
    duplicateSoFar: 0,
  });
  await yieldToMainThread();

  let sliceStart = performance.now();
  for (let i = 0; i < incomingTotal; i++) {
    if (signal?.aborted) {
      return { rows: [], aborted: true };
    }
    const row = validateOneRow(rawRows[i], i);
    validated.push(row);

    if (row.errors.length > 0) {
      errorSoFar++;
    } else if (row.warnings.length > 0) {
      warningSoFar++;
    } else {
      validSoFar++;
    }
    if (row.duplicateInfo.type !== 'none') {
      duplicateSoFar++;
    }

    const processed = i + 1;
    if (
      processed === incomingTotal ||
      (processed % 10 === 0 && performance.now() - sliceStart >= SLICE_BUDGET_MS)
    ) {
      const pct =
        incomingTotal === 0 ? 100 : 25 + Math.round((processed / incomingTotal) * 75);
      onProgress?.({
        phase: 'validating',
        phaseLabel: `Sorular denetleniyor (${processed} / ${incomingTotal})...`,
        processed,
        total: incomingTotal,
        percent: Math.min(100, pct),
        validSoFar,
        warningSoFar,
        errorSoFar,
        duplicateSoFar,
      });
      if (processed < incomingTotal) {
        await yieldToMainThread();
        sliceStart = performance.now();
      }
    }
  }

  return { rows: validated, aborted: false };
}

function computeChangedFields(existing: Question, incoming: Partial<Question>): string[] {
  const changed: string[] = [];
  if (incoming.subjectId && incoming.subjectId !== existing.subjectId) changed.push('Ders');
  if (incoming.stem && incoming.stem !== existing.stem) changed.push('Soru Kökü');
  if (incoming.topicId && incoming.topicId !== existing.topicId) changed.push('Ünite');
  if (
    incoming.subtopicId !== undefined &&
    (incoming.subtopicId || '') !== (existing.subtopicId || '')
  ) {
    changed.push('Alt Konu');
  }
  if (incoming.correctOption && incoming.correctOption !== existing.correctOption) {
    changed.push('Doğru Şık');
  }
  if (incoming.initialDifficulty && incoming.initialDifficulty !== existing.initialDifficulty) {
    changed.push('Zorluk');
  }
  if (incoming.cognitiveLevel && incoming.cognitiveLevel !== existing.cognitiveLevel) {
    changed.push('Bilişsel Düzey');
  }
  if (incoming.status && incoming.status !== existing.status) changed.push('Durum');
  if (incoming.solution !== undefined && incoming.solution !== existing.solution) {
    changed.push('Çözüm');
  }
  if (incoming.hint !== undefined && incoming.hint !== existing.hint) {
    changed.push('İpucu');
  }
  if (incoming.svgChart && incoming.svgChart !== (existing.svgChart ?? '')) {
    changed.push('SVG Grafik');
  }
  if (
    incoming.examTags &&
    incoming.examTags.slice().sort().join(',') !== existing.examTags.slice().sort().join(',')
  ) {
    changed.push('Sınav Etiketleri');
  }
  if (incoming.options) {
    for (const k of OPTION_KEYS) {
      if (incoming.options[k] !== existing.options[k]) {
        changed.push(`Şık ${k}`);
      }
    }
  }
  if (incoming.distractorAnalysis) {
    for (const k of OPTION_KEYS) {
      const nextDist = incoming.distractorAnalysis[k];
      if (nextDist && nextDist !== (existing.distractorAnalysis?.[k] ?? '')) {
        changed.push(`Çeldirici ${k}`);
      }
    }
  }
  return changed;
}

/* ---------------- 2 SEKMELİ AKILLI ŞABLON + DIŞA AKTARIMLAR ---------------- */

export function buildSmartTemplateWorkbookBlob(content: ContentStore): Blob {
  const wb = XLSX.utils.book_new();
  const firstTopicId = content.topics[0]?.id ?? 'mikro-u1';
  const firstSubtopicId =
    (content.subtopics ?? []).find((st) => st.topicId === firstTopicId)?.id ?? '';

  const sampleRows = [
    {
      id: '',
      subjectId: content.subjects[0]?.id ?? 'mikro',
      topicId: firstTopicId,
      subtopicId: firstSubtopicId,
      examTags: 'kpss-a, sayistay',
      stem: 'Örnek soru: Talep eğrisi yatay eksene paralel ise talebin fiyat esnekliği kaçtır?',
      optionA: '0',
      optionB: '1',
      optionC: 'Sonsuz',
      optionD: '0.5',
      optionE: '2',
      correctOption: 'C',
      initialDifficulty: 'kolay',
      cognitiveLevel: 'bilgi',
      hint: 'Yatay talep eğrisinde en küçük fiyat değişimi miktarı sonsuz etkiler.',
      solution: 'Yatay eksene paralel talep eğrisi tam esnektir ($|e_d| = \\infty$).',
      distractorA: '0 dikey eksene paralel (tam inelastik) taleptir.',
      distractorB: '1 birim esnekliği ifade eder.',
      distractorC: '',
      distractorD: '',
      distractorE: '',
      svgChart: '',
      status: 'active',
    },
  ];

  const wsQuestions = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, wsQuestions, 'Sorular');

  const topicOrderById = new Map(content.topics.map((t) => [t.id, t.order]));
  const guideRows: Record<string, string>[] = [
    {
      Kod_Turu: 'NOT',
      Gecerli_Kod: 'ID BOS BIRAKIN',
      Konu_Kodu: '-',
      Faz_ve_Zorluk: '-',
      Aciklama:
        'Yeni soru eklerken "id" sütununu boş bırakın; uygulama sıradaki güvenli ID\'yi otomatik atar. subtopicId sütununa hem "mikro-u3-k5" hem de doğrudan müfredat konu kodu "3.5" yazabilirsiniz.',
    },
    ...content.exams.map((e) => ({
      Kod_Turu: 'examTags',
      Gecerli_Kod: e.id,
      Konu_Kodu: '-',
      Faz_ve_Zorluk: '-',
      Aciklama: e.name,
    })),
    ...content.subjects.map((s) => ({
      Kod_Turu: 'subjectId',
      Gecerli_Kod: s.id,
      Konu_Kodu: '-',
      Faz_ve_Zorluk: '-',
      Aciklama: s.name,
    })),
    ...content.topics
      .filter((t) => !isOtherTopicId(t.id))
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
        Kod_Turu: 'topicId',
        Gecerli_Kod: t.id,
        Konu_Kodu: `Ünite ${t.order}`,
        Faz_ve_Zorluk: t.phase ?? '-',
        Aciklama: `${t.order}. ${t.title}${t.sourceRef ? ` (${t.sourceRef})` : ''}`,
      })),
    ...(content.subtopics ?? [])
      .filter((st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id))
      .slice()
      .sort(
        (a, b) =>
          (topicOrderById.get(a.topicId) ?? 999) - (topicOrderById.get(b.topicId) ?? 999) ||
          a.order - b.order,
      )
      .map((st) => ({
        Kod_Turu: 'subtopicId',
        Gecerli_Kod: st.id,
        Konu_Kodu: st.code ?? `${topicOrderById.get(st.topicId) ?? 1}.${st.order}`,
        Faz_ve_Zorluk: [st.difficultyLabel, st.sourceRef].filter(Boolean).join(' · ') || '-',
        Aciklama: `${st.title}${st.learningObjectives ? ` — Kazanım: ${st.learningObjectives}` : ''}`,
      })),
    {
      Kod_Turu: 'initialDifficulty',
      Gecerli_Kod: 'kolay | orta | zor',
      Konu_Kodu: '-',
      Faz_ve_Zorluk: '-',
      Aciklama: 'easy | medium | hard karşılıkları otomatik eşlenir.',
    },
    {
      Kod_Turu: 'cognitiveLevel',
      Gecerli_Kod: 'bilgi | kavrama | uygulama | analiz',
      Konu_Kodu: '-',
      Faz_ve_Zorluk: '-',
      Aciklama: 'knowledge | comprehension | application | analysis karşılıkları otomatik eşlenir.',
    },
  ];

  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Kilavuz_ve_Kodlar');

  const arr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arr], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildQuestionsExportWorkbookBlob(
  questions: Question[],
  content: ContentStore,
): Blob {
  const wb = XLSX.utils.book_new();
  const topicsById = new Map(content.topics.map((t) => [t.id, t.title]));
  const rows = questions.map((q) => ({
    id: q.id,
    subjectId: q.subjectId,
    topicId: q.topicId,
    subtopicId: q.subtopicId ?? '',
    examTags: q.examTags.join(', '),
    stem: q.stem,
    optionA: q.options.A,
    optionB: q.options.B,
    optionC: q.options.C,
    optionD: q.options.D,
    optionE: q.options.E,
    correctOption: q.correctOption,
    initialDifficulty: q.initialDifficulty,
    cognitiveLevel: q.cognitiveLevel,
    hint: q.hint,
    solution: q.solution,
    distractorA: q.distractorAnalysis.A ?? '',
    distractorB: q.distractorAnalysis.B ?? '',
    distractorC: q.distractorAnalysis.C ?? '',
    distractorD: q.distractorAnalysis.D ?? '',
    distractorE: q.distractorAnalysis.E ?? '',
    svgChart: q.svgChart ?? '',
    status: q.status,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sorular');

  const guideRows = content.topics.map((t) => ({
    subjectId: t.subjectId,
    topicId: t.id,
    Unite: t.title,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(guideRows), 'Kilavuz_ve_Kodlar');

  const subtopicRows = (content.subtopics ?? []).map((st) => ({
    subjectId: st.subjectId,
    topicId: st.topicId,
    Unite: topicsById.get(st.topicId) ?? st.topicId,
    subtopicId: st.id,
    Alt_Konu: st.title,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(subtopicRows), 'Alt_Konu_Kodlari');

  const arr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arr], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Mevcut soruları şıklara ve metinlere dokunmadan sadece ID + subtopicId (ve gerekirse topicId)
 * üzerinden topluca alt konulara dağıtmak için sade 2 sekmeli Excel şablonu üretir.
 */
export function buildSubtopicMappingTemplateBlob(
  questions: Question[],
  content: ContentStore,
): Blob {
  const wb = XLSX.utils.book_new();
  const topicsById = new Map(content.topics.map((t) => [t.id, t.title]));

  const mappingRows = questions.map((q) => ({
    id: q.id,
    topicId: q.topicId,
    subtopicId: q.subtopicId ?? '',
    Unite_Adi: topicsById.get(q.topicId) ?? q.topicId,
    Soru_Onizleme: q.stem.length > 120 ? `${q.stem.slice(0, 120)}...` : q.stem,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mappingRows), 'Konu_Esleme');

  const codeRows = [
    {
      subjectId: 'BILGI',
      topicId: '-',
      Unite: 'KULLANIM KILAVUZU',
      subtopicId: 'bos / -',
      Alt_Konu:
        'subtopicId boş bırakılırsa mevcut değer korunur. Alt konuyu kaldırmak için "-" yazın. Değiştirdiğiniz dosyayı doğrudan Excel İçe Aktar ekranına yükleyin (soru metni ve öğrenci geçmişi korunur).',
    },
    ...(content.subtopics ?? []).map((st) => ({
      subjectId: st.subjectId,
      topicId: st.topicId,
      Unite: topicsById.get(st.topicId) ?? st.topicId,
      subtopicId: st.id,
      Alt_Konu: `${st.order}. ${st.title}`,
    })),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(codeRows), 'Alt_Konu_Kodlari');

  const arr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arr], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildErrorReportWorkbookBlob(failedRows: ImportValidatedRow[]): Blob {
  const wb = XLSX.utils.book_new();
  const rows = failedRows.map((r) => ({
    Satir_No: r.rowNumber,
    ...r.rawRow,
    Hata_Sebebi: [...r.errors, ...r.warnings].join(' | '),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Hatali_Satirlar');
  const arr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arr], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
