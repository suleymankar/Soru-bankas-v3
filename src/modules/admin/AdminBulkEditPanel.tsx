import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Download,
  Edit3,
  Save,
  Search,
  Sparkles,
  Table2,
} from 'lucide-react';
import { fileAdapter } from '../../adapters';
import { useApp } from '../../context/AppContext';
import { UNASSIGNED_SUBTOPIC_ID } from '../../core/poolEngine';
import { isOtherTopicId } from '../../core/taxonomyImporter';
import {
  buildQuestionsExportWorkbookBlob,
  buildSubtopicMappingTemplateBlob,
} from '../../core/xlsxImporter';
import type {
  CognitiveLevel,
  DifficultyLevel,
  OptionKey,
  Question,
  QuestionStatus,
} from '../../types';

interface AdminBulkEditPanelProps {
  initialBatchFilter?: string;
  onEditSingleQuestion: (questionId: string) => void;
}

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

export const AdminBulkEditPanel: React.FC<AdminBulkEditPanelProps> = ({
  initialBatchFilter = 'all',
  onEditSingleQuestion,
}) => {
  const { content, updateContent, appendAuditLog, notify } = useApp();

  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [subtopicFilter, setSubtopicFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | QuestionStatus>('all');
  const [batchFilter, setBatchFilter] = useState<string>(initialBatchFilter);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [inlineTableMode, setInlineTableMode] = useState(false);
  const [draftEdits, setDraftEdits] = useState<Record<string, Partial<Question>>>({});

  // Toplu alan uygulama durumları
  const [bulkTopicId, setBulkTopicId] = useState('');
  const [bulkSubtopicId, setBulkSubtopicId] = useState('');
  const [bulkDifficulty, setBulkDifficulty] = useState<'' | DifficultyLevel>('');
  const [bulkCognitive, setBulkCognitive] = useState<'' | CognitiveLevel>('');
  const [bulkStatus, setBulkStatus] = useState<'' | QuestionStatus>('');
  const [bulkAddExamTag, setBulkAddExamTag] = useState('');

  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    content.questions.forEach((q) => {
      if (q.batchId) set.add(q.batchId);
    });
    return Array.from(set).reverse();
  }, [content.questions]);

  const subtopicsForFilter = useMemo(() => {
    const list = content.subtopics ?? [];
    if (topicFilter === 'all') return list;
    return list.filter((st) => st.topicId === topicFilter);
  }, [content.subtopics, topicFilter]);

  const subtopicsByTopicId = useMemo(() => {
    const map = new Map<string, typeof content.subtopics>();
    for (const st of content.subtopics ?? []) {
      const arr = map.get(st.topicId) ?? [];
      arr.push(st);
      map.set(st.topicId, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.order - b.order);
    }
    return map;
  }, [content.subtopics]);

  const subtopicsById = useMemo(
    () => new Map((content.subtopics ?? []).map((st) => [st.id, st])),
    [content.subtopics],
  );

  const topicsByIdObj = useMemo(
    () => new Map(content.topics.map((t) => [t.id, t])),
    [content.topics],
  );

  const filteredQuestions = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return content.questions.filter((q) => {
      if (topicFilter !== 'all' && q.topicId !== topicFilter) return false;
      if (subtopicFilter === UNASSIGNED_SUBTOPIC_ID) {
        if (q.subtopicId && subtopicsById.has(q.subtopicId)) return false;
      } else if (subtopicFilter !== 'all' && q.subtopicId !== subtopicFilter) {
        return false;
      }
      if (statusFilter !== 'all' && q.status !== statusFilter) return false;
      if (batchFilter !== 'all' && q.batchId !== batchFilter) return false;
      if (
        qLower &&
        !q.id.toLowerCase().includes(qLower) &&
        !q.stem.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [batchFilter, content.questions, search, statusFilter, subtopicFilter, subtopicsById, topicFilter]);

  const topicsById = useMemo(
    () => new Map(content.topics.map((t) => [t.id, t.title])),
    [content.topics],
  );

  const otherTopics = useMemo(
    () => content.topics.filter((t) => isOtherTopicId(t.id)),
    [content.topics],
  );

  const otherQuestionsCount = useMemo(
    () => content.questions.filter((q) => isOtherTopicId(q.topicId)).length,
    [content.questions],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allSelected =
      filteredQuestions.length > 0 && filteredQuestions.every((q) => selectedIds.has(q.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredQuestions.map((q) => q.id)));
    }
  };

  const handleApplyBatchMetadata = () => {
    if (selectedIds.size === 0) {
      notify('Toplu düzenleme için önce en az bir soru seçin.', 'warning');
      return;
    }
    if (
      !bulkTopicId &&
      !bulkSubtopicId &&
      !bulkDifficulty &&
      !bulkCognitive &&
      !bulkStatus &&
      !bulkAddExamTag
    ) {
      notify('Uygulamak için en az bir alan seçin.', 'warning');
      return;
    }

    const now = new Date().toISOString();
    let updatedCount = 0;
    const matchedBulkSub =
      bulkSubtopicId && bulkSubtopicId !== '__clear__'
        ? subtopicsById.get(bulkSubtopicId)
        : undefined;
    const matchedBulkTopic = bulkTopicId ? topicsByIdObj.get(bulkTopicId) : undefined;

    updateContent((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => {
        if (!selectedIds.has(q.id)) return q;
        updatedCount++;
        const nextExamTags = bulkAddExamTag
          ? Array.from(new Set([...q.examTags, bulkAddExamTag]))
          : q.examTags;

        let nextTopicId = matchedBulkSub?.topicId || bulkTopicId || q.topicId;
        let nextSubjectId =
          matchedBulkSub?.subjectId || matchedBulkTopic?.subjectId || q.subjectId;
        let nextSubtopicId = q.subtopicId;

        if (bulkSubtopicId === '__clear__') {
          nextSubtopicId = undefined;
        } else if (matchedBulkSub) {
          nextSubtopicId = matchedBulkSub.id;
        } else if (bulkTopicId && bulkTopicId !== q.topicId) {
          // Ünite değiştiyse eski ünitenin alt konusunu temizle
          const existingSub = q.subtopicId ? subtopicsById.get(q.subtopicId) : undefined;
          if (existingSub && existingSub.topicId !== bulkTopicId) {
            nextSubtopicId = undefined;
          }
        }

        return {
          ...q,
          subjectId: nextSubjectId,
          topicId: nextTopicId,
          subtopicId: nextSubtopicId,
          initialDifficulty: bulkDifficulty || q.initialDifficulty,
          cognitiveLevel: bulkCognitive || q.cognitiveLevel,
          status: bulkStatus || q.status,
          examTags: nextExamTags,
          updatedAt: now,
        };
      }),
    }));

    const changes = [
      bulkTopicId && `ünite=${bulkTopicId}`,
      bulkSubtopicId &&
        `altKonu=${bulkSubtopicId === '__clear__' ? 'temizlendi' : bulkSubtopicId}`,
      bulkDifficulty && `zorluk=${bulkDifficulty}`,
      bulkCognitive && `bilişsel=${bulkCognitive}`,
      bulkStatus && `durum=${bulkStatus}`,
      bulkAddExamTag && `+sınav=${bulkAddExamTag}`,
    ]
      .filter(Boolean)
      .join(', ');

    appendAuditLog(
      'TOPLU_DUZENLEME',
      `${updatedCount} soru`,
      `Toplu alan güncellendi: ${changes}`,
    );
    notify(`${updatedCount} soru toplu olarak güncellendi. ProgressStore korundu.`, 'success');
    setBulkTopicId('');
    setBulkSubtopicId('');
    setBulkDifficulty('');
    setBulkCognitive('');
    setBulkStatus('');
    setBulkAddExamTag('');
  };

  const handleQuickStatus = (questionId: string, nextStatus: QuestionStatus) => {
    updateContent((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        q.id === questionId ? { ...q, status: nextStatus, updatedAt: new Date().toISOString() } : q,
      ),
    }));
    appendAuditLog(
      nextStatus === 'retired' ? 'SORU_EMEKLI' : 'SORU_DURUM',
      questionId,
      `Soru statüsü "${nextStatus}" olarak değiştirildi.`,
    );
    notify(`${questionId} statüsü "${nextStatus}" yapıldı.`, 'info');
  };

  const updateInlineDraft = (qId: string, patch: Partial<Question>) => {
    setDraftEdits((prev) => ({
      ...prev,
      [qId]: { ...(prev[qId] ?? {}), ...patch },
    }));
  };

  const dirtyCount = Object.keys(draftEdits).length;

  const handleSaveInlineTableEdits = () => {
    if (dirtyCount === 0) return;
    const now = new Date().toISOString();
    const ids = Object.keys(draftEdits);

    updateContent((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => {
        const patch = draftEdits[q.id];
        if (!patch) return q;
        return {
          ...q,
          ...patch,
          updatedAt: now,
        };
      }),
    }));

    appendAuditLog(
      'TABLO_TOPLU_KAYIT',
      `${ids.length} soru`,
      `Satır içi tablo düzenleyici ile güncellenen ID'ler: ${ids.join(', ')}`,
    );
    setDraftEdits({});
    notify(`${ids.length} sorudaki satır içi değişiklikler topluca kaydedildi.`, 'success');
  };

  const handleExportSelectedExcel = () => {
    const target =
      selectedIds.size > 0
        ? content.questions.filter((q) => selectedIds.has(q.id))
        : filteredQuestions;
    if (target.length === 0) return;
    const blob = buildQuestionsExportWorkbookBlob(target, content);
    fileAdapter.downloadBlob(
      `AkademikPusula-Secili-Sorular-${target.length}.xlsx`,
      blob,
    );
    notify(
      `${target.length} soru Excel (.xlsx) olarak indirildi. Düzenleyip "Mevcutları Güncelle (Upsert)" ile geri yükleyebilirsiniz.`,
      'success',
    );
  };

  const handleExportSubtopicMapping = () => {
    const target =
      selectedIds.size > 0
        ? content.questions.filter((q) => selectedIds.has(q.id))
        : filteredQuestions;
    if (target.length === 0) return;
    const blob = buildSubtopicMappingTemplateBlob(target, content);
    fileAdapter.downloadBlob(
      `AkademikPusula-Konu-Esleme-${target.length}.xlsx`,
      blob,
    );
    notify(
      `${target.length} soru için sade Konu Eşleme Tablosu (ID + subtopicId) indirildi. Excel'de alt konu kodlarını yazıp İçe Aktar ekranından geri yükleyin.`,
      'success',
    );
  };

  return (
    <div className="space-y-4">
      {/* "Diğer" (Müfredat Dışı) İnceleme Bekleyen Sorular Uyarı Bandı */}
      {otherQuestionsCount > 0 && (
        <div
          className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            border: '1px solid var(--status-warn-border)',
          }}
        >
          <div className="flex items-center gap-2" style={{ color: 'var(--status-warn-text)' }}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Müfredatla eşleşmeyen <strong>{otherQuestionsCount} soru</strong>{' '}
              &ldquo;Diğer&rdquo; başlığında inceleme bekliyor.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const firstOther = otherTopics[0]?.id;
              if (!firstOther) return;
              if (topicFilter === firstOther) {
                setTopicFilter('all');
                setSubtopicFilter('all');
              } else {
                setTopicFilter(firstOther);
                setSubtopicFilter('all');
              }
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--status-warn-border)',
              color: 'var(--status-warn-text)',
            }}
          >
            {otherTopics.some((t) => t.id === topicFilter)
              ? 'Tüm Soruları Göster'
              : `Diğer Sorularını Filtrele (${otherQuestionsCount})`}
          </button>
        </div>
      )}

      {/* Filtre ve Görünüm Modu Çubuğu */}
      <div
        className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ID veya soru metni ara..."
              className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <select
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter(e.target.value);
              setSubtopicFilter('all');
            }}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Tüm Üniteler</option>
            {content.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.order}. {t.title}
              </option>
            ))}
          </select>

          <select
            value={subtopicFilter}
            onChange={(e) => setSubtopicFilter(e.target.value)}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs max-w-[210px]"
            style={{
              backgroundColor:
                subtopicFilter !== 'all' ? 'var(--accent-soft)' : 'var(--bg-input)',
              border: `1px solid ${
                subtopicFilter !== 'all' ? 'var(--accent-primary)' : 'var(--border-strong)'
              }`,
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Tüm Alt Konular</option>
            <option value={UNASSIGNED_SUBTOPIC_ID}>Alt Konu Atanmamışlar</option>
            {subtopicsForFilter.map((st) => (
              <option key={st.id} value={st.id}>
                {st.topicId} · {st.order}. {st.title}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | QuestionStatus)}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Tüm Statüler</option>
            <option value="active">Aktif (active)</option>
            <option value="flagged">Askıda (flagged)</option>
            <option value="retired">Emekli (retired)</option>
          </select>

          {availableBatches.length > 0 && (
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor:
                  batchFilter !== 'all' ? 'var(--accent-soft)' : 'var(--bg-input)',
                border: `1px solid ${
                  batchFilter !== 'all' ? 'var(--accent-primary)' : 'var(--border-strong)'
                }`,
                color: 'var(--text-primary)',
              }}
            >
              <option value="all">Tüm Paketler</option>
              {availableBatches.map((b) => (
                <option key={b} value={b}>
                  Son Eklenen: {b}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInlineTableMode((v) => !v)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: inlineTableMode ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              border: `1px solid ${inlineTableMode ? 'var(--accent-primary)' : 'var(--border-strong)'}`,
              color: inlineTableMode ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
          >
            <Table2 className="w-3.5 h-3.5" />
            {inlineTableMode ? 'Standart Görünüme Dön' : 'Tabloda Satır İçi Toplu Düzenle'}
          </button>

          <button
            type="button"
            onClick={handleExportSelectedExcel}
            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            {selectedIds.size > 0
              ? `Seçili (${selectedIds.size}) Excel İndir`
              : 'Filtreli Excel İndir'}
          </button>

          <button
            type="button"
            onClick={handleExportSubtopicMapping}
            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-primary)',
              color: 'var(--accent-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Konu Eşleme Tablosu (.xlsx)
          </button>
        </div>
      </div>

      {/* Çoklu Seçim Toplu İşlem Çubuğu */}
      {selectedIds.size > 0 && (
        <div
          className="rounded-xl p-4 space-y-3"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--accent-primary)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--accent-primary)' }}>
              <CheckSquare className="w-4 h-4" />
              {selectedIds.size} soru seçildi — Toplu Alan Güncelleme
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="underline cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Seçimi Temizle
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2 items-center">
            <select
              value={bulkTopicId}
              onChange={(e) => {
                setBulkTopicId(e.target.value);
                if (e.target.value && bulkSubtopicId && bulkSubtopicId !== '__clear__') {
                  const sub = subtopicsById.get(bulkSubtopicId);
                  if (sub && sub.topicId !== e.target.value) setBulkSubtopicId('');
                }
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Ünite Değiştir...</option>
              {content.topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.order}. {t.title}
                </option>
              ))}
            </select>

            <select
              value={bulkSubtopicId}
              onChange={(e) => {
                const val = e.target.value;
                setBulkSubtopicId(val);
                if (val && val !== '__clear__') {
                  const sub = subtopicsById.get(val);
                  if (sub) setBulkTopicId(sub.topicId);
                }
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Alt Konu Ata...</option>
              <option value="__clear__">— Alt Konuyu Temizle —</option>
              {(bulkTopicId
                ? (subtopicsByTopicId.get(bulkTopicId) ?? [])
                : (content.subtopics ?? [])
              ).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.topicId} · {st.order}. {st.title}
                </option>
              ))}
            </select>

            <select
              value={bulkDifficulty}
              onChange={(e) => setBulkDifficulty(e.target.value as '' | DifficultyLevel)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Zorluk...</option>
              <option value="easy">Kolay</option>
              <option value="medium">Orta</option>
              <option value="hard">Zor</option>
            </select>

            <select
              value={bulkCognitive}
              onChange={(e) => setBulkCognitive(e.target.value as '' | CognitiveLevel)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Bilişsel Düzey...</option>
              <option value="knowledge">Bilgi</option>
              <option value="comprehension">Kavrama</option>
              <option value="application">Uygulama</option>
              <option value="analysis">Analiz</option>
            </select>

            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as '' | QuestionStatus)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Durum...</option>
              <option value="active">Aktif</option>
              <option value="flagged">Askıya Al (Flagged)</option>
              <option value="retired">Emekliye Ayır (Retired)</option>
            </select>

            <select
              value={bulkAddExamTag}
              onChange={(e) => setBulkAddExamTag(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Sınav Etiketi Ekle...</option>
              {content.exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  + {ex.shortName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleApplyBatchMetadata}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Toplu Uygula
            </button>
          </div>
        </div>
      )}

      {/* Satır İçi Tablo Düzenleme Kaydet Çubuğu */}
      {inlineTableMode && dirtyCount > 0 && (
        <div
          className="rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--status-success-bg)',
            border: '1px solid var(--status-success-border)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--status-success-text)' }}>
            {dirtyCount} soruda kaydedilmemiş satır içi değişiklik var.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDraftEdits({})}
              className="px-3 py-1.5 rounded text-xs cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              İptal Et
            </button>
            <button
              type="button"
              onClick={handleSaveInlineTableEdits}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--status-success-text)',
                color: 'var(--bg-primary)',
              }}
            >
              <Save className="w-3.5 h-3.5" />
              Tüm Değişiklikleri Kaydet ({dirtyCount})
            </button>
          </div>
        </div>
      )}

      {/* Soru Havuzu Tablosu */}
      <div
        className="rounded-xl overflow-hidden"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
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
                <th className="py-3 px-3 w-10">
                  <input
                    type="checkbox"
                    aria-label="Tümünü seç"
                    checked={
                      filteredQuestions.length > 0 &&
                      filteredQuestions.every((q) => selectedIds.has(q.id))
                    }
                    onChange={toggleSelectAllFiltered}
                  />
                </th>
                <th className="py-3 px-3 font-semibold">ID</th>
                <th className="py-3 px-3 font-semibold">Soru Kökü</th>
                {inlineTableMode && <th className="py-3 px-3 font-semibold">Doğru Şık</th>}
                <th className="py-3 px-3 font-semibold">Ünite / Zorluk</th>
                <th className="py-3 px-3 font-semibold">Statü</th>
                <th className="py-3 px-3 font-semibold text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {filteredQuestions.map((q) => {
                const draft = draftEdits[q.id];
                const merged = draft ? { ...q, ...draft } : q;
                return (
                  <tr
                    key={q.id}
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      backgroundColor: draft ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(q.id)}
                        onChange={() => toggleSelect(q.id)}
                      />
                    </td>
                    <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {q.id}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {q.examTags.join(', ')}
                      </div>
                    </td>
                    <td className="py-3 px-3 min-w-[260px] max-w-md">
                      {inlineTableMode ? (
                        <textarea
                          rows={2}
                          value={merged.stem}
                          onChange={(e) => updateInlineDraft(q.id, { stem: e.target.value })}
                          className="w-full p-2 rounded text-xs"
                          style={{
                            backgroundColor: 'var(--bg-input)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      ) : (
                        <div className="line-clamp-2" style={{ color: 'var(--text-primary)' }}>
                          {q.stem}
                        </div>
                      )}
                    </td>
                    {inlineTableMode && (
                      <td className="py-3 px-3">
                        <select
                          value={merged.correctOption}
                          onChange={(e) =>
                            updateInlineDraft(q.id, {
                              correctOption: e.target.value as OptionKey,
                            })
                          }
                          className="px-2 py-1.5 rounded text-xs font-mono-num"
                          style={{
                            backgroundColor: 'var(--bg-input)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {OPTION_KEYS.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    <td className="py-3 px-3 whitespace-nowrap">
                      {inlineTableMode ? (
                        <div className="space-y-1 min-w-[200px]">
                          <select
                            value={merged.topicId}
                            onChange={(e) => {
                              const nextTopic = e.target.value;
                              const nextTopicObj = topicsByIdObj.get(nextTopic);
                              const currentSub = merged.subtopicId
                                ? subtopicsById.get(merged.subtopicId)
                                : undefined;
                              updateInlineDraft(q.id, {
                                topicId: nextTopic,
                                subjectId: nextTopicObj?.subjectId ?? merged.subjectId,
                                subtopicId:
                                  currentSub && currentSub.topicId === nextTopic
                                    ? merged.subtopicId
                                    : undefined,
                              });
                            }}
                            className="block w-full px-2 py-1 rounded text-[11px]"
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
                          <select
                            value={merged.subtopicId ?? ''}
                            onChange={(e) =>
                              updateInlineDraft(q.id, {
                                subtopicId: e.target.value || undefined,
                              })
                            }
                            className="block w-full px-2 py-1 rounded text-[11px]"
                            style={{
                              backgroundColor: 'var(--bg-input)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <option value="">— Alt Konu Seçilmedi —</option>
                            {(subtopicsByTopicId.get(merged.topicId) ?? []).map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.order}. {st.title}
                              </option>
                            ))}
                          </select>
                          <select
                            value={merged.initialDifficulty}
                            onChange={(e) =>
                              updateInlineDraft(q.id, {
                                initialDifficulty: e.target.value as DifficultyLevel,
                              })
                            }
                            className="block w-full px-2 py-1 rounded text-[11px]"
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
                      ) : (
                        <>
                          <div style={{ color: 'var(--text-primary)' }}>
                            {topicsById.get(q.topicId) ?? q.topicId}
                          </div>
                          {q.subtopicId && subtopicsById.get(q.subtopicId) ? (
                            <div
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--accent-primary)' }}
                            >
                              ↳ {subtopicsById.get(q.subtopicId)!.title}
                            </div>
                          ) : (subtopicsByTopicId.get(q.topicId)?.length ?? 0) > 0 ? (
                            <div className="text-[11px]" style={{ color: 'var(--status-warn-text)' }}>
                              ↳ Alt konu atanmamış
                            </div>
                          ) : null}
                          <div style={{ color: 'var(--text-muted)' }}>
                            {q.initialDifficulty} · Cevap: {q.correctOption}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className="font-medium"
                        style={{
                          color:
                            q.status === 'active'
                              ? 'var(--status-success-text)'
                              : q.status === 'flagged'
                                ? 'var(--status-warn-text)'
                                : 'var(--status-error-text)',
                        }}
                      >
                        {q.status === 'active'
                          ? 'Aktif'
                          : q.status === 'flagged'
                            ? 'Askıda'
                            : 'Emekli'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => onEditSingleQuestion(q.id)}
                        className="px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Edit3 className="w-3 h-3" />
                        Düzenle
                      </button>
                      {q.status !== 'flagged' && (
                        <button
                          type="button"
                          onClick={() => handleQuickStatus(q.id, 'flagged')}
                          className="px-2 py-1 rounded text-[11px] cursor-pointer"
                          style={{ color: 'var(--status-warn-text)' }}
                        >
                          Askıya Al
                        </button>
                      )}
                      {q.status !== 'retired' && (
                        <button
                          type="button"
                          onClick={() => handleQuickStatus(q.id, 'retired')}
                          className="px-2 py-1 rounded text-[11px] cursor-pointer"
                          style={{ color: 'var(--status-error-text)' }}
                        >
                          Emekli Et
                        </button>
                      )}
                      {q.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => handleQuickStatus(q.id, 'active')}
                          className="px-2 py-1 rounded text-[11px] cursor-pointer"
                          style={{ color: 'var(--status-success-text)' }}
                        >
                          Aktifleştir
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
