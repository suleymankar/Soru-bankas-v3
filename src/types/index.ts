export type OptionKey = 'A' | 'B' | 'C' | 'D' | 'E';

export type QuestionStatus = 'active' | 'flagged' | 'retired';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type CalculatedDifficulty = 'unrated' | DifficultyLevel;
export type CalibrationStatus = 'unrated' | 'rated';
export type CognitiveLevel = 'knowledge' | 'comprehension' | 'application' | 'analysis';
export type QuestionType = 'multiple_choice';

export type UserRole = 'student' | 'moderator' | 'admin';
export type UserTier = 'free' | 'premium';
export type UserAccountStatus = 'active' | 'restricted';

export type ExperienceMode = 'adult_academic' | 'high_school' | 'primary';
export type PaletteId = 'amoled' | 'paper' | 'sepia' | 'high-contrast';

export type AppSection =
  | 'study'
  | 'notes'
  | 'mistakes'
  | 'progress'
  | 'leaderboard'
  | 'support'
  | 'moderator'
  | 'admin'
  | 'settings';

export interface ExamDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
}

export interface SubjectDefinition {
  id: string;
  code: string;
  name: string;
  examTags: string[];
  description: string;
}

export type CurriculumDifficultyLabel = 'Başlangıç' | 'Orta' | 'İleri';

export interface TopicDefinition {
  id: string;
  subjectId: string;
  order: number;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  phase?: string;
  phaseOrder?: number;
  sourceRef?: string;
}

export interface SubtopicDefinition {
  id: string;
  subjectId: string;
  topicId: string;
  order: number;
  code?: string;
  phase?: string;
  title: string;
  subtitle: string;
  learningObjectives?: string;
  prerequisites?: string[];
  difficultyLabel?: CurriculumDifficultyLabel;
  estimatedMinutes: number;
  sourceRef?: string;
}

export interface QuickCheckCard {
  id: string;
  prompt: string;
  answer: string;
}

export interface TopicSummary {
  topicId: string;
  mentalModels: string[];
  keyFormulas: { label: string; latex: string; note: string }[];
  comparisonTable: {
    headers: string[];
    rows: string[][];
  };
  osymTraps: { title: string; detail: string }[];
  quickChecks: QuickCheckCard[];
  updatedAt: string;
}

export interface Question {
  id: string;
  subjectId: string;
  topicId: string;
  subtopicId?: string;
  examTags: string[];
  questionType: QuestionType;
  status: QuestionStatus;
  stem: string;
  svgChart?: string;
  options: Record<OptionKey, string>;
  correctOption: OptionKey;
  hint: string;
  solution: string;
  distractorAnalysis: Partial<Record<OptionKey, string>>;
  initialDifficulty: DifficultyLevel;
  cognitiveLevel: CognitiveLevel;
  batchId?: string;
  createdAt: string;
  updatedAt: string;
}

/* ---------------- 5 BAĞIMSIZ VERİ KUTUSU ---------------- */

// 1. ContentStore (Güncellenebilir tek kutu)
export interface ContentStore {
  schemaVersion: number;
  exams: ExamDefinition[];
  subjects: SubjectDefinition[];
  topics: TopicDefinition[];
  subtopics: SubtopicDefinition[];
  summaries: Record<string, TopicSummary>;
  questions: Question[];
  lastBatchId?: string;
  updatedAt: string;
}

// 2. ProgressStore (İçerik güncellemelerinde asla sıfırlanmaz)
export interface QuestionProgressRecord {
  status: 'unseen' | 'correct' | 'wrong';
  attempts: number;
  correctCount: number;
  wrongCount: number;
  markedForReview: boolean;
  totalTimeSeconds: number;
  lastSolvedAt: string;
  updatedAt: string;
}

export type NoteItemStatus = 'understood' | 'reread' | 'problematic';

export interface TopicProgressRecord {
  summaryRead: boolean;
  summaryReadCount: number;
  lastStudiedAt: string;
  notes?: string;
  itemMarks?: Record<string, NoteItemStatus>;
}

export interface DailyActivityRecord {
  solvedCount: number;
  correctCount: number;
  wrongCount: number;
  timeSpentSeconds: number;
}

export interface SyncQueueItem {
  id: string;
  type: 'question_progress' | 'topic_progress' | 'session_complete';
  entityId: string;
  timestamp: string;
  synced: boolean;
}

export interface ProgressStore {
  schemaVersion: number;
  questionProgress: Record<string, QuestionProgressRecord>;
  topicProgress: Record<string, TopicProgressRecord>;
  dailyActivity: Record<string, DailyActivityRecord>;
  syncQueue: SyncQueueItem[];
  updatedAt: string;
}

// 3. TelemetryStore
export interface QuestionTelemetryRecord {
  questionId: string;
  totalAttempts: number;
  correctCount: number;
  wrongCount: number;
  optionDistribution: Record<OptionKey, number>;
  hintUsedCount: number;
  avgTimeSeconds: number;
  calculatedDifficulty: CalculatedDifficulty;
  updatedAt: string;
}

export type FeedbackReason = 'wrong_question' | 'insufficient_solution' | 'high_quality';

export interface QuestionFeedback {
  id: string;
  questionId: string;
  userId: string;
  username: string;
  reason: FeedbackReason;
  note?: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: string;
}

export interface TelemetryStore {
  schemaVersion: number;
  questionTelemetry: Record<string, QuestionTelemetryRecord>;
  feedbacks: QuestionFeedback[];
  updatedAt: string;
}

// 4. PreferencesAndGamificationStore
export interface PoolMixingPolicy {
  calibrationThreshold: number;
  difficultyErrorThreshold: number;
  injectionBlockSize: 5 | 10 | 20;
  injectionStrategy: 'random_within_block';
  showCalibrationBadge: boolean;
  minValidSolveSeconds: number;
  tiers: {
    free: { allowPureRatedFilter: boolean };
    premium: { allowPureRatedFilter: boolean };
  };
}

export interface FeatureFlags {
  enableLeaderboard: boolean;
  enableSupportCenter: boolean;
  enableMistakeBook: boolean;
  enableProgressCockpit: boolean;
  enableTimedMockExam: boolean;
  enableQuestionReporting: boolean;
  enableHints: boolean;
  enableOptionElimination: boolean;
}

export interface GamificationState {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string;
  badges: string[];
  miniGameScores: Record<string, number>;
}

export type AnswerRevealMode = 'instant' | 'confirm';

export interface StudyPreferences {
  showTimer: boolean;
  enableKeyboardShortcuts: boolean;
  defaultExamId: string;
  answerRevealMode?: AnswerRevealMode;
}

export interface PreferencesAndGamificationStore {
  schemaVersion: number;
  experienceMode: ExperienceMode;
  selectedPalette: PaletteId;
  studyPrefs: StudyPreferences;
  poolPolicy: PoolMixingPolicy;
  featureFlags: FeatureFlags;
  customThemeTokens: Partial<Record<PaletteId, Record<string, string>>>;
  customToneDictionary: Record<string, string>;
  gamification: GamificationState;
  updatedAt: string;
}

// 5. UserAndCommunityStore
export interface UserProfile {
  userId: string;
  username: string;
  role: UserRole;
  tier: UserTier;
  status: UserAccountStatus;
  forceRename: boolean;
  forceRenameReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  examId: string;
  weeklyScore: number;
  overallScore: number;
  solvedCount: number;
  accuracyPercent: number;
  updatedAt: string;
}

export type SupportCategory = 'content_error' | 'technical_bug' | 'account_tier' | 'suggestion';
export type SupportTicketStatus = 'open' | 'in_review' | 'answered' | 'resolved' | 'escalated';

export interface SupportMessage {
  id: string;
  senderRole: UserRole;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  username: string;
  category: SupportCategory;
  subject: string;
  status: SupportTicketStatus;
  escalatedToAdmin: boolean;
  metadata: {
    theme: PaletteId;
    viewport: string;
    appVersion: string;
    buildTarget: 'web' | 'mobile';
  };
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorRole: UserRole;
  actorName: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface UserAndCommunityStore {
  schemaVersion: number;
  profile: UserProfile;
  bannedWords: string[];
  leaderboard: LeaderboardEntry[];
  supportTickets: SupportTicket[];
  auditLogs: AuditLogEntry[];
  updatedAt: string;
}

/* ---------------- TEMA VE EKLENTİ SÖZLEŞMELERİ ---------------- */

export type PluginSlotName = 'question_footer_slot' | 'session_complete_slot';

export interface ThemeManifest {
  id: ExperienceMode;
  name: string;
  description: string;
  density: 'compact' | 'comfortable' | 'spacious';
  toneDictionary: Record<string, string>;
  supportedSlots: PluginSlotName[];
}

/* ---------------- ADAPTÖR SÖZLEŞMELERİ ---------------- */

export type StoreKey =
  | 'ap_store_content_v1'
  | 'ap_store_progress_v1'
  | 'ap_store_telemetry_v1'
  | 'ap_store_preferences_v1'
  | 'ap_store_community_v1';

export interface StorageAdapter {
  get<T>(key: StoreKey): T | null;
  set<T>(key: StoreKey, value: T): void;
  remove(key: StoreKey): void;
  clearAll(): void;
}

export interface AnalyticsAdapter {
  track(eventName: string, payload?: Record<string, unknown>): void;
  getRecentEvents(): { eventName: string; payload?: Record<string, unknown>; timestamp: string }[];
}

export interface AuthAdapter {
  getProfile(): UserProfile;
  updateProfile(patch: Partial<UserProfile>): UserProfile;
  deleteAccountAndAllData(): void;
}

export interface EntitlementAdapter {
  isPremium(tier: UserTier): boolean;
  canUsePureRatedFilter(tier: UserTier, policy: PoolMixingPolicy): boolean;
}

export interface FileAdapter {
  downloadJson(filename: string, data: unknown): void;
  downloadBlob(filename: string, blob: Blob): void;
  readTextFile(file: File): Promise<string>;
  readArrayBuffer(file: File): Promise<ArrayBuffer>;
}

export interface PlatformAdapter {
  readonly buildTarget: 'web' | 'mobile';
  readonly enableAdminStudio: boolean;
  readonly appVersion: string;
  getViewportLabel(): string;
  registerBackHandler(handler: () => boolean): () => void;
}

/* ---------------- SAĞLIK KONTROLÜ VE İÇE AKTARIM ---------------- */

export interface HealthCheckItem {
  id: number;
  title: string;
  passed: boolean;
  summary: string;
  details: string[];
}

export type ImportRowSeverity = 'valid' | 'warning' | 'error';

export interface DuplicateMatchInfo {
  type: 'exact_content' | 'exact_in_batch' | 'high_similarity' | 'retired_match' | 'none';
  similarity: number;
  matchedQuestionId?: string;
  matchedQuestion?: Question;
  matchedStatus?: QuestionStatus;
  matchedRowNumber?: number;
}

export interface ImportValidatedRow {
  rowNumber: number;
  rawId: string;
  assignedId: string;
  mode: 'insert' | 'upsert';
  matchedBy?: 'id' | 'content';
  isSubtopicMappingOnly?: boolean;
  severity: ImportRowSeverity;
  errors: string[];
  warnings: string[];
  duplicateInfo: DuplicateMatchInfo;
  userDecision?: 'pending' | 'skip' | 'force_add';
  orphanTopic?: { subjectId: string; topicId: string };
  resolvedTopicId?: string;
  orphanSubtopic?: { topicId: string; subtopicId: string };
  resolvedSubtopicId?: string;
  routedToOther?: boolean;
  otherReason?: string;
  question: Partial<Question>;
  changedFields?: string[];
  rawRow: Record<string, string>;
}
