import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Shield,
  Upload,
  UserCog,
  Users,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { fileAdapter } from '../../adapters';
import {
  fetchAdminCloudAnalytics,
  pushAdminTelemetryBulk,
  updateCloudUserPermissions,
  type AdminCloudAnalyticsSnapshot,
  type AdminUserStatRow,
} from '../../adapters/firebaseSync';
import { Modal } from '../../components/Modal';
import { useApp } from '../../context/AppContext';
import { calculateDynamicDifficulty, getCalibrationStatus } from '../../core/poolEngine';
import {
  applyTelemetryImport,
  buildTelemetryJsonTemplate,
  parseTelemetryJsonText,
  type ParsedTelemetryImportResult,
  type TelemetryImportMode,
} from '../../core/telemetryImporter';
import { formatCloudErrorMessage, isBootstrappedAdminEmail } from '../../firebase';
import type { OptionKey, QuestionStatus, UserRole, UserTier } from '../../types';

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D', 'E'];

type AnalyticsSubTab = 'users' | 'questions';
type UserFilterMode = 'all' | 'solvers' | 'non_solvers' | 'active_7d' | 'staff';
type UserSortKey = 'solved' | 'newest' | 'accuracy' | 'time';
type QuestionSortKey = 'attempts' | 'errorRate' | 'avgTime' | 'id';

function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return '0 dk';
  if (safe < 60) return `${safe} sn`;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h > 0) return m > 0 ? `${h} sa ${m} dk` : `${h} sa`;
  return `${m} dk`;
}

function formatDateTR(iso?: string): string {
  if (!iso) return '—';
  try {
    const normalized = iso.length === 10 ? `${iso}T12:00:00Z` : iso;
    return new Date(normalized).toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

export const AdminAnalyticsPanel: React.FC<{
  onEditQuestion: (questionId: string) => void;
}> = ({ onEditQuestion }) => {
  const {
    content,
    telemetry,
    updateTelemetry,
    preferences,
    firebaseUser,
    cloudRole,
    notify,
    appendAuditLog,
  } = useApp();

  const [snapshot, setSnapshot] = useState<AdminCloudAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<AnalyticsSubTab>('users');

  // Kullanıcı filtreleri
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilterMode>('all');
  const [userSort, setUserSort] = useState<UserSortKey>('solved');

  // Üye yetkilendirme modal state
  const [editingUser, setEditingUser] = useState<AdminUserStatRow | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('student');
  const [editTier, setEditTier] = useState<UserTier>('free');
  const [editStatus, setEditStatus] = useState<'active' | 'restricted'>('active');
  const [savingUserPerms, setSavingUserPerms] = useState(false);

  // Soru istatistiği JSON içe aktarım modal state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRawJson, setImportRawJson] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importParsed, setImportParsed] = useState<ParsedTelemetryImportResult | null>(null);
  const [importMode, setImportMode] = useState<TelemetryImportMode>('replace_matched');
  const [importIncludeUnmatched, setImportIncludeUnmatched] = useState(true);
  const [importingTelemetry, setImportingTelemetry] = useState(false);
  const telemetryFileInputRef = useRef<HTMLInputElement | null>(null);

  // Soru istatistiği filtreleri
  const [qSearch, setQSearch] = useState('');
  const [qSubjectFilter, setQSubjectFilter] = useState('all');
  const [qTopicFilter, setQTopicFilter] = useState('all');
  const [qStatusFilter, setQStatusFilter] = useState<'all' | QuestionStatus>('all');
  const [qOnlySolved, setQOnlySolved] = useState(false);
  const [qSort, setQSort] = useState<QuestionSortKey>('attempts');

  const isCloudAdmin = Boolean(firebaseUser && cloudRole === 'admin');
  const policy = preferences.poolPolicy;

  const openUserPermissionModal = (u: AdminUserStatRow) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditTier(u.tier);
    setEditStatus(u.status);
  };

  const handleSaveUserPermissions = async () => {
    if (!editingUser || !firebaseUser || !isCloudAdmin) return;
    setSavingUserPerms(true);
    try {
      await updateCloudUserPermissions({
        adminUid: firebaseUser.uid,
        targetUserId: editingUser.userId,
        targetEmail: editingUser.email,
        role: editRole,
        tier: editTier,
        status: editStatus,
      });

      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.userId === editingUser.userId
                  ? {
                      ...u,
                      role: editRole,
                      tier: editTier,
                      status: editStatus,
                      updatedAt: new Date().toISOString(),
                    }
                  : u,
              ),
            }
          : prev,
      );

      const roleLabel =
        editRole === 'admin' ? 'Admin' : editRole === 'moderator' ? 'Moderatör' : 'Öğrenci';
      const tierLabel = editTier === 'premium' ? 'Premium' : 'Ücretsiz';
      const statusLabel = editStatus === 'restricted' ? 'Kısıtlı' : 'Aktif';

      appendAuditLog(
        'UYE_YETKILENDIRME',
        editingUser.email,
        `Rol: ${roleLabel}, Paket: ${tierLabel}, Durum: ${statusLabel}`,
      );
      notify(
        `${editingUser.username} için yetki ayarları güncellendi (${roleLabel} · ${tierLabel}).`,
        'success',
      );
      setEditingUser(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Yetki ayarları kaydedilemedi.';
      notify(msg, 'error');
    } finally {
      setSavingUserPerms(false);
    }
  };

  const loadCloudAnalytics = useCallback(
    async (forceRefresh = false) => {
      if (!isCloudAdmin) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await fetchAdminCloudAnalytics(forceRefresh);
        setSnapshot(data);
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Bulut istatistikleri okunamadı.';
        const friendly = formatCloudErrorMessage(rawMsg) ?? rawMsg;
        setErrorMsg(friendly);
        notify(`İstatistikler yüklenemedi: ${friendly}`, 'warning');
      } finally {
        setLoading(false);
      }
    },
    [isCloudAdmin, notify],
  );

  useEffect(() => {
    if (isCloudAdmin) {
      void loadCloudAnalytics(false);
    }
  }, [isCloudAdmin, loadCloudAnalytics]);

  // Soru telemetrisi: canlı bulut varsa onu, yoksa yerel önbelleği kullan
  const mergedTelemetryMap = useMemo(() => {
    return {
      ...(telemetry.questionTelemetry ?? {}),
      ...(snapshot?.questionTelemetry ?? {}),
    };
  }, [snapshot?.questionTelemetry, telemetry.questionTelemetry]);

  const subjectsById = useMemo(
    () => new Map(content.subjects.map((s) => [s.id, s])),
    [content.subjects],
  );
  const topicsById = useMemo(
    () => new Map(content.topics.map((t) => [t.id, t])),
    [content.topics],
  );
  const feedbackCountByQuestion = useMemo(() => {
    const map = new Map<string, number>();
    for (const fb of telemetry.feedbacks ?? []) {
      map.set(fb.questionId, (map.get(fb.questionId) ?? 0) + 1);
    }
    return map;
  }, [telemetry.feedbacks]);

  // Tüm soru istatistik satırları
  const allQuestionStatRows = useMemo(() => {
    return content.questions.map((q) => {
      const tel = mergedTelemetryMap[q.id];
      const attempts = tel?.totalAttempts ?? 0;
      const correctCount = tel?.correctCount ?? 0;
      const wrongCount = tel?.wrongCount ?? 0;
      const errorRate = attempts > 0 ? Math.round((wrongCount / attempts) * 100) : 0;
      const accuracyRate = attempts > 0 ? Math.round((correctCount / attempts) * 100) : null;
      const calcDiff = calculateDynamicDifficulty(tel, policy);
      const calibration = getCalibrationStatus(tel, policy);
      const dist = tel?.optionDistribution ?? { A: 0, B: 0, C: 0, D: 0, E: 0 };

      return {
        question: q,
        subjectName: subjectsById.get(q.subjectId)?.name ?? q.subjectId,
        topicTitle: topicsById.get(q.topicId)?.title ?? q.topicId,
        attempts,
        correctCount,
        wrongCount,
        errorRate,
        accuracyRate,
        calcDiff,
        calibration,
        optionDistribution: dist,
        hintUsedCount: tel?.hintUsedCount ?? 0,
        avgTimeSeconds: tel?.avgTimeSeconds ?? 0,
        feedbackCount: feedbackCountByQuestion.get(q.id) ?? 0,
      };
    });
  }, [
    content.questions,
    feedbackCountByQuestion,
    mergedTelemetryMap,
    policy,
    subjectsById,
    topicsById,
  ]);

  const filteredUsers = useMemo(() => {
    const base = snapshot?.users ?? [];
    const term = userSearch.trim().toLowerCase();
    const filtered = base.filter((u) => {
      if (userFilter === 'solvers' && !u.hasSolvedAny) return false;
      if (userFilter === 'non_solvers' && u.hasSolvedAny) return false;
      if (userFilter === 'active_7d' && u.last7dSolved <= 0) return false;
      if (userFilter === 'staff' && u.role === 'student') return false;
      if (term) {
        const hay = `${u.username} ${u.email} ${u.role} ${u.userId}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (userSort === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (userSort === 'accuracy') return (b.accuracyPercent ?? -1) - (a.accuracyPercent ?? -1);
      if (userSort === 'time') return b.timeSpentSeconds - a.timeSpentSeconds;
      return b.totalSolved - a.totalSolved;
    });
  }, [snapshot?.users, userFilter, userSearch, userSort]);

  const filteredQuestions = useMemo(() => {
    const term = qSearch.trim().toLowerCase();
    const filtered = allQuestionStatRows.filter((row) => {
      if (qSubjectFilter !== 'all' && row.question.subjectId !== qSubjectFilter) return false;
      if (qTopicFilter !== 'all' && row.question.topicId !== qTopicFilter) return false;
      if (qStatusFilter !== 'all' && row.question.status !== qStatusFilter) return false;
      if (qOnlySolved && row.attempts === 0) return false;
      if (term) {
        const hay =
          `${row.question.id} ${row.topicTitle} ${row.subjectName} ${row.question.stem}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (qSort === 'errorRate') {
        if (b.errorRate !== a.errorRate) return b.errorRate - a.errorRate;
        return b.attempts - a.attempts;
      }
      if (qSort === 'avgTime') return b.avgTimeSeconds - a.avgTimeSeconds;
      if (qSort === 'id') return a.question.id.localeCompare(b.question.id);
      return b.attempts - a.attempts;
    });
  }, [
    allQuestionStatRows,
    qOnlySolved,
    qSearch,
    qSort,
    qStatusFilter,
    qSubjectFilter,
    qTopicFilter,
  ]);

  const totalQuestionAttemptsGlobal = useMemo(
    () => allQuestionStatRows.reduce((acc, r) => acc + r.attempts, 0),
    [allQuestionStatRows],
  );
  const solvedQuestionsGlobalCount = useMemo(
    () => allQuestionStatRows.filter((r) => r.attempts > 0).length,
    [allQuestionStatRows],
  );

  // Excel (.xlsx) 3 Sekmeli Tam Rapor İndir
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const nowStr = new Date().toISOString().slice(0, 10);

    const summaryRows = [
      { Metrik: 'Rapor Tarihi', Deger: new Date().toLocaleString('tr-TR') },
      { Metrik: 'Toplam Kayıtlı Üye', Deger: snapshot?.totalRegisteredUsers ?? 0 },
      { Metrik: 'Soru Çözen Üye Sayısı', Deger: snapshot?.activeSolversCount ?? 0 },
      {
        Metrik: 'Soru Çözme Dönüşüm Oranı (%)',
        Deger:
          snapshot && snapshot.totalRegisteredUsers > 0
            ? Math.round((snapshot.activeSolversCount / snapshot.totalRegisteredUsers) * 100)
            : 0,
      },
      { Metrik: 'Bugün Aktif Üye', Deger: snapshot?.activeTodayUsers ?? 0 },
      { Metrik: 'Son 7 Günde Aktif Üye', Deger: snapshot?.activeLast7dUsers ?? 0 },
      { Metrik: 'Son 30 Günde Aktif Üye', Deger: snapshot?.activeLast30dUsers ?? 0 },
      {
        Metrik: 'Toplam Platform Soru Çözümü',
        Deger: snapshot?.totalPlatformAttempts ?? totalQuestionAttemptsGlobal,
      },
      { Metrik: 'Toplam Doğru', Deger: snapshot?.totalPlatformCorrect ?? 0 },
      { Metrik: 'Toplam Yanlış', Deger: snapshot?.totalPlatformWrong ?? 0 },
      {
        Metrik: 'Genel Başarı Oranı (%)',
        Deger: snapshot?.platformAccuracyPercent ?? 0,
      },
      {
        Metrik: 'Toplam Çalışma Süresi (dk)',
        Deger: Math.round((snapshot?.totalPlatformStudySeconds ?? 0) / 60),
      },
      { Metrik: 'Toplam Soru Havuzu', Deger: allQuestionStatRows.length },
      { Metrik: 'En Az 1 Kez Çözülen Soru', Deger: solvedQuestionsGlobalCount },
    ];

    const userExportRows = (snapshot?.users ?? []).map((u) => ({
      Kullanici_ID: u.userId,
      Kullanici_Adi: u.username,
      Eposta: u.email,
      Rol: u.role,
      Paket: u.tier,
      Hesap_Durumu: u.status,
      Soru_Cozdu_Mu: u.hasSolvedAny ? 'Evet' : 'Hayır',
      Toplam_Cozulen: u.totalSolved,
      Tekil_Soru: u.uniqueQuestionsSolved,
      Dogru: u.correctCount,
      Yanlis: u.wrongCount,
      Basari_Yuzde: u.accuracyPercent ?? '',
      KPSS_Net: u.kpssNet,
      Bugun_Cozulen: u.todaySolved,
      Son_7_Gun: u.last7dSolved,
      Son_30_Gun: u.last30dSolved,
      Aktif_Gun: u.activeDays,
      Guncel_Seri: u.currentStreak,
      En_Uzun_Seri: u.longestStreak,
      Calisma_Suresi_Dakika: Number((u.timeSpentSeconds / 60).toFixed(1)),
      Kayit_Tarihi: u.createdAt.slice(0, 10),
      Son_Aktiflik: u.lastActiveDate ?? '',
    }));

    const questionExportRows = allQuestionStatRows.map((r) => ({
      Soru_ID: r.question.id,
      Ders: r.subjectName,
      Unite: r.topicTitle,
      Durum: r.question.status,
      Dogru_Sik: r.question.correctOption,
      Baslangic_Zorluk: r.question.initialDifficulty,
      Dinamik_Zorluk: r.calcDiff,
      Kalibrasyon: r.calibration,
      Toplam_Cozum: r.attempts,
      Dogru: r.correctCount,
      Yanlis: r.wrongCount,
      Basari_Yuzde: r.accuracyRate ?? '',
      Hata_Yuzde: r.attempts > 0 ? r.errorRate : '',
      Sik_A: r.optionDistribution.A,
      Sik_B: r.optionDistribution.B,
      Sik_C: r.optionDistribution.C,
      Sik_D: r.optionDistribution.D,
      Sik_E: r.optionDistribution.E,
      Ipucu_Kullanim: r.hintUsedCount,
      Ort_Sure_Sn: r.avgTimeSeconds,
      Bildirim_Sayisi: r.feedbackCount,
      Soru_Koku: r.question.stem.slice(0, 220),
    }));

    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    const wsUsers = XLSX.utils.json_to_sheet(
      userExportRows.length > 0
        ? userExportRows
        : [{ Bilgi: 'Bulut yönetici oturumu açıldığında kullanıcı listesi doldurulur.' }],
    );
    const wsQuestions = XLSX.utils.json_to_sheet(questionExportRows);

    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ozet');
    XLSX.utils.book_append_sheet(wb, wsUsers, 'Kullanici_Istatistikleri');
    XLSX.utils.book_append_sheet(wb, wsQuestions, 'Soru_Istatistikleri');

    const arrayBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([arrayBuf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fileAdapter.downloadBlob(`AkademikPusula-Istatistik-Raporu-${nowStr}.xlsx`, blob);
    appendAuditLog(
      'ISTATISTIK_DISA_AKTAR',
      'xlsx',
      `${userExportRows.length} kullanıcı ve ${questionExportRows.length} soru istatistiği indirildi.`,
    );
    notify('Kullanıcı ve soru istatistikleri Excel (.xlsx) olarak indirildi.', 'success');
  };

  // JSON Tam Rapor İndir
  const handleExportJson = () => {
    const nowStr = new Date().toISOString().slice(0, 10);
    const payload = {
      exportedAt: new Date().toISOString(),
      summary: snapshot
        ? {
            totalRegisteredUsers: snapshot.totalRegisteredUsers,
            activeSolversCount: snapshot.activeSolversCount,
            activeTodayUsers: snapshot.activeTodayUsers,
            activeLast7dUsers: snapshot.activeLast7dUsers,
            activeLast30dUsers: snapshot.activeLast30dUsers,
            totalPlatformAttempts: snapshot.totalPlatformAttempts,
            totalPlatformCorrect: snapshot.totalPlatformCorrect,
            totalPlatformWrong: snapshot.totalPlatformWrong,
            platformAccuracyPercent: snapshot.platformAccuracyPercent,
            totalPlatformStudySeconds: snapshot.totalPlatformStudySeconds,
          }
        : null,
      users: snapshot?.users ?? [],
      questions: allQuestionStatRows.map((r) => ({
        questionId: r.question.id,
        subjectId: r.question.subjectId,
        subjectName: r.subjectName,
        topicId: r.question.topicId,
        topicTitle: r.topicTitle,
        status: r.question.status,
        correctOption: r.question.correctOption,
        initialDifficulty: r.question.initialDifficulty,
        calculatedDifficulty: r.calcDiff,
        calibration: r.calibration,
        attempts: r.attempts,
        correctCount: r.correctCount,
        wrongCount: r.wrongCount,
        accuracyPercent: r.accuracyRate,
        errorPercent: r.attempts > 0 ? r.errorRate : null,
        optionDistribution: r.optionDistribution,
        hintUsedCount: r.hintUsedCount,
        avgTimeSeconds: r.avgTimeSeconds,
        feedbackCount: r.feedbackCount,
      })),
    };
    fileAdapter.downloadJson(`AkademikPusula-Istatistik-Raporu-${nowStr}.json`, payload);
    appendAuditLog(
      'ISTATISTIK_DISA_AKTAR',
      'json',
      `${snapshot?.users.length ?? 0} kullanıcı ve ${allQuestionStatRows.length} soru istatistiği JSON indirildi.`,
    );
    notify('Kullanıcı ve soru istatistikleri JSON olarak indirildi.', 'success');
  };

  const openImportModal = () => {
    setImportModalOpen(true);
    setImportRawJson('');
    setImportFileName(null);
    setImportParsed(null);
    setImportMode('replace_matched');
    setImportIncludeUnmatched(true);
  };

  const handleSelectTelemetryJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await fileAdapter.readTextFile(file);
      setImportFileName(file.name);
      setImportRawJson(text);
      const parsed = parseTelemetryJsonText(text, content.questions, policy);
      setImportParsed(parsed);
    } catch {
      notify('JSON dosyası okunamadı.', 'error');
    } finally {
      if (telemetryFileInputRef.current) telemetryFileInputRef.current.value = '';
    }
  };

  const handleParsePastedTelemetryJson = () => {
    setImportFileName(null);
    const parsed = parseTelemetryJsonText(importRawJson, content.questions, policy);
    setImportParsed(parsed);
  };

  const handleDownloadTelemetryTemplate = () => {
    fileAdapter.downloadJson(
      'AkademikPusula-Soru-Istatistikleri-Sablonu.json',
      buildTelemetryJsonTemplate(content.questions),
    );
    notify('Örnek soru istatistikleri JSON şablonu indirildi.', 'info');
  };

  const handleApplyTelemetryImport = async () => {
    if (!importParsed || importParsed.errors.length > 0 || importParsed.items.length === 0) return;

    const { nextMap, changedRecords } = applyTelemetryImport({
      existingMap: mergedTelemetryMap,
      parsed: importParsed,
      mode: importMode,
      includeUnmatched: importIncludeUnmatched,
      policy,
    });

    if (changedRecords.length === 0) {
      notify(
        'Uygulanacak eşleşen soru istatistiği bulunamadı. Bankada olmayan soru ID’lerini de dahil etme seçeneğini açabilirsiniz.',
        'warning',
      );
      return;
    }

    setImportingTelemetry(true);
    try {
      updateTelemetry((prev) => ({
        ...prev,
        questionTelemetry: nextMap,
        updatedAt: new Date().toISOString(),
      }));

      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              questionTelemetry: {
                ...(prev.questionTelemetry ?? {}),
                ...nextMap,
              },
            }
          : prev,
      );

      let cloudSummary = 'yerel olarak kaydedildi';
      if (isCloudAdmin) {
        const res = await pushAdminTelemetryBulk(changedRecords);
        cloudSummary = `${res.uploadedCount} soru istatistiği Firebase bulutuna yazıldı`;
        void loadCloudAnalytics(true);
      }

      const modeLabel = importMode === 'accumulate' ? 'Kümülatif Birleştirme' : 'Yedek Üzerine Yazma';
      appendAuditLog(
        'ISTATISTIK_ICE_AKTAR',
        `${changedRecords.length} soru`,
        `${modeLabel} (${importFileName ?? 'JSON metni'}): ${cloudSummary}.`,
      );
      notify(
        `${changedRecords.length} sorunun istatistiği içe aktarıldı (${cloudSummary}).`,
        'success',
      );
      setImportModalOpen(false);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Buluta aktarım başarısız oldu.';
      const friendly = formatCloudErrorMessage(rawMsg) ?? rawMsg;
      notify(
        `İstatistikler bu cihazda uygulandı ancak bulut kaydında sorun oluştu: ${friendly}`,
        'warning',
      );
    } finally {
      setImportingTelemetry(false);
    }
  };

  const solverRate =
    snapshot && snapshot.totalRegisteredUsers > 0
      ? Math.round((snapshot.activeSolversCount / snapshot.totalRegisteredUsers) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Üst Bulut Durum ve Dışa Aktarma Çubuğu */}
      <section
        className="rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Üye, Aktif Çözücü ve Soru İstatistik Merkezi
            </h2>
          </div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Siteye üye olan ve soru çözen kullanıcıları canlı olarak takip edin; tüm kullanıcı ve
            soru istatistiklerini Excel/JSON indirin veya JSON yedeğinden geri yükleyin.
          </p>
          {snapshot && (
            <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
              Son bulut güncellemesi: {new Date(snapshot.fetchedAt).toLocaleTimeString('tr-TR')}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCloudAnalytics(true)}
            disabled={!isCloudAdmin || loading}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Yükleniyor...' : 'Buluttan Yenile'}
          </button>

          <button
            type="button"
            onClick={openImportModal}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-primary)',
              color: 'var(--accent-primary)',
            }}
          >
            <Upload className="w-3.5 h-3.5" />
            JSON İçe Aktar
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
            }}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel İndir (.xlsx)
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            JSON İndir
          </button>
        </div>
      </section>

      {!isCloudAdmin && (
        <div
          className="rounded-xl p-4 flex items-start gap-3 text-xs"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            border: '1px solid var(--status-warn-border)',
            color: 'var(--status-warn-text)',
          }}
        >
          <Cloud className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">Canlı Üye İstatistikleri İçin Yönetici Google Girişi Gerekli</div>
            <p style={{ color: 'var(--text-primary)' }}>
              Kayıtlı kullanıcı sayısı ve üye bazlı çözüm verileri Firestore güvenliği gereği
              yalnızca bulut yönetici hesabıyla oturum açıldığında okunur. Aşağıda yerel soru
              telemetrisini inceleyebilir veya yönetici hesabınızla giriş yapıp yenileyebilirsiniz.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          className="rounded-xl p-4 flex items-start gap-2.5 text-xs"
          style={{
            backgroundColor: 'var(--status-error-bg)',
            border: '1px solid var(--status-error-border)',
            color: 'var(--status-error-text)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 6 Platform Özet Kartı */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div
          className="rounded-xl p-4 space-y-1"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Toplam Kayıtlı Üye
          </div>
          <div className="text-2xl font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
            {snapshot ? snapshot.totalRegisteredUsers : '—'}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Google ile üye olanlar
          </div>
        </div>

        <div
          className="rounded-xl p-4 space-y-1"
          style={{
            backgroundColor: 'var(--status-success-bg)',
            border: '1px solid var(--status-success-border)',
          }}
        >
          <div className="text-xs font-medium" style={{ color: 'var(--status-success-text)' }}>
            Soru Çözen Üye
          </div>
          <div
            className="text-2xl font-bold font-mono-num"
            style={{ color: 'var(--status-success-text)' }}
          >
            {snapshot ? snapshot.activeSolversCount : '—'}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {snapshot ? `Üyelerin %${solverRate}'i soru çözdü` : 'Bulut verisi bekleniyor'}
          </div>
        </div>

        <div
          className="rounded-xl p-4 space-y-1"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Son 7 Gün Aktif
          </div>
          <div className="text-2xl font-bold font-mono-num" style={{ color: 'var(--accent-primary)' }}>
            {snapshot ? snapshot.activeLast7dUsers : '—'}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {snapshot
              ? `Bugün: ${snapshot.activeTodayUsers} · 30g: ${snapshot.activeLast30dUsers}`
              : '—'}
          </div>
        </div>

        <div
          className="rounded-xl p-4 space-y-1"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Toplam Çözüm
          </div>
          <div className="text-2xl font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
            {snapshot ? snapshot.totalPlatformAttempts : totalQuestionAttemptsGlobal}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {solvedQuestionsGlobalCount}/{allQuestionStatRows.length} soru çözüldü
          </div>
        </div>

        <div
          className="rounded-xl p-4 space-y-1"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Platform Başarısı
          </div>
          <div className="text-2xl font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
            {snapshot?.platformAccuracyPercent !== null && snapshot?.platformAccuracyPercent !== undefined
              ? `%${snapshot.platformAccuracyPercent}`
              : '—'}
          </div>
          <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
            {snapshot ? (
              <>
                <span style={{ color: 'var(--status-success-text)' }}>
                  {snapshot.totalPlatformCorrect}D
                </span>
                {' / '}
                <span style={{ color: 'var(--status-error-text)' }}>
                  {snapshot.totalPlatformWrong}Y
                </span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>

        <div
          className="rounded-xl p-4 space-y-1"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Toplam Çalışma Süresi
          </div>
          <div className="text-2xl font-bold font-mono-num" style={{ color: 'var(--text-primary)' }}>
            {snapshot ? formatDurationCompact(snapshot.totalPlatformStudySeconds) : '—'}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Tüm üyeler toplamı
          </div>
        </div>
      </section>

      {/* Alt Sekmeler: Kullanıcı İstatistikleri vs Tüm Soru İstatistikleri */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          style={{
            backgroundColor: subTab === 'users' ? 'var(--accent-primary)' : 'var(--bg-card)',
            border: `1px solid ${subTab === 'users' ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
            color: subTab === 'users' ? 'var(--accent-contrast)' : 'var(--text-secondary)',
          }}
        >
          <Users className="w-3.5 h-3.5" />
          Üye İstatistikleri ({snapshot?.users.length ?? 0})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('questions')}
          className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          style={{
            backgroundColor: subTab === 'questions' ? 'var(--accent-primary)' : 'var(--bg-card)',
            border: `1px solid ${subTab === 'questions' ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
            color: subTab === 'questions' ? 'var(--accent-contrast)' : 'var(--text-secondary)',
          }}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Tüm Soru İstatistikleri ({allQuestionStatRows.length})
        </button>
      </div>

      {/* SEKME 1: KULLANICI İSTATİSTİKLERİ */}
      {subTab === 'users' && (
        <section
          className="rounded-xl overflow-hidden"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div
            className="p-4 flex flex-wrap items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Kullanıcı adı veya e-posta ara..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Üye filtresi"
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value as UserFilterMode)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="all">Tüm Üyeler</option>
                <option value="solvers">Soru Çözenler</option>
                <option value="non_solvers">Henüz Soru Çözmeyenler</option>
                <option value="active_7d">Son 7 Günde Aktif</option>
                <option value="staff">Yönetici & Moderatörler</option>
              </select>

              <select
                aria-label="Üye sıralaması"
                value={userSort}
                onChange={(e) => setUserSort(e.target.value as UserSortKey)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="solved">En Çok Soru Çözen</option>
                <option value="newest">En Yeni Üye</option>
                <option value="accuracy">En Yüksek Başarı %</option>
                <option value="time">En Uzun Çalışma Süresi</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="py-3 px-4 font-semibold">Üye / Yetki</th>
                  <th className="py-3 px-3 font-semibold">Çözüm Durumu</th>
                  <th className="py-3 px-3 font-semibold text-right">Çözülen (Tekil)</th>
                  <th className="py-3 px-3 font-semibold text-right">D / Y</th>
                  <th className="py-3 px-3 font-semibold text-right">Başarı</th>
                  <th className="py-3 px-3 font-semibold text-right">Son 7g / 30g</th>
                  <th className="py-3 px-3 font-semibold text-right">Süre</th>
                  <th className="py-3 px-3 font-semibold text-right">Kayıt / Son Aktiflik</th>
                  <th className="py-3 px-4 font-semibold text-right">Yetkilendirme</th>
                </tr>
              </thead>
              <tbody>
                {loading && !snapshot ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                      Buluttan üye istatistikleri yükleniyor...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                      Seçili filtreye uyan kayıtlı kullanıcı bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const roleLabel =
                      u.role === 'admin'
                        ? 'Admin'
                        : u.role === 'moderator'
                          ? 'Moderatör'
                          : 'Öğrenci';
                    return (
                      <tr
                        key={u.userId}
                        style={{ borderBottom: '1px solid var(--border-subtle)' }}
                      >
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {u.username}
                            </span>
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                              style={{
                                backgroundColor:
                                  u.role === 'admin'
                                    ? 'var(--accent-soft)'
                                    : u.role === 'moderator'
                                      ? 'var(--status-warn-bg)'
                                      : 'var(--bg-elevated)',
                                color:
                                  u.role === 'admin'
                                    ? 'var(--accent-primary)'
                                    : u.role === 'moderator'
                                      ? 'var(--status-warn-text)'
                                      : 'var(--text-secondary)',
                              }}
                            >
                              {roleLabel}
                            </span>
                            {u.tier === 'premium' && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--status-success-bg)',
                                  color: 'var(--status-success-text)',
                                }}
                              >
                                Premium
                              </span>
                            )}
                            {u.status === 'restricted' && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--status-error-bg)',
                                  color: 'var(--status-error-text)',
                                }}
                              >
                                Kısıtlı
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {u.email}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {u.hasSolvedAny ? (
                            <span
                              className="inline-flex items-center gap-1 font-medium"
                              style={{ color: 'var(--status-success-text)' }}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Soru Çözdü ({u.activeDays}g)
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>Henüz çözmedi</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                          <strong style={{ color: 'var(--text-primary)' }}>{u.totalSolved}</strong>
                          <span style={{ color: 'var(--text-muted)' }}>
                            {' '}
                            ({u.uniqueQuestionsSolved})
                          </span>
                        </td>

                        <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                          <span style={{ color: 'var(--status-success-text)' }}>
                            {u.correctCount}
                          </span>
                          {' / '}
                          <span style={{ color: 'var(--status-error-text)' }}>{u.wrongCount}</span>
                        </td>

                        <td className="py-3 px-3 text-right font-mono-num font-semibold">
                          <span
                            style={{
                              color:
                                u.accuracyPercent === null
                                  ? 'var(--text-muted)'
                                  : u.accuracyPercent < 60
                                    ? 'var(--status-error-text)'
                                    : 'var(--status-success-text)',
                            }}
                          >
                            {u.accuracyPercent !== null ? `%${u.accuracyPercent}` : '—'}
                          </span>
                        </td>

                        <td
                          className="py-3 px-3 text-right font-mono-num whitespace-nowrap"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {u.last7dSolved} / {u.last30dSolved}
                        </td>

                        <td
                          className="py-3 px-3 text-right font-mono-num whitespace-nowrap"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {formatDurationCompact(u.timeSpentSeconds)}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div style={{ color: 'var(--text-secondary)' }}>
                            {formatDateTR(u.createdAt)}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            Son: {formatDateTR(u.lastActiveDate)}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openUserPermissionModal(u)}
                            disabled={!isCloudAdmin}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <UserCog className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                            Yetkilendir
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SEKME 2: TÜM SORU İSTATİSTİKLERİ */}
      {subTab === 'questions' && (
        <section
          className="rounded-xl overflow-hidden"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div
            className="p-4 flex flex-wrap items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={qSearch}
                onChange={(e) => setQSearch(e.target.value)}
                placeholder="Soru ID, konu veya metin ara..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Ders filtresi"
                value={qSubjectFilter}
                onChange={(e) => {
                  setQSubjectFilter(e.target.value);
                  setQTopicFilter('all');
                }}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="all">Tüm Dersler</option>
                {content.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Ünite filtresi"
                value={qTopicFilter}
                onChange={(e) => setQTopicFilter(e.target.value)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs max-w-[200px]"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="all">Tüm Üniteler</option>
                {content.topics
                  .filter((t) => qSubjectFilter === 'all' || t.subjectId === qSubjectFilter)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.order}. {t.title}
                    </option>
                  ))}
              </select>

              <select
                aria-label="Durum filtresi"
                value={qStatusFilter}
                onChange={(e) => setQStatusFilter(e.target.value as 'all' | QuestionStatus)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="all">Tüm Durumlar</option>
                <option value="active">Aktif</option>
                <option value="flagged">İşaretli</option>
                <option value="retired">Emekli</option>
              </select>

              <select
                aria-label="Soru sıralaması"
                value={qSort}
                onChange={(e) => setQSort(e.target.value as QuestionSortKey)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="attempts">En Çok Çözülen</option>
                <option value="errorRate">En Yüksek Hata %</option>
                <option value="avgTime">En Uzun Ort. Süre</option>
                <option value="id">Soru ID Sırası</option>
              </select>

              <label
                className="inline-flex items-center gap-1.5 text-xs px-2 cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <input
                  type="checkbox"
                  checked={qOnlySolved}
                  onChange={(e) => setQOnlySolved(e.target.checked)}
                />
                Sadece Çözülenler
              </label>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="py-3 px-4 font-semibold">Soru / Ünite</th>
                  <th className="py-3 px-3 font-semibold">Zorluk</th>
                  <th className="py-3 px-3 font-semibold text-right">Çözüm</th>
                  <th className="py-3 px-3 font-semibold text-right">D / Y</th>
                  <th className="py-3 px-3 font-semibold text-right">Hata %</th>
                  <th className="py-3 px-3 font-semibold">Şık Dağılımı (A–E)</th>
                  <th className="py-3 px-4 font-semibold text-right">Ort. Süre / İpucu</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuestions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                      Filtreye uyan soru bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filteredQuestions.slice(0, 200).map((r) => (
                    <tr
                      key={r.question.id}
                      style={{ borderBottom: '1px solid var(--border-subtle)' }}
                    >
                      <td className="py-3 px-4 max-w-xs">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onEditQuestion(r.question.id)}
                            className="font-mono-num font-bold underline inline-flex items-center gap-1 cursor-pointer"
                            style={{ color: 'var(--accent-primary)' }}
                          >
                            {r.question.id}
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                            {r.topicTitle}
                          </span>
                        </div>
                        <div
                          className="truncate mt-0.5"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {r.question.stem}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div style={{ color: 'var(--text-primary)' }}>
                          {r.question.initialDifficulty === 'hard'
                            ? 'Zor'
                            : r.question.initialDifficulty === 'easy'
                              ? 'Kolay'
                              : 'Orta'}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Dinamik: {r.calcDiff}
                        </div>
                      </td>

                      <td
                        className="py-3 px-3 text-right font-mono-num font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {r.attempts}
                      </td>

                      <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                        <span style={{ color: 'var(--status-success-text)' }}>
                          {r.correctCount}
                        </span>
                        {' / '}
                        <span style={{ color: 'var(--status-error-text)' }}>{r.wrongCount}</span>
                      </td>

                      <td className="py-3 px-3 text-right font-mono-num font-semibold">
                        {r.attempts > 0 ? (
                          <span
                            style={{
                              color:
                                r.errorRate >= policy.difficultyErrorThreshold * 100
                                  ? 'var(--status-error-text)'
                                  : 'var(--text-primary)',
                            }}
                          >
                            %{r.errorRate}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                        <div className="flex items-center gap-2 text-[11px]">
                          {OPTION_KEYS.map((k) => {
                            const isCorrectOpt = k === r.question.correctOption;
                            return (
                              <span
                                key={k}
                                style={{
                                  color: isCorrectOpt
                                    ? 'var(--status-success-text)'
                                    : 'var(--text-secondary)',
                                  fontWeight: isCorrectOpt ? 700 : 400,
                                }}
                              >
                                {k}:{r.optionDistribution[k]}
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      <td
                        className="py-3 px-4 text-right font-mono-num whitespace-nowrap"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <div>{r.avgTimeSeconds > 0 ? `${r.avgTimeSeconds} sn` : '—'}</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          İpucu: {r.hintUsedCount}
                          {r.feedbackCount > 0 ? ` · Bildirim: ${r.feedbackCount}` : ''}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {filteredQuestions.length > 200 && (
            <div
              className="px-4 py-2.5 text-xs text-center"
              style={{
                borderTop: '1px solid var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              Tabloda ilk 200 soru gösteriliyor (toplam {filteredQuestions.length}). Tam listeyi
              yukarıdaki Excel / JSON İndir butonlarıyla indirebilirsiniz.
            </div>
          )}
        </section>
      )}

      {/* ÜYE YETKİLENDİRME MODALI */}
      <Modal
        open={Boolean(editingUser)}
        title="Üye Yetkilendirme Ayarları"
        subtitle={
          editingUser ? `${editingUser.username} · ${editingUser.email}` : undefined
        }
        onClose={() => {
          if (!savingUserPerms) setEditingUser(null);
        }}
        preventClose={savingUserPerms}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              disabled={savingUserPerms}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => void handleSaveUserPermissions()}
              disabled={savingUserPerms}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Shield className="w-3.5 h-3.5" />
              {savingUserPerms ? 'Kaydediliyor...' : 'Yetkileri Kaydet'}
            </button>
          </>
        }
      >
        {editingUser && (() => {
          const isSelf = firebaseUser?.uid === editingUser.userId;
          const isPrimaryAdmin = isBootstrappedAdminEmail(editingUser.email);
          const roleLocked = isSelf || isPrimaryAdmin;

          return (
            <div className="space-y-4">
              {roleLocked && (
                <div
                  className="rounded-lg p-3 text-xs leading-relaxed"
                  style={{
                    backgroundColor: 'var(--status-warn-bg)',
                    border: '1px solid var(--status-warn-border)',
                    color: 'var(--status-warn-text)',
                  }}
                >
                  {isPrimaryAdmin
                    ? 'Bu hesap ana sistem yöneticisidir. Kendi erişiminizi kaybetmemek için rolü ve aktif durumu kilitlidir.'
                    : 'Kendi yönetici hesabınızın rolünü veya aktif durumunu bu ekrandan düşüremezsiniz.'}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="ap-user-role-select"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Yetki Rolü
                </label>
                <select
                  id="ap-user-role-select"
                  value={editRole}
                  disabled={roleLocked || savingUserPerms}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg text-xs disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="student">Öğrenci (Standart Kullanıcı)</option>
                  <option value="moderator">Moderatör (Moderatör Masası Erişimi)</option>
                  <option value="admin">Admin (Tam Yönetim & İçerik Yayınlama)</option>
                </select>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {editRole === 'admin'
                    ? 'Admin Stüdyosu, Moderatör Masası, soru/JSON yayınlama ve üye yetkilendirme ekranlarına tam erişir.'
                    : editRole === 'moderator'
                      ? 'Yalnızca Moderatör Masası ekranını görür; soru bildirimlerini ve destek taleplerini inceleyebilir.'
                      : 'Yalnızca öğrenci çalışma, hata defteri, durum takibi, sıralama ve destek ekranlarını görür.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ap-user-tier-select"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Üyelik Paketi
                  </label>
                  <select
                    id="ap-user-tier-select"
                    value={editTier}
                    disabled={savingUserPerms}
                    onChange={(e) => setEditTier(e.target.value as UserTier)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg text-xs"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="free">Ücretsiz</option>
                    <option value="premium">Premium</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ap-user-status-select"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Hesap Durumu
                  </label>
                  <select
                    id="ap-user-status-select"
                    value={editStatus}
                    disabled={roleLocked || savingUserPerms}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'restricted')}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg text-xs disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="active">Aktif</option>
                    <option value="restricted">Kısıtlı</option>
                  </select>
                </div>
              </div>

              <div
                className="rounded-lg p-3 text-[11px] flex flex-wrap items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>
                  Çözülen: <strong className="font-mono-num">{editingUser.totalSolved}</strong>
                </span>
                <span>
                  Başarı:{' '}
                  <strong className="font-mono-num">
                    {editingUser.accuracyPercent !== null ? `%${editingUser.accuracyPercent}` : '—'}
                  </strong>
                </span>
                <span>
                  Kayıt: <strong>{formatDateTR(editingUser.createdAt)}</strong>
                </span>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Soru İstatistikleri JSON İçe Aktarma Modalı */}
      <Modal
        open={importModalOpen}
        onClose={() => {
          if (!importingTelemetry) setImportModalOpen(false);
        }}
        title="Soru İstatistiklerini JSON ile İçe Aktar"
        footer={
          <>
            <button
              type="button"
              disabled={importingTelemetry}
              onClick={() => setImportModalOpen(false)}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              İptal
            </button>
            <button
              type="button"
              disabled={
                importingTelemetry ||
                !importParsed ||
                importParsed.errors.length > 0 ||
                importParsed.items.length === 0
              }
              onClick={() => void handleApplyTelemetryImport()}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              {importingTelemetry
                ? 'Aktarılıyor...'
                : isCloudAdmin
                  ? 'İstatistikleri Uygula ve Buluta Kaydet'
                  : 'İstatistikleri Yerel Olarak Uygula'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Önceki projeden indirdiğiniz{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              AkademikPusula-Istatistik-Raporu.json
            </strong>{' '}
            dosyasını, telemetri yedeğini veya özel soru istatistik JSON’unu seçerek ya da
            yapıştırarak bu projeye aktarabilirsiniz.
          </p>

          {/* Dosya Seç ve Şablon İndir */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={telemetryFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleSelectTelemetryJsonFile(e)}
            />
            <button
              type="button"
              onClick={() => telemetryFileInputRef.current?.click()}
              className="min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--accent-primary)',
                color: 'var(--accent-primary)',
              }}
            >
              <FileJson className="w-3.5 h-3.5" />
              JSON Dosyası Seç
            </button>

            <button
              type="button"
              onClick={handleDownloadTelemetryTemplate}
              className="min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Örnek Şablon İndir
            </button>

            {importFileName && (
              <span className="text-xs font-mono-num truncate" style={{ color: 'var(--text-muted)' }}>
                Dosya: {importFileName}
              </span>
            )}
          </div>

          {/* Doğrudan JSON Yapıştırma Alanı */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ap-telemetry-json-paste"
                className="text-xs font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                veya JSON İçeriğini Yapıştırın
              </label>
              <button
                type="button"
                disabled={!importRawJson.trim()}
                onClick={handleParsePastedTelemetryJson}
                className="min-h-[30px] px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                JSON’u Çözümle
              </button>
            </div>
            <textarea
              id="ap-telemetry-json-paste"
              rows={5}
              value={importRawJson}
              onChange={(e) => setImportRawJson(e.target.value)}
              placeholder='{"questions": [{"questionId": "mikro-0001", "attempts": 25, "correctCount": 19, "wrongCount": 6, "optionDistribution": {"A":2,"B":19,"C":2,"D":1,"E":1}, "hintUsedCount": 3, "avgTimeSeconds": 42}]}'
              className="w-full p-3 rounded-lg text-xs font-mono leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-input)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Çözümleme Sonucu ve Önizleme */}
          {importParsed && (
            <div className="space-y-3">
              {importParsed.errors.length > 0 ? (
                <div
                  className="rounded-lg p-3 text-xs space-y-1"
                  style={{
                    backgroundColor: 'var(--status-error-bg)',
                    border: '1px solid var(--status-error-border)',
                    color: 'var(--status-error-text)',
                  }}
                >
                  {importParsed.errors.map((err, i) => (
                    <div key={i}>{err}</div>
                  ))}
                </div>
              ) : (
                <>
                  <div
                    className="rounded-lg p-3.5 space-y-2 text-xs"
                    style={{
                      backgroundColor: 'var(--status-success-bg)',
                      border: '1px solid var(--status-success-border)',
                      color: 'var(--status-success-text)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {importParsed.items.length} sorunun istatistiği başarıyla çözümlendi
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num">
                      <span>Eşleşen: {importParsed.matchedCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>Bankada Olmayan: {importParsed.unmatchedCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>Toplam Çözüm: {importParsed.totalAttemptsInFile}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Doğruluk: %
                        {importParsed.totalAttemptsInFile > 0
                          ? Math.round(
                              (importParsed.totalCorrectInFile / importParsed.totalAttemptsInFile) *
                                100,
                            )
                          : 0}
                      </span>
                    </div>
                  </div>

                  {importParsed.warnings.length > 0 && (
                    <div
                      className="rounded-lg p-3 text-xs space-y-1"
                      style={{
                        backgroundColor: 'var(--status-warn-bg)',
                        border: '1px solid var(--status-warn-border)',
                        color: 'var(--status-warn-text)',
                      }}
                    >
                      {importParsed.warnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  )}

                  {/* Birleştirme Modu */}
                  <div className="space-y-2">
                    <div
                      className="text-xs font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Aktarım Yöntemi
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setImportMode('replace_matched')}
                        className="p-3 rounded-lg text-left cursor-pointer transition-colors space-y-0.5"
                        style={{
                          backgroundColor:
                            importMode === 'replace_matched'
                              ? 'var(--accent-soft)'
                              : 'var(--bg-elevated)',
                          border: `1px solid ${
                            importMode === 'replace_matched'
                              ? 'var(--accent-primary)'
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <div
                          className="text-xs font-semibold"
                          style={{
                            color:
                              importMode === 'replace_matched'
                                ? 'var(--accent-primary)'
                                : 'var(--text-primary)',
                          }}
                        >
                          Yedekteki Değerleri Uygula
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          JSON’daki soruların istatistiklerini doğrudan yükler; diğer sorular korunur.
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setImportMode('accumulate')}
                        className="p-3 rounded-lg text-left cursor-pointer transition-colors space-y-0.5"
                        style={{
                          backgroundColor:
                            importMode === 'accumulate'
                              ? 'var(--accent-soft)'
                              : 'var(--bg-elevated)',
                          border: `1px solid ${
                            importMode === 'accumulate'
                              ? 'var(--accent-primary)'
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <div
                          className="text-xs font-semibold"
                          style={{
                            color:
                              importMode === 'accumulate'
                                ? 'var(--accent-primary)'
                                : 'var(--text-primary)',
                          }}
                        >
                          Mevcut İstatistiklerle Topla
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Eski yedekteki çözümleri bu projedeki mevcut çözümlerin üstüne ekler.
                        </div>
                      </button>
                    </div>
                  </div>

                  {importParsed.unmatchedCount > 0 && (
                    <label className="flex items-start gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importIncludeUnmatched}
                        onChange={(e) => setImportIncludeUnmatched(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Mevcut soru bankasında henüz bulunmayan{' '}
                        <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                          {importParsed.unmatchedCount}
                        </strong>{' '}
                        soru ID’sinin istatistiğini de kaydet (soruları sonradan yüklediğinizde
                        otomatik eşleşir).
                      </span>
                    </label>
                  )}

                  {/* İlk 6 Kayıt Önizleme Tablosu */}
                  <div
                    className="rounded-lg overflow-hidden"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] text-left border-collapse">
                        <thead>
                          <tr
                            style={{
                              borderBottom: '1px solid var(--border-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <th className="py-2 px-2.5 font-semibold">Soru ID</th>
                            <th className="py-2 px-2.5 font-semibold text-right">Çözüm</th>
                            <th className="py-2 px-2.5 font-semibold text-right">Doğru</th>
                            <th className="py-2 px-2.5 font-semibold text-right">Yanlış</th>
                            <th className="py-2 px-2.5 font-semibold text-right">Ort. Süre</th>
                            <th className="py-2 px-2.5 font-semibold text-right">Eşleşme</th>
                          </tr>
                        </thead>
                        <tbody>
                          {importParsed.items.slice(0, 6).map(({ record, matchedInBank }) => (
                            <tr
                              key={record.questionId}
                              style={{ borderBottom: '1px solid var(--border-subtle)' }}
                            >
                              <td
                                className="py-1.5 px-2.5 font-mono-num font-medium"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {record.questionId}
                              </td>
                              <td
                                className="py-1.5 px-2.5 font-mono-num text-right"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {record.totalAttempts}
                              </td>
                              <td
                                className="py-1.5 px-2.5 font-mono-num text-right"
                                style={{ color: 'var(--status-success-text)' }}
                              >
                                {record.correctCount}
                              </td>
                              <td
                                className="py-1.5 px-2.5 font-mono-num text-right"
                                style={{ color: 'var(--status-error-text)' }}
                              >
                                {record.wrongCount}
                              </td>
                              <td
                                className="py-1.5 px-2.5 font-mono-num text-right"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {record.avgTimeSeconds} sn
                              </td>
                              <td
                                className="py-1.5 px-2.5 text-right"
                                style={{
                                  color: matchedInBank
                                    ? 'var(--status-success-text)'
                                    : 'var(--status-warn-text)',
                                }}
                              >
                                {matchedInBank ? 'Bankada Var' : 'ID Bekliyor'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {importParsed.items.length > 6 && (
                      <div
                        className="px-2.5 py-1.5 text-[11px] font-mono-num"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        + {importParsed.items.length - 6} soru kaydı daha...
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};
