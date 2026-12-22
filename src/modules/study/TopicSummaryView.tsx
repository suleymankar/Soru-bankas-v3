import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookCheck,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  Play,
  RotateCcw,
  Save,
  Target,
  X,
} from 'lucide-react';
import { KaTeXRenderer } from '../../components/KaTeXRenderer';
import { useApp } from '../../context/AppContext';
import { eventBus } from '../../core/eventBus';
import {
  computeTopicNoteStats,
  extractNoteMarkableItems,
  NOTE_STATUS_META,
} from '../../core/noteHelpers';
import type {
  NoteItemStatus,
  SubtopicDefinition,
  TopicDefinition,
  TopicSummary,
} from '../../types';

interface TopicSummaryViewProps {
  topic: TopicDefinition;
  subtopic?: SubtopicDefinition;
  summary?: TopicSummary;
  onBack?: () => void;
  backLabel?: string;
  onStartTopicTest: (topicId: string, subtopicId?: string) => void;
  onSelectSubtopic?: (topicId: string, subtopicId: string) => void;
  highlightItemKey?: string | null;
  onPrevNext?: {
    prevLabel?: string;
    onPrev?: () => void;
    nextLabel?: string;
    onNext?: () => void;
  };
}

const MARK_OPTIONS: {
  status: NoteItemStatus;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { status: 'understood', label: 'Anladım', shortLabel: 'Anladım', icon: CheckCircle2 },
  { status: 'reread', label: 'Tekrar Okumam Lazım', shortLabel: 'Tekrar Oku', icon: RotateCcw },
  { status: 'problematic', label: 'Sorunlu', shortLabel: 'Sorunlu', icon: AlertTriangle },
];

export const TopicSummaryView: React.FC<TopicSummaryViewProps> = ({
  topic,
  subtopic,
  summary,
  onBack,
  backLabel = 'Konulara Dön',
  onStartTopicTest,
  onSelectSubtopic,
  highlightItemKey,
  onPrevNext,
}) => {
  const {
    content,
    progress,
    saveTopicNote,
    setNoteItemMark,
    clearTopicItemMarks,
    notify,
  } = useApp();
  const [revealedCards, setRevealedCards] = useState<Record<string, boolean>>({});
  const [activePickerKey, setActivePickerKey] = useState<string | null>(null);
  const [onlyFlaggedView, setOnlyFlaggedView] = useState<boolean>(false);
  const [spotlightKey, setSpotlightKey] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const entityId = subtopic ? subtopic.id : topic.id;
  const displayTitle = subtopic ? subtopic.title : topic.title;
  const displaySubtitle = subtopic ? subtopic.subtitle : topic.subtitle;
  const estimatedMinutes = subtopic ? subtopic.estimatedMinutes : topic.estimatedMinutes;
  const phaseLabel = subtopic?.phase ?? topic.phase;
  const sourceRef = subtopic?.sourceRef ?? topic.sourceRef;
  const difficultyLabel = subtopic?.difficultyLabel;
  const codeLabel = subtopic ? subtopic.code ?? `${topic.order}.${subtopic.order}` : undefined;

  const topicProg = progress.topicProgress?.[entityId];
  const isRead = Boolean(topicProg?.summaryRead);
  const savedNote = topicProg?.notes ?? '';
  const itemMarks = topicProg?.itemMarks ?? {};
  const [noteDraft, setNoteDraft] = useState<string>(savedNote);

  useEffect(() => {
    setNoteDraft(savedNote);
    setRevealedCards({});
    setOnlyFlaggedView(false);
    setActivePickerKey(null);
  }, [entityId, savedNote]);

  // "Geri Dönmeliyim" kuyruğundan belirli bir paragrafa atlandıysa kaydır ve vurgula
  useEffect(() => {
    if (!highlightItemKey) return;
    setOnlyFlaggedView(false);
    setActivePickerKey(highlightItemKey);
    setSpotlightKey(highlightItemKey);
    const scrollTimer = window.setTimeout(() => {
      const targetEl = containerRef.current?.querySelector(
        `[data-note-item-key="${highlightItemKey}"]`,
      );
      if (targetEl instanceof HTMLElement) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    const clearTimer = window.setTimeout(() => {
      setSpotlightKey(null);
    }, 2600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightItemKey, entityId]);

  const allSubtopics = useMemo(
    () => (Array.isArray(content.subtopics) ? content.subtopics : []),
    [content.subtopics],
  );

  const unitSubtopics = useMemo(
    () =>
      allSubtopics
        .filter((st) => st.topicId === topic.id)
        .sort((a, b) => a.order - b.order),
    [allSubtopics, topic.id],
  );

  const subtopicsByCode = useMemo(() => {
    const map = new Map<string, SubtopicDefinition>();
    for (const st of allSubtopics) {
      if (st.code) {
        map.set(st.code.trim(), st);
      }
    }
    return map;
  }, [allSubtopics]);

  const markableItems = useMemo(
    () => extractNoteMarkableItems(topic, subtopic, summary),
    [topic, subtopic, summary],
  );

  const noteStats = useMemo(
    () => computeTopicNoteStats(markableItems, itemMarks),
    [markableItems, itemMarks],
  );

  const isSubtopicStudied = (subId: string): boolean => {
    if (progress.topicProgress?.[subId]?.summaryRead) return true;
    const qProgress = progress.questionProgress ?? {};
    return content.questions.some(
      (q) => q.status === 'active' && q.subtopicId === subId && (qProgress[q.id]?.attempts ?? 0) > 0,
    );
  };

  const resolvedPrerequisites = useMemo(() => {
    const raw = subtopic?.prerequisites ?? [];
    return raw
      .map((code) => code.trim())
      .filter((code) => code.length > 0 && code.toLowerCase() !== 'yok')
      .map((code) => {
        const match = subtopicsByCode.get(code);
        return {
          code,
          subtopic: match,
          studied: match ? isSubtopicStudied(match.id) : false,
        };
      });
  }, [subtopic?.prerequisites, subtopicsByCode, progress, content.questions]);

  const handleMarkRead = () => {
    eventBus.emit('onSummaryRead', { topicId: entityId });
    notify(`"${displayTitle}" çalışıldı / özet okundu olarak kaydedildi.`, 'success');
  };

  const handleSaveNote = () => {
    saveTopicNote(entityId, noteDraft);
  };

  const toggleCard = (id: string) => {
    setRevealedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelectMark = (itemKey: string, nextStatus: NoteItemStatus | null) => {
    const current = itemMarks[itemKey];
    const resolved = current === nextStatus ? null : nextStatus;
    setNoteItemMark(entityId, itemKey, resolved);
    setActivePickerKey(null);
  };

  const isFlagged = (itemKey: string): boolean => {
    const st = itemMarks[itemKey];
    return st === 'reread' || st === 'problematic';
  };

  const getItemSurfaceStyle = (itemKey: string, defaultBg = 'var(--bg-elevated)'): React.CSSProperties => {
    const st = itemMarks[itemKey];
    const isSpot = spotlightKey === itemKey;
    if (st) {
      const meta = NOTE_STATUS_META[st];
      return {
        backgroundColor: meta.bgVar,
        border: `1px solid ${meta.borderVar}`,
        boxShadow: isSpot ? `0 0 0 2px var(--accent-primary)` : undefined,
      };
    }
    return {
      backgroundColor: defaultBg,
      border: `1px solid ${
        activePickerKey === itemKey || isSpot ? 'var(--accent-primary)' : 'var(--border-subtle)'
      }`,
      boxShadow: isSpot ? `0 0 0 2px var(--accent-primary)` : undefined,
    };
  };

  const renderStatusIndicator = (itemKey: string) => {
    const st = itemMarks[itemKey];
    if (!st) {
      return (
        <span
          className="text-[11px] font-medium whitespace-nowrap shrink-0 transition-opacity"
          style={{ color: 'var(--text-muted)' }}
        >
          İşaretle
        </span>
      );
    }
    const meta = NOTE_STATUS_META[st];
    const Icon =
      st === 'understood' ? CheckCircle2 : st === 'reread' ? RotateCcw : AlertTriangle;
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
        style={{ color: meta.textVar }}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        {meta.shortLabel}
      </span>
    );
  };

  const renderInlinePicker = (itemKey: string) => {
    if (activePickerKey !== itemKey) return null;
    const current = itemMarks[itemKey];
    return (
      <div
        className="mt-2.5 pt-2.5 flex flex-wrap items-center gap-1.5"
        style={{ borderTop: '1px solid var(--border-subtle)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {MARK_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const meta = NOTE_STATUS_META[opt.status];
          const active = current === opt.status;
          return (
            <button
              key={opt.status}
              type="button"
              onClick={() => handleSelectMark(itemKey, opt.status)}
              className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? meta.bgVar : 'var(--bg-card)',
                border: `1px solid ${active ? meta.borderVar : 'var(--border-strong)'}`,
                color: active ? meta.textVar : 'var(--text-primary)',
              }}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {opt.label}
            </button>
          );
        })}
        {current && (
          <button
            type="button"
            onClick={() => handleSelectMark(itemKey, null)}
            className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'transparent',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            Temizle
          </button>
        )}
      </div>
    );
  };

  const hasNoteChanges = noteDraft.trim() !== savedNote.trim();
  const understoodPercent =
    noteStats.totalItems > 0
      ? Math.round((noteStats.understoodCount / noteStats.totalItems) * 100)
      : 0;

  const visibleMentalModels = (summary?.mentalModels ?? [])
    .map((item, idx) => ({ item, idx, key: `mm:${idx}` }))
    .filter(({ key }) => !onlyFlaggedView || isFlagged(key));

  const visibleFormulas = (summary?.keyFormulas ?? [])
    .map((f, idx) => ({ f, idx, key: `fm:${idx}` }))
    .filter(({ key }) => !onlyFlaggedView || isFlagged(key));

  const visibleTableRows = (summary?.comparisonTable?.rows ?? [])
    .map((row, idx) => ({ row, idx, key: `tb:${idx}` }))
    .filter(({ key }) => !onlyFlaggedView || isFlagged(key));

  const visibleTraps = (summary?.osymTraps ?? [])
    .map((trap, idx) => ({ trap, idx, key: `tr:${idx}` }))
    .filter(({ key }) => !onlyFlaggedView || isFlagged(key));

  const visibleQuickChecks = (summary?.quickChecks ?? [])
    .map((card, idx) => ({ card, idx, key: `qc:${idx}` }))
    .filter(({ key }) => !onlyFlaggedView || isFlagged(key));

  let sectionNumber = 0;

  return (
    <div ref={containerRef} className="space-y-6 max-w-4xl">
      {/* Üst Başlık ve Geri Dönüş */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            {backLabel}
          </button>
        ) : (
          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Paragraflara tıklayarak durum işaretleyebilirsiniz
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleMarkRead}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: isRead ? 'var(--status-success-bg)' : 'var(--bg-card)',
              border: `1px solid ${isRead ? 'var(--status-success-border)' : 'var(--border-strong)'}`,
              color: isRead ? 'var(--status-success-text)' : 'var(--text-primary)',
            }}
          >
            {isRead ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <BookCheck className="w-4 h-4 shrink-0" />}
            {isRead
              ? `${summary ? 'Özet Okundu' : 'Çalışıldı'} (${topicProg?.summaryReadCount ?? 1} kez)`
              : summary
                ? 'Özeti Okudum İşaretle'
                : 'Konuyu Çalıştım İşaretle'}
          </button>

          <button
            type="button"
            onClick={() => onStartTopicTest(topic.id, subtopic?.id)}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Play className="w-4 h-4 shrink-0" />
            {subtopic ? 'Konu Testini Başlat' : 'Ünite Testini Başlat'}
          </button>
        </div>
      </div>

      <header className="space-y-2">
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          {phaseLabel && (
            <>
              <span className="font-medium" style={{ color: 'var(--accent-primary)' }}>
                {phaseLabel}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="font-mono-num">
            Ünite {topic.order}: {topic.title}
          </span>
          {codeLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Konu {codeLabel}
              </span>
            </>
          )}
          {difficultyLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{difficultyLabel}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">Tahmini {estimatedMinutes} dk</span>
        </div>

        <h1 className="text-2xl font-bold font-display" style={{ color: 'var(--text-primary)' }}>
          {codeLabel ? `${codeLabel} · ` : ''}
          {displayTitle}
        </h1>
        {displaySubtitle && displaySubtitle !== subtopic?.learningObjectives && (
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {displaySubtitle}
          </p>
        )}
      </header>

      {/* Paragraf Bazlı Anlama Takip Şeridi */}
      {noteStats.totalItems > 0 && (
        <section
          className="rounded-xl p-4 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Paragraf Takibi — Herhangi bir maddeye veya karta tıklayıp durumunu işaretleyin
              </div>
              <div
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono-num"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span style={{ color: 'var(--status-success-text)' }}>
                  Anladım: <strong>{noteStats.understoodCount}</strong>/{noteStats.totalItems}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  style={{
                    color:
                      noteStats.rereadCount > 0 ? 'var(--status-warn-text)' : 'var(--text-muted)',
                  }}
                >
                  Tekrar Oku: <strong>{noteStats.rereadCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span
                  style={{
                    color:
                      noteStats.problematicCount > 0
                        ? 'var(--status-error-text)'
                        : 'var(--text-muted)',
                  }}
                >
                  Sorunlu: <strong>{noteStats.problematicCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  İşaretsiz: {noteStats.unmarkedCount}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {noteStats.needsReviewCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyFlaggedView((prev) => !prev)}
                  className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: onlyFlaggedView ? 'var(--status-warn-bg)' : 'var(--bg-elevated)',
                    border: `1px solid ${
                      onlyFlaggedView ? 'var(--status-warn-border)' : 'var(--border-strong)'
                    }`,
                    color: onlyFlaggedView ? 'var(--status-warn-text)' : 'var(--text-primary)',
                  }}
                >
                  {onlyFlaggedView
                    ? 'Tümünü Göster'
                    : `Sadece Tekrar/Sorunlu (${noteStats.needsReviewCount})`}
                </button>
              )}
              {Object.keys(itemMarks).length > 0 && (
                <button
                  type="button"
                  onClick={() => clearTopicItemMarks(entityId)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: 'transparent',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  İşaretleri Temizle
                </button>
              )}
            </div>
          </div>

          <div
            className="h-1.5 w-full rounded-full overflow-hidden flex"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
            aria-label={`Paragraf anlama oranı %${understoodPercent}`}
          >
            {noteStats.understoodCount > 0 && (
              <div
                style={{
                  width: `${(noteStats.understoodCount / noteStats.totalItems) * 100}%`,
                  backgroundColor: 'var(--status-success-text)',
                }}
              />
            )}
            {noteStats.rereadCount > 0 && (
              <div
                style={{
                  width: `${(noteStats.rereadCount / noteStats.totalItems) * 100}%`,
                  backgroundColor: 'var(--status-warn-text)',
                }}
              />
            )}
            {noteStats.problematicCount > 0 && (
              <div
                style={{
                  width: `${(noteStats.problematicCount / noteStats.totalItems) * 100}%`,
                  backgroundColor: 'var(--status-error-text)',
                }}
              />
            )}
          </div>
        </section>
      )}

      {/* Müfredat Kazanımı, Ön Koşullar ve Kaynak Kartı */}
      <section
        className="rounded-xl p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              {subtopic ? 'Müfredat Kazanımı ve Öğrenme Kapsamı' : 'Ünite Kapsamı ve Müfredat Planı'}
            </h2>
          </div>
          {sourceRef && (
            <div
              className="inline-flex items-center gap-1.5 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <span>Kaynak: {sourceRef}</span>
            </div>
          )}
        </div>

        {subtopic ? (
          <>
            {(!onlyFlaggedView || isFlagged('obj')) && (
              <div
                data-note-item-key="obj"
                role="button"
                tabIndex={0}
                onClick={() => setActivePickerKey((prev) => (prev === 'obj' ? null : 'obj'))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActivePickerKey((prev) => (prev === 'obj' ? null : 'obj'));
                  }
                }}
                className="rounded-lg p-4 text-sm leading-relaxed cursor-pointer transition-colors"
                style={{
                  ...getItemSurfaceStyle('obj'),
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    Öğrenilecek Temel Kavramlar ve Kapsam
                  </span>
                  {renderStatusIndicator('obj')}
                </div>
                <KaTeXRenderer
                  text={
                    subtopic.learningObjectives ||
                    subtopic.subtitle ||
                    'Bu alt konu için kazanım açıklaması henüz tanımlanmadı.'
                  }
                />
                {renderInlinePicker('obj')}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div
                className="rounded-lg p-3 space-y-1"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <Compass className="w-3.5 h-3.5" />
                  <span>Zorluk Düzeyi</span>
                </div>
                <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                  {difficultyLabel ?? 'Standart'}
                </div>
              </div>

              <div
                className="rounded-lg p-3 space-y-1"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <Clock className="w-3.5 h-3.5" />
                  <span>Tahmini Çalışma Süresi</span>
                </div>
                <div
                  className="font-mono-num font-semibold text-sm"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {estimatedMinutes} dakika
                </div>
              </div>

              <div
                className="rounded-lg p-3 space-y-1"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Kaynak Eşleşmesi</span>
                </div>
                <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                  {sourceRef ?? 'Belirtilmedi'}
                </div>
              </div>
            </div>

            {/* Ön Koşul Konular */}
            <div className="space-y-2 pt-1">
              <div
                className="flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                <GitBranch className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                <span>Ön Koşul Konular</span>
              </div>

              {resolvedPrerequisites.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Ön koşul gerektirmez — bu mikro adıma doğrudan başlayabilirsiniz.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {resolvedPrerequisites.map((item) => {
                    const label = item.subtopic
                      ? `${item.code} · ${item.subtopic.title}`
                      : `Konu ${item.code}`;
                    if (item.subtopic && onSelectSubtopic) {
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => onSelectSubtopic(item.subtopic!.topicId, item.subtopic!.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                          style={{
                            backgroundColor: item.studied
                              ? 'var(--status-success-bg)'
                              : 'var(--bg-elevated)',
                            border: `1px solid ${
                              item.studied ? 'var(--status-success-border)' : 'var(--border-strong)'
                            }`,
                            color: item.studied
                              ? 'var(--status-success-text)'
                              : 'var(--text-primary)',
                          }}
                        >
                          {item.studied && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                          <span>{label}</span>
                        </button>
                      );
                    }
                    return (
                      <span
                        key={item.code}
                        className="inline-flex items-center gap-1.5 text-xs font-mono-num"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            {topic.subtitle && (!onlyFlaggedView || isFlagged('obj')) && (
              <div
                data-note-item-key="obj"
                role="button"
                tabIndex={0}
                onClick={() => setActivePickerKey((prev) => (prev === 'obj' ? null : 'obj'))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActivePickerKey((prev) => (prev === 'obj' ? null : 'obj'));
                  }
                }}
                className="rounded-lg p-3.5 text-sm leading-relaxed cursor-pointer transition-colors"
                style={{
                  ...getItemSurfaceStyle('obj'),
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold" style={{ color: 'var(--accent-primary)' }}>
                    Ünite Kapsamı
                  </span>
                  {renderStatusIndicator('obj')}
                </div>
                <KaTeXRenderer text={topic.subtitle} />
                {renderInlinePicker('obj')}
              </div>
            )}

            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Bu ünitede toplam{' '}
              <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                {unitSubtopics.length}
              </strong>{' '}
              mikro adım ve yaklaşık{' '}
              <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                {estimatedMinutes} dk
              </strong>{' '}
              çalışma süresi yer alır.
            </div>
            {unitSubtopics.length > 0 && (
              <div className="space-y-2">
                {unitSubtopics.map((st) => {
                  const studied = isSubtopicStudied(st.id);
                  const stMarks = progress.topicProgress?.[st.id]?.itemMarks ?? {};
                  const stFlagged = Object.values(stMarks).filter(
                    (m) => m === 'problematic' || m === 'reread',
                  ).length;
                  return (
                    <div
                      key={st.id}
                      className="rounded-lg p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className="font-mono-num font-semibold"
                            style={{ color: 'var(--accent-primary)' }}
                          >
                            {st.code ?? `${topic.order}.${st.order}`}
                          </span>
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {st.title}
                          </span>
                          {st.difficultyLabel && (
                            <>
                              <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                                ·
                              </span>
                              <span style={{ color: 'var(--text-muted)' }}>
                                {st.difficultyLabel}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                            ·
                          </span>
                          <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                            {st.estimatedMinutes} dk
                          </span>
                          {studied && (
                            <>
                              <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                                ·
                              </span>
                              <span
                                className="font-medium"
                                style={{ color: 'var(--status-success-text)' }}
                              >
                                Çalışıldı
                              </span>
                            </>
                          )}
                          {stFlagged > 0 && (
                            <>
                              <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                                ·
                              </span>
                              <span
                                className="font-medium font-mono-num"
                                style={{ color: 'var(--status-warn-text)' }}
                              >
                                {stFlagged} geri dönüş
                              </span>
                            </>
                          )}
                        </div>
                        {(st.learningObjectives || st.subtitle) && (
                          <p
                            className="text-xs leading-relaxed"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {st.learningObjectives || st.subtitle}
                          </p>
                        )}
                      </div>
                      {onSelectSubtopic && (
                        <button
                          type="button"
                          onClick={() => onSelectSubtopic(topic.id, st.id)}
                          className="min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer shrink-0 self-start"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          Notu Aç
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Detaylı Ders Özeti Bölümleri (Varsa) */}
      {summary ? (
        <>
          {/* 1. Zihinsel Modeller (Paragraf bazlı tıklanabilir) */}
          {visibleMentalModels.length > 0 && (
            <section
              className="rounded-xl p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                {++sectionNumber}. Temel Zihinsel Modeller
              </h2>
              <div className="space-y-2.5">
                {visibleMentalModels.map(({ item, idx, key }) => (
                  <div
                    key={key}
                    data-note-item-key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActivePickerKey((prev) => (prev === key ? null : key))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActivePickerKey((prev) => (prev === key ? null : key));
                      }
                    }}
                    className="rounded-lg p-3.5 cursor-pointer transition-colors"
                    style={getItemSurfaceStyle(key)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className="flex items-start gap-2.5 text-sm leading-relaxed min-w-0 flex-1"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <span
                          className="font-mono-num text-xs font-semibold mt-0.5 shrink-0"
                          style={{ color: 'var(--accent-primary)' }}
                        >
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <KaTeXRenderer text={item} />
                        </div>
                      </div>
                      {renderStatusIndicator(key)}
                    </div>
                    {renderInlinePicker(key)}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 2. Kritik Formüller */}
          {visibleFormulas.length > 0 && (
            <section
              className="rounded-xl p-5 space-y-4"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                {++sectionNumber}. Sınavda Sık Kullanılan Formüller
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {visibleFormulas.map(({ f, key }) => (
                  <div
                    key={key}
                    data-note-item-key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActivePickerKey((prev) => (prev === key ? null : key))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActivePickerKey((prev) => (prev === key ? null : key));
                      }
                    }}
                    className="rounded-lg p-4 space-y-2 cursor-pointer transition-colors"
                    style={getItemSurfaceStyle(key)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="text-xs font-semibold"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        {f.label}
                      </div>
                      {renderStatusIndicator(key)}
                    </div>
                    <div className="py-1 overflow-x-auto" style={{ color: 'var(--text-primary)' }}>
                      <KaTeXRenderer text={f.latex} blockOnly />
                    </div>
                    {f.note && (
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <KaTeXRenderer text={f.note} />
                      </p>
                    )}
                    {renderInlinePicker(key)}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. Karşılaştırma Tablosu (Satır bazlı tıklanabilir) */}
          {summary.comparisonTable &&
            summary.comparisonTable.headers.length > 0 &&
            visibleTableRows.length > 0 && (
              <section
                className="rounded-xl p-5 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {++sectionNumber}. Hızlı Karşılaştırma Matrisi
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-strong)' }}>
                        {summary.comparisonTable.headers.map((h, idx) => (
                          <th
                            key={idx}
                            className="py-2.5 px-3 text-xs font-semibold"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {h}
                          </th>
                        ))}
                        <th
                          className="py-2.5 px-3 text-xs font-semibold text-right w-28"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Durum
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleTableRows.map(({ row, key }) => {
                        const st = itemMarks[key];
                        const meta = st ? NOTE_STATUS_META[st] : null;
                        return (
                          <React.Fragment key={key}>
                            <tr
                              data-note-item-key={key}
                              onClick={() =>
                                setActivePickerKey((prev) => (prev === key ? null : key))
                              }
                              className="cursor-pointer transition-colors"
                              style={{
                                borderBottom:
                                  activePickerKey === key
                                    ? 'none'
                                    : '1px solid var(--border-subtle)',
                                backgroundColor: meta ? meta.bgVar : 'transparent',
                              }}
                            >
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`py-2.5 px-3 ${cIdx === 0 ? 'font-medium' : ''}`}
                                  style={{
                                    color:
                                      cIdx === 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
                                  }}
                                >
                                  <KaTeXRenderer text={cell} />
                                </td>
                              ))}
                              <td className="py-2.5 px-3 text-right">
                                {renderStatusIndicator(key)}
                              </td>
                            </tr>
                            {activePickerKey === key && (
                              <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                <td
                                  colSpan={summary.comparisonTable.headers.length + 1}
                                  className="px-3 pb-3"
                                >
                                  {renderInlinePicker(key)}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

          {/* 4. ÖSYM Tuzak Avcısı */}
          {visibleTraps.length > 0 && (
            <section
              className="rounded-xl p-5 space-y-3"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                border: '1px solid var(--status-warn-border)',
              }}
            >
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--status-warn-text)' }}
                />
                <h2
                  className="text-base font-semibold"
                  style={{ color: 'var(--status-warn-text)' }}
                >
                  {++sectionNumber}. ÖSYM Tuzak Avcısı
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {visibleTraps.map(({ trap, key }) => (
                  <div
                    key={key}
                    data-note-item-key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActivePickerKey((prev) => (prev === key ? null : key))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActivePickerKey((prev) => (prev === key ? null : key));
                      }
                    }}
                    className="rounded-lg p-3.5 space-y-1.5 cursor-pointer transition-colors"
                    style={getItemSurfaceStyle(key, 'var(--bg-card)')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {trap.title}
                      </div>
                      {renderStatusIndicator(key)}
                    </div>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <KaTeXRenderer text={trap.detail} />
                    </p>
                    {renderInlinePicker(key)}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 5. 30 Saniyelik Hızlı Kendini Yokla Kartları */}
          {visibleQuickChecks.length > 0 && (
            <section
              className="rounded-xl p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                {++sectionNumber}. 30 Saniyelik Hızlı Kendini Yokla
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {visibleQuickChecks.map(({ card, key }) => {
                  const open = Boolean(revealedCards[card.id]);
                  return (
                    <div
                      key={card.id}
                      data-note-item-key={key}
                      role="button"
                      tabIndex={0}
                      onClick={() => setActivePickerKey((prev) => (prev === key ? null : key))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActivePickerKey((prev) => (prev === key ? null : key));
                        }
                      }}
                      className="rounded-lg p-4 space-y-3 flex flex-col justify-between cursor-pointer transition-colors"
                      style={getItemSurfaceStyle(key)}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className="text-sm font-medium leading-relaxed"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <KaTeXRenderer text={card.prompt} />
                          </div>
                          {renderStatusIndicator(key)}
                        </div>
                        {open ? (
                          <div
                            className="p-3 rounded text-xs leading-relaxed"
                            style={{
                              backgroundColor: 'var(--status-success-bg)',
                              border: '1px solid var(--status-success-border)',
                              color: 'var(--status-success-text)',
                            }}
                          >
                            <KaTeXRenderer text={card.answer} />
                          </div>
                        ) : null}
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCard(card.id);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer self-start min-h-[34px]"
                          style={{ color: 'var(--accent-primary)' }}
                        >
                          {open ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {open ? 'Yanıtı Gizle' : 'Yanıtı Göster'}
                        </button>
                        {renderInlinePicker(key)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        <section
          className="rounded-xl p-4 text-xs leading-relaxed"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          Bu başlık için henüz özel formül/tuzak özeti yüklenmemiş. Yukarıdaki resmi müfredat
          kazanımına tıklayarak durumunu işaretleyebilir, aşağıya kendi çalışma notlarınızı
          ekleyebilirsiniz.
        </section>
      )}

      {/* Kişisel Çalışma Notları (Notlarım) */}
      <section
        className="rounded-xl p-5 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Kişisel Çalışma Notum
            </h2>
          </div>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Cihazınıza ve giriş yaptıysanız hesabınıza kaydedilir
          </span>
        </div>

        <textarea
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          rows={4}
          placeholder="Bu konuyla ilgili formül hatırlatmaları, kaynak sayfa notları veya tekrar etmek istediğiniz noktaları yazın..."
          className="w-full rounded-lg p-3 text-sm leading-relaxed resize-y"
          style={{
            backgroundColor: 'var(--bg-input)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {hasNoteChanges
              ? 'Kaydedilmemiş değişiklik var.'
              : savedNote
                ? 'Notunuz güncel.'
                : 'Henüz not eklenmedi.'}
          </span>
          <button
            type="button"
            onClick={handleSaveNote}
            disabled={!hasNoteChanges}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            Notu Kaydet
          </button>
        </div>
      </section>

      {/* Müstakil Ders Notları Modunda Önceki / Sonraki Konu Gezinmesi */}
      {onPrevNext && (onPrevNext.onPrev || onPrevNext.onNext) && (
        <div
          className="pt-2 flex flex-wrap items-center justify-between gap-3"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          {onPrevNext.onPrev ? (
            <button
              type="button"
              onClick={onPrevNext.onPrev}
              className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 cursor-pointer max-w-[46%]"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="truncate">{onPrevNext.prevLabel ?? 'Önceki Konu'}</span>
            </button>
          ) : (
            <div />
          )}
          {onPrevNext.onNext && (
            <button
              type="button"
              onClick={onPrevNext.onNext}
              className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 cursor-pointer max-w-[46%]"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span className="truncate">{onPrevNext.nextLabel ?? 'Sonraki Konu'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
