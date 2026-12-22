import * as XLSX from 'xlsx';
import type {
  ContentStore,
  CurriculumDifficultyLabel,
  Question,
  SubtopicDefinition,
  TopicDefinition,
} from '../types';
import {
  MIKRO_CURRICULUM_SUBTOPICS,
  MIKRO_CURRICULUM_TOPICS,
  SEED_QUESTION_CURRICULUM_MAP,
} from '../data/mikroCurriculum';
import { SEED_SUMMARIES } from '../data/seedData';
import { normalizeTurkishText } from './duplicateGuard';

export type TaxonomyImportMode = 'merge' | 'replace';

export const OTHER_TOPIC_SUFFIX = '-diger';
export const OTHER_SUBTOPIC_SUFFIX = '-diger-k1';

export function getOtherTopicId(subjectId: string): string {
  const cleanSubject =
    subjectId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '') || 'mikro';
  return `${cleanSubject}${OTHER_TOPIC_SUFFIX}`;
}

export function getOtherSubtopicId(subjectId: string): string {
  const cleanSubject =
    subjectId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '') || 'mikro';
  return `${cleanSubject}${OTHER_SUBTOPIC_SUFFIX}`;
}

export function isOtherTopicId(topicId?: string | null): boolean {
  return Boolean(topicId && topicId.toLowerCase().endsWith(OTHER_TOPIC_SUFFIX));
}

export function isOtherSubtopicId(subtopicId?: string | null): boolean {
  return Boolean(subtopicId && subtopicId.toLowerCase().endsWith(OTHER_SUBTOPIC_SUFFIX));
}

export function buildOtherTopicDefinition(subjectId: string): TopicDefinition {
  const cleanSubject =
    subjectId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '') || 'mikro';
  return {
    id: getOtherTopicId(cleanSubject),
    subjectId: cleanSubject,
    order: 999,
    title: 'Diğer (Müfredat Dışı)',
    subtitle: 'Müfredata uymayan sorular otomatik buraya yönlendirilir',
    estimatedMinutes: 15,
  };
}

export function buildOtherSubtopicDefinition(subjectId: string): SubtopicDefinition {
  const cleanSubject =
    subjectId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '') || 'mikro';
  return {
    id: getOtherSubtopicId(cleanSubject),
    subjectId: cleanSubject,
    topicId: getOtherTopicId(cleanSubject),
    order: 1,
    title: 'Diğer / Sınıflandırılmamış',
    subtitle: 'Müfredatla eşleşmeyen sorular inceleme için burada toplanır',
    estimatedMinutes: 10,
  };
}

/**
 * Ensures the canonical "Diğer" topic and its default subtopic exist for every
 * requested subjectId without modifying any other canonical units/subtopics.
 */
export function ensureOtherTaxonomyForSubjects(
  topics: TopicDefinition[],
  subtopics: SubtopicDefinition[],
  subjectIds: Iterable<string>,
): {
  topics: TopicDefinition[];
  subtopics: SubtopicDefinition[];
  createdTopicIds: string[];
  createdSubtopicIds: string[];
} {
  const nextTopics = [...topics];
  const nextSubtopics = [...subtopics];
  const topicIdSet = new Set(nextTopics.map((t) => t.id));
  const subtopicIdSet = new Set(nextSubtopics.map((st) => st.id));
  const createdTopicIds: string[] = [];
  const createdSubtopicIds: string[] = [];

  for (const rawSubjectId of subjectIds) {
    const cleanSubject =
      rawSubjectId
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '') || 'mikro';
    const otherTopicId = getOtherTopicId(cleanSubject);
    const otherSubtopicId = getOtherSubtopicId(cleanSubject);

    if (!topicIdSet.has(otherTopicId)) {
      nextTopics.push(buildOtherTopicDefinition(cleanSubject));
      topicIdSet.add(otherTopicId);
      createdTopicIds.push(otherTopicId);
    }
    if (!subtopicIdSet.has(otherSubtopicId)) {
      nextSubtopics.push(buildOtherSubtopicDefinition(cleanSubject));
      subtopicIdSet.add(otherSubtopicId);
      createdSubtopicIds.push(otherSubtopicId);
    }
  }

  return {
    topics: nextTopics,
    subtopics: nextSubtopics,
    createdTopicIds,
    createdSubtopicIds,
  };
}

/* ---------------- SEPARATE CURRICULUM (TAXONOMY) IMPORT / EXPORT ---------------- */

export interface ParsedTaxonomyPackage {
  sourceFormat: 'excel' | 'csv' | 'json';
  topics: TopicDefinition[];
  subtopics: SubtopicDefinition[];
  warnings: string[];
  errors: string[];
  newTopicsCount: number;
  updatedTopicsCount: number;
  newSubtopicsCount: number;
  updatedSubtopicsCount: number;
  displacedQuestionsOnReplaceCount: number;
}

const TAXONOMY_HEADER_ALIASES: Record<string, string> = {
  subjectid: 'subjectId',
  dersid: 'subjectId',
  derskodu: 'subjectId',
  ders: 'subjectId',
  topicid: 'topicId',
  uniteid: 'topicId',
  unitekodu: 'topicId',
  unite: 'topicId',
  konuid: 'topicId',
  uniteno: 'unitNo',
  unitenumarasi: 'unitNo',
  subtopicid: 'subtopicId',
  altkonuid: 'subtopicId',
  altkonukodu: 'subtopicId',
  altbaslikid: 'subtopicId',
  altbaslikkodu: 'subtopicId',
  altkonu: 'subtopicId',
  altbaslik: 'subtopicId',
  konukodu: 'code',
  code: 'code',
  order: 'order',
  sira: 'order',
  sirano: 'order',
  ogrenmefazi: 'phase',
  faz: 'phase',
  phase: 'phase',
  phaseorder: 'phaseOrder',
  fazsira: 'phaseOrder',
  title: 'title',
  baslik: 'title',
  ad: 'title',
  adi: 'title',
  uniteadi: 'unitTitle',
  altkonuadi: 'subtopicTitle',
  altkonubasligi: 'subtopicTitle',
  altkonubasligimikroadim: 'subtopicTitle',
  altbaslikadi: 'subtopicTitle',
  subtitle: 'subtitle',
  altaciklama: 'subtitle',
  aciklama: 'subtitle',
  kazanim: 'learningObjectives',
  kazanimkapsami: 'learningObjectives',
  learningobjectives: 'learningObjectives',
  ogrenilecektemelkavramlarvekapsam: 'learningObjectives',
  onkosul: 'prerequisites',
  onkosulkonu: 'prerequisites',
  onkosullar: 'prerequisites',
  prerequisites: 'prerequisites',
  zorluk: 'difficultyLabel',
  zorlukduzeyi: 'difficultyLabel',
  difficultylabel: 'difficultyLabel',
  estimatedminutes: 'estimatedMinutes',
  tahminisure: 'estimatedMinutes',
  tahminisuredk: 'estimatedMinutes',
  sure: 'estimatedMinutes',
  suredk: 'estimatedMinutes',
  dakika: 'estimatedMinutes',
  kaynak: 'sourceRef',
  kaynakeslesmesi: 'sourceRef',
  sourceref: 'sourceRef',
  id: 'id',
  kod: 'id',
};

function normalizeTaxHeader(raw: string): string {
  const compact = normalizeTurkishText(raw).replace(/[^a-z0-9]/g, '');
  return TAXONOMY_HEADER_ALIASES[compact] ?? raw.trim();
}

function sanitizeId(raw: string): string {
  return normalizeTurkishText(raw)
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

function parsePositiveInt(raw: unknown, fallback: number, min = 1, max = 999): number {
  const n = Number(String(raw ?? '').trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function parsePhaseOrder(phaseText?: string, explicitOrder?: unknown): number | undefined {
  if (explicitOrder !== undefined && String(explicitOrder).trim() !== '') {
    const parsed = Number(String(explicitOrder).trim());
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  if (!phaseText) return undefined;
  const match = phaseText.match(/faz\s*(\d+)/i) ?? phaseText.match(/(\d+)/);
  return match ? Number(match[1]) : undefined;
}

function parsePrerequisitesList(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const cleaned = raw.map((x) => String(x ?? '').trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : [];
  }
  const text = String(raw ?? '').trim();
  if (!text) return undefined;
  if (normalizeTurkishText(text) === 'yok' || text === '-') return [];
  return text
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeDifficultyLabel(raw: unknown): CurriculumDifficultyLabel | undefined {
  const norm = normalizeTurkishText(String(raw ?? '').trim());
  if (!norm) return undefined;
  if (norm.includes('baslangic') || norm === 'kolay' || norm === 'easy') return 'Başlangıç';
  if (norm.includes('ileri') || norm === 'zor' || norm === 'hard') return 'İleri';
  if (norm.includes('orta') || norm === 'medium') return 'Orta';
  return undefined;
}

function matrixToObjects(matrix: unknown[][]): Record<string, string>[] {
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((c) => normalizeTaxHeader(String(c ?? '').trim()));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const arr = matrix[i] ?? [];
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let col = 0; col < headers.length; col++) {
      const k = headers[col];
      if (!k) continue;
      const val = String(arr[col] ?? '').trim();
      obj[k] = val;
      if (val !== '') hasValue = true;
    }
    if (hasValue) rows.push(obj);
  }
  return rows;
}

function finalizeTaxonomyPackage(params: {
  sourceFormat: 'excel' | 'csv' | 'json';
  topics: TopicDefinition[];
  subtopics: SubtopicDefinition[];
  warnings: string[];
  errors: string[];
  currentContent: ContentStore;
}): ParsedTaxonomyPackage {
  const { sourceFormat, topics, subtopics, warnings, errors, currentContent } = params;

  const existingTopicIds = new Set(currentContent.topics.map((t) => t.id));
  const existingSubtopicIds = new Set((currentContent.subtopics ?? []).map((st) => st.id));

  const newTopicsCount = topics.filter((t) => !existingTopicIds.has(t.id)).length;
  const updatedTopicsCount = topics.filter((t) => existingTopicIds.has(t.id)).length;
  const newSubtopicsCount = subtopics.filter((st) => !existingSubtopicIds.has(st.id)).length;
  const updatedSubtopicsCount = subtopics.filter((st) => existingSubtopicIds.has(st.id)).length;

  // Estimate how many existing questions would be moved to "Diğer" in replace mode
  const incomingTopicIds = new Set(topics.map((t) => t.id));
  const incomingSubById = new Map(subtopics.map((st) => [st.id, st]));
  let displacedQuestionsOnReplaceCount = 0;

  for (const q of currentContent.questions) {
    if (isOtherTopicId(q.topicId)) continue;
    if (!incomingTopicIds.has(q.topicId)) {
      displacedQuestionsOnReplaceCount++;
      continue;
    }
    if (q.subtopicId) {
      const sub = incomingSubById.get(q.subtopicId);
      if (!sub || sub.topicId !== q.topicId) {
        displacedQuestionsOnReplaceCount++;
      }
    }
  }

  return {
    sourceFormat,
    topics,
    subtopics,
    warnings,
    errors,
    newTopicsCount,
    updatedTopicsCount,
    newSubtopicsCount,
    updatedSubtopicsCount,
    displacedQuestionsOnReplaceCount,
  };
}

/**
 * Parses a flat curriculum table (such as Mikro_Iktisat_Baslangic_Mufredati.csv) where each row
 * describes one subtopic/learning step along with its parent unit and phase metadata.
 */
function parseFlatCurriculumRows(params: {
  rows: Record<string, string>[];
  sourceFormat: 'excel' | 'csv';
  currentContent: ContentStore;
}): ParsedTaxonomyPackage {
  const { rows, sourceFormat, currentContent } = params;
  const warnings: string[] = [];
  const errors: string[] = [];
  const defaultSubjectId = currentContent.subjects[0]?.id ?? 'mikro';
  const validSubjectIds = new Set(currentContent.subjects.map((s) => s.id));

  const unitMap = new Map<
    string,
    {
      id: string;
      subjectId: string;
      order: number;
      title: string;
      phase?: string;
      phaseOrder?: number;
      totalMinutes: number;
      subTitles: string[];
      sourceRefs: string[];
    }
  >();

  const subtopics: SubtopicDefinition[] = [];
  const subtopicIds = new Set<string>();
  const subSeqByUnit = new Map<string, number>();

  rows.forEach((row, idx) => {
    const rowNum = idx + 2;
    const rawSubject = String(row.subjectId ?? defaultSubjectId).trim().toLowerCase();
    const subjectId = validSubjectIds.has(rawSubject) ? rawSubject : defaultSubjectId;

    const phase = String(row.phase ?? '').trim() || undefined;
    const phaseOrder = parsePhaseOrder(phase, row.phaseOrder);

    const code = String(row.code ?? '').trim();
    const codeParts = code.split('.');
    const unitNoFromCode =
      codeParts.length >= 2 && Number.isFinite(Number(codeParts[0]))
        ? Number(codeParts[0])
        : undefined;
    const unitNo = parsePositiveInt(row.unitNo ?? unitNoFromCode, 0, 0, 998);
    const unitTitle = String(row.unitTitle || row.title || '').trim();
    const rawTopicId = String(row.topicId ?? '').trim();
    const topicId =
      sanitizeId(rawTopicId) || (unitNo > 0 ? `${subjectId}-u${unitNo}` : '');

    if (!topicId || !unitTitle) {
      errors.push(
        `Satır ${rowNum}: Ünite No/Kodu veya Ünite Adı eksik ("${unitTitle || topicId || 'boş'}").`,
      );
      return;
    }

    const subTitle = String(row.subtopicTitle || '').trim();
    if (!subTitle) {
      errors.push(`Satır ${rowNum}: Alt konu başlığı boş olamaz.`);
      return;
    }

    const learningObjectives = String(row.learningObjectives || row.subtitle || '').trim();
    const prerequisites = parsePrerequisitesList(row.prerequisites);
    const difficultyLabel = normalizeDifficultyLabel(row.difficultyLabel);
    const estimatedMinutes = parsePositiveInt(row.estimatedMinutes, 30, 3, 240);
    const sourceRef = String(row.sourceRef ?? '').trim() || undefined;

    const unitEntry = unitMap.get(topicId);
    if (unitEntry) {
      unitEntry.totalMinutes += estimatedMinutes;
      unitEntry.subTitles.push(subTitle);
      if (sourceRef) unitEntry.sourceRefs.push(sourceRef);
    } else {
      unitMap.set(topicId, {
        id: topicId,
        subjectId,
        order: unitNo > 0 ? unitNo : unitMap.size + 1,
        title: unitTitle,
        phase,
        phaseOrder,
        totalMinutes: estimatedMinutes,
        subTitles: [subTitle],
        sourceRefs: sourceRef ? [sourceRef] : [],
      });
    }

    const nextSeq = (subSeqByUnit.get(topicId) ?? 0) + 1;
    const subOrderFromCode =
      codeParts.length === 2 && Number.isFinite(Number(codeParts[1]))
        ? Number(codeParts[1])
        : undefined;
    const subOrder = subOrderFromCode && subOrderFromCode > 0 ? subOrderFromCode : nextSeq;
    subSeqByUnit.set(topicId, Math.max(nextSeq, subOrder));

    const rawSubId = String(row.subtopicId ?? '').trim();
    const subId = sanitizeId(rawSubId) || `${topicId}-k${subOrder}`;
    if (subtopicIds.has(subId)) {
      warnings.push(`Satır ${rowNum}: "${subId}" alt konu kodu tekrar ediyor; ilk satır korundu.`);
      return;
    }
    subtopicIds.add(subId);

    subtopics.push({
      id: subId,
      subjectId,
      topicId,
      order: subOrder,
      code: code || `${unitNo > 0 ? unitNo : unitMap.size}.${subOrder}`,
      phase,
      title: subTitle,
      subtitle: learningObjectives || 'Ünite alt başlığı',
      learningObjectives: learningObjectives || undefined,
      prerequisites,
      difficultyLabel,
      estimatedMinutes,
      sourceRef,
    });
  });

  const topics: TopicDefinition[] = Array.from(unitMap.values())
    .sort((a, b) => a.order - b.order)
    .map((u) => {
      const uniqueRefs = Array.from(new Set(u.sourceRefs));
      const summarySource =
        uniqueRefs.length === 0
          ? undefined
          : uniqueRefs.length <= 2
            ? uniqueRefs.join(' · ')
            : `${uniqueRefs[0]} … ${uniqueRefs[uniqueRefs.length - 1]}`;
      const preview = u.subTitles.slice(0, 3).join(' · ');
      const subtitle =
        u.subTitles.length > 3
          ? `${preview} (+${u.subTitles.length - 3} alt konu)`
          : preview || 'Müfredat ünitesi';
      return {
        id: u.id,
        subjectId: u.subjectId,
        order: u.order,
        title: u.title,
        subtitle,
        estimatedMinutes: u.totalMinutes,
        phase: u.phase,
        phaseOrder: u.phaseOrder,
        sourceRef: summarySource,
      };
    });

  return finalizeTaxonomyPackage({
    sourceFormat,
    topics,
    subtopics,
    warnings,
    errors,
    currentContent,
  });
}

function isFlatCurriculumTable(rows: Record<string, string>[]): boolean {
  if (rows.length === 0) return false;
  const keys = new Set(Object.keys(rows[0]));
  return (
    (keys.has('unitTitle') || keys.has('unitNo')) &&
    (keys.has('subtopicTitle') || keys.has('code') || keys.has('learningObjectives'))
  );
}

/**
 * Parses a standalone curriculum CSV text (UTF-8, e.g. Mikro_Iktisat_Baslangic_Mufredati.csv).
 */
export function parseTaxonomyCsvText(
  rawText: string,
  currentContent: ContentStore,
): ParsedTaxonomyPackage {
  const cleanText = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    throw new Error('CSV dosyası boş.');
  }
  const wb = XLSX.read(cleanText, { type: 'string', raw: false });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });
  const rows = matrixToObjects(matrix);
  if (rows.length === 0) {
    throw new Error('CSV dosyasında geçerli müfredat satırı bulunamadı.');
  }
  return parseFlatCurriculumRows({
    rows,
    sourceFormat: 'csv',
    currentContent,
  });
}

/**
 * Parses a standalone curriculum JSON file. Supports:
 * - `{ topics: [...], subtopics: [...] }`
 * - `{ content: { topics: [...], subtopics: [...] } }`
 * - Nested format: `{ topics: [{ id, title, subtopics: [...] }] }`
 * - Direct array of topics with nested subtopics
 */
export function parseTaxonomyJsonText(
  rawText: string,
  currentContent: ContentStore,
): ParsedTaxonomyPackage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Müfredat JSON sözdizimi geçersiz. Lütfen dosya formatını kontrol edin.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Geçersiz müfredat JSON yapısı.');
  }

  const warnings: string[] = [];
  const errors: string[] = [];
  const defaultSubjectId = currentContent.subjects[0]?.id ?? 'mikro';
  const validSubjectIds = new Set(currentContent.subjects.map((s) => s.id));

  const root = parsed as Record<string, unknown>;
  const container =
    root.content && typeof root.content === 'object' && !Array.isArray(root.content)
      ? (root.content as Record<string, unknown>)
      : root;

  const rawTopics: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(container.topics)
      ? container.topics
      : Array.isArray(container.uniteler)
        ? container.uniteler
        : [];

  const rawSubtopics: unknown[] = Array.isArray(container.subtopics)
    ? container.subtopics
    : Array.isArray(container.altKonular)
      ? container.altKonular
      : Array.isArray(container.altBasliklar)
        ? container.altBasliklar
        : [];

  if (rawTopics.length === 0 && rawSubtopics.length === 0) {
    throw new Error(
      'JSON içinde "topics" (üniteler) veya "subtopics" (alt başlıklar) listesi bulunamadı.',
    );
  }

  const topics: TopicDefinition[] = [];
  const topicMap = new Map<string, TopicDefinition>();
  const subtopics: SubtopicDefinition[] = [];
  const subtopicIds = new Set<string>();

  rawTopics.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title ?? obj.baslik ?? obj.name ?? '').trim();
    const rawSubject = String(obj.subjectId ?? obj.dersId ?? defaultSubjectId)
      .trim()
      .toLowerCase();
    const subjectId = validSubjectIds.has(rawSubject) ? rawSubject : defaultSubjectId;
    if (rawSubject && !validSubjectIds.has(rawSubject)) {
      warnings.push(
        `Ünite #${idx + 1}: Ders kodu "${rawSubject}" bulunamadı; "${defaultSubjectId}" olarak bağlandı.`,
      );
    }

    const order = parsePositiveInt(obj.order ?? obj.sira, idx + 1, 1, 998);
    const rawId = String(obj.id ?? obj.topicId ?? obj.uniteId ?? '').trim();
    const id = sanitizeId(rawId) || `${subjectId}-u${order}`;

    if (!title) {
      errors.push(`Ünite #${idx + 1} (${id}): Ünite başlığı boş olamaz.`);
      return;
    }
    if (topicMap.has(id)) {
      warnings.push(`Ünite "${id}" dosyada birden fazla kez geçti; son tanım kullanıldı.`);
    }

    const phase = String(obj.phase ?? obj.faz ?? '').trim() || undefined;
    const topic: TopicDefinition = {
      id,
      subjectId,
      order,
      title,
      subtitle: String(obj.subtitle ?? obj.aciklama ?? '').trim() || 'Müfredat ünitesi',
      estimatedMinutes: parsePositiveInt(obj.estimatedMinutes ?? obj.sure, 30, 5, 900),
      phase,
      phaseOrder: parsePhaseOrder(phase, obj.phaseOrder),
      sourceRef: String(obj.sourceRef ?? obj.kaynak ?? '').trim() || undefined,
    };
    topicMap.set(id, topic);

    // Support nested subtopics inside each topic object
    const nestedSubs = Array.isArray(obj.subtopics)
      ? obj.subtopics
      : Array.isArray(obj.altKonular)
        ? obj.altKonular
        : Array.isArray(obj.altBasliklar)
          ? obj.altBasliklar
          : [];

    nestedSubs.forEach((subItem, subIdx) => {
      if (!subItem || typeof subItem !== 'object') return;
      const subObj = subItem as Record<string, unknown>;
      const subTitle = String(subObj.title ?? subObj.baslik ?? subObj.name ?? '').trim();
      const subOrder = parsePositiveInt(subObj.order ?? subObj.sira, subIdx + 1, 1, 999);
      const rawSubId = String(subObj.id ?? subObj.subtopicId ?? subObj.altKonuId ?? '').trim();
      const subId = sanitizeId(rawSubId) || `${id}-k${subOrder}`;
      if (!subTitle) {
        errors.push(`Alt Başlık (${id} #${subIdx + 1}): Başlık boş olamaz.`);
        return;
      }
      if (subtopicIds.has(subId)) {
        warnings.push(`Alt başlık "${subId}" mükerrer; ilk tanım korundu.`);
        return;
      }
      subtopicIds.add(subId);
      const learningObjectives =
        String(subObj.learningObjectives ?? subObj.kazanim ?? '').trim() || undefined;
      subtopics.push({
        id: subId,
        subjectId,
        topicId: id,
        order: subOrder,
        code: String(subObj.code ?? subObj.konuKodu ?? '').trim() || `${order}.${subOrder}`,
        phase: String(subObj.phase ?? phase ?? '').trim() || undefined,
        title: subTitle,
        subtitle:
          String(subObj.subtitle ?? subObj.aciklama ?? learningObjectives ?? '').trim() ||
          'Ünite alt başlığı',
        learningObjectives,
        prerequisites: parsePrerequisitesList(subObj.prerequisites ?? subObj.onKosul),
        difficultyLabel: normalizeDifficultyLabel(subObj.difficultyLabel ?? subObj.zorluk),
        estimatedMinutes: parsePositiveInt(subObj.estimatedMinutes ?? subObj.sure, 12, 3, 180),
        sourceRef: String(subObj.sourceRef ?? subObj.kaynak ?? '').trim() || undefined,
      });
    });
  });

  topics.push(...Array.from(topicMap.values()));

  // Also include existing topics when validating standalone subtopics-only files
  const knownTopicsMap = new Map<string, TopicDefinition>();
  for (const t of currentContent.topics) knownTopicsMap.set(t.id, t);
  for (const t of topics) knownTopicsMap.set(t.id, t);

  const subCountByTopic = new Map<string, number>();
  for (const st of subtopics) {
    subCountByTopic.set(st.topicId, (subCountByTopic.get(st.topicId) ?? 0) + 1);
  }

  rawSubtopics.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const subTitle = String(obj.title ?? obj.baslik ?? obj.name ?? '').trim();
    const rawTopicId = sanitizeId(String(obj.topicId ?? obj.uniteId ?? '').trim());
    const parentTopic = knownTopicsMap.get(rawTopicId);

    if (!rawTopicId || !parentTopic) {
      errors.push(
        `Alt Başlık #${idx + 1} ("${subTitle || rawTopicId || 'isimsiz'}"): Bağlı olduğu ünite kodu "${rawTopicId || '(boş)'}" ne bu dosyada ne de sistemde mevcut.`,
      );
      return;
    }

    const nextSeq = (subCountByTopic.get(parentTopic.id) ?? 0) + 1;
    const subOrder = parsePositiveInt(obj.order ?? obj.sira, nextSeq, 1, 999);
    const rawSubId = String(obj.id ?? obj.subtopicId ?? obj.altKonuId ?? '').trim();
    const subId = sanitizeId(rawSubId) || `${parentTopic.id}-k${subOrder}`;

    if (!subTitle) {
      errors.push(`Alt Başlık #${idx + 1} (${subId}): Alt başlık adı boş olamaz.`);
      return;
    }
    if (subtopicIds.has(subId)) {
      warnings.push(`Alt başlık "${subId}" mükerrer; ilk tanım korundu.`);
      return;
    }
    subtopicIds.add(subId);
    subCountByTopic.set(parentTopic.id, nextSeq);
    const learningObjectives =
      String(obj.learningObjectives ?? obj.kazanim ?? '').trim() || undefined;
    subtopics.push({
      id: subId,
      subjectId: parentTopic.subjectId,
      topicId: parentTopic.id,
      order: subOrder,
      code:
        String(obj.code ?? obj.konuKodu ?? '').trim() ||
        `${parentTopic.order}.${subOrder}`,
      phase: String(obj.phase ?? parentTopic.phase ?? '').trim() || undefined,
      title: subTitle,
      subtitle:
        String(obj.subtitle ?? obj.aciklama ?? learningObjectives ?? '').trim() ||
        'Ünite alt başlığı',
      learningObjectives,
      prerequisites: parsePrerequisitesList(obj.prerequisites ?? obj.onKosul),
      difficultyLabel: normalizeDifficultyLabel(obj.difficultyLabel ?? obj.zorluk),
      estimatedMinutes: parsePositiveInt(obj.estimatedMinutes ?? obj.sure, 12, 3, 180),
      sourceRef: String(obj.sourceRef ?? obj.kaynak ?? '').trim() || undefined,
    });
  });

  return finalizeTaxonomyPackage({
    sourceFormat: 'json',
    topics,
    subtopics,
    warnings,
    errors,
    currentContent,
  });
}

/**
 * Parses a standalone curriculum Excel (.xlsx) workbook. Supports both:
 * 1. Flat single-sheet curriculum format (Öğrenme Fazı, Ünite No, Ünite Adı, Konu Kodu, Alt Konu Başlığı, Kazanım...)
 * 2. 2-sheet format ("Uniteler" + "Alt_Konular")
 */
export function parseTaxonomyWorkbookArrayBuffer(
  buffer: ArrayBuffer,
  currentContent: ContentStore,
): ParsedTaxonomyPackage {
  const wb = XLSX.read(buffer, { type: 'array', raw: false, codepage: 65001 });
  const warnings: string[] = [];
  const errors: string[] = [];
  const defaultSubjectId = currentContent.subjects[0]?.id ?? 'mikro';
  const validSubjectIds = new Set(currentContent.subjects.map((s) => s.id));

  // Check if workbook is a flat single-sheet curriculum file
  if (wb.SheetNames.length === 1) {
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    });
    const rows = matrixToObjects(matrix);
    if (isFlatCurriculumTable(rows)) {
      return parseFlatCurriculumRows({
        rows,
        sourceFormat: 'excel',
        currentContent,
      });
    }
  }

  let topicRows: Record<string, string>[] = [];
  let subtopicRows: Record<string, string>[] = [];

  for (const sheetName of wb.SheetNames) {
    const normName = normalizeTurkishText(sheetName);
    const sheet = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    });
    const rows = matrixToObjects(matrix);
    if (rows.length === 0) continue;

    if (isFlatCurriculumTable(rows)) {
      return parseFlatCurriculumRows({
        rows,
        sourceFormat: 'excel',
        currentContent,
      });
    }

    const firstRowKeys = Object.keys(rows[0]);
    const hasSubtopicCol = firstRowKeys.includes('subtopicId');
    const isSubSheet =
      normName.includes('alt') || normName.includes('subtopic') || hasSubtopicCol;
    const isTopicSheet =
      normName.includes('unite') || normName.includes('topic');

    if (isSubSheet) {
      subtopicRows = subtopicRows.concat(rows);
    } else if (isTopicSheet) {
      topicRows = topicRows.concat(rows);
    } else if (topicRows.length === 0) {
      topicRows = rows;
    }
  }

  if (topicRows.length === 0 && subtopicRows.length === 0) {
    throw new Error(
      'Excel dosyasında "Uniteler", "Alt_Konular" veya standart müfredat tablosu bulunamadı.',
    );
  }

  const topicMap = new Map<string, TopicDefinition>();
  topicRows.forEach((row, idx) => {
    const rowNum = idx + 2;
    const rawSubject = String(row.subjectId ?? defaultSubjectId).trim().toLowerCase();
    const subjectId = validSubjectIds.has(rawSubject) ? rawSubject : defaultSubjectId;
    if (rawSubject && !validSubjectIds.has(rawSubject)) {
      warnings.push(
        `Uniteler satır ${rowNum}: Ders kodu "${rawSubject}" bulunamadı; "${defaultSubjectId}" kullanıldı.`,
      );
    }
    const order = parsePositiveInt(row.order ?? row.unitNo, idx + 1, 1, 998);
    const rawId = String(row.topicId || row.id || '').trim();
    const id = sanitizeId(rawId) || `${subjectId}-u${order}`;
    const title = String(row.title || row.unitTitle || '').trim();

    if (!title) {
      errors.push(`Uniteler satır ${rowNum} (${id}): Ünite başlığı boş olamaz.`);
      return;
    }
    if (topicMap.has(id)) {
      warnings.push(`Uniteler satır ${rowNum}: "${id}" kodu tekrar ediyor; son satır kullanıldı.`);
    }
    const phase = String(row.phase ?? '').trim() || undefined;
    topicMap.set(id, {
      id,
      subjectId,
      order,
      title,
      subtitle: String(row.subtitle ?? '').trim() || 'Müfredat ünitesi',
      estimatedMinutes: parsePositiveInt(row.estimatedMinutes, 30, 5, 900),
      phase,
      phaseOrder: parsePhaseOrder(phase, row.phaseOrder),
      sourceRef: String(row.sourceRef ?? '').trim() || undefined,
    });
  });

  const topics = Array.from(topicMap.values());
  const knownTopicsMap = new Map<string, TopicDefinition>();
  for (const t of currentContent.topics) knownTopicsMap.set(t.id, t);
  for (const t of topics) knownTopicsMap.set(t.id, t);

  const subtopics: SubtopicDefinition[] = [];
  const subtopicIds = new Set<string>();
  const subCountByTopic = new Map<string, number>();

  subtopicRows.forEach((row, idx) => {
    const rowNum = idx + 2;
    const rawTopicId = sanitizeId(String(row.topicId ?? '').trim());
    const parentTopic = knownTopicsMap.get(rawTopicId);
    const title = String(row.title || row.subtopicTitle || '').trim();

    if (!rawTopicId || !parentTopic) {
      errors.push(
        `Alt_Konular satır ${rowNum} ("${title || rawTopicId || 'boş'}"): Bağlı ünite kodu "${rawTopicId || '(boş)'}" ne bu dosyada ne de sistemde mevcut.`,
      );
      return;
    }
    if (!title) {
      errors.push(`Alt_Konular satır ${rowNum}: Alt konu başlığı boş olamaz.`);
      return;
    }

    const nextSeq = (subCountByTopic.get(parentTopic.id) ?? 0) + 1;
    const order = parsePositiveInt(row.order, nextSeq, 1, 999);
    const rawSubId = String(row.subtopicId || row.id || '').trim();
    const subId = sanitizeId(rawSubId) || `${parentTopic.id}-k${order}`;

    if (subtopicIds.has(subId)) {
      warnings.push(`Alt_Konular satır ${rowNum}: "${subId}" mükerrer; ilk satır korundu.`);
      return;
    }
    subtopicIds.add(subId);
    subCountByTopic.set(parentTopic.id, nextSeq);

    const learningObjectives = String(row.learningObjectives ?? '').trim() || undefined;
    subtopics.push({
      id: subId,
      subjectId: parentTopic.subjectId,
      topicId: parentTopic.id,
      order,
      code: String(row.code ?? '').trim() || `${parentTopic.order}.${order}`,
      phase: String(row.phase ?? parentTopic.phase ?? '').trim() || undefined,
      title,
      subtitle:
        String(row.subtitle || learningObjectives || '').trim() || 'Ünite alt başlığı',
      learningObjectives,
      prerequisites: parsePrerequisitesList(row.prerequisites),
      difficultyLabel: normalizeDifficultyLabel(row.difficultyLabel),
      estimatedMinutes: parsePositiveInt(row.estimatedMinutes, 12, 3, 180),
      sourceRef: String(row.sourceRef ?? '').trim() || undefined,
    });
  });

  return finalizeTaxonomyPackage({
    sourceFormat: 'excel',
    topics,
    subtopics,
    warnings,
    errors,
    currentContent,
  });
}

/**
 * Builds a ParsedTaxonomyPackage from the bundled official 14-unit / 95-subtopic
 * Micro Economics curriculum so admins can apply it in one click.
 */
export function buildOfficialMikroCurriculumPackage(
  currentContent: ContentStore,
): ParsedTaxonomyPackage {
  return finalizeTaxonomyPackage({
    sourceFormat: 'csv',
    topics: MIKRO_CURRICULUM_TOPICS,
    subtopics: MIKRO_CURRICULUM_SUBTOPICS,
    warnings: [],
    errors: [],
    currentContent,
  });
}

/**
 * Applies a standalone curriculum package to ContentStore without deleting any questions
 * or touching ProgressStore. In 'replace' mode, any existing questions whose topic/subtopic
 * no longer exists in the new curriculum are safely moved into their subject's "Diğer" bucket.
 * Optionally remaps the built-in seed questions (mikro-0001..0012) and merges canonical summaries.
 */
export function applyTaxonomyPackageToContent(
  current: ContentStore,
  pkg: ParsedTaxonomyPackage,
  mode: TaxonomyImportMode,
  options?: { remapSeedQuestions?: boolean; mergeSeedSummaries?: boolean },
): {
  nextContent: ContentStore;
  movedToOtherCount: number;
  remappedSeedCount: number;
} {
  const now = new Date().toISOString();
  let nextTopics: TopicDefinition[];
  let nextSubtopics: SubtopicDefinition[];

  if (mode === 'replace') {
    nextTopics = pkg.topics.length > 0 ? [...pkg.topics] : [...current.topics];
    nextSubtopics =
      pkg.subtopics.length > 0 || pkg.topics.length > 0
        ? [...pkg.subtopics]
        : [...(current.subtopics ?? [])];
  } else {
    const topicMap = new Map<string, TopicDefinition>();
    for (const t of current.topics) topicMap.set(t.id, t);
    for (const t of pkg.topics) topicMap.set(t.id, t);
    nextTopics = Array.from(topicMap.values());

    const subMap = new Map<string, SubtopicDefinition>();
    for (const st of current.subtopics ?? []) subMap.set(st.id, st);
    for (const st of pkg.subtopics) subMap.set(st.id, st);
    nextSubtopics = Array.from(subMap.values());
  }

  // Re-validate existing questions against the authoritative curriculum;
  // any displaced question is routed to its subject's "Diğer" bucket (never deleted!)
  const validTopicIds = new Set(nextTopics.map((t) => t.id));
  const subtopicById = new Map(nextSubtopics.map((st) => [st.id, st]));
  const subjectsNeedingOther = new Set<string>();
  let movedToOtherCount = 0;
  let remappedSeedCount = 0;

  const nextQuestions: Question[] = current.questions.map((q) => {
    if (options?.remapSeedQuestions) {
      const targetSeed = SEED_QUESTION_CURRICULUM_MAP[q.id];
      if (
        targetSeed &&
        validTopicIds.has(targetSeed.topicId) &&
        subtopicById.has(targetSeed.subtopicId)
      ) {
        if (q.topicId !== targetSeed.topicId || q.subtopicId !== targetSeed.subtopicId) {
          remappedSeedCount++;
        }
        return {
          ...q,
          topicId: targetSeed.topicId,
          subtopicId: targetSeed.subtopicId,
          updatedAt: now,
        };
      }
    }

    if (isOtherTopicId(q.topicId)) {
      subjectsNeedingOther.add(q.subjectId);
      return {
        ...q,
        topicId: getOtherTopicId(q.subjectId),
        subtopicId: getOtherSubtopicId(q.subjectId),
      };
    }

    const topicValid = validTopicIds.has(q.topicId);
    const subValid =
      !q.subtopicId ||
      (subtopicById.has(q.subtopicId) && subtopicById.get(q.subtopicId)!.topicId === q.topicId);

    if (topicValid && subValid) {
      return q;
    }

    movedToOtherCount++;
    subjectsNeedingOther.add(q.subjectId);
    return {
      ...q,
      topicId: getOtherTopicId(q.subjectId),
      subtopicId: getOtherSubtopicId(q.subjectId),
      updatedAt: now,
    };
  });

  if (subjectsNeedingOther.size > 0) {
    const ensured = ensureOtherTaxonomyForSubjects(nextTopics, nextSubtopics, subjectsNeedingOther);
    nextTopics = ensured.topics;
    nextSubtopics = ensured.subtopics;
  }

  const nextSummaries = options?.mergeSeedSummaries
    ? { ...SEED_SUMMARIES, ...current.summaries }
    : current.summaries;

  return {
    nextContent: {
      ...current,
      topics: nextTopics,
      subtopics: nextSubtopics,
      summaries: nextSummaries,
      questions: nextQuestions,
      updatedAt: now,
    },
    movedToOtherCount,
    remappedSeedCount,
  };
}

/**
 * Exports ONLY the canonical curriculum (Units + Subtopics, excluding system "Diğer" buckets)
 * as a clean 2-sheet Excel (.xlsx) workbook preserving all kazanım, phase, prerequisite, and source fields.
 */
export function buildTaxonomyWorkbookBlob(content: ContentStore): Blob {
  const wb = XLSX.utils.book_new();
  const canonicalTopics = content.topics
    .filter((t) => !isOtherTopicId(t.id))
    .slice()
    .sort((a, b) => a.order - b.order);
  const topicOrderMap = new Map(canonicalTopics.map((t) => [t.id, t.order]));
  const canonicalSubtopics = (content.subtopics ?? [])
    .filter((st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id))
    .slice()
    .sort(
      (a, b) =>
        (topicOrderMap.get(a.topicId) ?? 999) - (topicOrderMap.get(b.topicId) ?? 999) ||
        a.order - b.order,
    );

  const defaultSubjectId = content.subjects[0]?.id ?? 'mikro';
  const topicRows =
    canonicalTopics.length > 0
      ? canonicalTopics.map((t) => ({
          subjectId: t.subjectId,
          topicId: t.id,
          phase: t.phase ?? '',
          phaseOrder: t.phaseOrder ?? '',
          order: t.order,
          title: t.title,
          subtitle: t.subtitle,
          estimatedMinutes: t.estimatedMinutes,
          sourceRef: t.sourceRef ?? '',
        }))
      : [
          {
            subjectId: defaultSubjectId,
            topicId: `${defaultSubjectId}-u1`,
            phase: 'Faz 1: Temeller',
            phaseOrder: 1,
            order: 1,
            title: 'Örnek Ünite 1',
            subtitle: 'Kısa ünite açıklaması',
            estimatedMinutes: 30,
            sourceRef: '',
          },
        ];

  const firstTopicId = topicRows[0]?.topicId ?? `${defaultSubjectId}-u1`;
  const subtopicRows =
    canonicalSubtopics.length > 0
      ? canonicalSubtopics.map((st) => ({
          subjectId: st.subjectId,
          topicId: st.topicId,
          subtopicId: st.id,
          code: st.code ?? `${topicOrderMap.get(st.topicId) ?? 1}.${st.order}`,
          phase: st.phase ?? '',
          order: st.order,
          title: st.title,
          learningObjectives: st.learningObjectives ?? st.subtitle,
          prerequisites: (st.prerequisites ?? []).join(', ') || 'Yok',
          difficultyLabel: st.difficultyLabel ?? 'Orta',
          estimatedMinutes: st.estimatedMinutes,
          sourceRef: st.sourceRef ?? '',
        }))
      : [
          {
            subjectId: defaultSubjectId,
            topicId: firstTopicId,
            subtopicId: `${firstTopicId}-k1`,
            code: '1.1',
            phase: 'Faz 1: Temeller',
            order: 1,
            title: 'Örnek Alt Başlık 1',
            learningObjectives: 'Kısa alt başlık kazanımı',
            prerequisites: 'Yok',
            difficultyLabel: 'Başlangıç',
            estimatedMinutes: 25,
            sourceRef: '',
          },
        ];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(topicRows), 'Uniteler');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(subtopicRows), 'Alt_Konular');

  const arr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arr], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Exports ONLY the canonical curriculum (Units + Subtopics) as clean JSON.
 */
export function buildTaxonomyJsonExport(content: ContentStore) {
  return {
    type: 'akademikpusula_taxonomy',
    schemaVersion: content.schemaVersion,
    exportedAt: new Date().toISOString(),
    subjects: content.subjects,
    topics: content.topics.filter((t) => !isOtherTopicId(t.id)),
    subtopics: (content.subtopics ?? []).filter(
      (st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id),
    ),
  };
}
