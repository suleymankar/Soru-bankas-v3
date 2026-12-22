import type {
  AnalyticsAdapter,
  AuditLogEntry,
  AuthAdapter,
  EntitlementAdapter,
  FileAdapter,
  LeaderboardEntry,
  PaletteId,
  PlatformAdapter,
  PoolMixingPolicy,
  StorageAdapter,
  StoreKey,
  SupportCategory,
  SupportTicket,
  SupportTicketStatus,
  UserAndCommunityStore,
  UserProfile,
  UserRole,
  UserTier,
} from '../types';

export const STORE_KEYS: Record<
  'content' | 'progress' | 'telemetry' | 'preferences' | 'community',
  StoreKey
> = {
  content: 'ap_store_content_v1',
  progress: 'ap_store_progress_v1',
  telemetry: 'ap_store_telemetry_v1',
  preferences: 'ap_store_preferences_v1',
  community: 'ap_store_community_v1',
};

const ALL_STORE_KEYS: StoreKey[] = Object.values(STORE_KEYS);

/* ---------------- 1. STORAGE ADAPTER (Faz 1 LocalStorage) ---------------- */

class LocalStorageAdapter implements StorageAdapter {
  private memoryFallback = new Map<string, string>();

  get<T>(key: StoreKey): T | null {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      const fallback = this.memoryFallback.get(key);
      return fallback ? (JSON.parse(fallback) as T) : null;
    }
  }

  set<T>(key: StoreKey, value: T): void {
    const serialized = JSON.stringify(value);
    try {
      window.localStorage.setItem(key, serialized);
    } catch {
      this.memoryFallback.set(key, serialized);
    }
  }

  remove(key: StoreKey): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      this.memoryFallback.delete(key);
    }
  }

  clearAll(): void {
    for (const key of ALL_STORE_KEYS) {
      this.remove(key);
    }
    this.memoryFallback.clear();
  }
}

export const storageAdapter: StorageAdapter = new LocalStorageAdapter();

/* ---------------- 2. ANALYTICS ADAPTER ---------------- */

class LocalAnalyticsAdapter implements AnalyticsAdapter {
  private events: { eventName: string; payload?: Record<string, unknown>; timestamp: string }[] = [];

  track(eventName: string, payload?: Record<string, unknown>): void {
    this.events.unshift({
      eventName,
      payload,
      timestamp: new Date().toISOString(),
    });
    if (this.events.length > 200) {
      this.events.length = 200;
    }
  }

  getRecentEvents() {
    return [...this.events];
  }
}

export const analyticsAdapter: AnalyticsAdapter = new LocalAnalyticsAdapter();

/* ---------------- 3. ENTITLEMENT ADAPTER ---------------- */

export const entitlementAdapter: EntitlementAdapter = {
  isPremium(tier: UserTier): boolean {
    return tier === 'premium';
  },
  canUsePureRatedFilter(tier: UserTier, policy: PoolMixingPolicy): boolean {
    return tier === 'premium'
      ? policy.tiers.premium.allowPureRatedFilter
      : policy.tiers.free.allowPureRatedFilter;
  },
};

/* ---------------- 4. FILE ADAPTER ---------------- */

export const fileAdapter: FileAdapter = {
  downloadJson(filename: string, data: unknown): void {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    this.downloadBlob(filename, blob);
  },
  downloadBlob(filename: string, blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  readTextFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Dosya metin olarak okunamadı.'));
      reader.readAsText(file, 'UTF-8');
    });
  },
  readArrayBuffer(file: File): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(new Error('Dosya ikili veri olarak okunamadı.'));
      reader.readAsArrayBuffer(file);
    });
  },
};

/* ---------------- 5. PLATFORM ADAPTER (Web / Mobile Capacitor Hazır) ---------------- */

const rawBuildTarget = (import.meta.env.VITE_BUILD_TARGET as string | undefined) ?? 'web';
const rawEnableAdmin = (import.meta.env.VITE_ENABLE_ADMIN_STUDIO as string | undefined) ?? 'true';

export const platformAdapter: PlatformAdapter = {
  buildTarget: rawBuildTarget === 'mobile' ? 'mobile' : 'web',
  enableAdminStudio: rawEnableAdmin !== 'false',
  appVersion: '1.0.0-faz1',
  getViewportLabel(): string {
    if (typeof window === 'undefined') return '1440x900';
    return `${window.innerWidth}x${window.innerHeight}`;
  },
  registerBackHandler(handler: () => boolean): () => void {
    const onPopState = () => {
      handler();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  },
};

/* ---------------- 6. AUTH, LEADERBOARD & SUPPORT ADAPTERS ---------------- */

export function createAuthAdapter(
  getCommunity: () => UserAndCommunityStore,
  setCommunity: (next: UserAndCommunityStore) => void,
  onClearAll: () => void,
): AuthAdapter {
  return {
    getProfile(): UserProfile {
      return getCommunity().profile;
    },
    updateProfile(patch: Partial<UserProfile>): UserProfile {
      const store = getCommunity();
      const updated: UserProfile = {
        ...store.profile,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setCommunity({
        ...store,
        profile: updated,
        updatedAt: updated.updatedAt,
      });
      return updated;
    },
    deleteAccountAndAllData(): void {
      storageAdapter.clearAll();
      onClearAll();
    },
  };
}

export const leaderboardAdapter = {
  difficultyMultiplier(difficulty: 'easy' | 'medium' | 'hard' | 'unrated'): number {
    switch (difficulty) {
      case 'hard':
        return 30;
      case 'medium':
        return 20;
      case 'easy':
        return 12;
      default:
        return 18;
    }
  },
  applyAnswerScore(
    entries: LeaderboardEntry[],
    profile: UserProfile,
    examId: string,
    isCorrect: boolean,
    difficulty: 'easy' | 'medium' | 'hard' | 'unrated',
    elapsedSeconds: number,
    minValidSeconds: number,
  ): LeaderboardEntry[] {
    const now = new Date().toISOString();
    const validForScore = elapsedSeconds >= minValidSeconds;
    const gained = isCorrect && validForScore ? this.difficultyMultiplier(difficulty) : 0;

    const existingIndex = entries.findIndex(
      (e) => e.userId === profile.userId && e.examId === examId,
    );

    if (existingIndex === -1) {
      return [
        ...entries,
        {
          userId: profile.userId,
          username: profile.username,
          examId,
          weeklyScore: gained,
          overallScore: gained,
          solvedCount: 1,
          accuracyPercent: isCorrect ? 100 : 0,
          updatedAt: now,
        },
      ];
    }

    const current = entries[existingIndex];
    const nextSolved = current.solvedCount + 1;
    const prevCorrect = Math.round((current.accuracyPercent / 100) * current.solvedCount);
    const nextCorrect = prevCorrect + (isCorrect ? 1 : 0);
    const nextAcc = Math.round((nextCorrect / nextSolved) * 100);

    const updated: LeaderboardEntry = {
      ...current,
      username: profile.username,
      weeklyScore: current.weeklyScore + gained,
      overallScore: current.overallScore + gained,
      solvedCount: nextSolved,
      accuracyPercent: nextAcc,
      updatedAt: now,
    };

    const clone = [...entries];
    clone[existingIndex] = updated;
    return clone;
  },
};

export const supportAdapter = {
  createTicket(params: {
    profile: UserProfile;
    category: SupportCategory;
    subject: string;
    body: string;
    theme: PaletteId;
  }): SupportTicket {
    const now = new Date().toISOString();
    const ticketId = `DST-${Math.floor(1000 + Math.random() * 9000)}`;
    return {
      id: ticketId,
      userId: params.profile.userId,
      username: params.profile.username,
      category: params.category,
      subject: params.subject.trim(),
      status: 'open',
      escalatedToAdmin: false,
      metadata: {
        theme: params.theme,
        viewport: platformAdapter.getViewportLabel(),
        appVersion: platformAdapter.appVersion,
        buildTarget: platformAdapter.buildTarget,
      },
      messages: [
        {
          id: `msg-${Date.now()}`,
          senderRole: 'student',
          senderName: params.profile.username,
          body: params.body.trim(),
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
  },
  appendReply(
    tickets: SupportTicket[],
    ticketId: string,
    senderRole: UserRole,
    senderName: string,
    body: string,
    nextStatus?: SupportTicketStatus,
  ): SupportTicket[] {
    const now = new Date().toISOString();
    return tickets.map((t) => {
      if (t.id !== ticketId) return t;
      return {
        ...t,
        status: nextStatus ?? (senderRole === 'student' ? 'open' : 'answered'),
        messages: [
          ...t.messages,
          {
            id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            senderRole,
            senderName,
            body: body.trim(),
            createdAt: now,
          },
        ],
        updatedAt: now,
      };
    });
  },
  createAuditEntry(
    actorRole: UserRole,
    actorName: string,
    action: string,
    target: string,
    details: string,
  ): AuditLogEntry {
    return {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorRole,
      actorName,
      action,
      target,
      details,
      createdAt: new Date().toISOString(),
    };
  },
};
