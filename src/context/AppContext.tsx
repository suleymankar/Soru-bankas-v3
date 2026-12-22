import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  analyticsAdapter,
  leaderboardAdapter,
  STORE_KEYS,
  storageAdapter,
  supportAdapter,
} from '../adapters';
import {
  deleteCloudAccountData,
  hydrateFromFirebase,
  hydratePublicContentFromFirebase,
  incrementCloudTelemetry,
  pushAdminContentFull,
  pushAdminPlatformConfig,
  pushAuditLog,
  pushDailyActivity,
  pushLeaderboardScore,
  pushNewFeedback,
  pushNewSupportTicket,
  pushQuestionProgress,
  pushSupportTicketUpdate,
  pushTopicProgress,
  pushUserProfileAndPrefs,
  resolveCloudRoleDetailed,
  type CloudRoleInfo,
} from '../adapters/firebaseSync';
import { eventBus } from '../core/eventBus';
import {
  enqueueSyncItem,
  migrateCommunityStore,
  migrateContentStore,
  migratePreferencesStore,
  migrateProgressStore,
  migrateTelemetryStore,
} from '../core/migrations';
import { calculateDynamicDifficulty } from '../core/poolEngine';
import {
  createDemoProgressStore,
  createEmptyProgressStore,
  createSeedCommunityStore,
  createSeedContentStore,
  createSeedPreferencesStore,
  createSeedTelemetryStore,
} from '../data/seedData';
import {
  auth,
  isBootstrappedAdminUser,
  isQuotaExceededError,
  signInWithGooglePopup,
  signOutFromFirebase,
} from '../firebase';
import { applyThemeToDocument, translateTone } from '../themes/themeEngine';
import type {
  AppSection,
  ContentStore,
  NoteItemStatus,
  PaletteId,
  PreferencesAndGamificationStore,
  ProgressStore,
  QuestionProgressRecord,
  SupportTicket,
  TelemetryStore,
  UserAndCommunityStore,
  UserRole,
  UserTier,
} from '../types';

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface FirebaseUserSummary {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
}

export type CloudSyncState = 'local' | 'syncing' | 'synced' | 'error';

interface AppContextValue {
  content: ContentStore;
  progress: ProgressStore;
  telemetry: TelemetryStore;
  preferences: PreferencesAndGamificationStore;
  community: UserAndCommunityStore;

  // Firebase Auth & Bulut Eşitleme
  authReady: boolean;
  firebaseUser: FirebaseUserSummary | null;
  cloudRole: UserRole | null;
  cloudSyncState: CloudSyncState;
  lastCloudError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  syncNow: () => Promise<void>;
  publishContentToCloud: (
    overrideContent?: ContentStore,
    options?: { pruneRemoved?: boolean; silent?: boolean },
  ) => Promise<{ ok: boolean; uploadedCount: number; error?: string }>;
  syncSupportTicket: (ticket: SupportTicket, isNew: boolean) => void;

  activeSection: AppSection;
  setActiveSection: (section: AppSection) => void;

  // Admin soru düzenleme derin bağlantısı (Telemetri -> Soru Düzenle)
  adminEditQuestionId: string | null;
  openAdminQuestionEditor: (questionId: string) => void;
  clearAdminEditQuestionId: () => void;

  // Durum Takip veya Ders Notları ekranından tek tık çalışma yönlendirmesi
  pendingStudyAction: {
    type: 'open_summary' | 'start_topic_mistakes' | 'start_topic_test';
    topicId: string;
    subtopicId?: string;
  } | null;
  triggerStudyAction: (action: {
    type: 'open_summary' | 'start_topic_mistakes' | 'start_topic_test';
    topicId: string;
    subtopicId?: string;
  }) => void;
  clearPendingStudyAction: () => void;

  // İzole 5 kutu güncelleyicileri
  updateContent: (updater: (prev: ContentStore) => ContentStore) => void;
  updateProgress: (updater: (prev: ProgressStore) => ProgressStore) => void;
  saveQuestionProgress: (
    questionId: string,
    updater: (existing: QuestionProgressRecord | undefined) => QuestionProgressRecord,
  ) => void;
  saveTopicNote: (entityId: string, notes: string) => void;
  setNoteItemMark: (entityId: string, itemKey: string, status: NoteItemStatus | null) => void;
  clearTopicItemMarks: (entityId: string) => void;
  updateTelemetry: (updater: (prev: TelemetryStore) => TelemetryStore) => void;
  updatePreferences: (
    updater: (prev: PreferencesAndGamificationStore) => PreferencesAndGamificationStore,
  ) => void;
  updateCommunity: (updater: (prev: UserAndCommunityStore) => UserAndCommunityStore) => void;

  // Yardımcı aksiyonlar
  setPalette: (palette: PaletteId) => void;
  switchRole: (role: UserRole) => void;
  switchTier: (tier: UserTier) => void;
  loadDemoProgress: () => void;
  resetToCleanProgress: () => void;
  appendAuditLog: (action: string, target: string, details: string) => void;
  deleteAccountAndAllData: () => void;
  t: (key: string) => string;

  // Toast bildirimleri
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [content, setContent] = useState<ContentStore>(() =>
    migrateContentStore(storageAdapter.get<ContentStore>(STORE_KEYS.content)),
  );
  const [progress, setProgress] = useState<ProgressStore>(() =>
    migrateProgressStore(storageAdapter.get<ProgressStore>(STORE_KEYS.progress)),
  );
  const [telemetry, setTelemetry] = useState<TelemetryStore>(() =>
    migrateTelemetryStore(storageAdapter.get<TelemetryStore>(STORE_KEYS.telemetry)),
  );
  const [preferences, setPreferences] = useState<PreferencesAndGamificationStore>(() =>
    migratePreferencesStore(
      storageAdapter.get<PreferencesAndGamificationStore>(STORE_KEYS.preferences),
    ),
  );
  const [community, setCommunity] = useState<UserAndCommunityStore>(() =>
    migrateCommunityStore(storageAdapter.get<UserAndCommunityStore>(STORE_KEYS.community)),
  );

  // Firebase Auth & Sync State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUserSummary | null>(null);
  const [cloudRole, setCloudRole] = useState<UserRole | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('local');
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AppSection>('study');
  const [adminEditQuestionId, setAdminEditQuestionId] = useState<string | null>(null);
  const [pendingStudyAction, setPendingStudyAction] = useState<{
    type: 'open_summary' | 'start_topic_mistakes' | 'start_topic_test';
    topicId: string;
    subtopicId?: string;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Güncel state referansları (Event Bus ve Firebase senkronizasyonu için)
  const contentRef = useRef(content);
  contentRef.current = content;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const communityRef = useRef(community);
  communityRef.current = community;
  const firebaseUserRef = useRef<User | null>(null);
  const cloudRoleRef = useRef<UserRole | null>(null);
  cloudRoleRef.current = cloudRole;

  // Bulut hidrasyonu sırasında geri-yankı yazımını ve çift çalışmayı önleyen bayraklar
  const suppressCloudEchoRef = useRef(false);
  const hydratedUidRef = useRef<string | null>(null);
  const hydrationInFlightRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const publicHydratedRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    [],
  );

  // 5 bağımsız depoyu yerel StorageAdapter'a kaydet
  useEffect(() => {
    storageAdapter.set(STORE_KEYS.content, content);
  }, [content]);

  useEffect(() => {
    storageAdapter.set(STORE_KEYS.progress, progress);
  }, [progress]);

  useEffect(() => {
    storageAdapter.set(STORE_KEYS.telemetry, telemetry);
  }, [telemetry]);

  useEffect(() => {
    storageAdapter.set(STORE_KEYS.preferences, preferences);
    applyThemeToDocument(preferences.selectedPalette, preferences.customThemeTokens);
  }, [preferences]);

  useEffect(() => {
    storageAdapter.set(STORE_KEYS.community, community);
  }, [community]);

  const hydrateUserSession = useCallback(
    async (user: User, showSuccessToast = false, forceRefreshToken = false) => {
      if (
        !forceRefreshToken &&
        hydrationInFlightRef.current &&
        hydrationInFlightRef.current.uid === user.uid
      ) {
        await hydrationInFlightRef.current.promise;
        return;
      }

      const run = async () => {
        setCloudSyncState('syncing');
        setLastCloudError(null);
        suppressCloudEchoRef.current = true;

        // Resolve and commit cloudRole FIRST so any downstream sync issue never hides admin access
        let preResolvedRoleInfo: CloudRoleInfo | undefined;
        try {
          const roleInfo = await resolveCloudRoleDetailed(user, forceRefreshToken);
          preResolvedRoleInfo = roleInfo;
          cloudRoleRef.current = roleInfo.role;
          setCloudRole(roleInfo.role);
          setFirebaseUser({
            uid: user.uid,
            email: roleInfo.resolvedEmail ?? user.email,
            emailVerified: roleInfo.emailVerified,
            displayName: user.displayName,
            photoURL: user.photoURL,
          });
          if (roleInfo.role === 'admin' || roleInfo.role === 'moderator') {
            setCommunity((prev) =>
              prev.profile.role === roleInfo.role
                ? prev
                : {
                    ...prev,
                    profile: {
                      ...prev.profile,
                      userId: user.uid,
                      role: roleInfo.role,
                      updatedAt: new Date().toISOString(),
                    },
                  },
            );
          }
        } catch {
          if (user.emailVerified && isBootstrappedAdminUser(user)) {
            cloudRoleRef.current = 'admin';
            setCloudRole('admin');
          }
        }

        try {
          const result = await hydrateFromFirebase({
            user,
            localContent: contentRef.current,
            localProgress: progressRef.current,
            localTelemetry: telemetryRef.current,
            localPreferences: prefsRef.current,
            localCommunity: communityRef.current,
            forceRefreshToken,
            preResolvedRoleInfo,
          });

          cloudRoleRef.current = result.cloudRole;
          setCloudRole(result.cloudRole);
          setFirebaseUser({
            uid: user.uid,
            email: result.roleInfo.resolvedEmail ?? user.email,
            emailVerified: result.roleInfo.emailVerified,
            displayName: user.displayName,
            photoURL: user.photoURL,
          });
          setContent(result.content);
          setProgress(result.progress);
          setTelemetry(result.telemetry);
          setPreferences(result.preferences);
          setCommunity((prev) => ({
            ...prev,
            profile: result.profile,
            bannedWords: result.bannedWords,
            leaderboard: result.leaderboard,
            supportTickets: result.supportTickets,
            auditLogs: result.auditLogs,
            updatedAt: new Date().toISOString(),
          }));
          hydratedUidRef.current = user.uid;

          if (result.quotaExceeded) {
            setCloudSyncState('error');
            setLastCloudError(result.syncErrors[0] ?? 'Quota limit exceeded');
            if (showSuccessToast) {
              notify(
                'Firestore günlük ücretsiz kotası doldu. Çalışmalarınız bu cihazda güvenle kaydediliyor; kota sıfırlandığında eşitlenecektir.',
                'warning',
              );
            }
          } else if (result.syncErrors.length > 0) {
            setCloudSyncState('error');
            setLastCloudError(result.syncErrors[0]);
            if (showSuccessToast) {
              notify('Bulut eşitleme kısmen tamamlandı; bazı kayıtlar okunamadı.', 'warning');
            }
          } else {
            setCloudSyncState('synced');
            setLastCloudError(null);
            if (result.recoveredLocalQuestionsCount > 0) {
              notify(
                `Bu cihazdaki ${result.recoveredLocalQuestionsCount} soru Firebase bulutuna aktarıldı; artık tüm cihazlarda görünür.`,
                'success',
              );
            } else if (showSuccessToast) {
              const added =
                result.mergedProgressStats.questionsAdded +
                result.mergedProgressStats.questionsUpdatedFromBackup;
              notify(
                added > 0
                  ? `Bulut eşitleme tamamlandı (+${added} soru kaydı birleştirildi).`
                  : 'Firebase bulut verileriniz eşitlendi.',
                'success',
              );
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (isQuotaExceededError(err)) {
            console.warn('Firestore günlük ücretsiz kotası doldu; yerel önbellek kullanılıyor.');
          } else {
            console.error('Bulut hidrasyon hatası:', err);
          }
          setCloudSyncState('error');
          setLastCloudError(msg);
          if (showSuccessToast || !isQuotaExceededError(err)) {
            notify(
              isQuotaExceededError(err)
                ? 'Firestore günlük ücretsiz kotası doldu; yerel modda çalışmaya devam ediliyor.'
                : 'Bulut eşitleme sırasında hata oluştu; yerel modda çalışmaya devam ediliyor.',
              'warning',
            );
          }
        } finally {
          window.setTimeout(() => {
            suppressCloudEchoRef.current = false;
          }, 600);
        }
      };

      const promise = run().finally(() => {
        if (hydrationInFlightRef.current?.promise === promise) {
          hydrationInFlightRef.current = null;
        }
      });
      hydrationInFlightRef.current = { uid: user.uid, promise };
      await promise;
    },
    [notify],
  );

  // Oturum açmamış ziyaretçiler için canlı yayındaki soruları ve müfredatı buluttan çek
  const hydratePublicCatalog = useCallback(async () => {
    if (publicHydratedRef.current) return;
    publicHydratedRef.current = true;
    suppressCloudEchoRef.current = true;
    try {
      const res = await hydratePublicContentFromFirebase({
        localContent: contentRef.current,
        localPreferences: prefsRef.current,
        localBannedWords: communityRef.current.bannedWords,
      });
      if (res.hasCloudData) {
        setContent(res.content);
        setPreferences(res.preferences);
        setCommunity((prev) => ({
          ...prev,
          bannedWords: res.bannedWords,
          updatedAt: new Date().toISOString(),
        }));
      }
    } catch {
      // Çevrimdışıysa yerel başlangıç paketiyle devam et
    } finally {
      window.setTimeout(() => {
        suppressCloudEchoRef.current = false;
      }, 400);
    }
  }, []);

  // Firebase Auth dinleyicisi (authReady kalkanı ile)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      firebaseUserRef.current = user;
      setAuthReady(true);

      if (user) {
        setFirebaseUser({
          uid: user.uid,
          email: user.email,
          emailVerified: Boolean(user.emailVerified),
          displayName: user.displayName,
          photoURL: user.photoURL,
        });
        if (user.emailVerified && isBootstrappedAdminUser(user)) {
          cloudRoleRef.current = 'admin';
          setCloudRole('admin');
        }
        if (hydratedUidRef.current !== user.uid) {
          void hydrateUserSession(user, false, false);
        }
      } else {
        hydratedUidRef.current = null;
        hydrationInFlightRef.current = null;
        cloudRoleRef.current = null;
        setFirebaseUser(null);
        setCloudRole(null);
        setCloudSyncState('local');
        setLastCloudError(null);
        setCommunity((prev) =>
          prev.profile.role === 'student'
            ? prev
            : {
                ...prev,
                profile: {
                  ...prev.profile,
                  role: 'student',
                  updatedAt: new Date().toISOString(),
                },
              },
        );
        setActiveSection((prev) => (prev === 'admin' || prev === 'moderator' ? 'study' : prev));
        void hydratePublicCatalog();
      }
    });

    return () => unsubscribe();
  }, [hydrateUserSession, hydratePublicCatalog]);

  // Yetkisiz admin / moderatör sekme erişimini otomatik engelle
  useEffect(() => {
    if (activeSection === 'admin' && !(firebaseUser && cloudRole === 'admin')) {
      setActiveSection('study');
    } else if (
      activeSection === 'moderator' &&
      !(firebaseUser && (cloudRole === 'admin' || cloudRole === 'moderator'))
    ) {
      setActiveSection('study');
    }
  }, [activeSection, firebaseUser, cloudRole]);

  // Debounced bulut profil/tercih eşitleme (1.5s, tuş vuruşunda yazım yok)
  useEffect(() => {
    if (!firebaseUser || suppressCloudEchoRef.current) return;
    const uid = firebaseUser.uid;
    const timer = window.setTimeout(() => {
      void pushUserProfileAndPrefs(uid, communityRef.current.profile, prefsRef.current).catch(
        (err) => {
          console.error('Profil/tercih bulut yazma hatası:', err);
        },
      );
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    firebaseUser,
    community.profile.username,
    community.profile.forceRename,
    preferences.selectedPalette,
    preferences.experienceMode,
    preferences.studyPrefs,
    preferences.gamification,
  ]);

  // Debounced Admin içerik & platform config eşitleme (yalnızca gerçek cloudRole === 'admin')
  const adminContentTimerRef = useRef<number | null>(null);
  const scheduleAdminContentSync = useCallback(
    (nextContent: ContentStore) => {
      if (!firebaseUserRef.current || cloudRoleRef.current !== 'admin' || suppressCloudEchoRef.current) {
        return;
      }
      if (adminContentTimerRef.current) {
        window.clearTimeout(adminContentTimerRef.current);
      }
      adminContentTimerRef.current = window.setTimeout(() => {
        adminContentTimerRef.current = null;
        setCloudSyncState('syncing');
        setLastCloudError(null);
        void pushAdminContentFull(nextContent)
          .then(() => {
            setCloudSyncState('synced');
            setLastCloudError(null);
          })
          .catch((err) => {
            console.error('Admin içerik bulut eşitleme hatası:', err);
            const msg = err instanceof Error ? err.message : String(err);
            setCloudSyncState('error');
            setLastCloudError(msg);
            notify(
              'Değişiklik bu cihaza kaydedildi ancak Firebase bulutuna gönderilemedi. Yönetici hesabınızla tekrar deneyin.',
              'error',
            );
          });
      }, 800);
    },
    [notify],
  );

  const publishContentToCloud = useCallback(
    async (
      overrideContent?: ContentStore,
      options?: { pruneRemoved?: boolean; silent?: boolean },
    ): Promise<{ ok: boolean; uploadedCount: number; error?: string }> => {
      if (!firebaseUserRef.current) {
        if (!options?.silent) {
          notify(
            'Sorular yalnızca bu cihaza kaydedildi. Tüm cihazlarda görünmesi için Google yönetici hesabınızla giriş yapın.',
            'warning',
          );
        }
        return { ok: false, uploadedCount: 0, error: 'not_signed_in' };
      }
      if (cloudRoleRef.current !== 'admin') {
        try {
          const freshRoleInfo = await resolveCloudRoleDetailed(firebaseUserRef.current, true);
          cloudRoleRef.current = freshRoleInfo.role;
          setCloudRole(freshRoleInfo.role);
        } catch {
          // Keep current role
        }
      }
      if (cloudRoleRef.current !== 'admin') {
        if (!options?.silent) {
          notify(
            'Bu Google hesabının bulut yönetici yetkisi yok; sorular yalnızca bu cihazda kaldı.',
            'warning',
          );
        }
        return { ok: false, uploadedCount: 0, error: 'not_cloud_admin' };
      }
      if (adminContentTimerRef.current) {
        window.clearTimeout(adminContentTimerRef.current);
        adminContentTimerRef.current = null;
      }
      const targetContent = overrideContent ?? contentRef.current;
      setCloudSyncState('syncing');
      setLastCloudError(null);
      try {
        const res = await pushAdminContentFull(targetContent, {
          pruneRemoved: options?.pruneRemoved,
        });
        setCloudSyncState('synced');
        if (!options?.silent) {
          notify(
            `${res.uploadedCount} soru Firebase bulutuna yayınlandı! Artık tablet ve tüm cihazlarda görünür.`,
            'success',
          );
        }
        return { ok: true, uploadedCount: res.uploadedCount };
      } catch (err) {
        console.error('Buluta yayınlama hatası:', err);
        setCloudSyncState('error');
        const msg = err instanceof Error ? err.message : 'Bilinmeyen hata';
        setLastCloudError(msg);
        if (!options?.silent) {
          notify('Sorular Firebase bulutuna gönderilemedi. İnternet ve oturum durumunuzu kontrol edin.', 'error');
        }
        return { ok: false, uploadedCount: 0, error: msg };
      }
    },
    [notify],
  );

  const adminConfigTimerRef = useRef<number | null>(null);
  const scheduleAdminConfigSync = useCallback(
    (nextPrefs: PreferencesAndGamificationStore, nextBannedWords: string[]) => {
      if (
        !firebaseUserRef.current ||
        cloudRoleRef.current !== 'admin' ||
        suppressCloudEchoRef.current
      ) {
        return;
      }
      if (adminConfigTimerRef.current) {
        window.clearTimeout(adminConfigTimerRef.current);
      }
      adminConfigTimerRef.current = window.setTimeout(() => {
        void pushAdminPlatformConfig(nextPrefs, nextBannedWords).catch((err) => {
          console.error('Platform ayarları bulut eşitleme hatası:', err);
        });
      }, 1500);
    },
    [],
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      const user = await signInWithGooglePopup();
      firebaseUserRef.current = user;
      await hydrateUserSession(user, true, true);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (!message.includes('popup-closed-by-user')) {
        notify('Google ile giriş yapılamadı. Lütfen açılır pencereye izin verin.', 'error');
      }
    }
  }, [hydrateUserSession, notify]);

  const signOutGoogle = useCallback(async () => {
    try {
      await signOutFromFirebase();
      notify('Google oturumu kapatıldı. Yerel çalışma moduna geçildi.', 'info');
    } catch {
      notify('Oturum kapatılırken bir sorun oluştu.', 'error');
    }
  }, [notify]);

  const syncNow = useCallback(async () => {
    const user = firebaseUserRef.current;
    if (!user) {
      notify('Bulut eşitleme için önce Google hesabınızla giriş yapın.', 'warning');
      return;
    }
    try {
      await user.reload();
    } catch {
      // Offline or reload skipped
    }
    await hydrateUserSession(user, true, true);
  }, [hydrateUserSession, notify]);

  const syncSupportTicket = useCallback((ticket: SupportTicket, isNew: boolean) => {
    const user = firebaseUserRef.current;
    if (!user) return;
    if (isNew) {
      void pushNewSupportTicket(user.uid, ticket).catch((err) => {
        console.error('Destek bileti oluşturma hatası:', err);
      });
    } else {
      const isModOrAdmin = cloudRoleRef.current === 'admin' || cloudRoleRef.current === 'moderator';
      void pushSupportTicketUpdate(ticket, isModOrAdmin).catch((err) => {
        console.error('Destek bileti güncelleme hatası:', err);
      });
    }
  }, []);

  const updateContent = useCallback(
    (updater: (prev: ContentStore) => ContentStore) => {
      const next: ContentStore = {
        ...updater(contentRef.current),
        updatedAt: new Date().toISOString(),
      };
      contentRef.current = next;
      setContent(next);
      scheduleAdminContentSync(next);
    },
    [scheduleAdminContentSync],
  );

  const updateProgress = useCallback((updater: (prev: ProgressStore) => ProgressStore) => {
    const prev = progressRef.current;
    const next: ProgressStore = {
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    };
    progressRef.current = next;
    storageAdapter.set(STORE_KEYS.progress, next);
    setProgress(next);
  }, []);

  const saveQuestionProgress = useCallback(
    (
      questionId: string,
      updater: (existing: QuestionProgressRecord | undefined) => QuestionProgressRecord,
    ) => {
      const now = new Date().toISOString();
      const prev = progressRef.current;
      const qp = prev.questionProgress ?? {};
      const nextRec: QuestionProgressRecord = {
        ...updater(qp[questionId]),
        updatedAt: now,
      };
      const activeUser = firebaseUserRef.current;
      const nextProgress: ProgressStore = {
        ...prev,
        questionProgress: { ...qp, [questionId]: nextRec },
        syncQueue: activeUser
          ? prev.syncQueue
          : enqueueSyncItem(prev, 'question_progress', questionId),
        updatedAt: now,
      };
      progressRef.current = nextProgress;
      storageAdapter.set(STORE_KEYS.progress, nextProgress);
      setProgress(nextProgress);

      if (activeUser) {
        void pushQuestionProgress(activeUser.uid, questionId, nextRec).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Soru ilerleme/işaret bulut yazma hatası:', err);
          }
          const latest = progressRef.current;
          const queued: ProgressStore = {
            ...latest,
            syncQueue: enqueueSyncItem(latest, 'question_progress', questionId),
          };
          progressRef.current = queued;
          storageAdapter.set(STORE_KEYS.progress, queued);
          setProgress(queued);
        });
      }
    },
    [],
  );

  const updateTelemetry = useCallback((updater: (prev: TelemetryStore) => TelemetryStore) => {
    setTelemetry((prev) => {
      const next = updater(prev);
      return { ...next, updatedAt: new Date().toISOString() };
    });
  }, []);

  const updatePreferences = useCallback(
    (updater: (prev: PreferencesAndGamificationStore) => PreferencesAndGamificationStore) => {
      setPreferences((prev) => {
        const next = { ...updater(prev), updatedAt: new Date().toISOString() };
        scheduleAdminConfigSync(next, communityRef.current.bannedWords);
        return next;
      });
    },
    [scheduleAdminConfigSync],
  );

  const updateCommunity = useCallback(
    (updater: (prev: UserAndCommunityStore) => UserAndCommunityStore) => {
      setCommunity((prev) => {
        const next = { ...updater(prev), updatedAt: new Date().toISOString() };
        if (next.bannedWords !== prev.bannedWords) {
          scheduleAdminConfigSync(prefsRef.current, next.bannedWords);
        }
        return next;
      });
    },
    [scheduleAdminConfigSync],
  );

  // EVENT BUS DİNLEYİCİLERİ: Soru çözümü, özet okuma, raporlama ve oturum bitişi anında yerel + buluta senkronize olur
  useEffect(() => {
    const unsubAnswer = eventBus.on('onQuestionAnswered', (payload) => {
      const now = new Date().toISOString();
      const today = todayDateKey();
      const policy = prefsRef.current.poolPolicy;
      const activeUser = firebaseUserRef.current;

      // 1. ProgressStore senkron hesapla, anında localStorage + state'e yaz
      const prevProgress = progressRef.current;
      const qp = prevProgress.questionProgress ?? {};
      const tp = prevProgress.topicProgress ?? {};
      const da = prevProgress.dailyActivity ?? {};

      const oldRec = qp[payload.questionId];
      const nextRec: QuestionProgressRecord = {
        status: payload.isCorrect ? 'correct' : 'wrong',
        attempts: (oldRec?.attempts ?? 0) + 1,
        correctCount: (oldRec?.correctCount ?? 0) + (payload.isCorrect ? 1 : 0),
        wrongCount: (oldRec?.wrongCount ?? 0) + (payload.isCorrect ? 0 : 1),
        markedForReview:
          payload.markedForReview !== undefined
            ? payload.markedForReview
            : !payload.isCorrect
              ? true
              : (oldRec?.markedForReview ?? false),
        totalTimeSeconds: (oldRec?.totalTimeSeconds ?? 0) + Math.max(1, payload.elapsedSeconds),
        lastSolvedAt: now,
        updatedAt: now,
      };

      const oldTopic = tp[payload.topicId];
      const nextTopic = {
        summaryRead: oldTopic?.summaryRead ?? false,
        summaryReadCount: oldTopic?.summaryReadCount ?? 0,
        lastStudiedAt: now,
        notes: oldTopic?.notes,
        itemMarks: oldTopic?.itemMarks,
      };

      const nextTopicProgressMap = { ...tp, [payload.topicId]: nextTopic };
      let nextSubtopic: typeof nextTopic | null = null;
      if (payload.subtopicId && payload.subtopicId.trim().length > 0) {
        const oldSub = tp[payload.subtopicId];
        nextSubtopic = {
          summaryRead: oldSub?.summaryRead ?? false,
          summaryReadCount: oldSub?.summaryReadCount ?? 0,
          lastStudiedAt: now,
          notes: oldSub?.notes,
          itemMarks: oldSub?.itemMarks,
        };
        nextTopicProgressMap[payload.subtopicId] = nextSubtopic;
      }

      const oldDay = da[today] ?? {
        solvedCount: 0,
        correctCount: 0,
        wrongCount: 0,
        timeSpentSeconds: 0,
      };
      const nextDay = {
        solvedCount: oldDay.solvedCount + 1,
        correctCount: oldDay.correctCount + (payload.isCorrect ? 1 : 0),
        wrongCount: oldDay.wrongCount + (payload.isCorrect ? 0 : 1),
        timeSpentSeconds: oldDay.timeSpentSeconds + Math.max(1, payload.elapsedSeconds),
      };

      const nextProgress: ProgressStore = {
        ...prevProgress,
        questionProgress: { ...qp, [payload.questionId]: nextRec },
        topicProgress: nextTopicProgressMap,
        dailyActivity: { ...da, [today]: nextDay },
        syncQueue: activeUser
          ? prevProgress.syncQueue
          : enqueueSyncItem(prevProgress, 'question_progress', payload.questionId),
        updatedAt: now,
      };
      progressRef.current = nextProgress;
      storageAdapter.set(STORE_KEYS.progress, nextProgress);
      setProgress(nextProgress);

      // 2. TelemetryStore senkron güncelle + dinamik zorluk yeniden hesapla
      const prevTelemetry = telemetryRef.current;
      const qt = prevTelemetry.questionTelemetry ?? {};
      const oldTel = qt[payload.questionId] ?? {
        questionId: payload.questionId,
        totalAttempts: 0,
        correctCount: 0,
        wrongCount: 0,
        optionDistribution: { A: 0, B: 0, C: 0, D: 0, E: 0 },
        hintUsedCount: 0,
        avgTimeSeconds: 0,
        calculatedDifficulty: 'unrated' as const,
        updatedAt: now,
      };

      const totalAttempts = oldTel.totalAttempts + 1;
      const correctCount = oldTel.correctCount + (payload.isCorrect ? 1 : 0);
      const wrongCount = oldTel.wrongCount + (payload.isCorrect ? 0 : 1);
      const avgTimeSeconds = Math.round(
        (oldTel.avgTimeSeconds * oldTel.totalAttempts + Math.max(1, payload.elapsedSeconds)) /
          totalAttempts,
      );
      const optionDistribution = {
        ...oldTel.optionDistribution,
        [payload.selectedOption]: (oldTel.optionDistribution[payload.selectedOption] ?? 0) + 1,
      };

      const draftTel = {
        ...oldTel,
        totalAttempts,
        correctCount,
        wrongCount,
        optionDistribution,
        hintUsedCount: oldTel.hintUsedCount + (payload.hintUsed ? 1 : 0),
        avgTimeSeconds,
        updatedAt: now,
      };
      const computedDiff = calculateDynamicDifficulty(draftTel, policy);
      draftTel.calculatedDifficulty = computedDiff;

      const nextTelemetry: TelemetryStore = {
        ...prevTelemetry,
        questionTelemetry: { ...qt, [payload.questionId]: draftTel },
        updatedAt: now,
      };
      telemetryRef.current = nextTelemetry;
      storageAdapter.set(STORE_KEYS.telemetry, nextTelemetry);
      setTelemetry(nextTelemetry);

      // 3. Gamification streak güncelle
      const prevPrefs = prefsRef.current;
      const lastDate = prevPrefs.gamification.lastActiveDate;
      let currentStreak = prevPrefs.gamification.currentStreak;
      if (lastDate !== today) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yKey = yesterday.toISOString().slice(0, 10);
        currentStreak = lastDate === yKey ? currentStreak + 1 : 1;
      }
      const nextPrefs: PreferencesAndGamificationStore = {
        ...prevPrefs,
        gamification: {
          ...prevPrefs.gamification,
          currentStreak,
          longestStreak: Math.max(prevPrefs.gamification.longestStreak, currentStreak),
          lastActiveDate: today,
        },
        updatedAt: now,
      };
      prefsRef.current = nextPrefs;
      storageAdapter.set(STORE_KEYS.preferences, nextPrefs);
      setPreferences(nextPrefs);

      // 4. Leaderboard puanı senkron güncelle (anti-spam süre kontrolüyle)
      const prevCommunity = communityRef.current;
      const nextLeaderboard = leaderboardAdapter.applyAnswerScore(
        prevCommunity.leaderboard,
        prevCommunity.profile,
        payload.examId,
        payload.isCorrect,
        computedDiff,
        payload.elapsedSeconds,
        policy.minValidSolveSeconds,
      );
      const updatedLbEntry =
        nextLeaderboard.find(
          (e) => e.userId === prevCommunity.profile.userId && e.examId === payload.examId,
        ) ?? null;
      const nextCommunity: UserAndCommunityStore = {
        ...prevCommunity,
        leaderboard: nextLeaderboard,
        updatedAt: now,
      };
      communityRef.current = nextCommunity;
      storageAdapter.set(STORE_KEYS.community, nextCommunity);
      setCommunity(nextCommunity);

      // 5. Firebase bulut senkronizasyonu (cevap açıklandığı anda hemen tekil doküman yazımları)
      if (activeUser) {
        const uid = activeUser.uid;
        void pushQuestionProgress(uid, payload.questionId, nextRec).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Soru ilerlemesi bulut yazma hatası:', err);
          }
          const latest = progressRef.current;
          const queued: ProgressStore = {
            ...latest,
            syncQueue: enqueueSyncItem(latest, 'question_progress', payload.questionId),
          };
          progressRef.current = queued;
          storageAdapter.set(STORE_KEYS.progress, queued);
          setProgress(queued);
        });
        void pushTopicProgress(uid, payload.topicId, nextTopic).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Konu ilerlemesi bulut yazma hatası:', err);
          }
        });
        if (payload.subtopicId && nextSubtopic) {
          void pushTopicProgress(uid, payload.subtopicId, nextSubtopic).catch((err) => {
            if (!isQuotaExceededError(err)) {
              console.error('Alt konu ilerlemesi bulut yazma hatası:', err);
            }
          });
        }
        void pushDailyActivity(uid, today, nextDay).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Günlük aktivite bulut yazma hatası:', err);
          }
        });
        void incrementCloudTelemetry({
          questionId: payload.questionId,
          selectedOption: payload.selectedOption,
          isCorrect: payload.isCorrect,
          elapsedSeconds: payload.elapsedSeconds,
          hintUsed: payload.hintUsed,
          policy,
        }).catch(() => {});
        if (updatedLbEntry) {
          void pushLeaderboardScore(uid, updatedLbEntry, cloudRoleRef.current === 'admin').catch(
            () => {},
          );
        }
      }

      analyticsAdapter.track('question_answered', {
        questionId: payload.questionId,
        isCorrect: payload.isCorrect,
        elapsedSeconds: payload.elapsedSeconds,
      });
    });

    const unsubSummary = eventBus.on('onSummaryRead', ({ topicId }) => {
      const now = new Date().toISOString();
      const activeUser = firebaseUserRef.current;
      const prevProgress = progressRef.current;
      const tp = prevProgress.topicProgress ?? {};
      const old = tp[topicId];
      const nextTopic = {
        summaryRead: true,
        summaryReadCount: (old?.summaryReadCount ?? 0) + 1,
        lastStudiedAt: now,
        notes: old?.notes,
        itemMarks: old?.itemMarks,
      };

      const nextProgress: ProgressStore = {
        ...prevProgress,
        topicProgress: {
          ...tp,
          [topicId]: nextTopic,
        },
        syncQueue: activeUser
          ? prevProgress.syncQueue
          : enqueueSyncItem(prevProgress, 'topic_progress', topicId),
        updatedAt: now,
      };
      progressRef.current = nextProgress;
      storageAdapter.set(STORE_KEYS.progress, nextProgress);
      setProgress(nextProgress);

      if (activeUser) {
        void pushTopicProgress(activeUser.uid, topicId, nextTopic).catch((err) => {
          console.error('Özet okuma bulut yazma hatası:', err);
        });
      }
      analyticsAdapter.track('summary_read', { topicId });
    });

    const unsubReport = eventBus.on('onQuestionReported', ({ questionId, reason, note }) => {
      const now = new Date().toISOString();
      const profile = communityRef.current.profile;
      const activeUser = firebaseUserRef.current;
      const fb = {
        id: `fb-${Date.now()}`,
        questionId,
        userId: activeUser?.uid ?? profile.userId,
        username: profile.username,
        reason,
        note: note?.trim() || undefined,
        status: 'open' as const,
        createdAt: now,
      };
      setTelemetry((prev) => ({
        ...prev,
        feedbacks: [fb, ...prev.feedbacks],
        updatedAt: now,
      }));
      if (activeUser) {
        void pushNewFeedback(activeUser.uid, fb).catch(() => {});
      }
      analyticsAdapter.track('question_reported', { questionId, reason });
    });

    const unsubSession = eventBus.on('onSessionCompleted', (payload) => {
      analyticsAdapter.track('session_completed', payload as unknown as Record<string, unknown>);
    });

    const unsubSupport = eventBus.on('onSupportSubmitted', (payload) => {
      analyticsAdapter.track('support_submitted', payload as unknown as Record<string, unknown>);
    });

    return () => {
      unsubAnswer();
      unsubSummary();
      unsubReport();
      unsubSession();
      unsubSupport();
    };
  }, []);

  const setPalette = useCallback(
    (palette: PaletteId) => {
      updatePreferences((prev) => ({ ...prev, selectedPalette: palette }));
    },
    [updatePreferences],
  );

  const switchRole = useCallback(
    (role: UserRole) => {
      if (!firebaseUserRef.current || cloudRoleRef.current !== 'admin') {
        notify('Görünüm rolü yalnızca doğrulanmış yöneticiler tarafından değiştirilebilir.', 'warning');
        return;
      }
      updateCommunity((prev) => ({
        ...prev,
        profile: { ...prev.profile, role, updatedAt: new Date().toISOString() },
      }));
      if (role === 'admin') setActiveSection('admin');
      else if (role === 'moderator') setActiveSection('moderator');
      else if (activeSection === 'admin' || activeSection === 'moderator') {
        setActiveSection('study');
      }
    },
    [activeSection, notify, updateCommunity],
  );

  const switchTier = useCallback(
    (tier: UserTier) => {
      if (!firebaseUserRef.current || cloudRoleRef.current !== 'admin') {
        notify('Paket görünümü yalnızca doğrulanmış yöneticiler tarafından değiştirilebilir.', 'warning');
        return;
      }
      updateCommunity((prev) => ({
        ...prev,
        profile: { ...prev.profile, tier, updatedAt: new Date().toISOString() },
      }));
    },
    [notify, updateCommunity],
  );

  const loadDemoProgress = useCallback(() => {
    setProgress(createDemoProgressStore());
    notify('Örnek KPSS çalışma geçmişi yüklendi.', 'success');
  }, [notify]);

  const resetToCleanProgress = useCallback(() => {
    setProgress(createEmptyProgressStore());
    notify('Öğrenci ilerlemesi sıfır başlangıç durumuna getirildi.', 'info');
  }, [notify]);

  const appendAuditLog = useCallback(
    (action: string, target: string, details: string) => {
      const entry = supportAdapter.createAuditEntry(
        communityRef.current.profile.role,
        communityRef.current.profile.username,
        action,
        target,
        details,
      );
      updateCommunity((prev) => ({
        ...prev,
        auditLogs: [entry, ...prev.auditLogs].slice(0, 200),
      }));
      if (
        firebaseUserRef.current &&
        (cloudRoleRef.current === 'admin' || cloudRoleRef.current === 'moderator')
      ) {
        void pushAuditLog(firebaseUserRef.current.uid, {
          ...entry,
          actorRole: cloudRoleRef.current,
        }).catch(() => {});
      }
    },
    [updateCommunity],
  );

  const deleteAccountAndAllData = useCallback(() => {
    const activeUser = firebaseUserRef.current;
    if (activeUser) {
      void deleteCloudAccountData(activeUser.uid)
        .then(() => signOutFromFirebase())
        .catch((err) => {
          console.error('Bulut hesap silme hatası:', err);
        });
    }
    storageAdapter.clearAll();
    setContent(createSeedContentStore());
    setProgress(createEmptyProgressStore());
    setTelemetry(createSeedTelemetryStore());
    setPreferences(createSeedPreferencesStore());
    setCommunity(createSeedCommunityStore());
    setActiveSection('study');
    notify(
      activeUser
        ? 'Hesabınız, Firebase bulut kayıtlarınız ve tüm yerel verileriniz kalıcı olarak silindi.'
        : 'Hesabınız ve tüm yerel verileriniz kalıcı olarak silindi.',
      'warning',
    );
  }, [notify]);

  const openAdminQuestionEditor = useCallback((questionId: string) => {
    if (!firebaseUserRef.current || cloudRoleRef.current !== 'admin') return;
    setAdminEditQuestionId(questionId);
    setActiveSection('admin');
  }, []);

  const clearAdminEditQuestionId = useCallback(() => {
    setAdminEditQuestionId(null);
  }, []);

  const triggerStudyAction = useCallback(
    (action: {
      type: 'open_summary' | 'start_topic_mistakes' | 'start_topic_test';
      topicId: string;
      subtopicId?: string;
    }) => {
      setPendingStudyAction(action);
      setActiveSection('study');
    },
    [],
  );

  const clearPendingStudyAction = useCallback(() => {
    setPendingStudyAction(null);
  }, []);

  const saveTopicNote = useCallback(
    (entityId: string, notes: string) => {
      const now = new Date().toISOString();
      const trimmed = notes.trim();
      const activeUser = firebaseUserRef.current;
      const prevProgress = progressRef.current;
      const tp = prevProgress.topicProgress ?? {};
      const old = tp[entityId];
      const nextTopic = {
        summaryRead: old?.summaryRead ?? false,
        summaryReadCount: old?.summaryReadCount ?? 0,
        lastStudiedAt: now,
        notes: trimmed || undefined,
        itemMarks: old?.itemMarks,
      };

      const nextProgress: ProgressStore = {
        ...prevProgress,
        topicProgress: {
          ...tp,
          [entityId]: nextTopic,
        },
        syncQueue: activeUser
          ? prevProgress.syncQueue
          : enqueueSyncItem(prevProgress, 'topic_progress', entityId),
        updatedAt: now,
      };
      progressRef.current = nextProgress;
      storageAdapter.set(STORE_KEYS.progress, nextProgress);
      setProgress(nextProgress);

      if (activeUser) {
        void pushTopicProgress(activeUser.uid, entityId, nextTopic).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Konu notu bulut yazma hatası:', err);
          }
        });
      }
      notify(trimmed ? 'Çalışma notunuz kaydedildi.' : 'Çalışma notunuz temizlendi.', 'success');
    },
    [notify],
  );

  const setNoteItemMark = useCallback(
    (entityId: string, itemKey: string, status: NoteItemStatus | null) => {
      const now = new Date().toISOString();
      const activeUser = firebaseUserRef.current;
      const prevProgress = progressRef.current;
      const tp = prevProgress.topicProgress ?? {};
      const old = tp[entityId];
      const nextMarks: Record<string, NoteItemStatus> = { ...(old?.itemMarks ?? {}) };

      if (status === null) {
        delete nextMarks[itemKey];
      } else {
        nextMarks[itemKey] = status;
      }

      const cleanedMarks = Object.keys(nextMarks).length > 0 ? nextMarks : undefined;
      const nextTopic = {
        summaryRead: old?.summaryRead ?? false,
        summaryReadCount: old?.summaryReadCount ?? 0,
        lastStudiedAt: now,
        notes: old?.notes,
        itemMarks: cleanedMarks,
      };

      const nextProgress: ProgressStore = {
        ...prevProgress,
        topicProgress: {
          ...tp,
          [entityId]: nextTopic,
        },
        syncQueue: activeUser
          ? prevProgress.syncQueue
          : enqueueSyncItem(prevProgress, 'topic_progress', entityId),
        updatedAt: now,
      };
      progressRef.current = nextProgress;
      storageAdapter.set(STORE_KEYS.progress, nextProgress);
      setProgress(nextProgress);

      if (activeUser) {
        void pushTopicProgress(activeUser.uid, entityId, nextTopic).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Paragraf işareti bulut yazma hatası:', err);
          }
        });
      }
    },
    [],
  );

  const clearTopicItemMarks = useCallback(
    (entityId: string) => {
      const now = new Date().toISOString();
      const activeUser = firebaseUserRef.current;
      const prevProgress = progressRef.current;
      const tp = prevProgress.topicProgress ?? {};
      const old = tp[entityId];
      if (!old?.itemMarks) return;

      const nextTopic = {
        summaryRead: old.summaryRead,
        summaryReadCount: old.summaryReadCount,
        lastStudiedAt: now,
        notes: old.notes,
        itemMarks: undefined,
      };

      const nextProgress: ProgressStore = {
        ...prevProgress,
        topicProgress: {
          ...tp,
          [entityId]: nextTopic,
        },
        syncQueue: activeUser
          ? prevProgress.syncQueue
          : enqueueSyncItem(prevProgress, 'topic_progress', entityId),
        updatedAt: now,
      };
      progressRef.current = nextProgress;
      storageAdapter.set(STORE_KEYS.progress, nextProgress);
      setProgress(nextProgress);

      if (activeUser) {
        void pushTopicProgress(activeUser.uid, entityId, nextTopic).catch((err) => {
          if (!isQuotaExceededError(err)) {
            console.error('Paragraf işaretleri temizleme hatası:', err);
          }
        });
      }
      notify('Bu konudaki paragraf işaretleri temizlendi.', 'info');
    },
    [notify],
  );

  const t = useCallback(
    (key: string) =>
      translateTone(key, preferences.experienceMode, preferences.customToneDictionary),
    [preferences.experienceMode, preferences.customToneDictionary],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      content,
      progress,
      telemetry,
      preferences,
      community,
      authReady,
      firebaseUser,
      cloudRole,
      cloudSyncState,
      lastCloudError,
      signInWithGoogle,
      signOutGoogle,
      syncNow,
      publishContentToCloud,
      syncSupportTicket,
      activeSection,
      setActiveSection,
      adminEditQuestionId,
      openAdminQuestionEditor,
      clearAdminEditQuestionId,
      pendingStudyAction,
      triggerStudyAction,
      clearPendingStudyAction,
      updateContent,
      updateProgress,
      saveQuestionProgress,
      saveTopicNote,
      setNoteItemMark,
      clearTopicItemMarks,
      updateTelemetry,
      updatePreferences,
      updateCommunity,
      setPalette,
      switchRole,
      switchTier,
      loadDemoProgress,
      resetToCleanProgress,
      appendAuditLog,
      deleteAccountAndAllData,
      t,
      toasts,
      notify,
      dismissToast,
    }),
    [
      content,
      progress,
      telemetry,
      preferences,
      community,
      authReady,
      firebaseUser,
      cloudRole,
      cloudSyncState,
      lastCloudError,
      signInWithGoogle,
      signOutGoogle,
      syncNow,
      publishContentToCloud,
      syncSupportTicket,
      activeSection,
      adminEditQuestionId,
      openAdminQuestionEditor,
      clearAdminEditQuestionId,
      pendingStudyAction,
      triggerStudyAction,
      clearPendingStudyAction,
      updateContent,
      updateProgress,
      saveQuestionProgress,
      saveTopicNote,
      setNoteItemMark,
      clearTopicItemMarks,
      updateTelemetry,
      updatePreferences,
      updateCommunity,
      setPalette,
      switchRole,
      switchTier,
      loadDemoProgress,
      resetToCleanProgress,
      appendAuditLog,
      deleteAccountAndAllData,
      t,
      toasts,
      notify,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp yalnızca AppProvider içinde kullanılabilir.');
  return ctx;
}
