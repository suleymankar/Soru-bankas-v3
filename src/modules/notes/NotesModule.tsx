import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  RotateCcw,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { KaTeXRenderer } from '../../components/KaTeXRenderer';
import { useApp } from '../../context/AppContext';
import {
  collectReviewQueueItems,
  countAllFlaggedNoteItems,
  NOTE_STATUS_META,
} from '../../core/noteHelpers';
import { isOtherSubtopicId, isOtherTopicId } from '../../core/taxonomyImporter';
import type { NoteItemStatus, SubtopicDefinition, TopicDefinition } from '../../types';
import { TopicSummaryView } from '../study/TopicSummaryView';

type NotesMode = 'reader' | 'review';
type IndexFilter = 'all' | 'with_summary' | 'flagged' | 'unread' | 'with_note';
type ReviewFilter = 'all' | 'problematic' | 'reread' | 'personal_notes';

interface ReadableEntry {
  entityId: string;
  topic: TopicDefinition;
  subtopic?: SubtopicDefinition;
  label: string;
}

export const NotesModule: React.FC = () => {
  const {
    content,
    progress,
    setNoteItemMark,
    triggerStudyAction,
    notify,
  } = useApp();

  const [mode, setMode] = useState<NotesMode>('reader');
  const [indexFilter, setIndexFilter] = useState<IndexFilter>('all');
  const [indexSearch, setIndexSearch] = useState<string>('');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [reviewSearch, setReviewSearch] = useState<string>('');
  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});
  const [mobileReaderOpen, setMobileReaderOpen] = useState<boolean>(false);
  const [highlightState, setHighlightState] = useState<{
    key: string;
    nonce: number;
  } | null>(null);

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
        .sort((a, b) => a.order - b.order),
    [content.subtopics],
  );

  const subtopicsByTopic = useMemo(() => {
    const map = new Map<string, SubtopicDefinition[]>();
    for (const st of canonicalSubtopics) {
      const list = map.get(st.topicId) ?? [];
      list.push(st);
      map.set(st.topicId, list);
    }
    return map;
  }, [canonicalSubtopics]);

  // Sıralı okuma listesi (Önceki / Sonraki konu geçişleri için)
  const orderedEntries = useMemo<ReadableEntry[]>(() => {
    const list: ReadableEntry[] = [];
    for (const topic of canonicalTopics) {
      const subs = subtopicsByTopic.get(topic.id) ?? [];
      if (subs.length === 0 || content.summaries[topic.id]) {
        list.push({
          entityId: topic.id,
          topic,
          label: `Ünite ${topic.order}: ${topic.title}`,
        });
      }
      for (const st of subs) {
        const code = st.code ?? `${topic.order}.${st.order}`;
        list.push({
          entityId: st.id,
          topic,
          subtopic: st,
          label: `${code} · ${st.title}`,
        });
      }
    }
    return list;
  }, [canonicalTopics, subtopicsByTopic, content.summaries]);

  const initialSelection = useMemo(() => {
    const withSummary = orderedEntries.find((e) => Boolean(content.summaries[e.entityId]));
    const fallback = withSummary ?? orderedEntries[0];
    return fallback
      ? { topicId: fallback.topic.id, subtopicId: fallback.subtopic?.id }
      : { topicId: '', subtopicId: undefined as string | undefined };
  }, [orderedEntries, content.summaries]);

  const [selectedRef, setSelectedRef] = useState<{
    topicId: string;
    subtopicId?: string;
  }>(initialSelection);

  // Seçili konu silindiyse veya boşsa geçerli ilk öğeye sabitle
  useEffect(() => {
    if (!selectedRef.topicId && initialSelection.topicId) {
      setSelectedRef(initialSelection);
      setExpandedUnits((prev) => ({ ...prev, [initialSelection.topicId]: true }));
      return;
    }
    if (selectedRef.topicId) {
      setExpandedUnits((prev) =>
        prev[selectedRef.topicId] ? prev : { ...prev, [selectedRef.topicId]: true },
      );
    }
  }, [selectedRef.topicId, initialSelection]);

  const activeTopic = useMemo(
    () =>
      canonicalTopics.find((t) => t.id === selectedRef.topicId) ?? canonicalTopics[0],
    [canonicalTopics, selectedRef.topicId],
  );

  const activeSubtopic = useMemo(() => {
    if (!activeTopic || !selectedRef.subtopicId) return undefined;
    return (subtopicsByTopic.get(activeTopic.id) ?? []).find(
      (st) => st.id === selectedRef.subtopicId,
    );
  }, [activeTopic, selectedRef.subtopicId, subtopicsByTopic]);

  const activeEntityId = activeSubtopic ? activeSubtopic.id : activeTopic?.id ?? '';

  const reviewQueue = useMemo(
    () => collectReviewQueueItems(content, progress),
    [content, progress],
  );

  const globalFlagCounts = useMemo(
    () => countAllFlaggedNoteItems(progress),
    [progress],
  );

  // Kişisel yazılı notlar (tüm kanonik ünite ve alt konular)
  const personalNotesList = useMemo(() => {
    const items: {
      entityId: string;
      topic: TopicDefinition;
      subtopic?: SubtopicDefinition;
      noteText: string;
      lastStudiedAt?: string;
    }[] = [];
    const tp = progress.topicProgress ?? {};
    for (const topic of canonicalTopics) {
      const tNote = tp[topic.id]?.notes?.trim();
      if (tNote) {
        items.push({
          entityId: topic.id,
          topic,
          noteText: tNote,
          lastStudiedAt: tp[topic.id]?.lastStudiedAt,
        });
      }
      const subs = subtopicsByTopic.get(topic.id) ?? [];
      for (const st of subs) {
        const sNote = tp[st.id]?.notes?.trim();
        if (sNote) {
          items.push({
            entityId: st.id,
            topic,
            subtopic: st,
            noteText: sNote,
            lastStudiedAt: tp[st.id]?.lastStudiedAt,
          });
        }
      }
    }
    return items;
  }, [canonicalTopics, subtopicsByTopic, progress.topicProgress]);

  const readStats = useMemo(() => {
    const tp = progress.topicProgress ?? {};
    const totalSubtopics = canonicalSubtopics.length;
    const readSubtopics = canonicalSubtopics.filter((st) => Boolean(tp[st.id]?.summaryRead)).length;
    const summaryReadyCount = canonicalSubtopics.filter((st) => Boolean(content.summaries[st.id])).length;
    return { totalSubtopics, readSubtopics, summaryReadyCount };
  }, [canonicalSubtopics, progress.topicProgress, content.summaries]);

  // Faz bazlı gruplanmış ve filtrelenmiş müfredat dizini
  const filteredPhaseGroups = useMemo(() => {
    const q = indexSearch.trim().toLowerCase();
    const tp = progress.topicProgress ?? {};

    const matchesFilter = (entityId: string): boolean => {
      const rec = tp[entityId];
      const marks = rec?.itemMarks ?? {};
      const hasFlagged = Object.values(marks).some(
        (m) => m === 'problematic' || m === 'reread',
      );
      if (indexFilter === 'with_summary') return Boolean(content.summaries[entityId]);
      if (indexFilter === 'flagged') return hasFlagged;
      if (indexFilter === 'unread') return !rec?.summaryRead;
      if (indexFilter === 'with_note') return Boolean(rec?.notes?.trim());
      return true;
    };

    const groups: {
      phase: string;
      units: {
        topic: TopicDefinition;
        unitMatchesSelf: boolean;
        subtopics: SubtopicDefinition[];
      }[];
    }[] = [];

    for (const topic of canonicalTopics) {
      const subs = subtopicsByTopic.get(topic.id) ?? [];
      const topicSearchMatch =
        !q ||
        topic.title.toLowerCase().includes(q) ||
        topic.subtitle.toLowerCase().includes(q) ||
        `ünite ${topic.order}`.includes(q) ||
        (topic.phase ?? '').toLowerCase().includes(q);

      const visibleSubs = subs.filter((st) => {
        const searchOk =
          !q ||
          topicSearchMatch ||
          st.title.toLowerCase().includes(q) ||
          (st.code ?? '').toLowerCase().includes(q) ||
          (st.learningObjectives ?? '').toLowerCase().includes(q) ||
          st.subtitle.toLowerCase().includes(q);
        return searchOk && matchesFilter(st.id);
      });

      const unitMatchesSelf = topicSearchMatch && matchesFilter(topic.id);
      if (!unitMatchesSelf && visibleSubs.length === 0) continue;

      const phaseName = topic.phase?.trim() || 'Müfredat Üniteleri';
      let group = groups.find((g) => g.phase === phaseName);
      if (!group) {
        group = { phase: phaseName, units: [] };
        groups.push(group);
      }
      group.units.push({
        topic,
        unitMatchesSelf,
        subtopics: visibleSubs,
      });
    }

    return groups;
  }, [canonicalTopics, subtopicsByTopic, indexSearch, indexFilter, progress.topicProgress, content.summaries]);

  // Önceki / Sonraki konu hesaplaması
  const prevNextNav = useMemo(() => {
    const idx = orderedEntries.findIndex((e) => e.entityId === activeEntityId);
    if (idx === -1) return undefined;
    const prevEntry = idx > 0 ? orderedEntries[idx - 1] : undefined;
    const nextEntry = idx < orderedEntries.length - 1 ? orderedEntries[idx + 1] : undefined;
    return {
      prevLabel: prevEntry?.label,
      onPrev: prevEntry
        ? () => {
            setSelectedRef({ topicId: prevEntry.topic.id, subtopicId: prevEntry.subtopic?.id });
            setHighlightState(null);
          }
        : undefined,
      nextLabel: nextEntry?.label,
      onNext: nextEntry
        ? () => {
            setSelectedRef({ topicId: nextEntry.topic.id, subtopicId: nextEntry.subtopic?.id });
            setHighlightState(null);
          }
        : undefined,
    };
  }, [orderedEntries, activeEntityId]);

  const handleSelectEntry = (topicId: string, subtopicId?: string, itemKey?: string) => {
    setSelectedRef({ topicId, subtopicId });
    setExpandedUnits((prev) => ({ ...prev, [topicId]: true }));
    setMode('reader');
    setMobileReaderOpen(true);
    if (itemKey) {
      setHighlightState({ key: itemKey, nonce: Date.now() });
    } else {
      setHighlightState(null);
    }
  };

  const toggleUnitExpanded = (topicId: string) => {
    setExpandedUnits((prev) => ({ ...prev, [topicId]: !prev[topicId] }));
  };

  // Geri Dönmeliyim filtrelenmiş liste
  const filteredReviewQueue = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return reviewQueue.filter((entry) => {
      if (reviewFilter === 'problematic' && entry.status !== 'problematic') return false;
      if (reviewFilter === 'reread' && entry.status !== 'reread') return false;
      if (!q) return true;
      return (
        entry.topic.title.toLowerCase().includes(q) ||
        (entry.subtopic?.title ?? '').toLowerCase().includes(q) ||
        (entry.subtopic?.code ?? '').toLowerCase().includes(q) ||
        entry.item.sectionLabel.toLowerCase().includes(q) ||
        (entry.item.title ?? '').toLowerCase().includes(q) ||
        entry.item.body.toLowerCase().includes(q)
      );
    });
  }, [reviewQueue, reviewFilter, reviewSearch]);

  const filteredPersonalNotes = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return personalNotesList.filter((entry) => {
      if (!q) return true;
      return (
        entry.topic.title.toLowerCase().includes(q) ||
        (entry.subtopic?.title ?? '').toLowerCase().includes(q) ||
        (entry.subtopic?.code ?? '').toLowerCase().includes(q) ||
        entry.noteText.toLowerCase().includes(q)
      );
    });
  }, [personalNotesList, reviewSearch]);

  const handleQuickStatusChange = (
    entityId: string,
    itemKey: string,
    nextStatus: NoteItemStatus,
  ) => {
    setNoteItemMark(entityId, itemKey, nextStatus);
    if (nextStatus === 'understood') {
      notify('Paragraf "Anladım" olarak işaretlendi ve geri dönüş listesinden kaldırıldı.', 'success');
    } else if (nextStatus === 'problematic') {
      notify('Paragraf "Sorunlu" olarak güncellendi.', 'info');
    } else {
      notify('Paragraf "Tekrar Okumam Lazım" olarak güncellendi.', 'info');
    }
  };

  const getFlagStatsForEntity = (entityId: string) => {
    const marks = progress.topicProgress?.[entityId]?.itemMarks ?? {};
    let problematic = 0;
    let reread = 0;
    let understood = 0;
    for (const val of Object.values(marks)) {
      if (val === 'problematic') problematic++;
      else if (val === 'reread') reread++;
      else if (val === 'understood') understood++;
    }
    return {
      problematic,
      reread,
      understood,
      flagged: problematic + reread,
    };
  };

  const INDEX_FILTERS: { id: IndexFilter; label: string }[] = [
    { id: 'all', label: 'Tümü' },
    { id: 'with_summary', label: 'Özeti Hazır' },
    { id: 'flagged', label: 'Geri Dönüşlü' },
    { id: 'unread', label: 'Okunmamış' },
    { id: 'with_note', label: 'Notum Var' },
  ];

  return (
    <div className="space-y-6">
      {/* Üst Başlık ve Mod Seçici */}
      <header
        className="pb-4 space-y-4"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <BookMarked className="w-5 h-5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <h1
                className="text-2xl font-bold font-display tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Ders Notları
              </h1>
            </div>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Konu özetlerini bağımsız bir ders kitabı gibi okuyun, paragraflara tıklayıp durum
              işaretleyin ve geri dönmeniz gereken noktaları tek ekrandan takip edin.
            </p>
          </div>

          {/* Mod Sekmeleri */}
          <div
            className="inline-flex rounded-xl p-1 gap-1 self-start md:self-auto shrink-0"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
            }}
            role="tablist"
            aria-label="Ders Notları görünümü"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'reader'}
              onClick={() => setMode('reader')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              style={{
                backgroundColor: mode === 'reader' ? 'var(--accent-soft)' : 'transparent',
                color: mode === 'reader' ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              Tüm Ders Notları
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'review'}
              onClick={() => setMode('review')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              style={{
                backgroundColor: mode === 'review' ? 'var(--accent-soft)' : 'transparent',
                color: mode === 'review' ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Geri Dönmeliyim</span>
              <span
                className="font-mono-num text-xs"
                style={{
                  color:
                    reviewQueue.length > 0
                      ? mode === 'review'
                        ? 'var(--accent-primary)'
                        : 'var(--status-warn-text)'
                      : 'var(--text-muted)',
                }}
              >
                ({reviewQueue.length})
              </span>
            </button>
          </div>
        </div>

        {/* Sade, Kutusuz İlerleme Şeridi */}
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-mono-num"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>
            Okunan Başlık:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {readStats.readSubtopics}/{readStats.totalSubtopics}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Özeti Hazır:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {readStats.summaryReadyCount}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span style={{ color: 'var(--status-success-text)' }}>
            Anladım: <strong>{globalFlagCounts.understood}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span
            style={{
              color:
                globalFlagCounts.reread > 0 ? 'var(--status-warn-text)' : 'var(--text-muted)',
            }}
          >
            Tekrar Oku: <strong>{globalFlagCounts.reread}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span
            style={{
              color:
                globalFlagCounts.problematic > 0
                  ? 'var(--status-error-text)'
                  : 'var(--text-muted)',
            }}
          >
            Sorunlu: <strong>{globalFlagCounts.problematic}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Kişisel Not:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{personalNotesList.length}</strong>
          </span>
        </div>
      </header>

      {/* MOD 1: BAĞIMSIZ DERS NOTLARI OKUYUCUSU */}
      {mode === 'reader' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Sol Panel: Müfredat ve Not Dizini */}
          <aside
            className={`lg:col-span-4 space-y-3 lg:sticky lg:top-4 ${
              mobileReaderOpen ? 'hidden lg:block' : 'block'
            }`}
            aria-label="Müfredat ve ders notları dizini"
          >
            <div
              className="rounded-xl p-3.5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {/* Arama */}
              <div className="relative">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={indexSearch}
                  onChange={(e) => setIndexSearch(e.target.value)}
                  placeholder="Konu kodu, başlık veya kazanım ara..."
                  className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                {indexSearch && (
                  <button
                    type="button"
                    onClick={() => setIndexSearch('')}
                    aria-label="Aramayı temizle"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Hızlı Filtreler */}
              <div className="flex flex-wrap gap-1.5">
                {INDEX_FILTERS.map((f) => {
                  const active = indexFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setIndexFilter(f.id)}
                      className="min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        border: `1px solid ${
                          active ? 'var(--accent-primary)' : 'var(--border-subtle)'
                        }`,
                        color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {/* Faz ve Ünite Ağacı */}
              <div className="max-h-[68vh] overflow-y-auto pr-1 space-y-4">
                {filteredPhaseGroups.length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Seçili filtre veya arama kriteriyle eşleşen ders notu bulunamadı.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIndexFilter('all');
                        setIndexSearch('');
                      }}
                      className="text-xs font-medium underline cursor-pointer"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      Filtreleri Temizle
                    </button>
                  </div>
                ) : (
                  filteredPhaseGroups.map((group) => (
                    <div key={group.phase} className="space-y-1.5">
                      <div
                        className="px-1 text-[11px] font-semibold tracking-wide uppercase"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {group.phase}
                      </div>
                      <div className="space-y-1">
                        {group.units.map(({ topic, unitMatchesSelf, subtopics }) => {
                          const isSearchingOrFiltered =
                            Boolean(indexSearch.trim()) || indexFilter !== 'all';
                          const isOpen =
                            isSearchingOrFiltered || Boolean(expandedUnits[topic.id]);
                          const unitFlagTotal =
                            getFlagStatsForEntity(topic.id).flagged +
                            subtopics.reduce(
                              (acc, st) => acc + getFlagStatsForEntity(st.id).flagged,
                              0,
                            );
                          const unitReadCount = subtopics.filter(
                            (st) => Boolean(progress.topicProgress?.[st.id]?.summaryRead),
                          ).length;
                          const isUnitSelected =
                            activeTopic?.id === topic.id && !activeSubtopic;

                          return (
                            <div
                              key={topic.id}
                              className="rounded-lg overflow-hidden"
                              style={{
                                backgroundColor: 'var(--bg-elevated)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <div className="flex items-center gap-1 px-2 py-2">
                                <button
                                  type="button"
                                  onClick={() => toggleUnitExpanded(topic.id)}
                                  aria-label={isOpen ? 'Üniteyi daralt' : 'Üniteyi genişlet'}
                                  className="p-1 rounded cursor-pointer shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {isOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (unitMatchesSelf) {
                                      handleSelectEntry(topic.id, undefined);
                                    } else {
                                      toggleUnitExpanded(topic.id);
                                    }
                                  }}
                                  className="flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className="text-xs font-semibold truncate"
                                      style={{
                                        color: isUnitSelected
                                          ? 'var(--accent-primary)'
                                          : 'var(--text-primary)',
                                      }}
                                    >
                                      <span className="font-mono-num mr-1">Ü{topic.order}</span>
                                      {topic.title}
                                    </span>
                                    <span
                                      className="text-[11px] font-mono-num shrink-0"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {unitReadCount}/{subtopics.length}
                                    </span>
                                  </div>
                                  {unitFlagTotal > 0 && (
                                    <div
                                      className="text-[11px] font-mono-num mt-0.5"
                                      style={{ color: 'var(--status-warn-text)' }}
                                    >
                                      {unitFlagTotal} geri dönüş işareti
                                    </div>
                                  )}
                                </button>
                              </div>

                              {isOpen && subtopics.length > 0 && (
                                <div
                                  className="px-2 pb-2 pt-1 space-y-1"
                                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                                >
                                  {subtopics.map((st) => {
                                    const selected = activeSubtopic?.id === st.id;
                                    const hasSummary = Boolean(content.summaries[st.id]);
                                    const rec = progress.topicProgress?.[st.id];
                                    const isRead = Boolean(rec?.summaryRead);
                                    const hasPersonalNote = Boolean(rec?.notes?.trim());
                                    const stFlags = getFlagStatsForEntity(st.id);
                                    const code = st.code ?? `${topic.order}.${st.order}`;

                                    return (
                                      <button
                                        key={st.id}
                                        type="button"
                                        onClick={() => handleSelectEntry(topic.id, st.id)}
                                        className="w-full px-2.5 py-2 rounded-md text-left cursor-pointer transition-colors space-y-1"
                                        style={{
                                          backgroundColor: selected
                                            ? 'var(--accent-soft)'
                                            : 'transparent',
                                        }}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0 flex-1 text-xs leading-snug">
                                            <span
                                              className="font-mono-num font-semibold mr-1.5"
                                              style={{
                                                color: selected
                                                  ? 'var(--accent-primary)'
                                                  : 'var(--text-muted)',
                                              }}
                                            >
                                              {code}
                                            </span>
                                            <span
                                              className={selected ? 'font-semibold' : 'font-medium'}
                                              style={{
                                                color: selected
                                                  ? 'var(--accent-primary)'
                                                  : 'var(--text-primary)',
                                              }}
                                            >
                                              {st.title}
                                            </span>
                                          </div>
                                          {isRead && (
                                            <CheckCircle2
                                              className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                              style={{ color: 'var(--status-success-text)' }}
                                            />
                                          )}
                                        </div>

                                        <div
                                          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          <span>{hasSummary ? 'Özet' : 'Kazanım'}</span>
                                          {stFlags.problematic > 0 && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span
                                                className="font-mono-num font-medium"
                                                style={{ color: 'var(--status-error-text)' }}
                                              >
                                                {stFlags.problematic} sorunlu
                                              </span>
                                            </>
                                          )}
                                          {stFlags.reread > 0 && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span
                                                className="font-mono-num font-medium"
                                                style={{ color: 'var(--status-warn-text)' }}
                                              >
                                                {stFlags.reread} tekrar
                                              </span>
                                            </>
                                          )}
                                          {hasPersonalNote && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span className="inline-flex items-center gap-0.5">
                                                <StickyNote className="w-3 h-3" />
                                                Not
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>

          {/* Sağ Panel: Bağımsız Not Okuyucu */}
          <div
            className={`lg:col-span-8 min-w-0 ${
              mobileReaderOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            {activeTopic ? (
              <TopicSummaryView
                key={activeEntityId}
                topic={activeTopic}
                subtopic={activeSubtopic}
                summary={content.summaries[activeEntityId]}
                onBack={mobileReaderOpen ? () => setMobileReaderOpen(false) : undefined}
                backLabel="Not Dizini"
                onStartTopicTest={(tId, sId) =>
                  triggerStudyAction({
                    type: 'start_topic_test',
                    topicId: tId,
                    subtopicId: sId,
                  })
                }
                onSelectSubtopic={(tId, sId) => handleSelectEntry(tId, sId)}
                highlightItemKey={highlightState?.key ?? null}
                onPrevNext={prevNextNav}
              />
            ) : (
              <div
                className="rounded-xl p-8 text-center space-y-2"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Henüz görüntülenecek bir müfredat başlığı bulunamadı.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MOD 2: GERİ DÖNMELİYİM & KİŞİSEL NOTLAR MERKEZİ */}
      {mode === 'review' && (
        <div className="space-y-5 max-w-4xl">
          {/* Filtre ve Arama Çubuğu */}
          <div
            className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {
                    id: 'all' as ReviewFilter,
                    label: `Tümü (${reviewQueue.length})`,
                  },
                  {
                    id: 'problematic' as ReviewFilter,
                    label: `Sorunlu (${globalFlagCounts.problematic})`,
                  },
                  {
                    id: 'reread' as ReviewFilter,
                    label: `Tekrar Oku (${globalFlagCounts.reread})`,
                  },
                  {
                    id: 'personal_notes' as ReviewFilter,
                    label: `Kişisel Notlarım (${personalNotesList.length})`,
                  },
                ]
              ).map((tab) => {
                const active = reviewFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReviewFilter(tab.id)}
                    className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      border: `1px solid ${
                        active ? 'var(--accent-primary)' : 'var(--border-subtle)'
                      }`,
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={reviewSearch}
                onChange={(e) => setReviewSearch(e.target.value)}
                placeholder="Not veya konu ara..."
                className="w-full min-h-[36px] pl-9 pr-8 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {reviewSearch && (
                <button
                  type="button"
                  onClick={() => setReviewSearch('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* KİŞİSEL NOTLARIM GÖRÜNÜMÜ */}
          {reviewFilter === 'personal_notes' ? (
            filteredPersonalNotes.length === 0 ? (
              <div
                className="rounded-xl p-8 text-center space-y-3"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <FileText
                  className="w-7 h-7 mx-auto"
                  style={{ color: 'var(--text-muted)' }}
                />
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {personalNotesList.length === 0
                      ? 'Henüz kaydedilmiş kişisel ders notunuz yok'
                      : 'Aramanızla eşleşen kişisel not bulunamadı'}
                  </h2>
                  <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
                    Herhangi bir konunun en altındaki Kişisel Ders Notu alanına kendi özetlerinizi
                    veya hatırlatıcılarınızı yazabilirsiniz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('reader')}
                  className="min-h-[38px] px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  Ders Notlarını Aç
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPersonalNotes.map((entry) => {
                  const code = entry.subtopic
                    ? entry.subtopic.code ?? `${entry.topic.order}.${entry.subtopic.order}`
                    : undefined;
                  return (
                    <article
                      key={entry.entityId}
                      className="rounded-xl p-5 space-y-3"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div
                          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span className="font-mono-num">Ünite {entry.topic.order}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {code ? `${code} · ` : ''}
                            {entry.subtopic ? entry.subtopic.title : entry.topic.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectEntry(entry.topic.id, entry.subtopic?.id)}
                          className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          Konu Notunu Aç
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                      <p
                        className="text-sm leading-relaxed whitespace-pre-wrap rounded-lg p-3.5"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {entry.noteText}
                      </p>
                    </article>
                  );
                })}
              </div>
            )
          ) : filteredReviewQueue.length === 0 ? (
            <div
              className="rounded-xl p-8 text-center space-y-3"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <CheckCircle2
                className="w-8 h-8 mx-auto"
                style={{ color: 'var(--status-success-text)' }}
              />
              <div className="space-y-1">
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {reviewQueue.length === 0
                    ? 'Geri dönmeniz gereken işaretli paragraf yok'
                    : 'Bu filtrede eşleşen paragraf bulunamadı'}
                </h2>
                <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
                  Konu özetlerini okurken takıldığınız veya tekrar gözden geçirmek istediğiniz
                  herhangi bir paragrafa tıklayıp <strong>Tekrar Okumam Lazım</strong> veya{' '}
                  <strong>Sorunlu</strong> olarak işaretlediğinizde burada otomatik listelenir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMode('reader')}
                className="min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Ders Notlarını Okumaya Başla
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReviewQueue.map((entry) => {
                const meta = NOTE_STATUS_META[entry.status];
                const StatusIcon = entry.status === 'problematic' ? AlertTriangle : RotateCcw;
                const code = entry.subtopic
                  ? entry.subtopic.code ?? `${entry.topic.order}.${entry.subtopic.order}`
                  : undefined;
                const alternateStatus: NoteItemStatus =
                  entry.status === 'problematic' ? 'reread' : 'problematic';

                return (
                  <article
                    key={`${entry.entityId}::${entry.item.key}`}
                    className="rounded-xl p-5 space-y-3.5"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: `1px solid ${meta.borderVar}`,
                    }}
                  >
                    {/* Üst Breadcrumb & Durum */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div
                        className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span className="font-mono-num">Ünite {entry.topic.order}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {code ? `${code} · ` : ''}
                          {entry.subtopic ? entry.subtopic.title : entry.topic.title}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span style={{ color: 'var(--accent-primary)' }}>
                          {entry.item.sectionLabel}
                        </span>
                      </div>

                      <span
                        className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0"
                        style={{ color: meta.textVar }}
                      >
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                        {meta.label}
                      </span>
                    </div>

                    {/* İşaretlenen Paragraf / Formül İçeriği */}
                    <div
                      className="rounded-lg p-3.5 space-y-2 text-sm leading-relaxed"
                      style={{
                        backgroundColor: meta.bgVar,
                        border: `1px solid ${meta.borderVar}`,
                        color: 'var(--text-primary)',
                      }}
                    >
                      {entry.item.title && entry.item.title !== entry.item.body && (
                        <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {entry.item.title}
                        </div>
                      )}
                      {entry.item.latex && (
                        <div className="py-1 overflow-x-auto">
                          <KaTeXRenderer text={entry.item.latex} blockOnly />
                        </div>
                      )}
                      <div>
                        <KaTeXRenderer text={entry.item.body} />
                      </div>
                      {entry.item.extra && (
                        <div
                          className="pt-2 text-xs"
                          style={{
                            borderTop: '1px solid var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <KaTeXRenderer text={entry.item.extra} />
                        </div>
                      )}
                    </div>

                    {/* Hızlı İşlemler */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickStatusChange(entry.entityId, entry.item.key, 'understood')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          style={{
                            backgroundColor: 'var(--status-success-bg)',
                            border: '1px solid var(--status-success-border)',
                            color: 'var(--status-success-text)',
                          }}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Anladım
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickStatusChange(
                              entry.entityId,
                              entry.item.key,
                              alternateStatus,
                            )
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {alternateStatus === 'problematic' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {alternateStatus === 'problematic'
                            ? 'Sorunlu Yap'
                            : 'Tekrar Oku Yap'}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleSelectEntry(
                            entry.topic.id,
                            entry.subtopic?.id,
                            entry.item.key,
                          )
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Not İçinde Aç
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
