import * as XLSX from 'xlsx';
import type { ContentStore, QuickCheckCard, TopicSummary } from '../types';
import { normalizeTurkishText } from './duplicateGuard';
import { isOtherSubtopicId, isOtherTopicId } from './taxonomyImporter';
import { hasBalancedKatexDelimiters, parseDelimitedText } from './xlsxImporter';

export const SUMMARY_IMPORT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const FIRESTORE_CATALOG_WARN_BYTES = 850 * 1024; // ~850 KB (1 MB Firestore belge sınırına karşı uyarı)
export const FIRESTORE_CATALOG_HARD_BYTES = 980 * 1024; // ~980 KB güvenli tavan

export type SummaryImportMode = 'merge' | 'replace';

export interface ResolvedSummaryTarget {
  targetId: string;
  targetKind: 'subtopic' | 'topic';
  displayLabel: string;
  code?: string;
  parentTopicTitle?: string;
}

export interface SummaryImportValidatedRow {
  rowNumber: number;
  rawTarget: string;
  resolvedTarget: ResolvedSummaryTarget | null;
  summary: TopicSummary;
  mode: 'create' | 'update';
  orphanTarget: boolean;
  errors: string[];
  warnings: string[];
  skipped: boolean;
}

export interface ParsedSummaryImportBatch {
  sourceFormat: 'excel' | 'delimited' | 'json';
  rows: SummaryImportValidatedRow[];
  sheetNames?: string[];
  selectedSheet?: string;
  globalWarnings: string[];
}

export interface SummaryImportApplyResult {
  nextContent: ContentStore;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  totalSummariesAfter: number;
  estimatedCatalogBytes: number;
}

/* ---------------- YARDIMCI NORMALİZASYONLAR ---------------- */

function normalizeHeaderKey(raw: string): string {
  return normalizeTurkishText(raw).replace(/[^a-z0-9]/g, '');
}

const SUMMARY_HEADER_ALIASES: Record<string, string> = {
  // Hedef (Alt Konu Kodu / ID / Ünite)
  targetid: 'target',
  hedef: 'target',
  hedefid: 'target',
  konukodu: 'target',
  konuno: 'target',
  kod: 'target',
  code: 'target',
  id: 'target',
  topicid: 'target',
  subtopicid: 'target',
  altkonuid: 'target',
  altkonukodu: 'target',
  altkonu: 'target',
  altbaslik: 'target',
  altbaslikid: 'target',
  uniteid: 'target',
  uniteno: 'target',
  unite: 'target',
  konu: 'target',
  konuadi: 'target',
  baslik: 'target',

  // Temel Kavramlar / Zihinsel Modeller
  mentalmodels: 'mentalModels',
  zihinselmodeller: 'mentalModels',
  temelkavramlar: 'mentalModels',
  kavramlar: 'mentalModels',
  ozet: 'mentalModels',
  konuozeti: 'mentalModels',
  maddeler: 'mentalModels',
  summary: 'mentalModels',
  concepts: 'mentalModels',

  // Formüller
  keyformulas: 'keyFormulas',
  formulas: 'keyFormulas',
  formuller: 'keyFormulas',
  temelformuller: 'keyFormulas',
  kritikformuller: 'keyFormulas',

  // Karşılaştırma Tablosu
  comparisontable: 'comparisonTable',
  karsilastirmatablosu: 'comparisonTable',
  tablo: 'comparisonTable',
  comparisonheaders: 'comparisonHeaders',
  tablobasliklari: 'comparisonHeaders',
  tablobaslik: 'comparisonHeaders',
  karsilastirmabasliklari: 'comparisonHeaders',
  comparisonrows: 'comparisonRows',
  tablosatirlari: 'comparisonRows',
  tablosatir: 'comparisonRows',
  karsilastirmasatirlari: 'comparisonRows',

  // ÖSYM Tuzakları
  osymtraps: 'osymTraps',
  traps: 'osymTraps',
  osymtuzaklari: 'osymTraps',
  tuzaklar: 'osymTraps',
  sinavtuzaklari: 'osymTraps',
  dikkatnotlari: 'osymTraps',

  // Hızlı Kontrol Soruları
  quickchecks: 'quickChecks',
  checks: 'quickChecks',
  hizlikontrol: 'quickChecks',
  hizlikontrolsorulari: 'quickChecks',
  kendiniyokla: 'quickChecks',
  kontrolsorulari: 'quickChecks',
};

function stripOuterMathDelimiters(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
    return trimmed.slice(2, -2).trim();
  }
  if (trimmed.startsWith('$') && trimmed.endsWith('$') && trimmed.length > 2) {
    const inner = trimmed.slice(1, -1);
    if (!inner.includes('$')) {
      return inner.trim();
    }
  }
  return trimmed;
}

function stripBulletPrefix(line: string): string {
  return line.replace(/^\s*(?:[-*•▪▸]+|\d+[.)])\s+/, '').trim();
}

function splitMultiEntryCell(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  // Önce || ayırıcısı varsa onu kullan, yoksa satır sonlarına böl
  if (trimmed.includes('||')) {
    return trimmed
      .split('||')
      .map((item) => stripBulletPrefix(item.trim()))
      .filter(Boolean);
  }
  return trimmed
    .split(/\r?\n/)
    .map((line) => stripBulletPrefix(line.trim()))
    .filter(Boolean);
}

function tryParseJsonValue(raw: string): unknown | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function parseMentalModelsValue(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => stripBulletPrefix(String(item ?? '').trim()))
      .filter(Boolean);
  }
  const str = String(raw ?? '').trim();
  if (!str) return [];
  const asJson = tryParseJsonValue(str);
  if (Array.isArray(asJson)) {
    return asJson
      .map((item) => stripBulletPrefix(String(item ?? '').trim()))
      .filter(Boolean);
  }
  return splitMultiEntryCell(str);
}

function normalizeFormulaObject(item: unknown): { label: string; latex: string; note: string } | null {
  if (typeof item === 'string') {
    const parts = item.split('|').map((p) => p.trim());
    if (parts.length >= 3) {
      return {
        label: parts[0] || 'Formül',
        latex: stripOuterMathDelimiters(parts[1]),
        note: parts.slice(2).join(' | ').trim(),
      };
    }
    if (parts.length === 2) {
      return {
        label: parts[0] || 'Formül',
        latex: stripOuterMathDelimiters(parts[1]),
        note: '',
      };
    }
    const single = item.trim();
    if (!single) return null;
    return {
      label: 'Temel Formül',
      latex: stripOuterMathDelimiters(single),
      note: '',
    };
  }
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const label = String(obj.label ?? obj.title ?? obj.name ?? obj.baslik ?? obj.ad ?? '').trim();
  const latexRaw = String(obj.latex ?? obj.formula ?? obj.formul ?? obj.expr ?? '').trim();
  const note = String(obj.note ?? obj.description ?? obj.aciklama ?? obj.detail ?? '').trim();
  if (!label && !latexRaw && !note) return null;
  return {
    label: label || 'Temel Formül',
    latex: stripOuterMathDelimiters(latexRaw),
    note,
  };
}

function parseKeyFormulasValue(raw: unknown): TopicSummary['keyFormulas'] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => normalizeFormulaObject(item))
      .filter((item): item is { label: string; latex: string; note: string } => Boolean(item));
  }
  const str = String(raw ?? '').trim();
  if (!str) return [];
  const asJson = tryParseJsonValue(str);
  if (Array.isArray(asJson)) {
    return asJson
      .map((item) => normalizeFormulaObject(item))
      .filter((item): item is { label: string; latex: string; note: string } => Boolean(item));
  }
  return splitMultiEntryCell(str)
    .map((line) => normalizeFormulaObject(line))
    .filter((item): item is { label: string; latex: string; note: string } => Boolean(item));
}

function normalizeTrapObject(item: unknown): { title: string; detail: string } | null {
  if (typeof item === 'string') {
    const trimmed = item.trim();
    if (!trimmed) return null;
    if (trimmed.includes('|')) {
      const parts = trimmed.split('|').map((p) => p.trim());
      return {
        title: parts[0] || 'ÖSYM Tuzağı',
        detail: parts.slice(1).join(' | ').trim(),
      };
    }
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx > 2 && colonIdx < 80) {
      return {
        title: trimmed.slice(0, colonIdx).trim(),
        detail: trimmed.slice(colonIdx + 1).trim(),
      };
    }
    return { title: 'ÖSYM Tuzağı', detail: trimmed };
  }
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const title = String(obj.title ?? obj.label ?? obj.baslik ?? obj.tuzak ?? '').trim();
  const detail = String(obj.detail ?? obj.description ?? obj.aciklama ?? obj.text ?? '').trim();
  if (!title && !detail) return null;
  return {
    title: title || 'ÖSYM Tuzağı',
    detail: detail || title,
  };
}

function parseOsymTrapsValue(raw: unknown): TopicSummary['osymTraps'] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => normalizeTrapObject(item))
      .filter((item): item is { title: string; detail: string } => Boolean(item));
  }
  const str = String(raw ?? '').trim();
  if (!str) return [];
  const asJson = tryParseJsonValue(str);
  if (Array.isArray(asJson)) {
    return asJson
      .map((item) => normalizeTrapObject(item))
      .filter((item): item is { title: string; detail: string } => Boolean(item));
  }
  return splitMultiEntryCell(str)
    .map((line) => normalizeTrapObject(line))
    .filter((item): item is { title: string; detail: string } => Boolean(item));
}

function normalizeQuickCheckObject(
  item: unknown,
  targetIdSeed: string,
  idx: number,
): QuickCheckCard | null {
  const fallbackId = `${targetIdSeed || 'ozet'}-qc-${idx + 1}`;
  if (typeof item === 'string') {
    const trimmed = item.trim();
    if (!trimmed) return null;
    if (trimmed.includes('|')) {
      const parts = trimmed.split('|').map((p) => p.trim());
      return {
        id: fallbackId,
        prompt: parts[0] || '',
        answer: parts.slice(1).join(' | ').trim(),
      };
    }
    const qIdx = trimmed.indexOf('?');
    if (qIdx > 3 && qIdx < trimmed.length - 2) {
      return {
        id: fallbackId,
        prompt: trimmed.slice(0, qIdx + 1).trim(),
        answer: trimmed.slice(qIdx + 1).replace(/^[:\-–—\s]+/, '').trim(),
      };
    }
    return { id: fallbackId, prompt: trimmed, answer: '' };
  }
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const id = String(obj.id ?? '').trim() || fallbackId;
  const prompt = String(obj.prompt ?? obj.question ?? obj.soru ?? obj.q ?? '').trim();
  const answer = String(obj.answer ?? obj.cevap ?? obj.yanit ?? obj.a ?? '').trim();
  if (!prompt && !answer) return null;
  return { id, prompt, answer };
}

function parseQuickChecksValue(raw: unknown, targetIdSeed: string): QuickCheckCard[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item, idx) => normalizeQuickCheckObject(item, targetIdSeed, idx))
      .filter((item): item is QuickCheckCard => Boolean(item && item.prompt));
  }
  const str = String(raw ?? '').trim();
  if (!str) return [];
  const asJson = tryParseJsonValue(str);
  if (Array.isArray(asJson)) {
    return asJson
      .map((item, idx) => normalizeQuickCheckObject(item, targetIdSeed, idx))
      .filter((item): item is QuickCheckCard => Boolean(item && item.prompt));
  }
  return splitMultiEntryCell(str)
    .map((line, idx) => normalizeQuickCheckObject(line, targetIdSeed, idx))
    .filter((item): item is QuickCheckCard => Boolean(item && item.prompt));
}

function parseComparisonTableValue(
  tableRaw: unknown,
  headersRaw?: unknown,
  rowsRaw?: unknown,
): TopicSummary['comparisonTable'] {
  // 1. Eğer doğrudan comparisonTable nesnesi / JSON string geldiyse
  let tableObj: Record<string, unknown> | null = null;
  if (tableRaw && typeof tableRaw === 'object' && !Array.isArray(tableRaw)) {
    tableObj = tableRaw as Record<string, unknown>;
  } else if (typeof tableRaw === 'string' && tableRaw.trim()) {
    const parsed = tryParseJsonValue(tableRaw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      tableObj = parsed as Record<string, unknown>;
    }
  }

  if (tableObj) {
    const headers = Array.isArray(tableObj.headers)
      ? tableObj.headers.map((h) => String(h ?? '').trim()).filter(Boolean)
      : [];
    const rawRows = Array.isArray(tableObj.rows) ? tableObj.rows : [];
    const rows: string[][] = rawRows
      .map((r) => {
        if (Array.isArray(r)) return r.map((c) => String(c ?? '').trim());
        if (r && typeof r === 'object' && Array.isArray((r as { cells?: unknown[] }).cells)) {
          return (r as { cells: unknown[] }).cells.map((c) => String(c ?? '').trim());
        }
        return [];
      })
      .filter((r) => r.some(Boolean));
    if (headers.length > 0 && rows.length > 0) {
      return { headers, rows };
    }
  }

  // 2. Ayrı sütunlar (comparisonHeaders + comparisonRows)
  let headers: string[] = [];
  if (Array.isArray(headersRaw)) {
    headers = headersRaw.map((h) => String(h ?? '').trim()).filter(Boolean);
  } else {
    const hStr = String(headersRaw ?? '').trim();
    if (hStr) {
      const parsed = tryParseJsonValue(hStr);
      if (Array.isArray(parsed)) {
        headers = parsed.map((h) => String(h ?? '').trim()).filter(Boolean);
      } else {
        const sep = hStr.includes('|') ? '|' : hStr.includes(';') ? ';' : ',';
        headers = hStr.split(sep).map((h) => h.trim()).filter(Boolean);
      }
    }
  }

  let rows: string[][] = [];
  if (Array.isArray(rowsRaw)) {
    rows = rowsRaw
      .map((r) =>
        Array.isArray(r)
          ? r.map((c) => String(c ?? '').trim())
          : String(r ?? '')
              .split('|')
              .map((c) => c.trim()),
      )
      .filter((r) => r.some(Boolean));
  } else {
    const rStr = String(rowsRaw ?? '').trim();
    if (rStr) {
      const parsed = tryParseJsonValue(rStr);
      if (Array.isArray(parsed)) {
        rows = parsed
          .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
          .filter((r) => r.some(Boolean));
      } else {
        const rowLines = splitMultiEntryCell(rStr);
        rows = rowLines
          .map((line) => {
            const sep = line.includes('|') ? '|' : ';';
            return line.split(sep).map((c) => c.trim());
          })
          .filter((r) => r.some(Boolean));
      }
    }
  }

  // Sütun sayısı hizalama
  if (headers.length > 0 && rows.length > 0) {
    const colCount = headers.length;
    const alignedRows = rows.map((row) => {
      if (row.length === colCount) return row;
      if (row.length > colCount) return row.slice(0, colCount);
      return [...row, ...Array.from({ length: colCount - row.length }, () => '—')];
    });
    return { headers, rows: alignedRows };
  }

  return { headers: [], rows: [] };
}

/* ---------------- MÜFREDAT HEDEF ÇÖZÜMLEYİCİ ---------------- */

export function getCanonicalSummaryTargets(content: ContentStore): ResolvedSummaryTarget[] {
  const topics = content.topics
    .filter((t) => !isOtherTopicId(t.id))
    .slice()
    .sort((a, b) => a.order - b.order);

  const topicMap = new Map(topics.map((t) => [t.id, t]));

  const subtopics = (content.subtopics ?? [])
    .filter((st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id))
    .slice()
    .sort((a, b) => {
      const ta = topicMap.get(a.topicId)?.order ?? 999;
      const tb = topicMap.get(b.topicId)?.order ?? 999;
      return ta - tb || a.order - b.order;
    });

  const subtopicTargets: ResolvedSummaryTarget[] = subtopics.map((st) => {
    const parent = topicMap.get(st.topicId);
    const code = st.code ?? (parent ? `${parent.order}.${st.order}` : undefined);
    return {
      targetId: st.id,
      targetKind: 'subtopic',
      code,
      parentTopicTitle: parent ? `${parent.order}. ${parent.title}` : undefined,
      displayLabel: code ? `${code} · ${st.title}` : st.title,
    };
  });

  const topicTargets: ResolvedSummaryTarget[] = topics.map((t) => ({
    targetId: t.id,
    targetKind: 'topic',
    code: `Ünite ${t.order}`,
    displayLabel: `Ünite ${t.order} · ${t.title}`,
  }));

  return [...subtopicTargets, ...topicTargets];
}

/**
 * Verilen hedef metnini (ID, "3.5" konu kodu, "Ünite 3", tam başlık vb.)
 * yalnızca resmi (kanonik) müfredat alt konu veya ünitelerine çözümler.
 */
export function resolveSummaryTarget(
  rawTarget: string,
  content: ContentStore,
): ResolvedSummaryTarget | null {
  const cleaned = String(rawTarget ?? '').trim();
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  const norm = normalizeTurkishText(cleaned);

  const topics = content.topics.filter((t) => !isOtherTopicId(t.id));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const subtopics = (content.subtopics ?? []).filter(
    (st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id),
  );

  // 1. Alt konu kesin ID eşleşmesi
  const subById = subtopics.find((st) => st.id.toLowerCase() === lower);
  if (subById) {
    const parent = topicMap.get(subById.topicId);
    const code = subById.code ?? (parent ? `${parent.order}.${subById.order}` : undefined);
    return {
      targetId: subById.id,
      targetKind: 'subtopic',
      code,
      parentTopicTitle: parent ? `${parent.order}. ${parent.title}` : undefined,
      displayLabel: code ? `${code} · ${subById.title}` : subById.title,
    };
  }

  // 2. Ünite kesin ID eşleşmesi
  const topicById = topics.find((t) => t.id.toLowerCase() === lower);
  if (topicById) {
    return {
      targetId: topicById.id,
      targetKind: 'topic',
      code: `Ünite ${topicById.order}`,
      displayLabel: `Ünite ${topicById.order} · ${topicById.title}`,
    };
  }

  // 3. Alt konu kodu eşleşmesi ("3.5", "Konu 3.5", "3.5 · Talebin Fiyat Esnekliği")
  const subCodeMatch = cleaned.match(/(?:^|\b)(?:konu\s*)?(\d{1,2}\.\d{1,2})(?:\b|$)/i);
  if (subCodeMatch) {
    const codeStr = subCodeMatch[1];
    const subByCode = subtopics.find((st) => {
      const parent = topicMap.get(st.topicId);
      const effectiveCode = st.code ?? (parent ? `${parent.order}.${st.order}` : '');
      return effectiveCode === codeStr;
    });
    if (subByCode) {
      const parent = topicMap.get(subByCode.topicId);
      const code = subByCode.code ?? codeStr;
      return {
        targetId: subByCode.id,
        targetKind: 'subtopic',
        code,
        parentTopicTitle: parent ? `${parent.order}. ${parent.title}` : undefined,
        displayLabel: `${code} · ${subByCode.title}`,
      };
    }
  }

  // 4. Ünite numarası eşleşmesi ("3", "Ünite 3", "U3", "3. Esneklik")
  const unitNumMatch = cleaned.match(/^(?:(?:u|unite|ünite)\s*)?(\d{1,2})(?:\s*[.:\-·].*)?$/i);
  if (unitNumMatch && !cleaned.includes('.')) {
    const orderNum = Number(unitNumMatch[1]);
    const topicByOrder = topics.find((t) => t.order === orderNum);
    if (topicByOrder) {
      return {
        targetId: topicByOrder.id,
        targetKind: 'topic',
        code: `Ünite ${topicByOrder.order}`,
        displayLabel: `Ünite ${topicByOrder.order} · ${topicByOrder.title}`,
      };
    }
  }
  const explicitUnitMatch = cleaned.match(/^(?:unite|ünite|u)\s*(\d{1,2})\b/i);
  if (explicitUnitMatch) {
    const orderNum = Number(explicitUnitMatch[1]);
    const topicByOrder = topics.find((t) => t.order === orderNum);
    if (topicByOrder) {
      return {
        targetId: topicByOrder.id,
        targetKind: 'topic',
        code: `Ünite ${topicByOrder.order}`,
        displayLabel: `Ünite ${topicByOrder.order} · ${topicByOrder.title}`,
      };
    }
  }

  // 5. Alt konu normalize tam başlık eşleşmesi
  const subByTitle = subtopics.find((st) => normalizeTurkishText(st.title) === norm);
  if (subByTitle) {
    const parent = topicMap.get(subByTitle.topicId);
    const code = subByTitle.code ?? (parent ? `${parent.order}.${subByTitle.order}` : undefined);
    return {
      targetId: subByTitle.id,
      targetKind: 'subtopic',
      code,
      parentTopicTitle: parent ? `${parent.order}. ${parent.title}` : undefined,
      displayLabel: code ? `${code} · ${subByTitle.title}` : subByTitle.title,
    };
  }

  // 6. Ünite normalize tam başlık eşleşmesi
  const topicByTitle = topics.find((t) => normalizeTurkishText(t.title) === norm);
  if (topicByTitle) {
    return {
      targetId: topicByTitle.id,
      targetKind: 'topic',
      code: `Ünite ${topicByTitle.order}`,
      displayLabel: `Ünite ${topicByTitle.order} · ${topicByTitle.title}`,
    };
  }

  return null;
}

/* ---------------- SATIR DOĞRULAMA MOTORU ---------------- */

interface RawSummaryDraft {
  rowNumber: number;
  rawTarget: string;
  mentalModels: string[];
  keyFormulas: TopicSummary['keyFormulas'];
  comparisonTable: TopicSummary['comparisonTable'];
  osymTraps: TopicSummary['osymTraps'];
  quickChecks: QuickCheckCard[];
}

export function validateSummaryRowDraft(
  draft: RawSummaryDraft,
  content: ContentStore,
  overrideTargetId?: string,
): SummaryImportValidatedRow {
  const errors: string[] = [];
  const warnings: string[] = [];

  const resolvedTarget = overrideTargetId
    ? resolveSummaryTarget(overrideTargetId, content)
    : resolveSummaryTarget(draft.rawTarget, content);

  const orphanTarget = !resolvedTarget;
  if (!draft.rawTarget.trim() && !overrideTargetId) {
    errors.push('Hedef konu kodu veya ID boş bırakılmış.');
  } else if (orphanTarget) {
    errors.push(
      `"${draft.rawTarget}" resmi müfredatta (14 ünite / 95 alt konu) bulunamadı. Aşağıdan geçerli bir başlığa eşleyebilirsiniz.`,
    );
  }

  const targetId = resolvedTarget?.targetId ?? draft.rawTarget.trim();
  const hasAnyContent =
    draft.mentalModels.length > 0 ||
    draft.keyFormulas.length > 0 ||
    (draft.comparisonTable.headers.length > 0 && draft.comparisonTable.rows.length > 0) ||
    draft.osymTraps.length > 0 ||
    draft.quickChecks.length > 0;

  if (!hasAnyContent) {
    errors.push(
      'En az bir özet içeriği (kavram, formül, karşılaştırma tablosu, ÖSYM tuzağı veya kontrol sorusu) doldurulmalıdır.',
    );
  }

  // KaTeX "$" denge kontrolü
  let katexIssueCount = 0;
  for (const m of draft.mentalModels) {
    if (!hasBalancedKatexDelimiters(m)) katexIssueCount++;
  }
  for (const f of draft.keyFormulas) {
    if (!hasBalancedKatexDelimiters(f.note)) katexIssueCount++;
    if (!f.latex.trim()) {
      warnings.push(`"${f.label}" formülünün LaTeX ifadesi boş.`);
    }
  }
  for (const t of draft.osymTraps) {
    if (!hasBalancedKatexDelimiters(t.detail)) katexIssueCount++;
  }
  for (const qc of draft.quickChecks) {
    if (!hasBalancedKatexDelimiters(qc.prompt) || !hasBalancedKatexDelimiters(qc.answer)) {
      katexIssueCount++;
    }
    if (!qc.answer.trim()) {
      warnings.push('Hızlı kontrol sorularından birinin yanıtı boş.');
    }
  }
  for (const row of draft.comparisonTable.rows) {
    for (const cell of row) {
      if (!hasBalancedKatexDelimiters(cell)) katexIssueCount++;
    }
  }

  if (katexIssueCount > 0) {
    warnings.push(
      `${katexIssueCount} alanda kapanmamış KaTeX "$" işareti tespit edildi (önizlemeden kontrol edin).`,
    );
  }

  const now = new Date().toISOString();
  const summary: TopicSummary = {
    topicId: targetId,
    mentalModels: draft.mentalModels,
    keyFormulas: draft.keyFormulas,
    comparisonTable: draft.comparisonTable,
    osymTraps: draft.osymTraps,
    quickChecks: draft.quickChecks.map((qc, idx) => ({
      ...qc,
      id: qc.id || `${targetId || 'ozet'}-qc-${idx + 1}`,
    })),
    updatedAt: now,
  };

  const existsAlready = Boolean(resolvedTarget && content.summaries[resolvedTarget.targetId]);

  return {
    rowNumber: draft.rowNumber,
    rawTarget: draft.rawTarget,
    resolvedTarget,
    summary,
    mode: existsAlready ? 'update' : 'create',
    orphanTarget,
    errors,
    warnings,
    skipped: false,
  };
}

function annotateDuplicateTargets(rows: SummaryImportValidatedRow[]): SummaryImportValidatedRow[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    if (!row.resolvedTarget) return row;
    const tid = row.resolvedTarget.targetId;
    const prevRow = seen.get(tid);
    seen.set(tid, row.rowNumber);
    if (prevRow !== undefined) {
      return {
        ...row,
        warnings: [
          ...row.warnings,
          `Aynı başlık Satır ${prevRow} içinde de var; içe aktarımda bu satır son güncel değer olarak geçerli olur.`,
        ],
      };
    }
    return row;
  });
}

/* ---------------- TABLO / EXCEL / GOOGLE SHEETS AYRIŞTIRICI ---------------- */

function normalizeTabularRow(rawRow: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawRow)) {
    const mapped = SUMMARY_HEADER_ALIASES[normalizeHeaderKey(key)];
    if (!mapped) continue;
    const trimmed = String(val ?? '').trim();
    if (!trimmed) continue;
    // Hedef sütununda birden fazla eşanlamlı varsa (ör. Konu_Kodu + Hedef_ID), ilk dolu olanı veya ID/kodu koru
    if (!out[mapped]) {
      out[mapped] = trimmed;
    }
  }
  return out;
}

export function validateSummaryTableRows(
  rawRows: Record<string, string>[],
  content: ContentStore,
  sourceFormat: 'excel' | 'delimited',
  sheetMeta?: { sheetNames: string[]; selectedSheet: string },
): ParsedSummaryImportBatch {
  const globalWarnings: string[] = [];
  const drafts: RawSummaryDraft[] = [];

  rawRows.forEach((rawRow, idx) => {
    const norm = normalizeTabularRow(rawRow);
    const hasAnything = Object.values(norm).some((v) => v.trim().length > 0);
    if (!hasAnything) return;

    const rawTarget = norm.target ?? '';
    drafts.push({
      rowNumber: idx + 2, // 1. satır başlık kabul edilir
      rawTarget,
      mentalModels: parseMentalModelsValue(norm.mentalModels ?? ''),
      keyFormulas: parseKeyFormulasValue(norm.keyFormulas ?? ''),
      comparisonTable: parseComparisonTableValue(
        norm.comparisonTable,
        norm.comparisonHeaders,
        norm.comparisonRows,
      ),
      osymTraps: parseOsymTrapsValue(norm.osymTraps ?? ''),
      quickChecks: parseQuickChecksValue(norm.quickChecks ?? '', rawTarget || `satir-${idx + 2}`),
    });
  });

  if (drafts.length === 0) {
    globalWarnings.push(
      'Tanınabilir özet sütunu içeren dolu satır bulunamadı. Şablondaki sütun başlıklarını (Konu_Kodu, Temel_Kavramlar vb.) koruduğunuzdan emin olun.',
    );
  }

  const validated = annotateDuplicateTargets(
    drafts.map((d) => validateSummaryRowDraft(d, content)),
  );

  return {
    sourceFormat,
    rows: validated,
    sheetNames: sheetMeta?.sheetNames,
    selectedSheet: sheetMeta?.selectedSheet,
    globalWarnings,
  };
}

export function parseSummaryWorkbookArrayBuffer(
  buffer: ArrayBuffer,
  content: ContentStore,
  preferredSheet?: string,
): ParsedSummaryImportBatch {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames;
  if (sheetNames.length === 0) {
    throw new Error('Excel dosyasında okunabilir çalışma sayfası bulunamadı.');
  }

  const autoSheet =
    preferredSheet && sheetNames.includes(preferredSheet)
      ? preferredSheet
      : sheetNames.find((s) => /ozet|summary/i.test(normalizeTurkishText(s))) ?? sheetNames[0];

  const sheet = wb.Sheets[autoSheet];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const stringRows: Record<string, string>[] = rawRows.map((row) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = String(v ?? '').trim();
    }
    return out;
  });

  return validateSummaryTableRows(stringRows, content, 'excel', {
    sheetNames,
    selectedSheet: autoSheet,
  });
}

export function parseSummaryDelimitedText(
  text: string,
  content: ContentStore,
): ParsedSummaryImportBatch {
  const rows = parseDelimitedText(text);
  return validateSummaryTableRows(rows, content, 'delimited');
}

/* ---------------- JSON AYRIŞTIRICI ---------------- */

function extractSummaryDraftFromJsonObject(
  obj: Record<string, unknown>,
  fallbackTarget: string,
  rowNumber: number,
): RawSummaryDraft {
  const rawTarget = String(
    obj.topicId ??
      obj.subtopicId ??
      obj.targetId ??
      obj.target ??
      obj.code ??
      obj.konuKodu ??
      obj.id ??
      fallbackTarget ??
      '',
  ).trim();

  const mentalModels = parseMentalModelsValue(
    obj.mentalModels ?? obj.concepts ?? obj.kavramlar ?? obj.zihinselModeller ?? obj.ozet ?? [],
  );
  const keyFormulas = parseKeyFormulasValue(
    obj.keyFormulas ?? obj.formulas ?? obj.formuller ?? [],
  );
  const comparisonTable = parseComparisonTableValue(
    obj.comparisonTable ?? obj.karsilastirmaTablosu ?? obj.tablo,
    obj.comparisonHeaders ?? obj.tabloBasliklari,
    obj.comparisonRows ?? obj.tabloSatirlari,
  );
  const osymTraps = parseOsymTrapsValue(
    obj.osymTraps ?? obj.traps ?? obj.osymTuzaklari ?? obj.tuzaklar ?? [],
  );
  const quickChecks = parseQuickChecksValue(
    obj.quickChecks ?? obj.checks ?? obj.hizliKontrol ?? obj.kendiniYokla ?? [],
    rawTarget || `satir-${rowNumber}`,
  );

  return {
    rowNumber,
    rawTarget,
    mentalModels,
    keyFormulas,
    comparisonTable,
    osymTraps,
    quickChecks,
  };
}

export function parseSummaryJsonText(
  rawText: string,
  content: ContentStore,
): ParsedSummaryImportBatch {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSON sözdizimi geçersiz. Lütfen parantez ve tırnak işaretlerini kontrol edin.');
  }

  const drafts: RawSummaryDraft[] = [];
  const globalWarnings: string[] = [];

  // Şekil 1: Dizi [ { code / topicId, mentalModels, ... }, ... ]
  if (Array.isArray(parsed)) {
    parsed.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      drafts.push(extractSummaryDraftFromJsonObject(item as Record<string, unknown>, '', idx + 1));
    });
  } else if (parsed && typeof parsed === 'object') {
    const root = parsed as Record<string, unknown>;

    // Şekil 2: { content: { summaries: { ... } } } veya { summaries: { ... } / [ ... ] }
    const container =
      root.content && typeof root.content === 'object' && !Array.isArray(root.content)
        ? (root.content as Record<string, unknown>).summaries
        : root.summaries ?? root.ozetler;

    if (Array.isArray(container)) {
      container.forEach((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        drafts.push(extractSummaryDraftFromJsonObject(item as Record<string, unknown>, '', idx + 1));
      });
    } else if (container && typeof container === 'object') {
      Object.entries(container as Record<string, unknown>).forEach(([key, val], idx) => {
        if (!val || typeof val !== 'object' || Array.isArray(val)) return;
        drafts.push(
          extractSummaryDraftFromJsonObject(val as Record<string, unknown>, key, idx + 1),
        );
      });
    } else if (
      'mentalModels' in root ||
      'keyFormulas' in root ||
      'osymTraps' in root ||
      'quickChecks' in root ||
      'concepts' in root ||
      'formulas' in root
    ) {
      // Şekil 3: Tek bir özet nesnesi
      drafts.push(extractSummaryDraftFromJsonObject(root, '', 1));
    } else {
      // Şekil 4: Doğrudan map { "1.1": { mentalModels: [...] }, "mikro-u3-k5": { ... } }
      Object.entries(root).forEach(([key, val], idx) => {
        if (!val || typeof val !== 'object' || Array.isArray(val)) return;
        drafts.push(
          extractSummaryDraftFromJsonObject(val as Record<string, unknown>, key, idx + 1),
        );
      });
    }
  }

  if (drafts.length === 0) {
    throw new Error(
      'JSON içinde geçerli özet kaydı bulunamadı. Dizi ([{ "code": "1.1", ... }]) veya { "summaries": { "1.1": { ... } } } formatını kullanın.',
    );
  }

  const validated = annotateDuplicateTargets(
    drafts.map((d) => validateSummaryRowDraft(d, content)),
  );

  return {
    sourceFormat: 'json',
    rows: validated,
    globalWarnings,
  };
}

/* ---------------- BOYUT TAHMİNİ & UYGULAMA ---------------- */

export function estimateCatalogPayloadBytes(
  content: ContentStore,
  overrideSummaries?: ContentStore['summaries'],
): number {
  const payload = {
    schemaVersion: content.schemaVersion,
    exams: content.exams,
    subjects: content.subjects,
    topics: content.topics,
    subtopics: content.subtopics,
    summaries: overrideSummaries ?? content.summaries,
  };
  const json = JSON.stringify(payload);
  return new TextEncoder().encode(json).length;
}

export function applySummaryImportToContent(
  current: ContentStore,
  rows: SummaryImportValidatedRow[],
  mode: SummaryImportMode,
): SummaryImportApplyResult {
  const nextSummaries: Record<string, TopicSummary> =
    mode === 'replace' ? {} : { ...current.summaries };

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  const appliedTargetsInBatch = new Set<string>();

  for (const row of rows) {
    if (row.skipped || row.errors.length > 0 || !row.resolvedTarget) {
      skippedCount++;
      continue;
    }
    const targetId = row.resolvedTarget.targetId;
    const existedBefore =
      mode === 'merge' ? Boolean(current.summaries[targetId]) : false;

    const cleanSummary: TopicSummary = {
      ...row.summary,
      topicId: targetId,
      updatedAt: new Date().toISOString(),
    };

    nextSummaries[targetId] = cleanSummary;

    if (!appliedTargetsInBatch.has(targetId)) {
      appliedTargetsInBatch.add(targetId);
      if (existedBefore) {
        updatedCount++;
      } else {
        createdCount++;
      }
    }
  }

  const nextContent: ContentStore = {
    ...current,
    summaries: nextSummaries,
    updatedAt: new Date().toISOString(),
  };

  return {
    nextContent,
    createdCount,
    updatedCount,
    skippedCount,
    totalSummariesAfter: Object.keys(nextSummaries).length,
    estimatedCatalogBytes: estimateCatalogPayloadBytes(nextContent),
  };
}

/* ---------------- ŞABLON & DIŞA AKTARIM (EXCEL + JSON) ---------------- */

function formatSummaryForExcelRow(
  targetCode: string,
  targetId: string,
  targetTitle: string,
  summary: TopicSummary,
): Record<string, string> {
  return {
    Konu_Kodu: targetCode,
    Hedef_ID: targetId,
    Baslik_Bilgi: targetTitle,
    Temel_Kavramlar: (summary.mentalModels ?? []).join('\n'),
    Formuller: (summary.keyFormulas ?? [])
      .map((f) => [f.label, f.latex ? `$${stripOuterMathDelimiters(f.latex)}$` : '', f.note].filter(Boolean).join(' | '))
      .join('\n'),
    Tablo_Basliklari: (summary.comparisonTable?.headers ?? []).join(' | '),
    Tablo_Satirlari: (summary.comparisonTable?.rows ?? [])
      .map((r) => r.join(' | '))
      .join('\n'),
    OSYM_Tuzaklari: (summary.osymTraps ?? [])
      .map((t) => `${t.title} | ${t.detail}`)
      .join('\n'),
    Hizli_Kontrol: (summary.quickChecks ?? [])
      .map((qc) => `${qc.prompt} | ${qc.answer}`)
      .join('\n'),
  };
}

function buildCurriculumReferenceRows(content: ContentStore): Record<string, string>[] {
  const topics = content.topics
    .filter((t) => !isOtherTopicId(t.id))
    .slice()
    .sort((a, b) => a.order - b.order);
  const subtopics = (content.subtopics ?? []).filter(
    (st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id),
  );

  const rows: Record<string, string>[] = [];
  for (const t of topics) {
    rows.push({
      Konu_Kodu: `Ünite ${t.order}`,
      Hedef_ID: t.id,
      Tur: 'Ünite',
      Faz: t.phase ?? '',
      Unite: `${t.order}. ${t.title}`,
      Alt_Konu: '(Ünite Geneli)',
      Mevcut_Ozet: content.summaries[t.id] ? 'VAR' : 'BOŞ',
      Kazanim_Notu: t.subtitle ?? '',
    });

    const unitSubs = subtopics
      .filter((st) => st.topicId === t.id)
      .sort((a, b) => a.order - b.order);
    for (const st of unitSubs) {
      rows.push({
        Konu_Kodu: st.code ?? `${t.order}.${st.order}`,
        Hedef_ID: st.id,
        Tur: 'Alt Konu',
        Faz: st.phase ?? t.phase ?? '',
        Unite: `${t.order}. ${t.title}`,
        Alt_Konu: st.title,
        Mevcut_Ozet: content.summaries[st.id] ? 'VAR' : 'BOŞ',
        Kazanim_Notu: st.learningObjectives ?? st.subtitle ?? '',
      });
    }
  }
  return rows;
}

export function buildSummaryTemplateWorkbookBlob(content: ContentStore): Blob {
  const sampleRows: Record<string, string>[] = [
    {
      Konu_Kodu: '1.1',
      Hedef_ID: 'mikro-u1-k1',
      Baslik_Bilgi: 'Kıtlık, Seçim ve Fırsat Maliyeti',
      Temel_Kavramlar: [
        'Kıtlık yalnızca fakir toplumlara özgü değildir; sınırsız istekler ile sınırlı kaynaklar arasındaki temel çelişkidir.',
        'Fırsat (alternatif) maliyeti, seçilen karar uğruna vazgeçilen **en iyi ikinci** alternatifin değeridir.',
        'Batık maliyetler geri kazanılamadığı için rasyonel marjinal kararlara dahil edilmez.',
      ].join('\n'),
      Formuller: [
        'Fırsat Maliyeti | $FM_X = \\frac{\\Delta Y}{\\Delta X}$ | Bir birim ek $X$ için vazgeçilen $Y$ miktarı',
        'Ekonomik Kâr | $\\pi_{ek} = TR - (TC_{açık} + TC_{örtük})$ | Örtük fırsat maliyetleri dahildir',
      ].join('\n'),
      Tablo_Basliklari: 'Kavram | Karar Kuralı | Örnek',
      Tablo_Satirlari: [
        'Fırsat Maliyeti | Marjinal karara dahil edilir | Üniversite yerine çalışılırsa kazanılacak ücret',
        'Batık Maliyet | Marjinal karara dahil edilmez | İadesiz ödenmiş sinema bileti',
      ].join('\n'),
      OSYM_Tuzaklari: [
        'Tüm Vazgeçilenlerin Toplamı Tuzağı | Fırsat maliyeti vazgeçilen tüm alternatiflerin toplamı değil, yalnızca en değerli tek alternatifin değeridir.',
        'Muhasebe vs Ekonomik Kâr | Muhasebe kârı pozitifken örtük maliyetler nedeniyle ekonomik kâr sıfır veya negatif olabilir.',
      ].join('\n'),
      Hizli_Kontrol: [
        'Serbest malın fırsat maliyeti kaçtır? | Sıfırdır; elde etmek için başka bir şeyden vazgeçilmez.',
        'Batık maliyet rasyonel tüketici kararını etkiler mi? | Hayır, yalnızca marjinal fayda ve marjinal maliyet karşılaştırılır.',
      ].join('\n'),
    },
    {
      Konu_Kodu: '3.5',
      Hedef_ID: 'mikro-u3-k5',
      Baslik_Bilgi: 'Talebin Fiyat Esnekliği ve Toplam Hasılat',
      Temel_Kavramlar: [
        'Esnek talep ($|e_d| > 1$) bölgesinde fiyat indirimi toplam hasılatı ($TR = P \\cdot Q$) artırır.',
        'İnelastik talep ($|e_d| < 1$) bölgesinde fiyat artışı toplam hasılatı artırır.',
        'Doğrusal talep eğrisinin tam orta noktasında $|e_d| = 1$ olup toplam hasılat maksimumdur.',
      ].join('\n'),
      Formuller: [
        'Nokta Fiyat Esnekliği | $e_d = \\frac{dQ}{dP} \\cdot \\frac{P}{Q}$ | Doğrusal talep üzerinde eğim sabit, esneklik değişkendir',
        'Amoroso-Robinson | $MR = P\\left(1 - \\frac{1}{|e_d|}\\right)$ | $|e_d|=1$ iken $MR=0$ olur',
      ].join('\n'),
      Tablo_Basliklari: 'Esneklik Bölgesi | Fiyat Artarsa TR | Marjinal Hasılat (MR)',
      Tablo_Satirlari: [
        'Esnek ($|e_d| > 1$) | Azalır | $MR > 0$',
        'Birim Esnek ($|e_d| = 1$) | Değişmez (Maksimum) | $MR = 0$',
        'İnelastik ($|e_d| < 1$) | Artar | $MR < 0$',
      ].join('\n'),
      OSYM_Tuzaklari: [
        'Eğim = Esneklik Yanılgısı | Doğrusal talep eğrisinde eğim her noktada sabitken fiyat esnekliği yukarıdan aşağıya $\\infty \\to 0$ azalır.',
      ].join('\n'),
      Hizli_Kontrol: [
        'İnelastik bir malda fiyat %10 artarsa toplam hasılat ne olur? | Miktar %10’dan az düşeceği için toplam hasılat artar.',
      ].join('\n'),
    },
  ];

  const wb = XLSX.utils.book_new();
  const wsMain = XLSX.utils.json_to_sheet(sampleRows);
  wsMain['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 30 },
    { wch: 52 },
    { wch: 48 },
    { wch: 30 },
    { wch: 46 },
    { wch: 48 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'Ozetler');

  const refRows = buildCurriculumReferenceRows(content);
  const wsRef = XLSX.utils.json_to_sheet(refRows);
  wsRef['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 11 },
    { wch: 24 },
    { wch: 28 },
    { wch: 34 },
    { wch: 13 },
    { wch: 64 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Kilavuz_ve_Kodlar');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildSummaryExportWorkbookBlob(content: ContentStore): Blob {
  const targets = getCanonicalSummaryTargets(content);
  const targetById = new Map(targets.map((t) => [t.targetId, t]));

  const rows: Record<string, string>[] = [];
  for (const [id, summary] of Object.entries(content.summaries)) {
    const meta = targetById.get(id);
    rows.push(
      formatSummaryForExcelRow(
        meta?.code ?? id,
        id,
        meta?.displayLabel ?? id,
        summary,
      ),
    );
  }

  // Sıralı dışa aktarım
  rows.sort((a, b) => a.Hedef_ID.localeCompare(b.Hedef_ID, undefined, { numeric: true }));

  const wb = XLSX.utils.book_new();
  const wsMain = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [
          {
            Konu_Kodu: '1.1',
            Hedef_ID: 'mikro-u1-k1',
            Baslik_Bilgi: '',
            Temel_Kavramlar: '',
            Formuller: '',
            Tablo_Basliklari: '',
            Tablo_Satirlari: '',
            OSYM_Tuzaklari: '',
            Hizli_Kontrol: '',
          },
        ],
  );
  wsMain['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 30 },
    { wch: 52 },
    { wch: 48 },
    { wch: 30 },
    { wch: 46 },
    { wch: 48 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'Ozetler');

  const wsRef = XLSX.utils.json_to_sheet(buildCurriculumReferenceRows(content));
  wsRef['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 11 },
    { wch: 24 },
    { wch: 28 },
    { wch: 34 },
    { wch: 13 },
    { wch: 64 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Kilavuz_ve_Kodlar');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildSummaryJsonTemplate(): Record<string, unknown> {
  return {
    format: 'AkademikPusula-SummaryBatch-v1',
    note: 'Her kayıtta code ("1.1", "3.5") veya topicId ("mikro-u1-k1", "mikro-u3") kullanabilirsiniz.',
    summaries: [
      {
        code: '1.1',
        mentalModels: [
          'Kıtlık, sınırsız insan istekleri ile sınırlı üretim kaynakları arasındaki temel dengesizliktir.',
          'Fırsat maliyeti, seçilen karar uğruna vazgeçilen **en iyi ikinci** alternatifin değeridir.',
        ],
        keyFormulas: [
          {
            label: 'Fırsat Maliyeti',
            latex: 'FM_X = \\frac{\\Delta Y}{\\Delta X}',
            note: '1 birim ek $X$ üretmek için vazgeçilen $Y$ miktarı',
          },
        ],
        comparisonTable: {
          headers: ['Kavram', 'Marjinal Karara Etkisi', 'Örnek'],
          rows: [
            ['Fırsat Maliyeti', 'Dahil edilir', 'Çalışmak yerine okula gitmenin gelir kaybı'],
            ['Batık Maliyet', 'Dahil edilmez', 'İadesiz konser bileti'],
          ],
        },
        osymTraps: [
          {
            title: 'Tüm Alternatiflerin Toplamı Yanılgısı',
            detail: 'Fırsat maliyeti vazgeçilen tüm seçeneklerin toplamı değil, yalnızca en iyi ikinci seçeneğin değeridir.',
          },
        ],
        quickChecks: [
          {
            prompt: 'Serbest malın fırsat maliyeti kaçtır?',
            answer: 'Sıfırdır.',
          },
        ],
      },
    ],
  };
}

export function buildSummaryJsonExport(content: ContentStore): Record<string, unknown> {
  return {
    format: 'AkademikPusula-SummaryExport-v1',
    exportedAt: new Date().toISOString(),
    count: Object.keys(content.summaries).length,
    summaries: content.summaries,
  };
}
