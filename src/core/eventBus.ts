import type { FeedbackReason, OptionKey, SupportCategory } from '../types';

export interface AppEventMap {
  onQuestionAnswered: {
    questionId: string;
    topicId: string;
    subtopicId?: string;
    examId: string;
    selectedOption: OptionKey;
    isCorrect: boolean;
    elapsedSeconds: number;
    hintUsed: boolean;
    markedForReview?: boolean;
  };
  onSessionCompleted: {
    mode: 'practice' | 'mistakes' | 'mock_exam';
    examId: string;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    blankCount: number;
    durationSeconds: number;
  };
  onSummaryRead: {
    topicId: string;
  };
  onSupportSubmitted: {
    ticketId: string;
    category: SupportCategory;
  };
  onQuestionReported: {
    questionId: string;
    reason: FeedbackReason;
    note?: string;
  };
}

type EventKey = keyof AppEventMap;
type EventListener<K extends EventKey> = (payload: AppEventMap[K]) => void;

class TypedEventBus {
  private listeners = new Map<EventKey, Set<(payload: never) => void>>();

  on<K extends EventKey>(event: K, listener: EventListener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const fn = listener as (payload: never) => void;
    set.add(fn);
    return () => {
      this.listeners.get(event)?.delete(fn);
    };
  }

  emit<K extends EventKey>(event: K, payload: AppEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((listener) => {
      try {
        (listener as EventListener<K>)(payload);
      } catch (err) {
        console.error(`[EventBus] Dinleyici hatası (${event}):`, err);
      }
    });
  }
}

export const eventBus = new TypedEventBus();
