import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FileUp,
  HardDrive,
  RefreshCw,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import { fileAdapter } from '../../adapters';
import { GoogleDriveJsonModal } from '../../components/GoogleDriveJsonModal';
import { useApp } from '../../context/AppContext';
import { generateNextQuestionId } from '../../core/duplicateGuard';
import {
  ensureOtherTaxonomyForSubjects,
  getOtherSubtopicId,
  getOtherTopicId,
  isOtherSubtopicId,
  isOtherTopicId,
} from '../../core/taxonomyImporter';
import {
  auditSvgMarkup,
  buildErrorReportWorkbookBlob,
  buildQuestionsExportWorkbookBlob,
  buildSmartTemplateWorkbookBlob,
  buildSubtopicMappingTemplateBlob,
  MAX_IMPORT_FILE_BYTES,
  parseDelimitedText,
  parseWorkbookArrayBuffer,
  validateImportRows,
} from '../../core/xlsxImporter';
import type {
  ImportValidatedRow,
  OptionKey,
  Question,
} from '../../types';

interface AdminExcelImportPanelProps {
  onImportComplete?: (batchId: string) => void;
}

export const AdminExcelImportPanel: React.FC<AdminExcelImportPanelProps> = ({
  onImportComplete,
}) => {
  const { content, updateContent, publishContentToCloud, appendAuditLog, notify } = useApp();

  const [inputMode, setInputMode] = useState<'excel' | 'paste' | 'json'>('excel');
  const [upsertMode, setUpsertMode] = useState<boolean>(false);
  const [lockedTopicId, setLockedTopicId] = useState<string>('');
  const [lockedSubtopicId, setLockedSubtopicId] = useState<string>('');
  const [requireSubtopic, setRequireSubtopic] = useState<boolean>(
    () => (content.subtopics ?? []).some((st) => !isOtherTopicId(st.topicId)),
  );
  const [pasteText, setPasteText] = useState<string>('');
  const [jsonText, setJsonText] = useState<string>('');

  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');

  const [validatedRows, setValidatedRows] = useState<ImportValidatedRow[]>([]);
  const [compareRowNumber, setCompareRowNumber] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const canonicalTopics = useMemo(
    () =>
      content.topics
        .filter((t) => !isOtherTopicId(t.id))
        .slice()
        .sort((a, b) => a.order - b.order),
    [content.topics],
  );

  const canonicalSubtopics = useMemo(
    () =>
      (content.subtopics ?? [])
        .filter((st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id))
        .slice()
        .sort((a, b) => a.topicId.localeCompare(b.topicId) || a.order - b.order),
    [content.subtopics],
  );

  const lockedTopicSubtopics = useMemo(
    () =>
      lockedTopicId
        ? canonicalSubtopics.filter((st) => st.topicId === lockedTopicId)
        : [],
    [canonicalSubtopics, lockedTopicId],
  );

  const runValidation = (
    rawRows: Record<string, string>[],
    nextUpsert = upsertMode,
    nextLockedTopicId = lockedTopicId,
    nextLockedSubtopicId = lockedSubtopicId,
    nextRequireSubtopic = requireSubtopic,
  ) => {
    if (rawRows.length === 0) {
      setValidatedRows([]);
      notify('Ayrıştırılacak dolu satır bulunamadı.', 'warning');
      return;
    }
    const rows = validateImportRows({
      rawRows,
      content,
      upsertMode: nextUpsert,
      defaultSubjectId: content.subjects[0]?.id ?? 'mikro',
      lockedTopicId: nextLockedTopicId,
      lockedSubtopicId: nextLockedSubtopicId,
      requireSubtopic: nextRequireSubtopic,
    });
    setValidatedRows(rows);
    setCompareRowNumber(null);
  };

  const handleFileSelected = async (file: File) => {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      notify('Dosya boyutu 5 MB sınırını aşıyor. Lütfen daha küçük parçalara bölün.', 'error');
      return;
    }

    const lower = file.name.toLowerCase();
    setFileName(file.name);

    try {
      if (lower.endsWith('.json')) {
        const txt = await fileAdapter.readTextFile(file);
        setInputMode('json');
        setJsonText(txt);
        processJsonString(txt, true);
        return;
      }

      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
        const txt = await fileAdapter.readTextFile(file);
        const rows = parseDelimitedText(txt);
        setSheetNames([]);
        setSelectedSheet('');
        setFileBuffer(null);
        runValidation(rows);
        return;
      }

      const buf = await fileAdapter.readArrayBuffer(file);
      setFileBuffer(buf);
      const parsed = parseWorkbookArrayBuffer(buf);
      setSheetNames(parsed.sheetNames);
      setSelectedSheet(parsed.selectedSheet);
      runValidation(parsed.rows);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Dosya okunurken beklenmeyen bir hata oluştu.',
        'error',
      );
    }
  };

  const handleSheetChange = (sheet: string) => {
    if (!fileBuffer) return;
    setSelectedSheet(sheet);
    const parsed = parseWorkbookArrayBuffer(fileBuffer, sheet);
    runValidation(parsed.rows);
  };

  const handleParsePasted = () => {
    const rows = parseDelimitedText(pasteText);
    runValidation(rows);
  };

  const processJsonString = (raw: string, autoUpsertIfFullPackage = false) => {
    try {
      const parsed = JSON.parse(raw);
      const isFullPackage = Boolean(
        parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          parsed.content &&
          Array.isArray(parsed.content.questions),
      );
      const arr: Record<string, unknown>[] = Array.isArray(parsed)
        ? parsed
        : isFullPackage
          ? parsed.content.questions
          : Array.isArray(parsed?.questions)
            ? parsed.questions
            : [];
      if (arr.length === 0) {
        notify('JSON içinde geçerli bir soru dizisi bulunamadı.', 'error');
        return;
      }
      const normalizedRows: Record<string, string>[] = arr.map((item) => {
        const opts = (item.options as Record<string, unknown> | undefined) ?? {};
        const dist = (item.distractorAnalysis as Record<string, unknown> | undefined) ?? {};
        return {
          id: String(item.id ?? ''),
          subjectId: String(item.subjectId ?? 'mikro'),
          topicId: String(item.topicId ?? ''),
          subtopicId: String(item.subtopicId ?? ''),
          examTags: Array.isArray(item.examTags)
            ? item.examTags.join(', ')
            : String(item.examTags ?? 'kpss-a'),
          stem: String(item.stem ?? ''),
          optionA: String(opts.A ?? item.optionA ?? ''),
          optionB: String(opts.B ?? item.optionB ?? ''),
          optionC: String(opts.C ?? item.optionC ?? ''),
          optionD: String(opts.D ?? item.optionD ?? ''),
          optionE: String(opts.E ?? item.optionE ?? ''),
          correctOption: String(item.correctOption ?? ''),
          initialDifficulty: String(item.initialDifficulty ?? 'medium'),
          cognitiveLevel: String(item.cognitiveLevel ?? 'comprehension'),
          hint: String(item.hint ?? ''),
          solution: String(item.solution ?? ''),
          svgChart: String(item.svgChart ?? ''),
          status: String(item.status ?? 'active'),
          distractorA: String(dist.A ?? ''),
          distractorB: String(dist.B ?? ''),
          distractorC: String(dist.C ?? ''),
          distractorD: String(dist.D ?? ''),
          distractorE: String(dist.E ?? ''),
        };
      });

      const shouldEnableUpsert = upsertMode || (autoUpsertIfFullPackage && isFullPackage);
      if (shouldEnableUpsert && !upsertMode) {
        setUpsertMode(true);
      }
      runValidation(normalizedRows, shouldEnableUpsert);
    } catch {
      notify('JSON sözdizimi geçersiz. Lütfen formatı kontrol edin.', 'error');
    }
  };

  const handleJsonOnlyFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await fileAdapter.readTextFile(file);
      setFileName(file.name);
      setJsonText(txt);
      processJsonString(txt, true);
    } catch {
      notify('JSON dosyası okunamadı.', 'error');
    } finally {
      if (jsonFileInputRef.current) jsonFileInputRef.current.value = '';
    }
  };

  const handleToggleUpsertMode = (next: boolean) => {
    setUpsertMode(next);
    if (validatedRows.length > 0) {
      const rawRows = validatedRows.map((r) => r.rawRow);
      runValidation(rawRows, next, lockedTopicId, lockedSubtopicId, requireSubtopic);
    }
  };

  const handleLockedTopicChange = (nextTopic: string) => {
    setLockedTopicId(nextTopic);
    setLockedSubtopicId('');
    if (validatedRows.length > 0) {
      const rawRows = validatedRows.map((r) => r.rawRow);
      runValidation(rawRows, upsertMode, nextTopic, '', requireSubtopic);
    }
  };

  const handleLockedSubtopicChange = (nextSub: string) => {
    setLockedSubtopicId(nextSub);
    if (validatedRows.length > 0) {
      const rawRows = validatedRows.map((r) => r.rawRow);
      runValidation(rawRows, upsertMode, lockedTopicId, nextSub, requireSubtopic);
    }
  };

  const handleToggleRequireSubtopic = (next: boolean) => {
    setRequireSubtopic(next);
    if (validatedRows.length > 0) {
      const rawRows = validatedRows.map((r) => r.rawRow);
      runValidation(rawRows, upsertMode, lockedTopicId, lockedSubtopicId, next);
    }
  };

  const updateRowDecision = (rowNumber: number, decision: 'skip' | 'force_add') => {
    setValidatedRows((prev) => {
      const reserved = new Set(prev.map((r) => r.assignedId).filter(Boolean));
      return prev.map((r) => {
        if (r.rowNumber !== rowNumber) return r;
        let nextId = r.assignedId;
        if (decision === 'force_add' && !nextId) {
          nextId = generateNextQuestionId(
            r.question.subjectId || 'mikro',
            content.questions,
            reserved,
          );
          reserved.add(nextId);
        }
        return {
          ...r,
          assignedId: nextId,
          userDecision: decision,
          question: { ...r.question, id: nextId },
        };
      });
    });
  };

  const resolveRowToCanonicalTopic = (rowNumber: number, targetTopicId: string) => {
    setValidatedRows((prev) =>
      prev.map((r) => {
        if (r.rowNumber !== rowNumber) return r;
        const subjectId = r.question.subjectId || content.subjects[0]?.id || 'mikro';
        if (!targetTopicId) {
          const otherTopicId = getOtherTopicId(subjectId);
          const otherSubId = getOtherSubtopicId(subjectId);
          return {
            ...r,
            routedToOther: true,
            resolvedTopicId: otherTopicId,
            resolvedSubtopicId: otherSubId,
            question: { ...r.question, topicId: otherTopicId, subtopicId: otherSubId },
          };
        }
        const matchedTopic = content.topics.find((t) => t.id === targetTopicId);
        return {
          ...r,
          routedToOther: false,
          otherReason: undefined,
          resolvedTopicId: targetTopicId,
          resolvedSubtopicId: undefined,
          question: {
            ...r.question,
            subjectId: matchedTopic?.subjectId ?? subjectId,
            topicId: targetTopicId,
            subtopicId: undefined,
          },
        };
      }),
    );
  };

  const resolveRowToCanonicalSubtopic = (rowNumber: number, targetSubtopicId: string) => {
    const matchedSub = (content.subtopics ?? []).find((st) => st.id === targetSubtopicId);
    setValidatedRows((prev) =>
      prev.map((r) => {
        if (r.rowNumber !== rowNumber) return r;
        const subjectId = r.question.subjectId || content.subjects[0]?.id || 'mikro';
        if (!targetSubtopicId || !matchedSub) {
          const otherTopicId = getOtherTopicId(subjectId);
          const otherSubId = getOtherSubtopicId(subjectId);
          return {
            ...r,
            routedToOther: true,
            resolvedTopicId: otherTopicId,
            resolvedSubtopicId: otherSubId,
            question: { ...r.question, topicId: otherTopicId, subtopicId: otherSubId },
          };
        }
        return {
          ...r,
          routedToOther: false,
          otherReason: undefined,
          resolvedSubtopicId: matchedSub.id,
          resolvedTopicId: matchedSub.topicId,
          question: {
            ...r.question,
            subtopicId: matchedSub.id,
            topicId: matchedSub.topicId,
            subjectId: matchedSub.subjectId,
          },
        };
      }),
    );
  };

  const fixSvgHardcodedColors = (rowNumber: number) => {
    setValidatedRows((prev) =>
      prev.map((r) => {
        if (r.rowNumber !== rowNumber || !r.question.svgChart) return r;
        const audited = auditSvgMarkup(r.question.svgChart);
        if (!audited.sanitizedThemeSvg) return r;
        return {
          ...r,
          warnings: r.warnings.filter((w) => !w.includes('sabit siyah/beyaz')),
          question: { ...r.question, svgChart: audited.sanitizedThemeSvg },
        };
      }),
    );
    notify('SVG renkleri tema CSS değişkenlerine dönüştürüldü.', 'success');
  };

  // İçe aktarılabilir satırların özet hesabı (Diğer'e yönlendirilenler sağlam soruları engellemez)
  const summary = useMemo(() => {
    const importable: ImportValidatedRow[] = [];
    let skipped = 0;
    let pendingSimilarity = 0;
    let errorCount = 0;
    let routedToOtherCount = 0;

    for (const r of validatedRows) {
      if (r.errors.length > 0) {
        errorCount++;
        continue;
      }
      if (r.userDecision === 'skip') {
        skipped++;
        continue;
      }
      if (r.userDecision === 'pending') {
        pendingSimilarity++;
        continue;
      }
      if (!r.routedToOther && r.orphanTopic && !r.resolvedTopicId) {
        errorCount++;
        continue;
      }
      if (!r.routedToOther && r.orphanSubtopic && r.resolvedSubtopicId === undefined) {
        errorCount++;
        continue;
      }
      if (r.routedToOther || isOtherTopicId(r.resolvedTopicId || r.question.topicId)) {
        routedToOtherCount++;
      }
      importable.push(r);
    }

    return { importable, skipped, pendingSimilarity, errorCount, routedToOtherCount };
  }, [validatedRows]);

  const handleCommitImport = () => {
    if (summary.importable.length === 0) {
      notify('İçe aktarılacak geçerli satır bulunmuyor.', 'warning');
      return;
    }

    const batchId = `paket-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
    const now = new Date().toISOString();

    // Atomik kayıt (Rollback garantili: müfredat korunur, uyumsuzlar yalnızca "Diğer" başlığına açılır, ProgressStore'a hiç dokunulmaz)
    try {
      let insertedCount = 0;
      let updatedCount = 0;
      let savedToOtherCount = 0;

      const nextQuestions = [...content.questions];
      const idxById = new Map(nextQuestions.map((q, i) => [q.id, i]));
      const reserved = new Set(nextQuestions.map((q) => q.id));

      const topicsById = new Map(content.topics.map((t) => [t.id, t]));
      const subtopicsById = new Map((content.subtopics ?? []).map((st) => [st.id, st]));
      const subjectsNeedingOther = new Set<string>();

      for (const row of summary.importable) {
        const defaultSubject = content.subjects[0]?.id ?? 'mikro';
        const candidateSubjectId = content.subjects.some((s) => s.id === row.question.subjectId)
          ? row.question.subjectId!
          : defaultSubject;

        let subjectId = candidateSubjectId;
        let topicId: string;
        let finalSubtopicId: string | undefined;

        if (row.routedToOther || isOtherTopicId(row.resolvedTopicId || row.question.topicId)) {
          topicId = getOtherTopicId(subjectId);
          finalSubtopicId = getOtherSubtopicId(subjectId);
          subjectsNeedingOther.add(subjectId);
          savedToOtherCount++;
        } else {
          const explicitSubtopic =
            row.resolvedSubtopicId !== undefined
              ? row.resolvedSubtopicId
              : row.question.subtopicId;
          const matchedSub =
            explicitSubtopic && explicitSubtopic !== ''
              ? subtopicsById.get(explicitSubtopic)
              : undefined;
          const rawResolvedTopic =
            matchedSub?.topicId || row.resolvedTopicId || row.question.topicId || '';
          const matchedTopic = rawResolvedTopic ? topicsById.get(rawResolvedTopic) : undefined;

          if (!matchedTopic) {
            // Son güvenlik ağı: geçersiz ünite hiçbir koşulda sisteme sızamaz
            topicId = getOtherTopicId(subjectId);
            finalSubtopicId = getOtherSubtopicId(subjectId);
            subjectsNeedingOther.add(subjectId);
            savedToOtherCount++;
          } else {
            topicId = matchedTopic.id;
            subjectId = matchedSub?.subjectId || matchedTopic.subjectId || subjectId;
            finalSubtopicId =
              row.resolvedSubtopicId === ''
                ? undefined
                : matchedSub
                  ? matchedSub.id
                  : undefined;
          }
        }

        if (row.mode === 'upsert' && idxById.has(row.assignedId)) {
          const existingIdx = idxById.get(row.assignedId)!;
          const existing = nextQuestions[existingIdx];
          if (existing.status === 'retired') {
            throw new Error(`Emekli ID (${existing.id}) güncellenemez.`);
          }

          const nextSubtopicId =
            row.resolvedSubtopicId === ''
              ? undefined
              : finalSubtopicId ?? (row.isSubtopicMappingOnly ? existing.subtopicId : undefined);

          if (row.isSubtopicMappingOnly) {
            nextQuestions[existingIdx] = {
              ...existing,
              subjectId,
              topicId,
              subtopicId: nextSubtopicId,
              batchId,
              updatedAt: now,
            };
          } else {
            nextQuestions[existingIdx] = {
              ...existing,
              subjectId,
              topicId,
              subtopicId: nextSubtopicId,
              examTags: row.question.examTags ?? existing.examTags,
              stem: row.question.stem ?? existing.stem,
              options: (row.question.options as Record<OptionKey, string>) ?? existing.options,
              correctOption: row.question.correctOption ?? existing.correctOption,
              hint: row.question.hint ?? existing.hint,
              solution: row.question.solution ?? existing.solution,
              distractorAnalysis: {
                ...existing.distractorAnalysis,
                ...(row.question.distractorAnalysis ?? {}),
              },
              initialDifficulty: row.question.initialDifficulty ?? existing.initialDifficulty,
              cognitiveLevel: row.question.cognitiveLevel ?? existing.cognitiveLevel,
              status: row.question.status ?? existing.status,
              svgChart: row.question.svgChart ?? existing.svgChart,
              batchId,
              updatedAt: now,
            };
          }
          updatedCount++;
        } else {
          let finalId = row.assignedId;
          if (!finalId || reserved.has(finalId)) {
            finalId = generateNextQuestionId(subjectId, nextQuestions, reserved);
          }
          reserved.add(finalId);
          const newQ: Question = {
            id: finalId,
            subjectId,
            topicId,
            subtopicId: finalSubtopicId,
            examTags: row.question.examTags ?? ['kpss-a'],
            questionType: 'multiple_choice',
            status: row.question.status ?? 'active',
            stem: row.question.stem ?? '',
            svgChart: row.question.svgChart,
            options: row.question.options as Record<OptionKey, string>,
            correctOption: row.question.correctOption ?? 'A',
            hint: row.question.hint ?? '',
            solution: row.question.solution ?? '',
            distractorAnalysis: row.question.distractorAnalysis ?? {},
            initialDifficulty: row.question.initialDifficulty ?? 'medium',
            cognitiveLevel: row.question.cognitiveLevel ?? 'comprehension',
            batchId,
            createdAt: now,
            updatedAt: now,
          };
          nextQuestions.push(newQ);
          insertedCount++;
        }
      }

      let nextTopics = content.topics;
      let nextSubtopics = content.subtopics ?? [];
      if (subjectsNeedingOther.size > 0) {
        const ensured = ensureOtherTaxonomyForSubjects(
          nextTopics,
          nextSubtopics,
          subjectsNeedingOther,
        );
        nextTopics = ensured.topics;
        nextSubtopics = ensured.subtopics;
      }

      const nextContent = {
        ...content,
        topics: nextTopics,
        subtopics: nextSubtopics,
        questions: nextQuestions,
        lastBatchId: batchId,
        updatedAt: now,
      };

      updateContent(() => nextContent);

      appendAuditLog(
        'TOPLU_ICE_AKTAR',
        batchId,
        `${insertedCount} yeni soru eklendi, ${updatedCount} mevcut soru güncellendi (Diğer'e aktarılan: ${savedToOtherCount}, Atlanan: ${summary.skipped}).`,
      );
      notify(
        savedToOtherCount > 0
          ? `${insertedCount} yeni, ${updatedCount} güncel soru kaydedildi. Müfredata uymayan ${savedToOtherCount} soru otomatik "Diğer" başlığına aktarıldı.`
          : `İşlem tamamlandı: ${insertedCount} yeni soru eklendi, ${updatedCount} soru güncellendi. Müfredat ve ProgressStore korundu.`,
        savedToOtherCount > 0 ? 'warning' : 'success',
      );
      void publishContentToCloud(nextContent);
      setValidatedRows([]);
      setPasteText('');
      setJsonText('');
      if (onImportComplete) onImportComplete(batchId);
    } catch (err) {
      notify(
        `Atomik kayıt geri alındı (Rollback): ${err instanceof Error ? err.message : 'Hata'}`,
        'error',
      );
    }
  };

  const handleDownloadTemplate = () => {
    const blob = buildSmartTemplateWorkbookBlob(content);
    fileAdapter.downloadBlob('AkademikPusula-Akilli-Soru-Sablonu.xlsx', blob);
    notify('2 sekmeli Akıllı Excel Şablonu (Sorular + Kilavuz_ve_Kodlar) indirildi.', 'success');
  };

  const handleExportAllExcel = () => {
    const blob = buildQuestionsExportWorkbookBlob(content.questions, content);
    fileAdapter.downloadBlob(
      `AkademikPusula-Soru-Havuzu-${new Date().toISOString().slice(0, 10)}.xlsx`,
      blob,
    );
    notify(`${content.questions.length} soru Excel (.xlsx) olarak dışa aktarıldı.`, 'success');
  };

  const handleExportSubtopicMappingExcel = () => {
    const blob = buildSubtopicMappingTemplateBlob(content.questions, content);
    fileAdapter.downloadBlob(
      `AkademikPusula-Konu-Esleme-${new Date().toISOString().slice(0, 10)}.xlsx`,
      blob,
    );
    notify(
      `${content.questions.length} soru için sade Konu Eşleme Tablosu (ID + subtopicId) indirildi. Düzenleyip doğrudan geri yükleyebilirsiniz.`,
      'success',
    );
  };

  const handleDownloadErrorRows = () => {
    const failed = validatedRows.filter(
      (r) => r.errors.length > 0 || r.warnings.length > 0,
    );
    if (failed.length === 0) return;
    const blob = buildErrorReportWorkbookBlob(failed);
    fileAdapter.downloadBlob('AkademikPusula-Hatali-Satir-Raporu.xlsx', blob);
    notify(`${failed.length} satır "Hata_Sebebi" sütunu ile Excel olarak indirildi.`, 'info');
  };

  const comparedRow = compareRowNumber
    ? validatedRows.find((r) => r.rowNumber === compareRowNumber)
    : null;

  return (
    <div className="space-y-5">
      {/* Üst Araç Çubuğu: Şablon, Dışa Aktar ve Upsert Anahtarı */}
      <div
        className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            2 Sekmeli Akıllı Excel Şablonu İndir
          </button>

          <button
            type="button"
            onClick={handleExportAllExcel}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Havuzu Excel İndir (Tam Gidiş-Dönüş)
          </button>

          <button
            type="button"
            onClick={handleExportSubtopicMappingExcel}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-primary)',
              color: 'var(--accent-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Hızlı Konu Eşleme Tablosu İndir (ID + Alt Konu)
          </button>
        </div>

        <label
          className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer px-3 py-2 rounded-lg"
          style={{
            backgroundColor: upsertMode ? 'var(--accent-soft)' : 'var(--bg-elevated)',
            border: `1px solid ${upsertMode ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
            color: upsertMode ? 'var(--accent-primary)' : 'var(--text-secondary)',
          }}
        >
          <input
            type="checkbox"
            checked={upsertMode}
            onChange={(e) => handleToggleUpsertMode(e.target.checked)}
          />
          <span>Mevcutları Güncelle (Upsert / Excel Gidiş-Dönüş Modu)</span>
        </label>
      </div>

      {/* Müfredat Baskın Modu: Hedef Kilidi & Diğer Koruması */}
      <div
        className="rounded-xl p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Müfredat Baskın Koruması (Ünite Sistemi Değişmez)
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Soru yüklerken yeni ünite veya alt başlık açılmaz.{' '}
              <span className="font-mono-num">topicId</span> alanında ünite ID veya numarası (
              <span className="font-mono-num">mikro-u3</span> /{' '}
              <span className="font-mono-num">3</span>),{' '}
              <span className="font-mono-num">subtopicId</span> alanında alt konu ID veya konu kodu
              (<span className="font-mono-num">mikro-u3-k5</span> /{' '}
              <span className="font-mono-num">3.5</span>) doğrudan tanınır; eşleşmeyen sorular
              sağlam soruları engellemeden otomatik <strong>&ldquo;Diğer&rdquo;</strong> başlığına
              kaydedilir.
            </div>
          </div>
          <label
            className="inline-flex items-center gap-2 text-xs cursor-pointer px-2.5 py-1.5 rounded-lg"
            style={{
              backgroundColor: requireSubtopic ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              border: `1px solid ${requireSubtopic ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
              color: requireSubtopic ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
          >
            <input
              type="checkbox"
              checked={requireSubtopic}
              onChange={(e) => handleToggleRequireSubtopic(e.target.checked)}
            />
            <span>Alt başlığı boş soruları da &ldquo;Diğer&rdquo;e yönlendir</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
              Hedef Ünite Kilidi (Opsiyonel — Tüm paketi tek üniteye sabitle)
            </label>
            <select
              value={lockedTopicId}
              onChange={(e) => handleLockedTopicChange(e.target.value)}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: lockedTopicId ? 'var(--accent-soft)' : 'var(--bg-input)',
                border: `1px solid ${lockedTopicId ? 'var(--accent-primary)' : 'var(--border-strong)'}`,
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Dosyadaki ünite kodlarını kullan (Müfredata göre denetle)</option>
              {canonicalTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.order}. {t.title} ({t.id})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
              Hedef Alt Başlık Kilidi (Opsiyonel — Tüm paketi tek alt başlığa sabitle)
            </label>
            <select
              value={lockedSubtopicId}
              disabled={!lockedTopicId}
              onChange={(e) => handleLockedSubtopicChange(e.target.value)}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-50"
              style={{
                backgroundColor: lockedSubtopicId ? 'var(--accent-soft)' : 'var(--bg-input)',
                border: `1px solid ${lockedSubtopicId ? 'var(--accent-primary)' : 'var(--border-strong)'}`,
                color: 'var(--text-primary)',
              }}
            >
              <option value="">
                {lockedTopicId
                  ? 'Dosyadaki alt başlık kodlarını kullan'
                  : 'Önce hedef ünite seçin'}
              </option>
              {lockedTopicSubtopics.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.code ? `${st.code} · ` : `${st.order}. `}
                  {st.title} ({st.id})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3 Yükleme Yolu Sekmeleri */}
      <div
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['excel', 'Excel (.xlsx / .csv) Sürükle-Bırak', FileUp],
              ['paste', 'Google E-Tablolar Kopyala-Yapıştır', ClipboardPaste],
              ['json', 'Toplu JSON İçe Aktar', RefreshCw],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setInputMode(id)}
              className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: inputMode === id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                border: `1px solid ${inputMode === id ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                color: inputMode === id ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {inputMode === 'excel' && (
          <div className="space-y-3">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelected(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl p-8 text-center space-y-2 cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '2px dashed var(--border-strong)',
              }}
            >
              <FileSpreadsheet
                className="w-8 h-8 mx-auto"
                style={{ color: 'var(--accent-primary)' }}
              />
              <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                .xlsx veya .csv dosyasını buraya sürükleyin ya da tıklayıp seçin
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Tam çevrimdışı yerel SheetJS motoru · Maks. 5 MB · &ldquo;0&rdquo; korumalı ·
                DuplicateGuard + SVG XSS + KaTeX denetimli
              </div>
              {fileName && (
                <div className="text-xs font-mono-num pt-1" style={{ color: 'var(--accent-primary)' }}>
                  Yüklü dosya: {fileName}
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                }}
                className="hidden"
              />
            </div>

            {sheetNames.length > 1 && (
              <div className="flex items-center gap-2 text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>Çalışma Sayfası Seç:</span>
                <select
                  value={selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {sheetNames.map((sn) => (
                    <option key={sn} value={sn}>
                      {sn}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {inputMode === 'paste' && (
          <div className="space-y-3">
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Google E-Tablolar veya Excel&apos;den başlık satırıyla birlikte kopyalayıp aşağıya
              yapıştırın (sekme/tab ayrıcı otomatik algılanır; Türkçe başlıklar desteklenir).
            </p>
            <textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'subjectId\ttopicId\tstem\toptionA\toptionB\toptionC\toptionD\toptionE\tcorrectOption\tsolution'}
              className="w-full p-3 rounded-lg text-xs font-mono-num"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={handleParsePasted}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Yapıştırılan Tabloyu Doğrula
            </button>
          </div>
        )}

        {inputMode === 'json' && (
          <div className="space-y-3">
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Tam paket JSON (`{'{"content": {"questions": [...]}}'}`), soru dizisi (`[...]`) veya
              `{'{"questions": [...] }'}` dosyasını cihazınızdan ya da Google Drive&apos;dan
              seçebilir veya aşağıya yapıştırabilirsiniz.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => jsonFileInputRef.current?.click()}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                Cihazdan JSON Dosyası Seç
              </button>
              <input
                ref={jsonFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleJsonOnlyFileSelected(e)}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => setDriveModalOpen(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  border: '1px solid var(--accent-primary)',
                  color: 'var(--accent-primary)',
                }}
              >
                <HardDrive className="w-3.5 h-3.5" />
                Google Drive&apos;dan JSON Seç
              </button>

              {fileName && (
                <span className="text-xs font-mono-num" style={{ color: 'var(--accent-primary)' }}>
                  Seçili dosya: {fileName}
                </span>
              )}
            </div>

            <textarea
              rows={6}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='[{"subjectId":"mikro","topicId":"mikro-u1","stem":"...","options":{"A":"0","B":"1","C":"2","D":"3","E":"4"},"correctOption":"A","solution":"..."}]'
              className="w-full p-3 rounded-lg text-xs font-mono-num"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => processJsonString(jsonText, true)}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              JSON Paketini Doğrula
            </button>
          </div>
        )}
      </div>

      <GoogleDriveJsonModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        onSelectFile={(pickedName, text) => {
          setFileName(pickedName);
          setInputMode('json');
          setJsonText(text);
          processJsonString(text, true);
        }}
      />

      {/* 3 Durumlu Doğrulama Önizleme Tablosu */}
      {validatedRows.length > 0 && (
        <div
          className="rounded-xl overflow-hidden space-y-4 p-5"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Doğrulama ve DuplicateGuard Önizleme Tablosu ({validatedRows.length} satır)
              </h3>
              <div className="text-xs mt-0.5 flex flex-wrap gap-3 font-mono-num">
                <span style={{ color: 'var(--status-success-text)' }}>
                  Kaydedilecek: {summary.importable.length}
                </span>
                {summary.routedToOtherCount > 0 && (
                  <span style={{ color: 'var(--status-warn-text)' }} className="font-semibold">
                    Diğer&apos;e Aktarılacak: {summary.routedToOtherCount}
                  </span>
                )}
                <span style={{ color: 'var(--status-warn-text)' }}>
                  Karar Bekleyen (%85+): {summary.pendingSimilarity} · Atlanan Mükerrer:{' '}
                  {summary.skipped}
                </span>
                <span style={{ color: 'var(--status-error-text)' }}>
                  Hatalı: {summary.errorCount}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(summary.errorCount > 0 || summary.skipped > 0) && (
                <button
                  type="button"
                  onClick={handleDownloadErrorRows}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Hatalı/Uyarılı Satırları Excel İndir
                </button>
              )}

              <button
                type="button"
                onClick={handleCommitImport}
                disabled={summary.importable.length === 0}
                className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Yalnızca Geçerli {summary.importable.length} Soruyu Kaydet
              </button>
            </div>
          </div>

          {/* Yan Yana Benzerlik Karşılaştırma Paneli (%85–%99 KPSS İstisnası) */}
          {comparedRow && comparedRow.duplicateInfo.matchedQuestion && (
            <div
              className="rounded-lg p-4 space-y-3"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                border: '1px solid var(--status-warn-border)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold" style={{ color: 'var(--status-warn-text)' }}>
                  Yan Yana Benzerlik İncelemesi (Satır {comparedRow.rowNumber} vs{' '}
                  {comparedRow.duplicateInfo.matchedQuestionId} · Benzerlik %
                  {Math.round(comparedRow.duplicateInfo.similarity * 100)})
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      updateRowDecision(comparedRow.rowNumber, 'skip');
                      setCompareRowNumber(null);
                    }}
                    className="px-3 py-1.5 rounded text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Aynı Soru — Atla
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateRowDecision(comparedRow.rowNumber, 'force_add');
                      setCompareRowNumber(null);
                    }}
                    className="px-3 py-1.5 rounded text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    Farklı Soru — Yeni ID ile Ekle
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div
                  className="p-3 rounded space-y-1"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
                >
                  <div className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                    Yeni Gelen (Satır {comparedRow.rowNumber})
                  </div>
                  <p style={{ color: 'var(--text-primary)' }}>{comparedRow.question.stem}</p>
                </div>
                <div
                  className="p-3 rounded space-y-1"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
                >
                  <div className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Mevcut ({comparedRow.duplicateInfo.matchedQuestion.id} ·{' '}
                    {comparedRow.duplicateInfo.matchedQuestion.status})
                  </div>
                  <p style={{ color: 'var(--text-primary)' }}>
                    {comparedRow.duplicateInfo.matchedQuestion.stem}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderBottom: '1px solid var(--border-strong)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="py-2.5 px-3">Satır</th>
                  <th className="py-2.5 px-3">İşlem / ID</th>
                  <th className="py-2.5 px-3">Soru Özeti</th>
                  <th className="py-2.5 px-3">Durum & Denetim</th>
                  <th className="py-2.5 px-3 text-right">Karar / Çözüm</th>
                </tr>
              </thead>
              <tbody>
                {validatedRows.map((row) => {
                  const hasHardError = row.errors.length > 0;
                  const isSkipped = row.userDecision === 'skip';
                  return (
                    <tr
                      key={row.rowNumber}
                      style={{ borderBottom: '1px solid var(--border-subtle)' }}
                    >
                      <td className="py-2.5 px-3 font-mono-num">{row.rowNumber}</td>
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                        <div style={{ color: 'var(--text-primary)' }} className="font-semibold">
                          {row.assignedId || '—'}
                        </div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {row.isSubtopicMappingOnly
                            ? 'Hızlı Konu Eşleme'
                            : row.mode === 'upsert'
                              ? `Güncelleme (${row.changedFields?.length ?? 0} alan)`
                              : 'Yeni Kayıt'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="truncate" style={{ color: 'var(--text-primary)' }}>
                          {row.question.stem || '(Boş soru kökü)'}
                        </div>
                        {row.question.subtopicId && (
                          <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                            Alt Konu: {row.question.subtopicId}
                          </div>
                        )}
                        {row.changedFields && row.changedFields.length > 0 && (
                          <div style={{ color: 'var(--accent-primary)' }}>
                            Değişenler: {row.changedFields.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 space-y-1 max-w-md">
                        {hasHardError ? (
                          <div className="space-y-0.5" style={{ color: 'var(--status-error-text)' }}>
                            {row.errors.map((err, i) => (
                              <div key={i} className="flex items-start gap-1">
                                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{err}</span>
                              </div>
                            ))}
                          </div>
                        ) : row.warnings.length > 0 ? (
                          <div className="space-y-0.5" style={{ color: 'var(--status-warn-text)' }}>
                            {row.warnings.map((w, i) => (
                              <div key={i} className="flex items-start gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: 'var(--status-success-text)' }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Geçerli
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right space-y-1.5">
                        {row.duplicateInfo.type === 'high_similarity' && (
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setCompareRowNumber(row.rowNumber)}
                              className="px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
                              style={{
                                backgroundColor: 'var(--status-warn-bg)',
                                color: 'var(--status-warn-text)',
                                border: '1px solid var(--status-warn-border)',
                              }}
                            >
                              Yan Yana İncele
                            </button>
                            <span className="text-[11px] self-center" style={{ color: 'var(--text-muted)' }}>
                              {row.userDecision === 'force_add'
                                ? 'Eklenecek'
                                : row.userDecision === 'skip'
                                  ? 'Atlandı'
                                  : 'Karar Bekliyor'}
                            </span>
                          </div>
                        )}

                        {(row.routedToOther || row.orphanTopic || row.orphanSubtopic) && (
                          <div className="flex flex-col items-end gap-1">
                            {row.routedToOther && (
                              <span
                                className="px-2 py-0.5 rounded text-[11px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--status-warn-bg)',
                                  color: 'var(--status-warn-text)',
                                  border: '1px solid var(--status-warn-border)',
                                }}
                              >
                                → Diğer (Otomatik)
                              </span>
                            )}
                            <div className="flex flex-wrap justify-end items-center gap-1">
                              <select
                                value={
                                  row.routedToOther ? '' : (row.resolvedTopicId ?? '')
                                }
                                onChange={(e) =>
                                  resolveRowToCanonicalTopic(row.rowNumber, e.target.value)
                                }
                                className="px-2 py-1 rounded text-[11px] max-w-[160px]"
                                style={{
                                  backgroundColor: 'var(--bg-input)',
                                  border: '1px solid var(--border-strong)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <option value="">Diğer (Otomatik)</option>
                                {canonicalTopics.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.order}. {t.title}
                                  </option>
                                ))}
                              </select>
                              {canonicalSubtopics.length > 0 && (
                                <select
                                  value={
                                    row.routedToOther ? '' : (row.resolvedSubtopicId ?? '')
                                  }
                                  onChange={(e) =>
                                    resolveRowToCanonicalSubtopic(row.rowNumber, e.target.value)
                                  }
                                  className="px-2 py-1 rounded text-[11px] max-w-[175px]"
                                  style={{
                                    backgroundColor: 'var(--bg-input)',
                                    border: '1px solid var(--border-strong)',
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  <option value="">Alt başlık seç...</option>
                                  {canonicalSubtopics.map((st) => (
                                    <option key={st.id} value={st.id}>
                                      {st.code ? `${st.code} · ` : `${st.topicId} · `}
                                      {st.title}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        )}

                        {row.warnings.some((w) => w.includes('sabit siyah/beyaz')) && (
                          <button
                            type="button"
                            onClick={() => fixSvgHardcodedColors(row.rowNumber)}
                            className="px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-primary)',
                            }}
                          >
                            <Wand2 className="w-3 h-3" />
                            SVG Renklerini Dönüştür
                          </button>
                        )}

                        {isSkipped && row.duplicateInfo.type !== 'high_similarity' && (
                          <span style={{ color: 'var(--text-muted)' }}>Mükerrer — Atlandı</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
