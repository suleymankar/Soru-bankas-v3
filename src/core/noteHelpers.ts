import type {
  ContentStore,
  NoteItemStatus,
  ProgressStore,
  SubtopicDefinition,
  TopicDefinition,
  TopicSummary,
} from '../types';
import { isOtherSubtopicId, isOtherTopicId } from './taxonomyImporter';

export const NOTE_ITEM_KEY_REGEX = /^[a-z]{2,4}(:[0-9]{1,3})?$/;
export const MAX_NOTE_ITEM_MARKS_PER_TOPIC = 100;

export type NoteItemKind = 'objective' | 'mental_model' | 'formula' | 'table_row' | 'trap' | 'quick_check';

export interface NoteMarkableItem {
  key: string;
  kind: NoteItemKind;
  sectionLabel: string;
  title?: string;
  body: string;
  latex?: string;
  extra?: string;
}

export interface TopicNoteStats {
  totalItems: number;
  understoodCount: number;
  rereadCount: number;
  problematicCount: number;
  unmarkedCount: number;
  needsReviewCount: number;
}

export interface ReviewQueueItem {
  entityId: string;
  topic: TopicDefinition;
  subtopic?: SubtopicDefinition;
  item: NoteMarkableItem;
  status: NoteItemStatus;
  lastStudiedAt?: string;
}

export const NOTE_STATUS_META: Record<
  NoteItemStatus,
  {
    label: string;
    shortLabel: string;
    bgVar: string;
    borderVar: string;
    textVar: string;
  }
> = {
  understood: {
    label: 'Anladım',
    shortLabel: 'Anladım',
    bgVar: 'var(--status-success-bg)',
    borderVar: 'var(--status-success-border)',
    textVar: 'var(--status-success-text)',
  },
  reread: {
    label: 'Tekrar Okumam Lazım',
    shortLabel: 'Tekrar Oku',
    bgVar: 'var(--status-warn-bg)',
    borderVar: 'var(--status-warn-border)',
    textVar: 'var(--status-warn-text)',
  },
  problematic: {
    label: 'Sorunlu',
    shortLabel: 'Sorunlu',
    bgVar: 'var(--status-error-bg)',
    borderVar: 'var(--status-error-border)',
    textVar: 'var(--status-error-text)',
  },
};

export function sanitizeNoteItemMarks(
  raw: unknown,
): Record<string, NoteItemStatus> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, NoteItemStatus> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_NOTE_ITEM_MARKS_PER_TOPIC) break;
    if (!NOTE_ITEM_KEY_REGEX.test(k)) continue;
    if (v === 'understood' || v === 'reread' || v === 'problematic') {
      out[k] = v;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

/**
 * Bir ünite veya alt konunun tüm işaretlenebilir paragraf / kart öğelerini deterministik anahtarlarla çıkarır.
 */
export function extractNoteMarkableItems(
  topic: TopicDefinition,
  subtopic?: SubtopicDefinition,
  summary?: TopicSummary,
): NoteMarkableItem[] {
  const items: NoteMarkableItem[] = [];

  // 1. Müfredat kazanımı (alt konu varsa her zaman işaretlenebilir)
  if (subtopic && (subtopic.learningObjectives || subtopic.subtitle)) {
    items.push({
      key: 'obj',
      kind: 'objective',
      sectionLabel: 'Müfredat Kazanımı',
      body: subtopic.learningObjectives || subtopic.subtitle,
    });
  } else if (!subtopic && topic.subtitle) {
    items.push({
      key: 'obj',
      kind: 'objective',
      sectionLabel: 'Ünite Kapsamı',
      body: topic.subtitle,
    });
  }

  if (!summary) return items;

  // 2. Zihinsel modeller / kavram paragrafları
  (summary.mentalModels ?? []).forEach((text, idx) => {
    items.push({
      key: `mm:${idx}`,
      kind: 'mental_model',
      sectionLabel: `Temel Kavram #${idx + 1}`,
      body: text,
    });
  });

  // 3. Kritik formüller
  (summary.keyFormulas ?? []).forEach((f, idx) => {
    items.push({
      key: `fm:${idx}`,
      kind: 'formula',
      sectionLabel: 'Kritik Formül',
      title: f.label,
      latex: f.latex,
      body: f.note || f.label,
    });
  });

  // 4. Karşılaştırma tablosu satırları
  const headers = summary.comparisonTable?.headers ?? [];
  (summary.comparisonTable?.rows ?? []).forEach((row, idx) => {
    const pairs = row
      .map((cell, cIdx) => (headers[cIdx] ? `${headers[cIdx]}: ${cell}` : cell))
      .join(' · ');
    items.push({
      key: `tb:${idx}`,
      kind: 'table_row',
      sectionLabel: 'Karşılaştırma Satırı',
      title: row[0],
      body: pairs,
    });
  });

  // 5. ÖSYM tuzakları
  (summary.osymTraps ?? []).forEach((trap, idx) => {
    items.push({
      key: `tr:${idx}`,
      kind: 'trap',
      sectionLabel: 'ÖSYM Tuzağı',
      title: trap.title,
      body: trap.detail,
    });
  });

  // 6. Hızlı kontrol kartları
  (summary.quickChecks ?? []).forEach((qc, idx) => {
    items.push({
      key: `qc:${idx}`,
      kind: 'quick_check',
      sectionLabel: 'Hızlı Kontrol',
      title: qc.prompt,
      body: qc.prompt,
      extra: qc.answer,
    });
  });

  return items;
}

export function computeTopicNoteStats(
  items: NoteMarkableItem[],
  itemMarks?: Record<string, NoteItemStatus>,
): TopicNoteStats {
  let understoodCount = 0;
  let rereadCount = 0;
  let problematicCount = 0;

  if (itemMarks) {
    for (const item of items) {
      const st = itemMarks[item.key];
      if (st === 'understood') understoodCount++;
      else if (st === 'reread') rereadCount++;
      else if (st === 'problematic') problematicCount++;
    }
  }

  const totalItems = items.length;
  const markedTotal = understoodCount + rereadCount + problematicCount;
  return {
    totalItems,
    understoodCount,
    rereadCount,
    problematicCount,
    unmarkedCount: Math.max(0, totalItems - markedTotal),
    needsReviewCount: rereadCount + problematicCount,
  };
}

/**
 * Tüm müfredat boyunca "Sorunlu" veya "Tekrar Okumam Lazım" işaretli paragrafları toplar.
 */
export function collectReviewQueueItems(
  content: ContentStore,
  progress: ProgressStore,
): ReviewQueueItem[] {
  const results: ReviewQueueItem[] = [];
  const tp = progress.topicProgress ?? {};

  const canonicalTopics = content.topics
    .filter((t) => !isOtherTopicId(t.id))
    .slice()
    .sort((a, b) => a.order - b.order);

  const canonicalSubtopics = (content.subtopics ?? []).filter(
    (st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id),
  );

  for (const topic of canonicalTopics) {
    // Ünite geneli işaretli öğeler
    const topicMarks = tp[topic.id]?.itemMarks;
    if (topicMarks && Object.keys(topicMarks).length > 0) {
      const items = extractNoteMarkableItems(topic, undefined, content.summaries[topic.id]);
      for (const item of items) {
        const status = topicMarks[item.key];
        if (status === 'problematic' || status === 'reread') {
          results.push({
            entityId: topic.id,
            topic,
            item,
            status,
            lastStudiedAt: tp[topic.id]?.lastStudiedAt,
          });
        }
      }
    }

    // Alt konu işaretli öğeler
    const unitSubs = canonicalSubtopics
      .filter((st) => st.topicId === topic.id)
      .sort((a, b) => a.order - b.order);

    for (const sub of unitSubs) {
      const subMarks = tp[sub.id]?.itemMarks;
      if (!subMarks || Object.keys(subMarks).length === 0) continue;
      const items = extractNoteMarkableItems(topic, sub, content.summaries[sub.id]);
      for (const item of items) {
        const status = subMarks[item.key];
        if (status === 'problematic' || status === 'reread') {
          results.push({
            entityId: sub.id,
            topic,
            subtopic: sub,
            item,
            status,
            lastStudiedAt: tp[sub.id]?.lastStudiedAt,
          });
        }
      }
    }
  }

  // Sorunlu öğeler önce gelsin, ardından tekrar okunacaklar
  results.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'problematic' ? -1 : 1;
    }
    return (a.topic.order - b.topic.order) || ((a.subtopic?.order ?? 0) - (b.subtopic?.order ?? 0));
  });

  return results;
}

export function countAllFlaggedNoteItems(progress: ProgressStore): {
  problematic: number;
  reread: number;
  understood: number;
  totalReview: number;
} {
  let problematic = 0;
  let reread = 0;
  let understood = 0;
  for (const rec of Object.values(progress.topicProgress ?? {})) {
    if (!rec?.itemMarks) continue;
    for (const st of Object.values(rec.itemMarks)) {
      if (st === 'problematic') problematic++;
      else if (st === 'reread') reread++;
      else if (st === 'understood') understood++;
    }
  }
  return {
    problematic,
    reread,
    understood,
    totalReview: problematic + reread,
  };
}
