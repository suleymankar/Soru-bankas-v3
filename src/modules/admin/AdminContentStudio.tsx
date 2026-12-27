import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  HardDrive,
  Layers,
  LogIn,
  PlusCircle,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { fileAdapter } from '../../adapters';
import { GoogleDriveJsonModal } from '../../components/GoogleDriveJsonModal';
import { KaTeXRenderer } from '../../components/KaTeXRenderer';
import { Modal } from '../../components/Modal';
import { SvgChartRenderer } from '../../components/SvgChartRenderer';
import { useApp } from '../../context/AppContext';
import { formatCloudErrorMessage, isBootstrappedAdminEmail } from '../../firebase';
import { evaluateDuplicateGuard, generateNextQuestionId } from '../../core/duplicateGuard';
import {
  applyJsonDatabaseToContent,
  countJsonTaxonomyMismatches,
  parseJsonDatabaseText,
  type JsonDatabaseImportMode,
  type ParsedJsonDatabasePackage,
} from '../../core/jsonDatabase';
import {
  applyTaxonomyPackageToContent,
  buildOfficialMikroCurriculumPackage,
  buildTaxonomyJsonExport,
  buildTaxonomyWorkbookBlob,
  isOtherSubtopicId,
  isOtherTopicId,
  parseTaxonomyCsvText,
  parseTaxonomyJsonText,
  parseTaxonomyWorkbookArrayBuffer,
  type ParsedTaxonomyPackage,
  type TaxonomyImportMode,
} from '../../core/taxonomyImporter';
import { auditSvgMarkup, hasBalancedKatexDelimiters } from '../../core/xlsxImporter';
import type {
  CognitiveLevel,
  DifficultyLevel,
  OptionKey,
  Question,
  QuestionStatus,
  SubtopicDefinition,
  TopicSummary,
} from '../../types';
import { AdminBulkEditPanel } from './AdminBulkEditPanel';
import { AdminExcelImportPanel } from './AdminExcelImportPanel';
import { AdminSummaryImportPanel } from './AdminSummaryImportPanel';

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

export type AdminContentSubTab = 'pool' | 'single' | 'excel' | 'summaries' | 'taxonomy';

interface AdminContentStudioProps {
  deepLinkQuestionId: string | null;
  onClearDeepLink: () => void;
  activeSubTab?: AdminContentSubTab;
  onSubTabChange?: (next: AdminContentSubTab) => void;
  hideInternalTabs?: boolean;
}

export const AdminContentStudio: React.FC<AdminContentStudioProps> = ({
  deepLinkQuestionId,
  onClearDeepLink,
  activeSubTab,
  onSubTabChange,
  hideInternalTabs = false,
}) => {
  const {
    content,
    preferences,
    firebaseUser,
    cloudRole,
    cloudSyncState,
    lastCloudError,
    signInWithGoogle,
    syncNow,
    publishContentToCloud,
    updateContent,
    updatePreferences,
    appendAuditLog,
    notify,
  } = useApp();

  const [internalSubTab, setInternalSubTab] = useState<AdminContentSubTab>('pool');
  const subTab: AdminContentSubTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: AdminContentSubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };
  const [recentBatchId, setRecentBatchId] = useState<string>('all');

  // JSON Veritabanı Yükle & Güncelle (Cihaz + Google Drive)
  const jsonDbInputRef = useRef<HTMLInputElement | null>(null);
  const taxonomyFileInputRef = useRef<HTMLInputElement | null>(null);
  const summaryEditorRef = useRef<HTMLFormElement | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [pendingJsonDb, setPendingJsonDb] = useState<{
    sourceLabel: string;
    fileName: string;
    pkg: ParsedJsonDatabasePackage;
  } | null>(null);
  const [jsonImportMode, setJsonImportMode] = useState<JsonDatabaseImportMode>('merge');
  const [includePolicyFromJson, setIncludePolicyFromJson] = useState(true);
  const [preserveTaxonomyFromJson, setPreserveTaxonomyFromJson] = useState(true);

  // Bağımsız Müfredat (Ünite + Alt Başlık) Yükleme Önizleme State
  const [pendingTaxonomyPkg, setPendingTaxonomyPkg] = useState<{
    fileName: string;
    pkg: ParsedTaxonomyPackage;
  } | null>(null);
  const [taxonomyImportMode, setTaxonomyImportMode] = useState<TaxonomyImportMode>('merge');

  // Tekli Soru Formu State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectId, setSubjectId] = useState(content.subjects[0]?.id ?? 'mikro');
  const [topicId, setTopicId] = useState(content.topics[0]?.id ?? 'mikro-u1');
  const [subtopicId, setSubtopicId] = useState('');
  const [examTagsText, setExamTagsText] = useState('kpss-a');
  const [stem, setStem] = useState('');
  const [options, setOptions] = useState<Record<OptionKey, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
    E: '',
  });
  const [correctOption, setCorrectOption] = useState<OptionKey>('A');
  const [initialDifficulty, setInitialDifficulty] = useState<DifficultyLevel>('medium');
  const [cognitiveLevel, setCognitiveLevel] = useState<CognitiveLevel>('comprehension');
  const [status, setStatus] = useState<QuestionStatus>('active');
  const [hint, setHint] = useState('');
  const [solution, setSolution] = useState('');
  const [svgChart, setSvgChart] = useState('');
  const [previewTheme, setPreviewTheme] = useState<'amoled' | 'paper'>('amoled');

  // Yeni Ünite & Alt Konu Yönetimi State (Taxonomy sekmesi)
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicSubtitle, setNewTopicSubtitle] = useState('');
  const [managedTopicId, setManagedTopicId] = useState(content.topics[0]?.id ?? 'mikro-u1');
  const [newSubtopicTitle, setNewSubtopicTitle] = useState('');
  const [newSubtopicSubtitle, setNewSubtopicSubtitle] = useState('');
  const [newSubtopicMinutes, setNewSubtopicMinutes] = useState(12);

  // Ünite / Konu Özeti Editörü State
  const [summaryTargetId, setSummaryTargetId] = useState<string>(
    (content.subtopics ?? [])[0]?.id ?? content.topics[0]?.id ?? 'mikro-u1',
  );
  const [summaryMentalModelsText, setSummaryMentalModelsText] = useState('');
  const [summaryFormulas, setSummaryFormulas] = useState<TopicSummary['keyFormulas']>([]);
  const [summaryTraps, setSummaryTraps] = useState<TopicSummary['osymTraps']>([]);
  const [summaryChecks, setSummaryChecks] = useState<TopicSummary['quickChecks']>([]);

  const subtopicsForFormTopic = useMemo(
    () =>
      (content.subtopics ?? [])
        .filter((st) => st.topicId === topicId)
        .sort((a, b) => a.order - b.order),
    [content.subtopics, topicId],
  );

  const subtopicsForManagedTopic = useMemo(
    () =>
      (content.subtopics ?? [])
        .filter((st) => st.topicId === managedTopicId)
        .sort((a, b) => a.order - b.order),
    [content.subtopics, managedTopicId],
  );

  useEffect(() => {
    const existing = content.summaries[summaryTargetId];
    if (existing) {
      setSummaryMentalModelsText((existing.mentalModels ?? []).join('\n'));
      setSummaryFormulas(existing.keyFormulas ? existing.keyFormulas.map((f) => ({ ...f })) : []);
      setSummaryTraps(existing.osymTraps ? existing.osymTraps.map((t) => ({ ...t })) : []);
      setSummaryChecks(existing.quickChecks ? existing.quickChecks.map((c) => ({ ...c })) : []);
    } else {
      setSummaryMentalModelsText('');
      setSummaryFormulas([]);
      setSummaryTraps([]);
      setSummaryChecks([]);
    }
  }, [summaryTargetId, content.summaries]);

  const nextAutoId = useMemo(
    () => generateNextQuestionId(subjectId, content.questions),
    [subjectId, content.questions],
  );

  const loadQuestionIntoForm = (qId: string) => {
    const q = content.questions.find((item) => item.id === qId);
    if (!q) return;
    setEditingId(q.id);
    setSubjectId(q.subjectId);
    setTopicId(q.topicId);
    setSubtopicId(q.subtopicId ?? '');
    setExamTagsText(q.examTags.join(', '));
    setStem(q.stem);
    setOptions({ ...q.options });
    setCorrectOption(q.correctOption);
    setInitialDifficulty(q.initialDifficulty);
    setCognitiveLevel(q.cognitiveLevel);
    setStatus(q.status);
    setHint(q.hint);
    setSolution(q.solution);
    setSvgChart(q.svgChart ?? '');
    setSubTab('single');
  };

  useEffect(() => {
    if (deepLinkQuestionId) {
      loadQuestionIntoForm(deepLinkQuestionId);
      onClearDeepLink();
    }
  }, [deepLinkQuestionId]);

  const resetForm = () => {
    setEditingId(null);
    setSubtopicId('');
    setStem('');
    setOptions({ A: '', B: '', C: '', D: '', E: '' });
    setCorrectOption('A');
    setInitialDifficulty('medium');
    setCognitiveLevel('comprehension');
    setStatus('active');
    setHint('');
    setSolution('');
    setSvgChart('');
  };

  const handleSaveSingleQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stem.trim() || OPTION_KEYS.some((k) => options[k].trim() === '')) {
      notify('Soru kökü ve A–E şıklarının tamamı doldurulmalıdır.', 'error');
      return;
    }

    if (!hasBalancedKatexDelimiters(stem) || !hasBalancedKatexDelimiters(solution)) {
      notify('Soru kökü veya çözüm metninde kapanmayan KaTeX "$" işareti var.', 'error');
      return;
    }

    if (svgChart.trim()) {
      const svgAudit = auditSvgMarkup(svgChart);
      if (!svgAudit.valid) {
        notify(svgAudit.errors[0], 'error');
        return;
      }
    }

    const dup = evaluateDuplicateGuard(
      { stem, options, ignoreQuestionId: editingId ?? undefined },
      content.questions,
    );

    if (dup.type === 'retired_match') {
      notify(
        `Emekli soru sızma engeli: Bu soru geçmişte iptal edilen ${dup.matchedQuestionId} ile birebir aynı.`,
        'error',
      );
      return;
    }
    if (dup.type === 'exact_content') {
      notify(
        `Mükerrer soru engeli: Havuzdaki ${dup.matchedQuestionId} ile şık sırasından bağımsız birebir aynı.`,
        'error',
      );
      return;
    }

    const now = new Date().toISOString();
    const examTags = Array.from(
      new Set(
        examTagsText
          .split(/[,;]/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    if (editingId) {
      const existing = content.questions.find((q) => q.id === editingId);
      if (existing?.status === 'retired' && status === 'retired') {
        notify('Emekli (retired) soru doğrudan güncellenemez; önce statüsünü değiştirin.', 'warning');
      }
      updateContent((prev) => ({
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === editingId
            ? {
                ...q,
                subjectId,
                topicId,
                subtopicId: subtopicId || undefined,
                examTags: examTags.length > 0 ? examTags : ['kpss-a'],
                stem: stem.trim(),
                options: { ...options },
                correctOption,
                initialDifficulty,
                cognitiveLevel,
                status,
                hint: hint.trim(),
                solution: solution.trim(),
                svgChart: svgChart.trim() || undefined,
                updatedAt: now,
              }
            : q,
        ),
      }));
      appendAuditLog('SORU_GUNCELLE', editingId, 'Tekli form ile soru güncellendi.');
      notify(`${editingId} güncellendi.`, 'success');
    } else {
      const assignedId = nextAutoId;
      const newQuestion: Question = {
        id: assignedId,
        subjectId,
        topicId,
        subtopicId: subtopicId || undefined,
        examTags: examTags.length > 0 ? examTags : ['kpss-a'],
        questionType: 'multiple_choice',
        status,
        stem: stem.trim(),
        options: { ...options },
        correctOption,
        initialDifficulty,
        cognitiveLevel,
        hint: hint.trim() || 'Temel iktisat kavramlarını karşılaştırarak ilerleyin.',
        solution: solution.trim() || 'Doğru şık akademik müfredata göre belirlenmiştir.',
        distractorAnalysis: {},
        svgChart: svgChart.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      updateContent((prev) => ({
        ...prev,
        questions: [...prev.questions, newQuestion],
      }));
      appendAuditLog('SORU_EKLE', assignedId, 'Tekli form ile otomatik ID atanarak eklendi.');
      notify(
        dup.type === 'high_similarity'
          ? `${assignedId} eklendi (Not: ${dup.matchedQuestionId} ile %${Math.round(dup.similarity * 100)} benzerlik).`
          : `Yeni soru ${assignedId} otomatik ID ile eklendi.`,
        'success',
      );
      resetForm();
    }
  };

  const handleAddTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicTitle.trim()) return;
    const nextOrder = content.topics.length + 1;
    const newId = `${subjectId}-u${nextOrder}`;
    updateContent((prev) => ({
      ...prev,
      topics: [
        ...prev.topics,
        {
          id: newId,
          subjectId,
          order: nextOrder,
          title: newTopicTitle.trim(),
          subtitle: newTopicSubtitle.trim() || 'Yeni eklenen ünite',
          estimatedMinutes: 30,
        },
      ],
    }));
    appendAuditLog('UNITE_EKLE', newId, `Yeni ünite eklendi: ${newTopicTitle.trim()}`);
    setNewTopicTitle('');
    setNewTopicSubtitle('');
    notify(`Yeni ünite (${newId}) eklendi.`, 'success');
  };

  const handleAddSubtopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtopicTitle.trim()) return;
    const parentTopic = content.topics.find((t) => t.id === managedTopicId);
    if (!parentTopic) {
      notify('Önce geçerli bir ünite seçin.', 'error');
      return;
    }

    const existingSubs = (content.subtopics ?? []).filter((st) => st.topicId === parentTopic.id);
    const existingIds = new Set((content.subtopics ?? []).map((st) => st.id));
    let seq = existingSubs.length + 1;
    let newId = `${parentTopic.id}-k${seq}`;
    while (existingIds.has(newId)) {
      seq++;
      newId = `${parentTopic.id}-k${seq}`;
    }

    const newSub: SubtopicDefinition = {
      id: newId,
      subjectId: parentTopic.subjectId,
      topicId: parentTopic.id,
      order: existingSubs.length + 1,
      title: newSubtopicTitle.trim(),
      subtitle: newSubtopicSubtitle.trim() || 'Ünite alt konusu',
      estimatedMinutes: Math.max(3, Math.min(90, Number(newSubtopicMinutes) || 12)),
    };

    updateContent((prev) => ({
      ...prev,
      subtopics: [...(prev.subtopics ?? []), newSub],
    }));
    appendAuditLog(
      'ALT_KONU_EKLE',
      newId,
      `"${parentTopic.title}" ünitesine yeni alt konu eklendi: ${newSub.title}`,
    );
    setNewSubtopicTitle('');
    setNewSubtopicSubtitle('');
    setSummaryTargetId(newId);
    notify(`Yeni alt konu (${newId}) eklendi.`, 'success');
  };

  const handleDeleteSubtopic = (targetSubId: string) => {
    const sub = (content.subtopics ?? []).find((st) => st.id === targetSubId);
    if (!sub) return;
    const affectedCount = content.questions.filter((q) => q.subtopicId === targetSubId).length;
    updateContent((prev) => ({
      ...prev,
      subtopics: (prev.subtopics ?? []).filter((st) => st.id !== targetSubId),
      questions: prev.questions.map((q) =>
        q.subtopicId === targetSubId ? { ...q, subtopicId: undefined } : q,
      ),
    }));
    appendAuditLog(
      'ALT_KONU_SIL',
      targetSubId,
      `"${sub.title}" alt konusu silindi (${affectedCount} soru ünite geneline alındı, soru silinmedi).`,
    );
    notify(
      `"${sub.title}" alt konusu silindi. ${affectedCount} soru ünite altında güvenle korundu.`,
      'info',
    );
  };

  const handleSaveSummary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!summaryTargetId) return;
    const mentalModels = summaryMentalModelsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const existingSummary = content.summaries[summaryTargetId];
    const cleanedFormulas = summaryFormulas.filter(
      (f) => f.label.trim() || f.latex.trim() || f.note.trim(),
    );
    const cleanedTraps = summaryTraps.filter((t) => t.title.trim() || t.detail.trim());
    const cleanedChecks = summaryChecks
      .filter((c) => c.prompt.trim() || c.answer.trim())
      .map((c, idx) => ({
        id: c.id || `${summaryTargetId}-qc-${idx + 1}`,
        prompt: c.prompt.trim(),
        answer: c.answer.trim(),
      }));

    const nextSummary: TopicSummary = {
      topicId: summaryTargetId,
      mentalModels,
      keyFormulas: cleanedFormulas,
      comparisonTable: existingSummary?.comparisonTable ?? { headers: [], rows: [] },
      osymTraps: cleanedTraps,
      quickChecks: cleanedChecks,
      updatedAt: new Date().toISOString(),
    };

    const nextContent = {
      ...content,
      summaries: {
        ...content.summaries,
        [summaryTargetId]: nextSummary,
      },
      updatedAt: new Date().toISOString(),
    };
    updateContent(() => nextContent);
    appendAuditLog(
      'OZET_GUNCELLE',
      summaryTargetId,
      `Konu/ünite özeti güncellendi (${mentalModels.length} kavram, ${cleanedFormulas.length} formül, ${cleanedTraps.length} tuzak).`,
    );
    notify(`"${summaryTargetId}" özeti kaydedildi.`, 'success');
    void publishContentToCloud(nextContent);
  };

  const handleExportTaxonomyExcel = () => {
    const blob = buildTaxonomyWorkbookBlob(content);
    fileAdapter.downloadBlob(
      `AkademikPusula-Mufredat-${new Date().toISOString().slice(0, 10)}.xlsx`,
      blob,
    );
    notify(
      'Müfredat (Uniteler + Alt_Konular) 2 sekmeli Excel olarak indirildi.',
      'success',
    );
  };

  const handleExportTaxonomyJson = () => {
    fileAdapter.downloadJson(
      `AkademikPusula-Mufredat-${new Date().toISOString().slice(0, 10)}.json`,
      buildTaxonomyJsonExport(content),
    );
    notify('Müfredat (yalnızca ünite ve alt başlıklar) JSON olarak indirildi.', 'success');
  };

  const handleTaxonomyFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      let pkg: ParsedTaxonomyPackage;
      if (lower.endsWith('.json')) {
        const text = await fileAdapter.readTextFile(file);
        pkg = parseTaxonomyJsonText(text, content);
      } else if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
        const text = await fileAdapter.readTextFile(file);
        pkg = parseTaxonomyCsvText(text, content);
      } else {
        const buf = await fileAdapter.readArrayBuffer(file);
        pkg = parseTaxonomyWorkbookArrayBuffer(buf, content);
      }
      setTaxonomyImportMode('merge');
      setPendingTaxonomyPkg({ fileName: file.name, pkg });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Müfredat dosyası okunamadı.',
        'error',
      );
    } finally {
      if (taxonomyFileInputRef.current) taxonomyFileInputRef.current.value = '';
    }
  };

  const handleApplyOfficialMikroCurriculum = () => {
    const pkg = buildOfficialMikroCurriculumPackage(content);
    const { nextContent, movedToOtherCount, remappedSeedCount } = applyTaxonomyPackageToContent(
      content,
      pkg,
      'replace',
      { remapSeedQuestions: true, mergeSeedSummaries: true },
    );
    updateContent(() => nextContent);
    appendAuditLog(
      'RESMI_MUFREDAT_UYGULA',
      'Mikro_Iktisat_Baslangic_Mufredati',
      `4 faz, ${pkg.topics.length} ünite, ${pkg.subtopics.length} alt başlık uygulandı (Eşlenen başlangıç sorusu: ${remappedSeedCount}, Diğer'e taşınan: ${movedToOtherCount}).`,
    );
    notify(
      movedToOtherCount > 0
        ? `Resmi Mikro İktisat müfredatı uygulandı (14 ünite · 95 konu). ${remappedSeedCount} başlangıç sorusu eşlendi; eski yapıda kalan ${movedToOtherCount} soru silinmeden "Diğer" başlığına taşındı.`
        : `Resmi Mikro İktisat müfredatı (4 faz · 14 ünite · 95 alt konu) ve tüm kazanımlar uygulandı.`,
      movedToOtherCount > 0 ? 'warning' : 'success',
    );
    void publishContentToCloud(nextContent);
  };

  const handleConfirmTaxonomyImport = () => {
    if (!pendingTaxonomyPkg) return;
    const { pkg, fileName } = pendingTaxonomyPkg;
    if (pkg.errors.length > 0) {
      notify('Müfredat dosyasında hatalı satırlar var; önce bunları düzeltin.', 'error');
      return;
    }
    const { nextContent, movedToOtherCount } = applyTaxonomyPackageToContent(
      content,
      pkg,
      taxonomyImportMode,
    );
    updateContent(() => nextContent);
    appendAuditLog(
      'MUFREDAT_YUKLE',
      fileName,
      `Mod=${taxonomyImportMode}, ${pkg.topics.length} ünite, ${pkg.subtopics.length} alt başlık uygulandı (Diğer'e taşınan soru: ${movedToOtherCount}).`,
    );
    notify(
      movedToOtherCount > 0
        ? `Müfredat güncellendi (${pkg.topics.length} ünite, ${pkg.subtopics.length} alt başlık). Eski müfredatta kalan ${movedToOtherCount} soru silinmeden "Diğer" başlığına taşındı.`
        : `Müfredat güncellendi: ${pkg.topics.length} ünite, ${pkg.subtopics.length} alt başlık. Sorular ve ilerlemeler korundu.`,
      movedToOtherCount > 0 ? 'warning' : 'success',
    );
    void publishContentToCloud(nextContent);
    setPendingTaxonomyPkg(null);
  };

  const handleExportFullPackage = () => {
    fileAdapter.downloadJson(
      `AkademikPusula-Tam-Paket-${new Date().toISOString().slice(0, 10)}.json`,
      {
        exportedAt: new Date().toISOString(),
        content,
        poolPolicy: preferences.poolPolicy,
        featureFlags: preferences.featureFlags,
      },
    );
    notify('Tam içerik ve politika paketi JSON olarak dışa aktarıldı.', 'success');
  };

  const prepareJsonDatabasePackage = (
    fileName: string,
    rawText: string,
    sourceLabel: 'Cihaz' | 'Google Drive',
  ) => {
    try {
      const pkg = parseJsonDatabaseText(rawText, content);
      setJsonImportMode('merge');
      setIncludePolicyFromJson(Boolean(pkg.poolPolicy || pkg.featureFlags));
      setPreserveTaxonomyFromJson(true);
      setPendingJsonDb({ sourceLabel, fileName, pkg });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'JSON veritabanı dosyası okunamadı.',
        'error',
      );
    }
  };

  const handleLocalJsonDbSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await fileAdapter.readTextFile(file);
      prepareJsonDatabasePackage(file.name, text, 'Cihaz');
    } catch {
      notify('Seçilen JSON dosyası okunamadı.', 'error');
    } finally {
      if (jsonDbInputRef.current) jsonDbInputRef.current.value = '';
    }
  };

  const handleConfirmJsonDatabaseImport = () => {
    if (!pendingJsonDb) return;
    const { pkg, fileName, sourceLabel } = pendingJsonDb;
    const mismatchCount = preserveTaxonomyFromJson
      ? countJsonTaxonomyMismatches(pkg.questions, content)
      : 0;
    const nextContent = applyJsonDatabaseToContent(content, pkg, jsonImportMode, {
      preserveTaxonomy: preserveTaxonomyFromJson,
    });
    updateContent(() => nextContent);

    if (includePolicyFromJson && (pkg.poolPolicy || pkg.featureFlags)) {
      updatePreferences((prev) => ({
        ...prev,
        poolPolicy: pkg.poolPolicy ? { ...prev.poolPolicy, ...pkg.poolPolicy } : prev.poolPolicy,
        featureFlags: pkg.featureFlags
          ? { ...prev.featureFlags, ...pkg.featureFlags }
          : prev.featureFlags,
      }));
    }

    appendAuditLog(
      'JSON_VERITABANI_GUNCELLE',
      fileName,
      `Kaynak=${sourceLabel}, Mod=${jsonImportMode}, MüfredatBaskın=${preserveTaxonomyFromJson}, Toplam=${pkg.questions.length} soru (Yeni eklenen: ${pkg.newQuestionsCount}, Güncellenen: ${pkg.updatedQuestionsCount}, Atlanan / Mükerrer: ${pkg.skippedQuestionsCount}, Diğer=${mismatchCount}).`,
    );
    notify(
      mismatchCount > 0
        ? `JSON uygulandı — Yeni eklenen: ${pkg.newQuestionsCount}, Güncellenen: ${pkg.updatedQuestionsCount}, Atlanan / Mükerrer: ${pkg.skippedQuestionsCount}. Müfredata uymayan ${mismatchCount} soru "Diğer" başlığına aktarıldı.`
        : `JSON veritabanı (${fileName}) uygulandı — Yeni eklenen: ${pkg.newQuestionsCount}, Güncellenen: ${pkg.updatedQuestionsCount}, Atlanan / Mükerrer: ${pkg.skippedQuestionsCount}. Müfredat ve ProgressStore korundu.`,
      mismatchCount > 0 ? 'warning' : 'success',
    );
    void publishContentToCloud(nextContent, {
      pruneRemoved: jsonImportMode === 'replace',
    });
    setPendingJsonDb(null);
    if (nextContent.lastBatchId) {
      setRecentBatchId(nextContent.lastBatchId);
    }
  };

  const isBootstrappedAccount = Boolean(
    firebaseUser && isBootstrappedAdminEmail(firebaseUser.email),
  );
  const isCloudAdmin = Boolean(firebaseUser && cloudRole === 'admin');
  const readableCloudError = formatCloudErrorMessage(lastCloudError);

  return (
    <div className="space-y-4">
      {/* Bulut Yayın Durumu Çubuğu */}
      <div
        className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        style={{
          backgroundColor: isCloudAdmin ? 'var(--status-success-bg)' : 'var(--status-warn-bg)',
          border: `1px solid ${
            isCloudAdmin ? 'var(--status-success-border)' : 'var(--status-warn-border)'
          }`,
        }}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          {isCloudAdmin ? (
            <Cloud
              className="w-4 h-4 shrink-0 mt-0.5"
              style={{ color: 'var(--status-success-text)' }}
            />
          ) : (
            <CloudOff
              className="w-4 h-4 shrink-0 mt-0.5"
              style={{ color: 'var(--status-warn-text)' }}
            />
          )}
          <div className="space-y-0.5 min-w-0">
            <div
              className="font-semibold"
              style={{
                color: isCloudAdmin ? 'var(--status-success-text)' : 'var(--status-warn-text)',
              }}
            >
              {isCloudAdmin
                ? `Bulut Yöneticisi Aktif (${firebaseUser?.email})`
                : !firebaseUser
                  ? 'Yerel Moddasınız — Sorular Henüz Buluta Gönderilmiyor'
                  : cloudSyncState === 'syncing'
                    ? `Bulut Yetkisi Kontrol Ediliyor (${firebaseUser.email})...`
                    : isBootstrappedAccount
                      ? `Yönetici Hesabı Algılandı — Oturum Yenilenmeli (${firebaseUser.email})`
                      : `Bulut Yönetici Yetkisi Yok (${firebaseUser.email})`}
            </div>
            <div style={{ color: 'var(--text-secondary)' }}>
              {isCloudAdmin
                ? 'Yüklediğiniz sorular Firebase veritabanına otomatik yazılır; tablet, telefon ve diğer tüm kullanıcılar anında görür.'
                : !firebaseUser
                  ? 'Yüklediğiniz soruların tablette ve tüm cihazlarda görünmesi için yönetici Google hesabınızla giriş yapın.'
                  : cloudSyncState === 'syncing'
                    ? 'Firebase bağlantısı kuruluyor, lütfen birkaç saniye bekleyin.'
                    : isBootstrappedAccount
                      ? !firebaseUser.emailVerified
                        ? 'Google hesabınızın e-posta doğrulama bilgisi güncel görünmüyor. "Yetkiyi Yenile" veya "Tekrar Giriş Yap" butonuna dokunun.'
                        : 'Yönetici oturum belirteci yenileniyor. Devam etmek için "Yetkiyi Yenile" butonuna dokunun.'
                      : 'Bu Google hesabı yalnızca öğrenci yetkisine sahip. Buluta yayınlamak için yönetici hesabıyla giriş yapın.'}
            </div>
            {cloudSyncState === 'error' && readableCloudError && (
              <div className="pt-1 font-medium" style={{ color: 'var(--status-error-text)' }}>
                {readableCloudError}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isCloudAdmin ? (
            <>
              <button
                type="button"
                disabled={cloudSyncState === 'syncing'}
                onClick={() => void publishContentToCloud()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {cloudSyncState === 'syncing'
                  ? 'Buluta Gönderiliyor...'
                  : `Tüm Havuzu Buluta Yayınla (${content.questions.length})`}
              </button>
              {cloudSyncState === 'error' && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Tekrar Dene
                </button>
              )}
            </>
          ) : isBootstrappedAccount ? (
            <>
              <button
                type="button"
                disabled={cloudSyncState === 'syncing'}
                onClick={() => void syncNow()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Yetkiyi Yenile
              </button>
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <LogIn className="w-3.5 h-3.5" />
                Tekrar Giriş Yap
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <LogIn className="w-3.5 h-3.5" />
              Yönetici Google Hesabıyla Giriş Yap
            </button>
          )}
        </div>
      </div>

      {/* Alt Sekmeler (Yalnızca bağımsız kullanıldığında gösterilir) */}
      {!hideInternalTabs && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['pool', 'Soru Havuzu & Toplu Düzenle', Layers],
                ['excel', 'Excel / Google E-Tablolar / JSON Ekle', FileSpreadsheet],
                ['summaries', 'Konu Özetleri (Toplu & Editör)', BookOpen],
                ['single', editingId ? `Düzenle: ${editingId}` : `Yeni Soru (${nextAutoId})`, PlusCircle],
                ['taxonomy', 'Müfredat (Ünite / Alt Konu) & JSON', Download],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: subTab === id ? 'var(--accent-primary)' : 'var(--bg-card)',
                  border: `1px solid ${subTab === id ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  color: subTab === id ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {subTab === 'pool' && (
        <AdminBulkEditPanel
          initialBatchFilter={recentBatchId}
          onEditSingleQuestion={loadQuestionIntoForm}
        />
      )}

      {subTab === 'excel' && (
        <AdminExcelImportPanel
          onImportComplete={(batchId) => {
            setRecentBatchId(batchId);
            setSubTab('pool');
          }}
        />
      )}

      {subTab === 'summaries' && (
        <div className="space-y-5">
          <AdminSummaryImportPanel
            onOpenSingleEditor={(targetId) => {
              setSummaryTargetId(targetId);
              setTimeout(() => {
                summaryEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 50);
            }}
          />

          {/* Tekli Konu / Ünite Özeti Editörü */}
          <form
            ref={summaryEditorRef}
            onSubmit={handleSaveSummary}
            className="rounded-xl p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3
                  className="text-base font-semibold flex items-center gap-2"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <BookOpen className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  Tekli Konu / Ünite Özeti Editörü
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Tek bir alt konu veya ünite üzerinde hızlı ince ayar yapın.
                </p>
              </div>
              <select
                value={summaryTargetId}
                onChange={(e) => setSummaryTargetId(e.target.value)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium min-w-[260px]"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <optgroup label="Alt Konular (Konu Özetleri)">
                  {(content.subtopics ?? []).map((st) => (
                    <option key={st.id} value={st.id}>
                      [{st.code ?? st.id}] {st.title} {content.summaries[st.id] ? '✓' : '(Boş)'}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Üniteler (Genel Ünite Özetleri)">
                  {content.topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.id}] {t.order}. {t.title} {content.summaries[t.id] ? '✓' : '(Boş)'}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label
                className="block text-xs font-medium mb-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                1. Temel Zihinsel Modeller &amp; Kavramlar (Her satıra 1 madde, KaTeX $...$
                desteklenir)
              </label>
              <textarea
                rows={4}
                value={summaryMentalModelsText}
                onChange={(e) => setSummaryMentalModelsText(e.target.value)}
                placeholder={
                  'Her satır bir madde olarak gösterilir...\nÖrn. Talep kanunu fiyat ile miktar arasındaki ters yönlü ilişkidir.'
                }
                className="w-full p-2.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Formüller */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    2. Temel Formüller ({summaryFormulas.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSummaryFormulas((prev) => [...prev, { label: '', latex: '', note: '' }])
                    }
                    className="text-[11px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    + Formül Ekle
                  </button>
                </div>
                {summaryFormulas.map((f, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg space-y-1.5"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={f.label}
                        onChange={(e) =>
                          setSummaryFormulas((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Formül başlığı"
                        className="flex-1 px-2 py-1 rounded text-xs"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSummaryFormulas((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 cursor-pointer"
                        style={{ color: 'var(--status-error-text)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={f.latex}
                      onChange={(e) =>
                        setSummaryFormulas((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, latex: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="e_d = \\frac{\\%\\Delta Q}{\\%\\Delta P}"
                      className="w-full px-2 py-1 rounded text-xs font-mono-num"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <input
                      type="text"
                      value={f.note}
                      onChange={(e) =>
                        setSummaryFormulas((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, note: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Kısa açıklama notu"
                      className="w-full px-2 py-1 rounded text-xs"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* ÖSYM Tuzakları */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    3. ÖSYM Tuzakları ({summaryTraps.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSummaryTraps((prev) => [...prev, { title: '', detail: '' }])
                    }
                    className="text-[11px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    + Tuzak Ekle
                  </button>
                </div>
                {summaryTraps.map((t, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg space-y-1.5"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={t.title}
                        onChange={(e) =>
                          setSummaryTraps((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Tuzak başlığı"
                        className="flex-1 px-2 py-1 rounded text-xs"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSummaryTraps((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 cursor-pointer"
                        style={{ color: 'var(--status-error-text)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={t.detail}
                      onChange={(e) =>
                        setSummaryTraps((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, detail: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Tuzak detayı"
                      className="w-full px-2 py-1 rounded text-xs"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* Hızlı Kontrol Soruları */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    4. Hızlı Kontrol ({summaryChecks.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSummaryChecks((prev) => [
                        ...prev,
                        { id: `qc-${Date.now()}-${prev.length + 1}`, prompt: '', answer: '' },
                      ])
                    }
                    className="text-[11px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    + Soru Ekle
                  </button>
                </div>
                {summaryChecks.map((c, idx) => (
                  <div
                    key={c.id || idx}
                    className="p-2.5 rounded-lg space-y-1.5"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={c.prompt}
                        onChange={(e) =>
                          setSummaryChecks((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, prompt: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Kısa kontrol sorusu"
                        className="flex-1 px-2 py-1 rounded text-xs"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSummaryChecks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 cursor-pointer"
                        style={{ color: 'var(--status-error-text)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={c.answer}
                      onChange={(e) =>
                        setSummaryChecks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, answer: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Doğru cevap"
                      className="w-full px-2 py-1 rounded text-xs"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                Özeti Kaydet ({summaryTargetId})
              </button>
            </div>
          </form>
        </div>
      )}

      {subTab === 'single' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Sol: Tekli Soru Formu */}
          <form
            onSubmit={handleSaveSingleQuestion}
            className="lg:col-span-7 rounded-xl p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {editingId ? `Soru Düzenle (${editingId})` : 'Yeni Soru Formu'}
                </h3>
                <div className="text-xs font-mono-num" style={{ color: 'var(--accent-primary)' }}>
                  Otomatik Atanacak ID: {editingId ?? nextAutoId}
                </div>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs underline cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Yeni Soru Moduna Geç
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>Ünite</label>
                <select
                  value={topicId}
                  onChange={(e) => {
                    const nextTopicId = e.target.value;
                    setTopicId(nextTopicId);
                    const matchedTopic = content.topics.find((t) => t.id === nextTopicId);
                    if (matchedTopic) setSubjectId(matchedTopic.subjectId);
                    setSubtopicId('');
                  }}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {content.topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.order}. {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Alt Konu (Konu)
                </label>
                <select
                  value={subtopicId}
                  onChange={(e) => setSubtopicId(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">Ünite Geneli (Alt Konusuz)</option>
                  {subtopicsForFormTopic.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.code ? `${st.code} · ` : `${st.order}. `}
                      {st.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>Zorluk</label>
                <select
                  value={initialDifficulty}
                  onChange={(e) => setInitialDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="easy">Kolay</option>
                  <option value="medium">Orta</option>
                  <option value="hard">Zor</option>
                </select>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>Bilişsel Düzey</label>
                <select
                  value={cognitiveLevel}
                  onChange={(e) => setCognitiveLevel(e.target.value as CognitiveLevel)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="knowledge">Bilgi</option>
                  <option value="comprehension">Kavrama</option>
                  <option value="application">Uygulama</option>
                  <option value="analysis">Analiz</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Sınav Etiketleri (virgülle ayırın)
                </label>
                <input
                  type="text"
                  value={examTagsText}
                  onChange={(e) => setExamTagsText(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Statü
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as QuestionStatus)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="active">Aktif (active)</option>
                  <option value="flagged">Askıda (flagged)</option>
                  <option value="retired">Emekli (retired)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                Soru Kökü (KaTeX için $...$ kullanabilirsiniz)
              </label>
              <textarea
                rows={3}
                value={stem}
                onChange={(e) => setStem(e.target.value)}
                placeholder="Örn. $P = 100 - 2Q$ talep fonksiyonunda..."
                className="w-full p-2.5 rounded-lg text-sm"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span>Şıklar (A–E)</span>
                <span>Doğru şıkkı işaretleyin</span>
              </div>
              {OPTION_KEYS.map((k) => (
                <div key={k} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="singleCorrect"
                    checked={correctOption === k}
                    onChange={() => setCorrectOption(k)}
                    aria-label={`Doğru şık ${k}`}
                  />
                  <span className="font-mono-num text-xs font-bold w-4">{k})</span>
                  <input
                    type="text"
                    value={options[k]}
                    onChange={(e) => setOptions((prev) => ({ ...prev, [k]: e.target.value }))}
                    className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>İpucu</label>
                <textarea
                  rows={2}
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  className="w-full p-2 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>Çözüm Kanıtı</label>
                <textarea
                  rows={2}
                  value={solution}
                  onChange={(e) => setSolution(e.target.value)}
                  className="w-full p-2 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                Vektörel SVG Grafik (Opsiyonel — XSS denetimli)
              </label>
              <textarea
                rows={2}
                value={svgChart}
                onChange={(e) => setSvgChart(e.target.value)}
                placeholder="<svg viewBox='0 0 320 180'>...</svg>"
                className="w-full p-2 rounded-lg text-xs font-mono-num"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Save className="w-4 h-4" />
              {editingId ? 'Değişiklikleri Kaydet' : `Kaydet (${nextAutoId})`}
            </button>
          </form>

          {/* Sağ: Canlı Koyu / Açık Tema + KaTeX + SVG Önizleme */}
          <div
            className="lg:col-span-5 rounded-xl p-5 space-y-4 self-start"
            style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                <Eye className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                Canlı Öğrenci Önizlemesi
              </span>
              <div className="inline-flex rounded-md p-0.5" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                {(['amoled', 'paper'] as const).map((th) => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => setPreviewTheme(th)}
                    className="px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: previewTheme === th ? 'var(--accent-primary)' : 'transparent',
                      color: previewTheme === th ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                    }}
                  >
                    {th === 'amoled' ? 'Koyu' : 'Açık'}
                  </button>
                ))}
              </div>
            </div>

            {/* İzole data-theme kapsamlı önizleme */}
            <div
              data-theme={previewTheme}
              className="rounded-lg p-4 space-y-3"
              style={{
                backgroundColor: 'var(--bg-primary)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                {editingId ?? nextAutoId} · Doğru: {correctOption}
              </div>
              {svgChart.trim() && <SvgChartRenderer svg={svgChart} />}
              <div className="text-sm leading-relaxed font-medium">
                <KaTeXRenderer text={stem || 'Soru metni burada KaTeX desteğiyle canlı önizlenir...'} />
              </div>
              <div className="space-y-1.5">
                {OPTION_KEYS.map((k) => (
                  <div
                    key={k}
                    className="px-3 py-2 rounded text-xs"
                    style={{
                      backgroundColor:
                        correctOption === k ? 'var(--status-success-bg)' : 'var(--bg-card)',
                      border: `1px solid ${
                        correctOption === k ? 'var(--status-success-border)' : 'var(--border-subtle)'
                      }`,
                      color:
                        correctOption === k ? 'var(--status-success-text)' : 'var(--text-primary)',
                    }}
                  >
                    <strong className="font-mono-num mr-1.5">{k})</strong>
                    <KaTeXRenderer text={options[k] || '...'} />
                  </div>
                ))}
              </div>
              {solution.trim() && (
                <div
                  className="p-2.5 rounded text-xs"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                >
                  <strong style={{ color: 'var(--accent-primary)' }}>Çözüm: </strong>
                  <KaTeXRenderer text={solution} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'taxonomy' && (
        <div className="space-y-5">
          {/* Bağımsız Müfredat (Ünite & Alt Başlık) Ayrı Yükle / İndir Kartı */}
          <div
            className="rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--accent-primary)',
            }}
          >
            <div className="space-y-1 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Bağımsız Müfredat Yönetimi (Ünite &amp; Alt Başlıklar)
                </h3>
                <span
                  className="text-[11px] font-mono-num px-2 py-0.5 rounded"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  {content.topics.filter((t) => !isOtherTopicId(t.id)).length} Ünite ·{' '}
                  {(content.subtopics ?? []).filter(
                    (st) => !isOtherTopicId(st.topicId) && !isOtherSubtopicId(st.id),
                  ).length}{' '}
                  Alt Başlık
                </span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Ünite, alt başlık ve kazanımları sorulardan tamamen ayrı olarak Excel (.xlsx), CSV
                (.csv) veya JSON dosyasıyla yönetin. Soru yüklemeleri bu müfredatı değiştiremez;
                eşleşmeyen sorular otomatik <strong>&ldquo;Diğer&rdquo;</strong> başlığına
                kaydedilir.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleApplyOfficialMikroCurriculum}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  border: '1px solid var(--accent-primary)',
                  color: 'var(--accent-primary)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Mikro İktisat Müfredatını Uygula (14 Ünite · 95 Konu)
              </button>

              <button
                type="button"
                onClick={handleExportTaxonomyExcel}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Müfredatı Excel İndir (.xlsx)
              </button>

              <button
                type="button"
                onClick={handleExportTaxonomyJson}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <FileJson className="w-3.5 h-3.5" />
                Müfredatı JSON İndir
              </button>

              <button
                type="button"
                onClick={() => taxonomyFileInputRef.current?.click()}
                className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                Müfredat Yükle (.xlsx / .csv / .json)
              </button>
              <input
                ref={taxonomyFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.json,application/json,text/csv"
                onChange={(e) => void handleTaxonomyFileSelected(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* Üst Satır: Alt Konu (Konu) Yönetimi + Ünite Ekleme & JSON Yedek */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Alt Konu Yönetimi */}
            <div
              className="lg:col-span-7 rounded-xl p-5 space-y-4"
              style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Alt Konu (Konu) Yönetimi
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Üniteleri alt konulara bölün; her konunun ayrı özeti, ilerleme çubuğu ve
                    istatistiği otomatik oluşur.
                  </p>
                </div>
                <select
                  value={managedTopicId}
                  onChange={(e) => setManagedTopicId(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {content.topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.order}. {t.title} ({t.id})
                    </option>
                  ))}
                </select>
              </div>

              {/* Seçili Ünitenin Mevcut Alt Konuları */}
              <div className="space-y-2">
                {subtopicsForManagedTopic.length === 0 ? (
                  <div
                    className="p-3 rounded-lg text-xs"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Bu ünite için henüz alt konu tanımlanmamış. Aşağıdan ilk alt konuyu
                    ekleyebilirsiniz.
                  </div>
                ) : (
                  subtopicsForManagedTopic.map((st) => {
                    const qCount = content.questions.filter((q) => q.subtopicId === st.id).length;
                    const hasSum = Boolean(content.summaries[st.id]);
                    return (
                      <div
                        key={st.id}
                        className="p-3 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {st.code && (
                              <span
                                className="font-mono-num font-bold text-xs"
                                style={{ color: 'var(--accent-primary)' }}
                              >
                                {st.code}
                              </span>
                            )}
                            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {st.title}
                            </span>
                            <span
                              className="font-mono-num text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              ({st.id})
                            </span>
                          </div>
                          {(st.learningObjectives || st.subtitle) && (
                            <div
                              className="text-[11px] mt-0.5 leading-relaxed"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {st.learningObjectives || st.subtitle}
                            </div>
                          )}
                          <div
                            className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] mt-1 font-mono-num"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {st.difficultyLabel && (
                              <>
                                <span>{st.difficultyLabel}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span>{st.estimatedMinutes} dk</span>
                            {st.sourceRef && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{st.sourceRef}</span>
                              </>
                            )}
                            {st.prerequisites && st.prerequisites.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Ön Koşul: {st.prerequisites.join(', ')}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{qCount} soru</span>
                            <span aria-hidden="true">·</span>
                            <span
                              style={{
                                color: hasSum
                                  ? 'var(--status-success-text)'
                                  : 'var(--status-warn-text)',
                              }}
                            >
                              {hasSum ? 'Özeti var' : 'Özeti yok'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSummaryTargetId(st.id);
                              setSubTab('summaries');
                              setTimeout(() => {
                                summaryEditorRef.current?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'start',
                                });
                              }, 60);
                            }}
                            className="px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-card)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <BookOpen className="w-3 h-3" />
                            Özeti Düzenle
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubtopic(st.id)}
                            title="Alt konuyu kaldır (sorular silinmez)"
                            className="p-1.5 rounded cursor-pointer"
                            style={{ color: 'var(--status-error-text)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Yeni Alt Konu Ekleme Formu */}
              <form
                onSubmit={handleAddSubtopic}
                className="pt-3 space-y-2.5"
                style={{ borderTop: '1px solid var(--border-subtle)' }}
              >
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Seçili Üniteye Yeni Alt Konu Ekle
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={newSubtopicTitle}
                    onChange={(e) => setNewSubtopicTitle(e.target.value)}
                    placeholder="Örn. Fiyat Esnekliği ve Gelir İlişkisi"
                    className="sm:col-span-5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    value={newSubtopicSubtitle}
                    onChange={(e) => setNewSubtopicSubtitle(e.target.value)}
                    placeholder="Kısa alt başlık / kazanım"
                    className="sm:col-span-5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="number"
                    min={3}
                    max={90}
                    value={newSubtopicMinutes}
                    onChange={(e) => setNewSubtopicMinutes(Number(e.target.value))}
                    title="Tahmini özet süresi (dk)"
                    className="sm:col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-mono-num"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Alt Konu Oluştur
                </button>
              </form>
            </div>

            {/* Sağ Sütun: Yeni Ünite Ekle + JSON Yedek */}
            <div className="lg:col-span-5 space-y-5">
              <form
                onSubmit={handleAddTopic}
                className="rounded-xl p-5 space-y-3"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
              >
                <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Yeni Ünite Ekle
                </h3>
                <input
                  type="text"
                  value={newTopicTitle}
                  onChange={(e) => setNewTopicTitle(e.target.value)}
                  placeholder="Örn. Monopol ve Aksak Rekabet Piyasaları"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg text-sm"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="text"
                  value={newTopicSubtitle}
                  onChange={(e) => setNewTopicSubtitle(e.target.value)}
                  placeholder="Alt başlık / kazanım özeti"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg text-sm"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  Üniteyi Oluştur
                </button>
              </form>

              <div
                className="rounded-xl p-5 space-y-4"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
              >
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    JSON Veritabanı Dışa Aktar &amp; Güncelle
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Tüm sınavlar, üniteler, alt konular ({(content.subtopics ?? []).length} adet),
                    özetler ve sorular ({content.questions.length} adet) JSON olarak yedeklenir.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportFullPackage}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tam Paketi JSON İndir
                  </button>

                  <button
                    type="button"
                    onClick={() => jsonDbInputRef.current?.click()}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Cihazdan JSON Yükle
                  </button>
                  <input
                    ref={jsonDbInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleLocalJsonDbSelected(e)}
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
                    Google Drive&apos;dan Seç
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Konu Özetleri Sekmesine Hızlı Geçiş Kartı */}
          <div
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="space-y-0.5 text-xs">
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Konu Özetlerini Toplu Yüklemek veya Düzenlemek mi İstiyorsunuz?
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                Excel, Google E-Tablolar veya JSON ile toplu özet yükleme ve tekli özet editörü
                artık ayrı &ldquo;Konu Özetleri (Toplu &amp; Editör)&rdquo; sekmesinde.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('summaries')}
              className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Konu Özetleri Stüdyosunu Aç
            </button>
          </div>
        </div>
      )}

      {/* Google Drive JSON Dosya Seçici Modalı */}
      <GoogleDriveJsonModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        onSelectFile={(fileName, text) =>
          prepareJsonDatabasePackage(fileName, text, 'Google Drive')
        }
      />

      {/* JSON Veritabanı Güncelleme Önizleme & Onay Modalı */}
      <Modal
        open={Boolean(pendingJsonDb)}
        onClose={() => setPendingJsonDb(null)}
        title="JSON Veritabanı Güncellemesini Onayla"
        subtitle={
          pendingJsonDb
            ? `${pendingJsonDb.sourceLabel} · ${pendingJsonDb.fileName}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingJsonDb(null)}
              className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={handleConfirmJsonDatabaseImport}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <FileJson className="w-3.5 h-3.5" />
              Veritabanını Güncelle
            </button>
          </>
        }
      >
        {pendingJsonDb && (
          <div className="space-y-4 text-xs">
            <div
              className="p-3.5 rounded-lg grid grid-cols-2 sm:grid-cols-3 gap-2.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Toplam Soru</div>
                <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {pendingJsonDb.pkg.questions.length}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Yeni eklenen</div>
                <div
                  className="text-sm font-bold font-mono-num"
                  style={{ color: 'var(--status-success-text)' }}
                >
                  +{pendingJsonDb.pkg.newQuestionsCount}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Güncellenen</div>
                <div
                  className="text-sm font-bold font-mono-num"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  {pendingJsonDb.pkg.updatedQuestionsCount}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Atlanan / Mükerrer</div>
                <div
                  className="text-sm font-bold font-mono-num"
                  style={{ color: 'var(--status-warn-text)' }}
                >
                  {pendingJsonDb.pkg.skippedQuestionsCount}
                </div>
              </div>
              {pendingJsonDb.pkg.topics && (
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Ünite Sayısı</div>
                  <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    {pendingJsonDb.pkg.topics.length}
                  </div>
                </div>
              )}
              {pendingJsonDb.pkg.summaries && (
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Konu Özeti</div>
                  <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    {Object.keys(pendingJsonDb.pkg.summaries).length}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Güncelleme Yöntemi
              </div>
              <label
                className="flex items-start gap-2.5 p-3 rounded-lg cursor-pointer"
                style={{
                  backgroundColor:
                    jsonImportMode === 'merge' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  border: `1px solid ${
                    jsonImportMode === 'merge' ? 'var(--accent-primary)' : 'var(--border-subtle)'
                  }`,
                }}
              >
                <input
                  type="radio"
                  name="jsonDbMode"
                  checked={jsonImportMode === 'merge'}
                  onChange={() => setJsonImportMode('merge')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Birleştir ve Güncelle (Önerilen)
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Aynı ID&apos;ye sahip sorular, üniteler ve özetler yeni JSON&apos;a göre
                    güncellenir; yeni eklenenler havuza katılır, dosyada olmayan eski kayıtlar
                    silinmez.
                  </div>
                </div>
              </label>

              <label
                className="flex items-start gap-2.5 p-3 rounded-lg cursor-pointer"
                style={{
                  backgroundColor:
                    jsonImportMode === 'replace' ? 'var(--status-warn-bg)' : 'var(--bg-elevated)',
                  border: `1px solid ${
                    jsonImportMode === 'replace'
                      ? 'var(--status-warn-border)'
                      : 'var(--border-subtle)'
                  }`,
                }}
              >
                <input
                  type="radio"
                  name="jsonDbMode"
                  checked={jsonImportMode === 'replace'}
                  onChange={() => setJsonImportMode('replace')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Tam İçerik Paketini Değiştir
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Mevcut içerik deposu bu JSON dosyasındaki sorular ve ünitelerle birebir
                    değiştirilir (öğrenci ilerlemeleri korunur).
                  </div>
                </div>
              </label>
            </div>

            <label
              className="flex items-start gap-2.5 p-3 rounded-lg cursor-pointer"
              style={{
                backgroundColor: preserveTaxonomyFromJson
                  ? 'var(--accent-soft)'
                  : 'var(--bg-elevated)',
                border: `1px solid ${
                  preserveTaxonomyFromJson ? 'var(--accent-primary)' : 'var(--border-subtle)'
                }`,
              }}
            >
              <input
                type="checkbox"
                checked={preserveTaxonomyFromJson}
                onChange={(e) => setPreserveTaxonomyFromJson(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Mevcut ünite ve alt başlık sistemini koru (Müfredat Baskın)
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  Dosyadaki ünite/alt başlık tanımları uygulanmaz; yalnızca sorular alınır. Mevcut
                  müfredata uymayan sorular otomatik &ldquo;Diğer&rdquo; başlığına kaydedilir
                  {preserveTaxonomyFromJson &&
                    (() => {
                      const mc = countJsonTaxonomyMismatches(pendingJsonDb.pkg.questions, content);
                      return mc > 0 ? ` (${mc} soru Diğer'e yönlendirilecek).` : ' (tüm sorular uyumlu).';
                    })()}
                </div>
              </div>
            </label>

            {(pendingJsonDb.pkg.poolPolicy || pendingJsonDb.pkg.featureFlags) && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePolicyFromJson}
                  onChange={(e) => setIncludePolicyFromJson(e.target.checked)}
                />
                <span style={{ color: 'var(--text-primary)' }}>
                  Dosyadaki kalibrasyon politikası ve özellik şalterlerini de uygula
                </span>
              </label>
            )}

            {pendingJsonDb.pkg.warnings.length > 0 && (
              <div
                className="p-3 rounded-lg space-y-1 max-h-28 overflow-y-auto"
                style={{
                  backgroundColor: 'var(--status-warn-bg)',
                  border: '1px solid var(--status-warn-border)',
                  color: 'var(--status-warn-text)',
                }}
              >
                <div className="font-semibold">
                  Uyarılar ({pendingJsonDb.pkg.warnings.length})
                </div>
                {pendingJsonDb.pkg.warnings.slice(0, 6).map((w, i) => (
                  <div key={i}>· {w}</div>
                ))}
              </div>
            )}

            <p style={{ color: 'var(--text-muted)' }}>
              Öğrenci ilerlemeleri (ProgressStore) korunur. Yönetici hesabınızla oturumunuz
              açıksa bu güncelleme Firebase bulut veritabanına otomatik yansır.
            </p>
          </div>
        )}
      </Modal>

      {/* Bağımsız Müfredat (Ünite + Alt Başlık) Yükleme Onay Modalı */}
      <Modal
        open={Boolean(pendingTaxonomyPkg)}
        onClose={() => setPendingTaxonomyPkg(null)}
        title="Müfredat (Ünite & Alt Başlık) Yüklemesini Onayla"
        subtitle={
          pendingTaxonomyPkg
            ? `${pendingTaxonomyPkg.pkg.sourceFormat.toUpperCase()} · ${pendingTaxonomyPkg.fileName}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingTaxonomyPkg(null)}
              className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Vazgeç
            </button>
            <button
              type="button"
              disabled={Boolean(pendingTaxonomyPkg && pendingTaxonomyPkg.pkg.errors.length > 0)}
              onClick={handleConfirmTaxonomyImport}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              Müfredatı Uygula
            </button>
          </>
        }
      >
        {pendingTaxonomyPkg && (
          <div className="space-y-4 text-xs">
            <div
              className="p-3.5 rounded-lg grid grid-cols-2 sm:grid-cols-4 gap-2.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Ünite</div>
                <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {pendingTaxonomyPkg.pkg.topics.length}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--status-success-text)' }}>
                  +{pendingTaxonomyPkg.pkg.newTopicsCount} yeni ·{' '}
                  {pendingTaxonomyPkg.pkg.updatedTopicsCount} güncel
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Alt Başlık</div>
                <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {pendingTaxonomyPkg.pkg.subtopics.length}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--status-success-text)' }}>
                  +{pendingTaxonomyPkg.pkg.newSubtopicsCount} yeni ·{' '}
                  {pendingTaxonomyPkg.pkg.updatedSubtopicsCount} güncel
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Uyarı</div>
                <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--status-warn-text)' }}>
                  {pendingTaxonomyPkg.pkg.warnings.length}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Hata</div>
                <div className="text-sm font-bold font-mono-num" style={{ color: 'var(--status-error-text)' }}>
                  {pendingTaxonomyPkg.pkg.errors.length}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Müfredat Güncelleme Yöntemi
              </div>
              <label
                className="flex items-start gap-2.5 p-3 rounded-lg cursor-pointer"
                style={{
                  backgroundColor:
                    taxonomyImportMode === 'merge' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  border: `1px solid ${
                    taxonomyImportMode === 'merge' ? 'var(--accent-primary)' : 'var(--border-subtle)'
                  }`,
                }}
              >
                <input
                  type="radio"
                  name="taxonomyMode"
                  checked={taxonomyImportMode === 'merge'}
                  onChange={() => setTaxonomyImportMode('merge')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Birleştir ve Güncelle (Önerilen)
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Aynı koda sahip ünite ve alt başlıklar güncellenir, yeniler eklenir; mevcut
                    diğer başlıklar korunur. Sorulara dokunulmaz.
                  </div>
                </div>
              </label>

              <label
                className="flex items-start gap-2.5 p-3 rounded-lg cursor-pointer"
                style={{
                  backgroundColor:
                    taxonomyImportMode === 'replace'
                      ? 'var(--status-warn-bg)'
                      : 'var(--bg-elevated)',
                  border: `1px solid ${
                    taxonomyImportMode === 'replace'
                      ? 'var(--status-warn-border)'
                      : 'var(--border-subtle)'
                  }`,
                }}
              >
                <input
                  type="radio"
                  name="taxonomyMode"
                  checked={taxonomyImportMode === 'replace'}
                  onChange={() => setTaxonomyImportMode('replace')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Müfredatı Dosyayla Birebir Değiştir
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Sistemdeki ünite ve alt başlık listesi yalnızca bu dosyadakilerden oluşur.
                    {pendingTaxonomyPkg.pkg.displacedQuestionsOnReplaceCount > 0
                      ? ` Yeni müfredatta karşılığı kalmayan ${pendingTaxonomyPkg.pkg.displacedQuestionsOnReplaceCount} soru silinmeden "Diğer" başlığına taşınır.`
                      : ' Mevcut tüm sorular bu müfredatla uyumlu.'}
                  </div>
                </div>
              </label>
            </div>

            {pendingTaxonomyPkg.pkg.errors.length > 0 && (
              <div
                className="p-3 rounded-lg space-y-1 max-h-28 overflow-y-auto"
                style={{
                  backgroundColor: 'var(--status-error-bg)',
                  border: '1px solid var(--status-error-border)',
                  color: 'var(--status-error-text)',
                }}
              >
                <div className="font-semibold">
                  Hatalar ({pendingTaxonomyPkg.pkg.errors.length})
                </div>
                {pendingTaxonomyPkg.pkg.errors.slice(0, 8).map((err, i) => (
                  <div key={i}>· {err}</div>
                ))}
              </div>
            )}

            {pendingTaxonomyPkg.pkg.warnings.length > 0 && (
              <div
                className="p-3 rounded-lg space-y-1 max-h-24 overflow-y-auto"
                style={{
                  backgroundColor: 'var(--status-warn-bg)',
                  border: '1px solid var(--status-warn-border)',
                  color: 'var(--status-warn-text)',
                }}
              >
                <div className="font-semibold">
                  Uyarılar ({pendingTaxonomyPkg.pkg.warnings.length})
                </div>
                {pendingTaxonomyPkg.pkg.warnings.slice(0, 6).map((w, i) => (
                  <div key={i}>· {w}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
