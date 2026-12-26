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

const TURKISH_FOLD_REGEX = /[İIıŞşĞğÖöÜüÇç]/g;

/**
 * Türkçe karakter katlaması + noktalama ve fazla boşluk temizliği.
 * ÖSYM sorularındaki tek kelimelik farkları ("hangisidir" / "hangisi değildir")
 * koruyacak şekilde kelimeleri tutarlı biçimde normalize eder.
 */
export function normalizeTurkishText(text: string): string {
  if (!text) return '';
  return text
    .replace(TURKISH_FOLD_REGEX, (ch) => TURKISH_FOLD_MAP[ch] ?? ch)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildNormalizedParts(
  stem: string,
  options: Partial<Record<OptionKey, string>>,
): { fingerprint: string; canonText: string } {
  const normStem = normalizeTurkishText(stem);
  const normOptions = OPTION_KEYS.map((k) => normalizeTurkishText(options[k] ?? '')).sort();
  return {
    fingerprint: `${normStem}||${normOptions.join('|')}`,
    canonText: `${normStem} ${normOptions.join(' ')}`.trim(),
  };
}

/**
 * Şık sırasından bağımsız İçerik Parmak İzi (Content Fingerprint).
 * Şıkların yerleri (ör. A ile C) değişse bile birebir aynı parmak izini üretir.
 */
export function computeContentFingerprint(
  stem: string,
  options: Partial<Record<OptionKey, string>>,
): string {
  return buildNormalizedParts(stem, options).fingerprint;
}

function tokenize(text: string): string[] {
  return text ? text.split(' ').filter(Boolean) : [];
}

function buildTokenCounts(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return counts;
}

function buildBigramCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (let i = 0; i < text.length - 1; i++) {
    const bg = text.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }
  return counts;
}

function multisetDiceFromMaps(
  countsA: Map<string, number>,
  lenA: number,
  countsB: Map<string, number>,
  lenB: number,
): number {
  if (lenA === 0 && lenB === 0) return 1;
  if (lenA === 0 || lenB === 0) return 0;

  const [smaller, larger] = countsA.size <= countsB.size ? [countsA, countsB] : [countsB, countsA];
  let intersection = 0;
  smaller.forEach((cA, key) => {
    const cB = larger.get(key);
    if (cB) {
      intersection += cA < cB ? cA : cB;
    }
  });

  return (2 * intersection) / (lenA + lenB);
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
  const partsA = buildNormalizedParts(stemA, optionsA);
  const partsB = buildNormalizedParts(stemB, optionsB);
  if (partsA.fingerprint === partsB.fingerprint && partsA.fingerprint.length > 4) return 1;

  const canonA = partsA.canonText;
  const canonB = partsB.canonText;
  if (!canonA || !canonB) return 0;

  const tokensA = tokenize(canonA);
  const tokensB = tokenize(canonB);
  const wordSim = multisetDiceFromMaps(
    buildTokenCounts(tokensA),
    tokensA.length,
    buildTokenCounts(tokensB),
    tokensB.length,
  );
  const charSim =
    canonA === canonB
      ? 1
      : canonA.length < 2 || canonB.length < 2
        ? 0
        : multisetDiceFromMaps(
            buildBigramCounts(canonA),
            canonA.length - 1,
            buildBigramCounts(canonB),
            canonB.length - 1,
          );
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

interface IndexedDuplicateEntry {
  source: 'existing' | 'batch';
  id?: string;
  rowNumber?: number;
  question?: Question;
  status?: Question['status'];
  fingerprint: string;
  canonText: string;
  canonLen: number;
  tokenCount: number;
  tokenCounts: Map<string, number>;
  bigramCounts?: Map<string, number>;
}

function createIndexedEntry(
  stem: string,
  options: Partial<Record<OptionKey, string>>,
  meta: Pick<IndexedDuplicateEntry, 'source' | 'id' | 'rowNumber' | 'question' | 'status'>,
): IndexedDuplicateEntry {
  const { fingerprint, canonText } = buildNormalizedParts(stem, options);
  const tokens = tokenize(canonText);
  return {
    ...meta,
    fingerprint,
    canonText,
    canonLen: canonText.length,
    tokenCount: tokens.length,
    tokenCounts: buildTokenCounts(tokens),
  };
}

function getOrBuildBigrams(entry: IndexedDuplicateEntry): Map<string, number> {
  if (!entry.bigramCounts) {
    entry.bigramCounts = buildBigramCounts(entry.canonText);
  }
  return entry.bigramCounts;
}

/**
 * Toplu doğrulama için önceden hesaplanmış yüksek performanslı DuplicateGuard indeksi.
 * - O(1) parmak izi tablosu ile tam kopya ve emekli soru eşleşmesini anında yakalar.
 * - Matematiksel üst sınır budaması ile %85+ benzerliğe ulaşması imkansız çiftleri
 *   karakter bigram hesaplamadan eler (sıfır yanlış negatif, ~50-100x daha hızlı).
 */
export class DuplicateGuardIndex {
  private existingEntries: IndexedDuplicateEntry[] = [];
  private batchEntries: IndexedDuplicateEntry[] = [];
  private existingByFingerprint = new Map<string, IndexedDuplicateEntry[]>();
  private batchByFingerprint = new Map<string, IndexedDuplicateEntry[]>();

  addExistingQuestion(q: Question): void {
    const entry = createIndexedEntry(q.stem, q.options, {
      source: 'existing',
      id: q.id,
      question: q,
      status: q.status,
    });
    this.existingEntries.push(entry);
    const bucket = this.existingByFingerprint.get(entry.fingerprint);
    if (bucket) {
      bucket.push(entry);
    } else {
      this.existingByFingerprint.set(entry.fingerprint, [entry]);
    }
  }

  addBatchItem(item: BatchCandidateItem): void {
    const entry = createIndexedEntry(item.stem, item.options, {
      source: 'batch',
      id: item.assignedId,
      rowNumber: item.rowNumber,
    });
    this.batchEntries.push(entry);
    const bucket = this.batchByFingerprint.get(entry.fingerprint);
    if (bucket) {
      bucket.push(entry);
    } else {
      this.batchByFingerprint.set(entry.fingerprint, [entry]);
    }
  }

  evaluate(
    candidate: {
      stem: string;
      options: Partial<Record<OptionKey, string>>;
      ignoreQuestionId?: string;
    },
    similarityThreshold = 0.85,
  ): DuplicateMatchInfo {
    const cand = createIndexedEntry(candidate.stem, candidate.options, { source: 'batch' });

    // 1. O(1) Havuz içi tam kopya / emekli eşleşme kontrolü
    const exactExistingBucket = this.existingByFingerprint.get(cand.fingerprint);
    if (exactExistingBucket) {
      for (let i = 0; i < exactExistingBucket.length; i++) {
        const match = exactExistingBucket[i];
        if (candidate.ignoreQuestionId && match.id === candidate.ignoreQuestionId) {
          continue;
        }
        return {
          type: match.status === 'retired' ? 'retired_match' : 'exact_content',
          similarity: 1,
          matchedQuestionId: match.id,
          matchedQuestion: match.question,
          matchedStatus: match.status,
        };
      }
    }

    // 2. O(1) Paket içi tam kopya kontrolü
    const exactBatchBucket = this.batchByFingerprint.get(cand.fingerprint);
    if (exactBatchBucket && exactBatchBucket.length > 0) {
      const prev = exactBatchBucket[0];
      return {
        type: 'exact_in_batch',
        similarity: 1,
        matchedQuestionId: prev.id,
        matchedRowNumber: prev.rowNumber,
      };
    }

    if (!cand.canonText) {
      return { type: 'none', similarity: 0 };
    }

    let bestHighMatch: DuplicateMatchInfo | null = null;
    const candTokens = cand.tokenCount;
    const candLen = cand.canonLen;

    const scanList = (list: IndexedDuplicateEntry[]) => {
      for (let i = 0; i < list.length; i++) {
        const other = list[i];
        if (
          other.source === 'existing' &&
          candidate.ignoreQuestionId &&
          other.id === candidate.ignoreQuestionId
        ) {
          continue;
        }
        if (!other.canonText) continue;

        const otherTokens = other.tokenCount;
        const otherLen = other.canonLen;

        // Matematiksel üst sınır 1 (O(1) uzunluk kontrolü)
        const maxWordSim =
          candTokens === 0 && otherTokens === 0
            ? 1
            : candTokens === 0 || otherTokens === 0
              ? 0
              : (2 * (candTokens < otherTokens ? candTokens : otherTokens)) /
                (candTokens + otherTokens);

        const maxCharSim =
          candLen < 2 || otherLen < 2
            ? 0
            : (2 * ((candLen < otherLen ? candLen : otherLen) - 1)) /
              (candLen + otherLen - 2);

        if (maxWordSim * 0.6 + maxCharSim * 0.4 < similarityThreshold - 1e-9) {
          continue;
        }

        // Matematiksel üst sınır 2 (kelime multiset Dice)
        const wordSim = multisetDiceFromMaps(
          cand.tokenCounts,
          candTokens,
          other.tokenCounts,
          otherTokens,
        );

        if (wordSim * 0.6 + maxCharSim * 0.4 < similarityThreshold - 1e-9) {
          continue;
        }

        // Kesin karakter bigram Dice (sadece gerçekten yüksek adaylarda çalışır)
        const charSim =
          cand.canonText === other.canonText
            ? 1
            : candLen < 2 || otherLen < 2
              ? 0
              : multisetDiceFromMaps(
                  getOrBuildBigrams(cand),
                  candLen - 1,
                  getOrBuildBigrams(other),
                  otherLen - 1,
                );

        const combined = Math.min(0.99, Number((wordSim * 0.6 + charSim * 0.4).toFixed(4)));
        if (combined >= similarityThreshold && (!bestHighMatch || combined > bestHighMatch.similarity)) {
          bestHighMatch =
            other.source === 'existing'
              ? {
                  type: 'high_similarity',
                  similarity: combined,
                  matchedQuestionId: other.id,
                  matchedQuestion: other.question,
                  matchedStatus: other.status,
                }
              : {
                  type: 'high_similarity',
                  similarity: combined,
                  matchedQuestionId: other.id,
                  matchedRowNumber: other.rowNumber,
                };
        }
      }
    };

    scanList(this.existingEntries);
    scanList(this.batchEntries);

    return bestHighMatch ?? { type: 'none', similarity: 0 };
  }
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
  const index = new DuplicateGuardIndex();
  for (let i = 0; i < existingQuestions.length; i++) {
    index.addExistingQuestion(existingQuestions[i]);
  }
  for (let i = 0; i < previousBatchItems.length; i++) {
    index.addBatchItem(previousBatchItems[i]);
  }
  return index.evaluate(candidate, similarityThreshold);
}
