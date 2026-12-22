import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileUp,
  HardDrive,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { fileAdapter } from '../../adapters';
import { GoogleDriveJsonModal } from '../../components/GoogleDriveJsonModal';
import { KaTeXRenderer } from '../../components/KaTeXRenderer';
import { Modal } from '../../components/Modal';
import { useApp } from '../../context/AppContext';
import {
  applySummaryImportToContent,
  buildSummaryExportWorkbookBlob,
  buildSummaryJsonExport,
  buildSummaryJsonTemplate,
  buildSummaryTemplateWorkbookBlob,
  estimateCatalogPayloadBytes,
  FIRESTORE_CATALOG_HARD_BYTES,
  FIRESTORE_CATALOG_WARN_BYTES,
  getCanonicalSummaryTargets,
  parseSummaryDelimitedText,
  parseSummaryJsonText,
  parseSummaryWorkbookArrayBuffer,
  SUMMARY_IMPORT_MAX_BYTES,
  validateSummaryRowDraft,
  type SummaryImportMode,
  type SummaryImportValidatedRow,
} from '../../core/summaryImporter';
import { isOtherSubtopicId, isOtherTopicId } from '../../core/taxonomyImporter';

interface AdminSummaryImportPanelProps {
  onOpenSingleEditor?: (targetId: string) => void;
}

export const AdminSummaryImportPanel: React.FC<AdminSummaryImportPanelProps> = ({
  onOpenSingleEditor,
}) => {
  const { content, updateContent, publishContentToCloud, appendAuditLog, notify } = useApp();

  const [inputMode, setInputMode] = useState<'excel' | 'paste' | 'json'>('excel');
  const [importMode, setImportMode] = useState<SummaryImportMode>('merge');

  const [fileName, setFileName] = useState<string>('');
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');

  const [pasteText, setPasteText] = useState<string>('');
  const [jsonText, setJsonText] = useState<string>('');

  const [rows, setRows] = useState<SummaryImportValidatedRow[]>([]);
  const [globalWarnings, setGlobalWarnings] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'error' | 'warning'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [previewRowNumber, setPreviewRowNumber] = useState<number | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const excelFileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  const canonicalTargets = useMemo(() => getCanonicalSummaryTargets(content), [content]);
  const subtopicTargets = useMemo(
    () => canonicalTargets.filter((t) => t.targetKind === 'subtopic'),
    [canonicalTargets],
  );
  const topicTargets = useMemo(
    () => canonicalTargets.filter((t) => t.targetKind === 'topic'),
    [canonicalTargets],
  );

  // Mevcut özet kapsama metrikleri
  const coverageStats = useMemo(() => {
    const validTopics = content.topics.filter((t) => !isOtherTopicId(t.id));
    const validSubtopics = (content.subtopics ?? []).filter(
      (st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id),
    );
    const topicWithSummary = validTopics.filter((t) => Boolean(content.summaries[t.id])).length;
    const subtopicWithSummary = validSubtopics.filter((st) => Boolean(content.summaries[st.id])).length;
    const currentBytes = estimateCatalogPayloadBytes(content);
    return {
      totalTargets: validTopics.length + validSubtopics.length,
      filledTargets: topicWithSummary + subtopicWithSummary,
      topicTotal: validTopics.length,
      topicFilled: topicWithSummary,
      subtopicTotal: validSubtopics.length,
      subtopicFilled: subtopicWithSummary,
      currentKb: Math.round(currentBytes / 1024),
    };
  }, [content]);

  // Yükleme sonrası önizleme metrikleri
  const batchStats = useMemo(() => {
    let readyCount = 0;
    let createCount = 0;
    let updateCount = 0;
    let errorCount = 0;
    let warningCount = 0;
    let skippedCount = 0;

    for (const r of rows) {
      if (r.skipped) {
        skippedCount++;
        continue;
      }
      if (r.errors.length > 0 || !r.resolvedTarget) {
        errorCount++;
        continue;
      }
      readyCount++;
      if (r.warnings.length > 0) warningCount++;
      const existsInCurrent =
        importMode === 'merge' ? Boolean(content.summaries[r.resolvedTarget.targetId]) : false;
      if (existsInCurrent) updateCount++;
      else createCount++;
    }

    const projected =
      rows.length > 0 ? applySummaryImportToContent(content, rows, importMode) : null;
    const projectedBytes = projected?.estimatedCatalogBytes ?? estimateCatalogPayloadBytes(content);

    return {
      readyCount,
      createCount,
      updateCount,
      errorCount,
      warningCount,
      skippedCount,
      projectedBytes,
      projectedKb: Math.round(projectedBytes / 1024),
    };
  }, [rows, content, importMode]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'ready' && (r.skipped || r.errors.length > 0 || !r.resolvedTarget)) {
        return false;
      }
      if (statusFilter === 'error' && r.errors.length === 0) {
        return false;
      }
      if (statusFilter === 'warning' && r.warnings.length === 0) {
        return false;
      }
      if (!q) return true;
      const hay = `${r.rawTarget} ${r.resolvedTarget?.displayLabel ?? ''} ${r.resolvedTarget?.targetId ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, statusFilter, searchQuery]);

  const previewRow = useMemo(
    () => (previewRowNumber !== null ? rows.find((r) => r.rowNumber === previewRowNumber) ?? null : null),
    [rows, previewRowNumber],
  );

  /* ---------------- ŞABLON & DIŞA AKTARIM İŞLEMLERİ ---------------- */

  const handleDownloadExcelTemplate = () => {
    const blob = buildSummaryTemplateWorkbookBlob(content);
    fileAdapter.downloadBlob('AkademikPusula-Konu-Ozeti-Sablonu.xlsx', blob);
    notify(
      '2 sekmeli Özet Excel şablonu (Ozetler + Kilavuz_ve_Kodlar) indirildi.',
      'success',
    );
  };

  const handleDownloadJsonTemplate = () => {
    fileAdapter.downloadJson('AkademikPusula-Konu-Ozeti-Sablonu.json', buildSummaryJsonTemplate());
    notify('JSON konu özeti şablonu indirildi.', 'success');
  };

  const handleExportExistingExcel = () => {
    const blob = buildSummaryExportWorkbookBlob(content);
    fileAdapter.downloadBlob(
      `AkademikPusula-Ozetler-${new Date().toISOString().slice(0, 10)}.xlsx`,
      blob,
    );
    notify(
      `Mevcut ${Object.keys(content.summaries).length} özet Excel olarak dışa aktarıldı.`,
      'success',
    );
  };

  const handleExportExistingJson = () => {
    fileAdapter.downloadJson(
      `AkademikPusula-Ozetler-${new Date().toISOString().slice(0, 10)}.json`,
      buildSummaryJsonExport(content),
    );
    notify(
      `Mevcut ${Object.keys(content.summaries).length} özet JSON olarak dışa aktarıldı.`,
      'success',
    );
  };

  /* ---------------- DOSYA & METİN AYRIŞTIRMA ---------------- */

  const applyParsedBatch = (
    parsedRows: SummaryImportValidatedRow[],
    warnings: string[],
    sheets?: { names: string[]; selected: string },
  ) => {
    setRows(parsedRows);
    setGlobalWarnings(warnings);
    setStatusFilter('all');
    setSearchQuery('');
    setPreviewRowNumber(null);
    if (sheets) {
      setSheetNames(sheets.names);
      setSelectedSheet(sheets.selected);
    } else {
      setSheetNames([]);
      setSelectedSheet('');
    }
    if (parsedRows.length === 0) {
      notify('Dosyada ayrıştırılacak dolu özet satırı bulunamadı.', 'warning');
    }
  };

  const handleExcelOrCsvFile = async (file: File) => {
    if (file.size > SUMMARY_IMPORT_MAX_BYTES) {
      notify('Dosya boyutu 5 MB sınırını aşıyor. Lütfen dosyayı parçalara bölün.', 'error');
      return;
    }
    const lower = file.name.toLowerCase();
    setFileName(file.name);

    try {
      if (lower.endsWith('.json')) {
        const text = await fileAdapter.readTextFile(file);
        setInputMode('json');
        setJsonText(text);
        const batch = parseSummaryJsonText(text, content);
        setFileBuffer(null);
        applyParsedBatch(batch.rows, batch.globalWarnings);
        return;
      }

      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
        const text = await fileAdapter.readTextFile(file);
        const batch = parseSummaryDelimitedText(text, content);
        setFileBuffer(null);
        applyParsedBatch(batch.rows, batch.globalWarnings);
        return;
      }

      const buf = await fileAdapter.readArrayBuffer(file);
      setFileBuffer(buf);
      const batch = parseSummaryWorkbookArrayBuffer(buf, content);
      applyParsedBatch(batch.rows, batch.globalWarnings, {
        names: batch.sheetNames ?? [],
        selected: batch.selectedSheet ?? '',
      });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Özet dosyası okunurken bir hata oluştu.',
        'error',
      );
    }
  };

  const handleSheetChange = (nextSheet: string) => {
    if (!fileBuffer) return;
    try {
      const batch = parseSummaryWorkbookArrayBuffer(fileBuffer, content, nextSheet);
      applyParsedBatch(batch.rows, batch.globalWarnings, {
        names: batch.sheetNames ?? sheetNames,
        selected: batch.selectedSheet ?? nextSheet,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Çalışma sayfası okunamadı.', 'error');
    }
  };

  const handleParsePasted = () => {
    if (!pasteText.trim()) {
      notify('Önce Google E-Tablolar veya Excel satırlarını yapıştırın.', 'warning');
      return;
    }
    try {
      setFileName('Yapıştırılan Tablo');
      setFileBuffer(null);
      const batch = parseSummaryDelimitedText(pasteText, content);
      applyParsedBatch(batch.rows, batch.globalWarnings);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Yapıştırılan veriler ayrıştırılamadı.', 'error');
    }
  };

  const handleParseJson = (rawText: string, label = 'JSON Metni') => {
    if (!rawText.trim()) {
      notify('Önce geçerli bir JSON özet metni girin veya dosya seçin.', 'warning');
      return;
    }
    try {
      setFileName(label);
      setFileBuffer(null);
      const batch = parseSummaryJsonText(rawText, content);
      applyParsedBatch(batch.rows, batch.globalWarnings);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'JSON özetleri okunamadı.', 'error');
    }
  };

  const handleJsonFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await fileAdapter.readTextFile(file);
      setJsonText(text);
      handleParseJson(text, file.name);
    } catch {
      notify('Seçilen JSON dosyası okunamadı.', 'error');
    } finally {
      if (jsonFileInputRef.current) jsonFileInputRef.current.value = '';
    }
  };

  /* ---------------- SATIR DÜZENLEME & KAYIT ---------------- */

  const handleReassignTarget = (rowNumber: number, newTargetId: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowNumber !== rowNumber) return r;
        const revalidated = validateSummaryRowDraft(
          {
            rowNumber: r.rowNumber,
            rawTarget: r.rawTarget,
            mentalModels: r.summary.mentalModels,
            keyFormulas: r.summary.keyFormulas,
            comparisonTable: r.summary.comparisonTable,
            osymTraps: r.summary.osymTraps,
            quickChecks: r.summary.quickChecks,
          },
          content,
          newTargetId || undefined,
        );
        return { ...revalidated, skipped: r.skipped };
      }),
    );
  };

  const handleToggleSkip = (rowNumber: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowNumber === rowNumber ? { ...r, skipped: !r.skipped } : r)),
    );
  };

  const handleCommitImport = () => {
    if (batchStats.readyCount === 0) {
      notify('Kaydedilecek geçerli özet satırı bulunmuyor.', 'warning');
      return;
    }

    if (batchStats.projectedBytes > FIRESTORE_CATALOG_HARD_BYTES) {
      notify(
        `Toplam katalog boyutu (~${batchStats.projectedKb} KB) Firestore 1024 KB belge sınırına çok yaklaştı. Lütfen bazı özetleri kısaltın veya gereksiz tekrarları temizleyin.`,
        'error',
      );
      return;
    }

    const result = applySummaryImportToContent(content, rows, importMode);
    updateContent(() => result.nextContent);
    appendAuditLog(
      'TOPLU_OZET_YUKLE',
      fileName || inputMode.toUpperCase(),
      `Mod=${importMode}, +${result.createdCount} yeni, ${result.updatedCount} güncelleme, ${result.skippedCount} atlanan. Toplam özet: ${result.totalSummariesAfter} (~${Math.round(result.estimatedCatalogBytes / 1024)} KB).`,
    );
    notify(
      `Toplu özet yükleme tamamlandı: +${result.createdCount} yeni, ${result.updatedCount} güncellendi (${result.totalSummariesAfter} toplam özet). Sorular ve öğrenci ilerlemeleri korundu.`,
      'success',
    );
    void publishContentToCloud(result.nextContent);

    // Temizle
    setRows([]);
    setGlobalWarnings([]);
    setFileName('');
    setFileBuffer(null);
    setSheetNames([]);
    setSelectedSheet('');
  };

  const clearLoadedBatch = () => {
    setRows([]);
    setGlobalWarnings([]);
    setFileName('');
    setFileBuffer(null);
    setSheetNames([]);
    setSelectedSheet('');
    setPreviewRowNumber(null);
  };

  return (
    <div className="space-y-4">
      {/* Üst Özet & Şablon / Dışa Aktarım Çubuğu */}
      <div
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h3
              className="text-base font-semibold flex items-center gap-2"
              style={{ color: 'var(--text-primary)' }}
            >
              <BookOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              Toplu Konu Özeti Yükleme &amp; Dışa Aktarım
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Excel, Google E-Tablolar veya JSON ile tek seferde onlarca alt konu ve ünite özeti
              yükleyin. Hedef başlıklar resmi müfredat kodlarıyla (
              <span className="font-mono-num">1.1</span>, <span className="font-mono-num">3.5</span>,{' '}
              <span className="font-mono-num">mikro-u3-k5</span>,{' '}
              <span className="font-mono-num">Ünite 3</span>) otomatik eşlenir; sorular ve öğrenci
              ilerlemeleri asla etkilenmez.
            </p>
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs font-mono-num"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>
                Kapsam:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {coverageStats.filledTargets} / {coverageStats.totalTargets}
                </strong>{' '}
                başlık
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Alt Konu: {coverageStats.subtopicFilled}/{coverageStats.subtopicTotal}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Ünite: {coverageStats.topicFilled}/{coverageStats.topicTotal}
              </span>
              <span aria-hidden="true">·</span>
              <span
                style={{
                  color:
                    coverageStats.currentKb > 820
                      ? 'var(--status-warn-text)'
                      : 'var(--text-muted)',
                }}
              >
                Katalog: ~{coverageStats.currentKb} KB / 1024 KB
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadExcelTemplate}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              Özet Excel Şablonu (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleDownloadJsonTemplate}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <FileJson className="w-3.5 h-3.5 shrink-0" />
              JSON Şablonu
            </button>
            <button
              type="button"
              onClick={handleExportExistingExcel}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              Mevcutları Dışa Aktar (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleExportExistingJson}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              JSON Yedek
            </button>
          </div>
        </div>

        {/* Kaynak Sekmeleri + Birleştirme / Değiştirme Modu */}
        <div
          className="pt-3 flex flex-wrap items-center justify-between gap-3"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['excel', 'Excel / CSV (.xlsx, .csv)', FileSpreadsheet],
                ['paste', 'Google E-Tablolar Yapıştır', ClipboardPaste],
                ['json', 'JSON / Google Drive', FileJson],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInputMode(id)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: inputMode === id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  border: `1px solid ${
                    inputMode === id ? 'var(--accent-primary)' : 'var(--border-subtle)'
                  }`,
                  color: inputMode === id ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Kayıt Modu:</span>
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className="min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: importMode === 'merge' ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                color: importMode === 'merge' ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                border: `1px solid ${
                  importMode === 'merge' ? 'var(--accent-primary)' : 'var(--border-subtle)'
                }`,
              }}
            >
              Birleştir &amp; Güncelle (Önerilen)
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className="min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor:
                  importMode === 'replace' ? 'var(--status-warn-bg)' : 'var(--bg-elevated)',
                color:
                  importMode === 'replace' ? 'var(--status-warn-text)' : 'var(--text-secondary)',
                border: `1px solid ${
                  importMode === 'replace' ? 'var(--status-warn-border)' : 'var(--border-subtle)'
                }`,
              }}
            >
              Tüm Özetleri Değiştir
            </button>
          </div>
        </div>

        {/* 1. EXCEL / CSV YÜKLEME ALANI */}
        {inputMode === 'excel' && (
          <div className="space-y-3">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleExcelOrCsvFile(file);
              }}
              className="rounded-lg p-6 text-center space-y-2.5 transition-colors"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px dashed var(--border-strong)',
              }}
            >
              <FileUp
                className="w-7 h-7 mx-auto"
                style={{ color: 'var(--accent-primary)' }}
              />
              <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Excel (<span className="font-mono-num">.xlsx</span>), CSV veya TSV özet dosyanızı
                buraya sürükleyin
              </div>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Sütun örnekleri:{' '}
                <span className="font-mono-num">
                  Konu_Kodu · Temel_Kavramlar · Formuller · Tablo_Basliklari · Tablo_Satirlari ·
                  OSYM_Tuzaklari · Hizli_Kontrol
                </span>
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => excelFileInputRef.current?.click()}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Cihazdan Dosya Seç
                </button>
                <input
                  ref={excelFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleExcelOrCsvFile(f);
                    if (excelFileInputRef.current) excelFileInputRef.current.value = '';
                  }}
                  className="hidden"
                />
                {fileName && (
                  <span className="text-xs font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                    Yüklü: {fileName}
                  </span>
                )}
              </div>
            </div>

            {sheetNames.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>Çalışma Sayfası Seç:</span>
                {sheetNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleSheetChange(name)}
                    className="min-h-[32px] px-3 py-1 rounded-md font-medium cursor-pointer"
                    style={{
                      backgroundColor:
                        selectedSheet === name ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                      color:
                        selectedSheet === name ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}

            <div
              className="rounded-lg p-3 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <strong style={{ color: 'var(--text-primary)' }}>Hücre İçi Biçim İpucu:</strong>{' '}
              Birden fazla maddeyi alt alta (veya <span className="font-mono-num">||</span> ile)
              yazın. Formüller için{' '}
              <span className="font-mono-num">Başlık | $LaTeX$ | Açıklama</span>, ÖSYM tuzakları
              için <span className="font-mono-num">Başlık | Detay</span>, hızlı kontrol için{' '}
              <span className="font-mono-num">Soru | Cevap</span> biçimini kullanabilirsiniz.
            </div>
          </div>
        )}

        {/* 2. GOOGLE E-TABLOLAR YAPIŞTIRMA ALANI */}
        {inputMode === 'paste' && (
          <div className="space-y-2.5">
            <textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={
                'Google E-Tablolar veya Excel üzerinden başlık satırıyla birlikte kopyalayıp buraya yapıştırın...\nKonu_Kodu\tTemel_Kavramlar\tFormuller\tOSYM_Tuzaklari\tHizli_Kontrol'
              }
              className="w-full p-3 rounded-lg text-xs font-mono-num leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Sekme (TSV) veya noktalı virgül/virgül (CSV) ayırıcısı otomatik tanınır.
              </span>
              <button
                type="button"
                onClick={handleParsePasted}
                className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Yapıştırılan Satırları Doğrula
              </button>
            </div>
          </div>
        )}

        {/* 3. JSON / GOOGLE DRIVE ALANI */}
        {inputMode === 'json' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => jsonFileInputRef.current?.click()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                Cihazdan JSON Seç
              </button>
              <input
                ref={jsonFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleJsonFileSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => setDriveModalOpen(true)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  border: '1px solid var(--accent-primary)',
                  color: 'var(--accent-primary)',
                }}
              >
                <HardDrive className="w-3.5 h-3.5" />
                Google Drive&apos;dan Seç
              </button>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Desteklenen yapılar:{' '}
                <span className="font-mono-num">[&#123;&quot;code&quot;:&quot;1.1&quot;, ...&#125;]</span>{' '}
                veya{' '}
                <span className="font-mono-num">&#123;&quot;summaries&quot;: &#123;&quot;1.1&quot;: ...&#125;&#125;</span>
              </span>
            </div>

            <textarea
              rows={7}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder={
                '{\n  "summaries": [\n    {\n      "code": "1.1",\n      "mentalModels": ["Kıtlık sınırsız istekler ile sınırlı kaynaklar arasındaki dengesizliktir."],\n      "keyFormulas": [{ "label": "Fırsat Maliyeti", "latex": "FM_X = \\\\frac{\\\\Delta Y}{\\\\Delta X}", "note": "Vazgeçilen en iyi alternatif" }],\n      "osymTraps": [{ "title": "Toplam Alternatif Tuzağı", "detail": "Sadece en iyi ikinci seçenek sayılır." }],\n      "quickChecks": [{ "prompt": "Serbest malın fırsat maliyeti?", "answer": "Sıfırdır." }]\n    }\n  ]\n}'
              }
              className="w-full p-3 rounded-lg text-xs font-mono-num leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleParseJson(jsonText, 'JSON Editör')}
                className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <FileJson className="w-3.5 h-3.5" />
                JSON Özetleri Doğrula
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Küresel Uyarılar */}
      {globalWarnings.length > 0 && (
        <div
          className="rounded-xl p-3.5 text-xs space-y-1"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            border: '1px solid var(--status-warn-border)',
            color: 'var(--status-warn-text)',
          }}
        >
          {globalWarnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Doğrulama & Önizleme Tablosu */}
      {rows.length > 0 && (
        <div
          className="rounded-xl p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          {/* Özet Metrik Şeridi */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Doğrulama ve Eşleştirme Önizlemesi ({fileName || 'Yükleme Paketi'})
              </div>
              <div
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono-num"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span style={{ color: 'var(--status-success-text)' }}>
                  Hazır: <strong>{batchStats.readyCount}</strong> (+{batchStats.createCount} yeni ·{' '}
                  {batchStats.updateCount} güncelleme)
                </span>
                <span aria-hidden="true">·</span>
                <span
                  style={{
                    color:
                      batchStats.errorCount > 0
                        ? 'var(--status-error-text)'
                        : 'var(--text-muted)',
                  }}
                >
                  Eşleşmeyen / Hatalı: <strong>{batchStats.errorCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  Atlanan: <strong>{batchStats.skippedCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span
                  style={{
                    color:
                      batchStats.projectedBytes > FIRESTORE_CATALOG_HARD_BYTES
                        ? 'var(--status-error-text)'
                        : batchStats.projectedBytes > FIRESTORE_CATALOG_WARN_BYTES
                          ? 'var(--status-warn-text)'
                          : 'var(--text-muted)',
                  }}
                >
                  Tahmini Katalog: ~{batchStats.projectedKb} KB / 1024 KB
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={clearLoadedBatch}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Temizle
              </button>
              <button
                type="button"
                disabled={
                  batchStats.readyCount === 0 ||
                  batchStats.projectedBytes > FIRESTORE_CATALOG_HARD_BYTES
                }
                onClick={handleCommitImport}
                className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                {batchStats.readyCount} Özeti Kaydet &amp; Buluta Yayınla
              </button>
            </div>
          </div>

          {importMode === 'replace' && (
            <div
              className="rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                border: '1px solid var(--status-warn-border)',
                color: 'var(--status-warn-text)',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Değiştir modu seçili:</strong> Bu dosyada yer almayan mevcut konu özetleri
                kaldırılacak. Mevcut özetleri koruyup ekleme yapmak için üstten{' '}
                <strong>Birleştir &amp; Güncelle</strong> moduna geçin.
              </span>
            </div>
          )}

          {batchStats.projectedBytes > FIRESTORE_CATALOG_WARN_BYTES && (
            <div
              className="rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2"
              style={{
                backgroundColor:
                  batchStats.projectedBytes > FIRESTORE_CATALOG_HARD_BYTES
                    ? 'var(--status-error-bg)'
                    : 'var(--status-warn-bg)',
                border: `1px solid ${
                  batchStats.projectedBytes > FIRESTORE_CATALOG_HARD_BYTES
                    ? 'var(--status-error-border)'
                    : 'var(--status-warn-border)'
                }`,
                color:
                  batchStats.projectedBytes > FIRESTORE_CATALOG_HARD_BYTES
                    ? 'var(--status-error-text)'
                    : 'var(--status-warn-text)',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Katalog belgesi boyutu ~{batchStats.projectedKb} KB seviyesine ulaşıyor (Firestore
                tek belge limiti 1024 KB). Özet maddelerini özlü tutmanız önerilir.
              </span>
            </div>
          )}

          {/* Filtre & Arama Çubuğu */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `Tümü (${rows.length})`],
                  ['ready', `Hazır (${batchStats.readyCount})`],
                  ['error', `Hatalı (${batchStats.errorCount})`],
                  ['warning', `Uyarılı (${batchStats.warningCount})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className="min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor:
                      statusFilter === id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    border: `1px solid ${
                      statusFilter === id ? 'var(--accent-primary)' : 'var(--border-subtle)'
                    }`,
                    color:
                      statusFilter === id ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Kod veya başlık ara (ör. 3.5)..."
                className="w-full min-h-[34px] pl-8 pr-3 py-1 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          {/* Önizleme Tablosu */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid var(--border-strong)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <th className="py-2 px-2.5 font-semibold w-12">#</th>
                  <th className="py-2 px-2.5 font-semibold min-w-[240px]">
                    Hedef Müfredat Başlığı
                  </th>
                  <th className="py-2 px-2.5 font-semibold min-w-[210px]">İçerik Dağılımı</th>
                  <th className="py-2 px-2.5 font-semibold min-w-[220px]">Durum &amp; Denetim</th>
                  <th className="py-2 px-2.5 font-semibold text-right w-40">İşlemler</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const hasError = row.errors.length > 0;
                  const hasWarning = row.warnings.length > 0;
                  const tableRowsCount = row.summary.comparisonTable.rows.length;
                  return (
                    <tr
                      key={row.rowNumber}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        opacity: row.skipped ? 0.55 : 1,
                      }}
                    >
                      <td
                        className="py-2.5 px-2.5 align-top font-mono-num"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {row.rowNumber}
                      </td>
                      <td className="py-2.5 px-2.5 align-top space-y-1.5">
                        {row.resolvedTarget ? (
                          <div>
                            <div
                              className="font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {row.resolvedTarget.displayLabel}
                            </div>
                            <div
                              className="font-mono-num text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {row.resolvedTarget.targetId} ·{' '}
                              {row.resolvedTarget.targetKind === 'subtopic'
                                ? 'Alt Konu'
                                : 'Ünite Geneli'}
                              {row.rawTarget &&
                                row.rawTarget.toLowerCase() !==
                                  row.resolvedTarget.targetId.toLowerCase() && (
                                  <> · Girdi: {row.rawTarget}</>
                                )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div
                              className="font-medium"
                              style={{ color: 'var(--status-error-text)' }}
                            >
                              Eşleşmedi: &ldquo;{row.rawTarget || '(Boş)'}&rdquo;
                            </div>
                            <select
                              value=""
                              onChange={(e) => handleReassignTarget(row.rowNumber, e.target.value)}
                              className="w-full max-w-[260px] min-h-[32px] px-2 py-1 rounded text-xs"
                              style={{
                                backgroundColor: 'var(--bg-input)',
                                border: '1px solid var(--status-error-border)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <option value="">Geçerli bir başlığa eşle...</option>
                              <optgroup label="Alt Konular (95 Mikro Adım)">
                                {subtopicTargets.map((t) => (
                                  <option key={t.targetId} value={t.targetId}>
                                    {t.displayLabel}
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup label="Üniteler (14 Ünite)">
                                {topicTargets.map((t) => (
                                  <option key={t.targetId} value={t.targetId}>
                                    {t.displayLabel}
                                  </option>
                                ))}
                              </optgroup>
                            </select>
                          </div>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-2.5 align-top font-mono-num"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <div>
                          {row.summary.mentalModels.length} kavram ·{' '}
                          {row.summary.keyFormulas.length} formül
                        </div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {row.summary.osymTraps.length} tuzak ·{' '}
                          {row.summary.quickChecks.length} kontrol
                          {tableRowsCount > 0 ? ` · ${tableRowsCount} tablo satırı` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 align-top space-y-1">
                        {row.skipped ? (
                          <span style={{ color: 'var(--text-muted)' }}>Atlandı</span>
                        ) : hasError ? (
                          <div
                            className="space-y-0.5"
                            style={{ color: 'var(--status-error-text)' }}
                          >
                            <div className="inline-flex items-center gap-1 font-semibold">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              Hatalı
                            </div>
                            {row.errors.map((err, i) => (
                              <div key={i} className="text-[11px] leading-snug">
                                · {err}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div
                              className="inline-flex items-center gap-1 font-semibold"
                              style={{
                                color:
                                  row.mode === 'update' && importMode === 'merge'
                                    ? 'var(--accent-primary)'
                                    : 'var(--status-success-text)',
                              }}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              {row.mode === 'update' && importMode === 'merge'
                                ? 'Güncellenecek'
                                : 'Yeni Özet'}
                            </div>
                            {hasWarning &&
                              row.warnings.map((w, i) => (
                                <div
                                  key={i}
                                  className="text-[11px] leading-snug"
                                  style={{ color: 'var(--status-warn-text)' }}
                                >
                                  · {w}
                                </div>
                              ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewRowNumber(row.rowNumber)}
                            className="min-h-[30px] px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <Eye className="w-3 h-3" />
                            Önizle
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSkip(row.rowNumber)}
                            className="min-h-[30px] px-2 py-1 rounded text-[11px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'transparent',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {row.skipped ? 'Dahil Et' : 'Atla'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-6 text-center text-xs"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Seçili filtre veya arama terimiyle eşleşen satır yok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Canlı KaTeX Özet Önizleme Modalı */}
      <Modal
        open={Boolean(previewRow)}
        onClose={() => setPreviewRowNumber(null)}
        title={
          previewRow?.resolvedTarget
            ? `Özet Önizleme: ${previewRow.resolvedTarget.displayLabel}`
            : `Özet Önizleme (Satır ${previewRow?.rowNumber ?? ''})`
        }
        subtitle={
          previewRow?.resolvedTarget
            ? `${previewRow.resolvedTarget.targetId} · Öğrenci ekranında görünecek canlı KaTeX çıktısı`
            : 'Eşleşmemiş hedef — önce tablodan geçerli bir başlık seçin'
        }
        footer={
          <div className="flex items-center gap-2">
            {previewRow?.resolvedTarget && onOpenSingleEditor && (
              <button
                type="button"
                onClick={() => {
                  const tid = previewRow.resolvedTarget!.targetId;
                  setPreviewRowNumber(null);
                  onOpenSingleEditor(tid);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                Tekli Editörde Aç
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewRowNumber(null)}
              className="min-h-[36px] px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Kapat
            </button>
          </div>
        }
      >
        {previewRow && (
          <div className="space-y-4 text-xs max-h-[65vh] overflow-y-auto pr-1">
            {previewRow.summary.mentalModels.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Temel Zihinsel Modeller ({previewRow.summary.mentalModels.length})
                </div>
                <ul className="space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
                  {previewRow.summary.mentalModels.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 leading-relaxed">
                      <span
                        className="font-mono-num font-semibold shrink-0"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        {String(i + 1).padStart(2, '0')}.
                      </span>
                      <KaTeXRenderer text={item} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {previewRow.summary.keyFormulas.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Formüller ({previewRow.summary.keyFormulas.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {previewRow.summary.keyFormulas.map((f, i) => (
                    <div
                      key={i}
                      className="rounded-lg p-3 space-y-1.5"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                        {f.label}
                      </div>
                      {f.latex && (
                        <div className="overflow-x-auto" style={{ color: 'var(--text-primary)' }}>
                          <KaTeXRenderer text={f.latex} blockOnly />
                        </div>
                      )}
                      {f.note && (
                        <div style={{ color: 'var(--text-secondary)' }}>
                          <KaTeXRenderer text={f.note} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewRow.summary.comparisonTable.headers.length > 0 &&
              previewRow.summary.comparisonTable.rows.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Karşılaştırma Tablosu
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border-strong)' }}>
                          {previewRow.summary.comparisonTable.headers.map((h, i) => (
                            <th
                              key={i}
                              className="py-1.5 px-2 font-semibold"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRow.summary.comparisonTable.rows.map((r, rIdx) => (
                          <tr
                            key={rIdx}
                            style={{ borderBottom: '1px solid var(--border-subtle)' }}
                          >
                            {r.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="py-1.5 px-2"
                                style={{
                                  color:
                                    cIdx === 0
                                      ? 'var(--text-primary)'
                                      : 'var(--text-secondary)',
                                }}
                              >
                                <KaTeXRenderer text={cell} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            {previewRow.summary.osymTraps.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold" style={{ color: 'var(--status-warn-text)' }}>
                  ÖSYM Tuzakları ({previewRow.summary.osymTraps.length})
                </div>
                <div className="space-y-2">
                  {previewRow.summary.osymTraps.map((t, i) => (
                    <div
                      key={i}
                      className="rounded-lg p-3 space-y-1"
                      style={{
                        backgroundColor: 'var(--status-warn-bg)',
                        border: '1px solid var(--status-warn-border)',
                      }}
                    >
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t.title}
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        <KaTeXRenderer text={t.detail} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewRow.summary.quickChecks.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Hızlı Kontrol Soruları ({previewRow.summary.quickChecks.length})
                </div>
                <div className="space-y-2">
                  {previewRow.summary.quickChecks.map((qc, i) => (
                    <div
                      key={qc.id || i}
                      className="rounded-lg p-3 space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        <KaTeXRenderer text={qc.prompt} />
                      </div>
                      <div style={{ color: 'var(--status-success-text)' }}>
                        Yanıt: <KaTeXRenderer text={qc.answer || '—'} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Google Drive JSON Seçici */}
      <GoogleDriveJsonModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        onSelectFile={(selectedFileName, text) => {
          setJsonText(text);
          handleParseJson(text, `Google Drive · ${selectedFileName}`);
        }}
      />
    </div>
  );
};
