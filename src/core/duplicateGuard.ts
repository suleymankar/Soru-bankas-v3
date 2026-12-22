import type { DuplicateMatchInfo, OptionKey, Question } from '../types';

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

const TURKISH_FOLD_MAP: Record<string, string> = {
  İ: 'i',
  I: 'i',
  ı: 'i',
  Ş: 's',
  ş: 's',
  Ğ: 'g',
  ğ: 'g',
  Ö: 'o',
  ö: 'o',
  Ü: 'u',
  ü: 'u',
  Ç: 'c',
  ç: 'c',
};

/**
 * Türkçe karakter katlaması + noktalama ve fazla boşluk temizliği.
 * ÖSYM sorularındaki tek kelimelik farkları ("hangisidir" / "hangisi değildir")
 * koruyacak şekilde kelimeleri tutarlı biçimde normalize eder.
 */
export function normalizeTurkishText(text: string): string {
  if (!text) return '';
  const folded = Array.from(text)
    .map((ch) => TURKISH_FOLD_MAP[ch] ?? ch)
    .join('')
    .toLowerCase();

  return folded
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Şık sırasından bağımsız İçerik Parmak İzi (Content Fingerprint).
 * Şıkların yerleri (ör. A ile C) değişse bile birebir aynı parmak izini üretir.
 */
export function computeContentFingerprint(
  stem: string,
  options: Partial<Record<OptionKey, string>>,
): string {
  const normStem = normalizeTurkishText(stem);
  const normOptions = OPTION_KEYS.map((k) => normalizeTurkishText(options[k] ?? '')).sort();
  return `${normStem}||${normOptions.join('|')}`;
}

function buildCanonicalText(stem: string, options: Partial<Record<OptionKey, string>>): string {
  const normStem = normalizeTurkishText(stem);
  const normOptions = OPTION_KEYS.map((k) => normalizeTurkishText(options[k] ?? '')).sort();
  return `${normStem} ${normOptions.join(' ')}`.trim();
}

function tokenize(text: string): string[] {
  return text ? text.split(' ').filter(Boolean) : [];
}

function multisetDice(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 && tokensB.length === 0) return 1;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const t of tokensA) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }

  let intersection = 0;
  for (const t of tokensB) {
    const c = counts.get(t) ?? 0;
    if (c > 0) {
      intersection++;
      counts.set(t, c - 1);
    }
  }

  return (2 * intersection) / (tokensA.length + tokensB.length);
}

function bigramDice(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const map = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    map.set(bg, (map.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const c = map.get(bg) ?? 0;
    if (c > 0) {
      intersection++;
      map.set(bg, c - 1);
    }
  }

  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

/**
 * Türkçe duyarlı karma benzerlik puanı (0.00 - 1.00).
 * Birebir parmak izi aynıysa 1.0 döner; aksi halde kelime + karakter bigram
 * ağırlıklı benzerlik hesaplanır ve en fazla 0.99 ile sınırlanır (böylece tek
 * kelimelik ÖSYM farkları asla yanlışlıkla %100 tam kopya sayılmaz).
 */
export function computeQuestionSimilarity(
  stemA: string,
  optionsA: Partial<Record<OptionKey, string>>,
  stemB: string,
  optionsB: Partial<Record<OptionKey, string>>,
): number {
  const fpA = computeContentFingerprint(stemA, optionsA);
  const fpB = computeContentFingerprint(stemB, optionsB);
  if (fpA === fpB && fpA.length > 4) return 1;

  const canonA = buildCanonicalText(stemA, optionsA);
  const canonB = buildCanonicalText(stemB, optionsB);
  if (!canonA || !canonB) return 0;

  const wordSim = multisetDice(tokenize(canonA), tokenize(canonB));
  const charSim = bigramDice(canonA, canonB);
  const combined = wordSim * 0.6 + charSim * 0.4;

  // Parmak izleri farklıysa tam 1.0 döndürme — KPSS istisnası (%85-%99) korunsun
  return Math.min(0.99, Number(combined.toFixed(4)));
}

/**
 * Tek Merkezli Otomatik ID Üretici:
 * active, flagged ve retired tüm havuzu (ve o anki içe aktarım paketindeki rezerve ID'leri)
 * tarayarak [subjectId]-[0001] formatında sıradaki güvenli boş ID'yi üretir.
 */
export function generateNextQuestionId(
  subjectId: string,
  existingQuestions: Question[],
  reservedIds: Set<string> = new Set(),
): string {
  const cleanSubject = normalizeTurkishText(subjectId).replace(/\s+/g, '-') || 'genel';
  const prefix = `${cleanSubject}-`;
  let maxSeq = 0;

  const inspectId = (id: string) => {
    if (id.startsWith(prefix)) {
      const tail = id.slice(prefix.length);
      if (/^\d+$/.test(tail)) {
        const num = parseInt(tail, 10);
        if (num > maxSeq) maxSeq = num;
      }
    }
  };

  for (const q of existingQuestions) {
    inspectId(q.id);
  }
  reservedIds.forEach(inspectId);

  let nextNum = maxSeq + 1;
  let candidate = `${prefix}${String(nextNum).padStart(4, '0')}`;
  const existingSet = new Set(existingQuestions.map((q) => q.id));

  while (existingSet.has(candidate) || reservedIds.has(candidate)) {
    nextNum++;
    candidate = `${prefix}${String(nextNum).padStart(4, '0')}`;
  }

  return candidate;
}

export interface BatchCandidateItem {
  rowNumber: number;
  stem: string;
  options: Partial<Record<OptionKey, string>>;
  assignedId?: string;
}

/**
 * 3 Kademeli Mükerrer Kalkanı (DuplicateGuard):
 * 1) Şık sırasından bağımsız tam kopya engeli (havuz içi + paket içi)
 * 2) %85–%99 yüksek benzerlik uyarısı (KPSS İstisnası — yan yana onay)
 * 3) Emekli (retired) soru sızma koruması
 */
export function evaluateDuplicateGuard(
  candidate: { stem: string; options: Partial<Record<OptionKey, string>>; ignoreQuestionId?: string },
  existingQuestions: Question[],
  previousBatchItems: BatchCandidateItem[] = [],
  similarityThreshold = 0.85,
): DuplicateMatchInfo {
  const candidateFp = computeContentFingerprint(candidate.stem, candidate.options);

  let bestHighMatch: DuplicateMatchInfo | null = null;

  // 1. Mevcut tüm havuzla (active, flagged, retired) karşılaştır
  for (const existing of existingQuestions) {
    if (candidate.ignoreQuestionId && existing.id === candidate.ignoreQuestionId) {
      continue;
    }

    const existingFp = computeContentFingerprint(existing.stem, existing.options);
    if (candidateFp === existingFp) {
      return {
        type: existing.status === 'retired' ? 'retired_match' : 'exact_content',
        similarity: 1,
        matchedQuestionId: existing.id,
        matchedQuestion: existing,
        matchedStatus: existing.status,
      };
    }

    const sim = computeQuestionSimilarity(
      candidate.stem,
      candidate.options,
      existing.stem,
      existing.options,
    );
    if (sim >= similarityThreshold) {
      if (!bestHighMatch || sim > bestHighMatch.similarity) {
        bestHighMatch = {
          type: 'high_similarity',
          similarity: sim,
          matchedQuestionId: existing.id,
          matchedQuestion: existing,
          matchedStatus: existing.status,
        };
      }
    }
  }

  // 2. Aynı paketteki önceki satırlarla karşılaştır
  for (const prev of previousBatchItems) {
    const prevFp = computeContentFingerprint(prev.stem, prev.options);
    if (candidateFp === prevFp) {
      return {
        type: 'exact_in_batch',
        similarity: 1,
        matchedQuestionId: prev.assignedId,
        matchedRowNumber: prev.rowNumber,
      };
    }

    const sim = computeQuestionSimilarity(
      candidate.stem,
      candidate.options,
      prev.stem,
      prev.options,
    );
    if (sim >= similarityThreshold && (!bestHighMatch || sim > bestHighMatch.similarity)) {
      bestHighMatch = {
        type: 'high_similarity',
        similarity: sim,
        matchedQuestionId: prev.assignedId,
        matchedRowNumber: prev.rowNumber,
      };
    }
  }

  return bestHighMatch ?? { type: 'none', similarity: 0 };
}
