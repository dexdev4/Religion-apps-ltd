// Everything the app remembers. It is kept only on this device (localStorage).

import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Canon } from './bible';
import { setDateOverride, todayKey, type DayKey } from './dates';
import { recordRecall, startMemory, type MemoryState } from './memory';
import { defaultReminder, type ReminderSettings } from './reminders';
import type { Tier } from './plan';
import { TIER_RANK } from './plan';
import { reviewCard, type CardState } from './srs';

export type TextSize = 'sm' | 'md' | 'lg' | 'xl';
export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  canon: Canon;
  onboarded: boolean;
  textSize: TextSize;
  theme: Theme;
  /** Opens every written day, for trying the plan early. */
  preview: boolean;
  /** Pretend today is another date (for testing the calendar). */
  dateOverride: DayKey | null;
  /** Daily reminder (Android app only). */
  reminder: ReminderSettings;
  /** Reading-aloud speed, as a multiple of the normal pace. */
  listenSpeed: number;
  /** Who reads aloud: the app's own natural voice, or the phone's text-to-speech voice. */
  listenVoice: ListenVoice;
  /** Which of the app's voices (an id from APP_VOICES). */
  appVoice: string;
}

export type ListenVoice = 'app' | 'phone';

export interface DayResult {
  completedOn: DayKey;
  correct: number;
  total: number;
}

export interface ReviewResult {
  best: number;
  tier: Tier | null;
  takenOn: DayKey;
  attempts: number;
}

export interface CustomVerse {
  id: string;
  ref: string;
  addedOn: DayKey;
}

export interface AppState {
  settings: Settings;
  /** Finished daily sessions, keyed by plan date. */
  days: Record<DayKey, DayResult>;
  /** Dates on which a session was finished (for streaks). */
  activity: Record<DayKey, true>;
  cards: Record<string, CardState>;
  memory: Record<string, MemoryState>;
  customVerses: CustomVerse[];
  /** Month reviews keyed "YYYY-MM". */
  reviews: Record<string, ReviewResult>;

  updateSettings: (patch: Partial<Settings>) => void;
  answerQuestion: (id: string, correct: boolean) => void;
  completeDay: (planDate: DayKey, correct: number, total: number) => void;
  startVerse: (id: string) => void;
  recordVerse: (id: string, passed: boolean) => void;
  addCustomVerse: (ref: string) => string;
  removeCustomVerse: (id: string) => void;
  recordReview: (monthKey: string, percent: number, tier: Tier | null) => void;
  resetAll: () => void;
  importData: (data: unknown) => boolean;
}

const defaults = {
  settings: {
    canon: 'catholic' as Canon,
    onboarded: false,
    textSize: 'md' as TextSize,
    theme: 'system' as Theme,
    preview: false,
    dateOverride: null,
    reminder: defaultReminder,
    listenSpeed: 1,
    listenVoice: 'app' as ListenVoice,
    appVoice: 'bruno',
  },
  days: {},
  activity: {},
  cards: {},
  memory: {},
  customVerses: [],
  reviews: {},
};

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...defaults,

      updateSettings: (patch) => {
        if ('dateOverride' in patch) setDateOverride(patch.dateOverride ?? null);
        set((s) => ({ settings: { ...s.settings, ...patch } }));
      },

      answerQuestion: (id, correct) =>
        set((s) => ({ cards: { ...s.cards, [id]: reviewCard(s.cards[id], correct, todayKey()) } })),

      completeDay: (planDate, correct, total) =>
        set((s) => {
          const today = todayKey();
          const prev = s.days[planDate];
          return {
            days: { ...s.days, [planDate]: prev ?? { completedOn: today, correct, total } },
            activity: { ...s.activity, [today]: true },
          };
        }),

      startVerse: (id) =>
        set((s) => (s.memory[id] ? s : { memory: { ...s.memory, [id]: startMemory(todayKey()) } })),

      recordVerse: (id, passed) =>
        set((s) => {
          const state = s.memory[id] ?? startMemory(todayKey());
          return { memory: { ...s.memory, [id]: recordRecall(state, passed, todayKey()) } };
        }),

      addCustomVerse: (ref) => {
        const existing = get().customVerses.find((v) => v.ref === ref);
        if (existing) return existing.id;
        const id = `custom-${Date.now().toString(36)}`;
        set((s) => ({
          customVerses: [...s.customVerses, { id, ref, addedOn: todayKey() }],
          memory: { ...s.memory, [id]: startMemory(todayKey()) },
        }));
        return id;
      },

      removeCustomVerse: (id) =>
        set((s) => {
          const memory = { ...s.memory };
          delete memory[id];
          return { customVerses: s.customVerses.filter((v) => v.id !== id), memory };
        }),

      recordReview: (monthKey, percent, tier) =>
        set((s) => {
          const prev = s.reviews[monthKey];
          const better = !prev || percent > prev.best;
          const bestTier =
            prev?.tier && (!tier || TIER_RANK[prev.tier] >= TIER_RANK[tier]) ? prev.tier : tier;
          return {
            reviews: {
              ...s.reviews,
              [monthKey]: {
                best: better ? percent : prev.best,
                tier: bestTier,
                takenOn: todayKey(),
                attempts: (prev?.attempts ?? 0) + 1,
              },
            },
          };
        }),

      resetAll: () => set((s) => ({ ...defaults, settings: { ...defaults.settings, canon: s.settings.canon } })),

      importData: (data) => {
        if (!data || typeof data !== 'object') return false;
        const d = data as Partial<AppState>;
        if (!d.settings || !d.days) return false;
        set({
          settings: { ...defaults.settings, ...d.settings, reminder: { ...defaultReminder, ...d.settings.reminder } },
          days: d.days ?? {},
          activity: d.activity ?? {},
          cards: d.cards ?? {},
          memory: d.memory ?? {},
          customVerses: d.customVerses ?? [],
          reviews: d.reviews ?? {},
        });
        setDateOverride(d.settings.dateOverride ?? null);
        return true;
      },
    }),
    {
      name: 'scripture-year',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        settings: s.settings,
        days: s.days,
        activity: s.activity,
        cards: s.cards,
        memory: s.memory,
        customVerses: s.customVerses,
        reviews: s.reviews,
      }),
      // Saved settings are merged over the defaults, so settings added later get their default values.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        return {
          ...current,
          ...p,
          settings: {
            ...current.settings,
            ...p.settings,
            reminder: { ...current.settings.reminder, ...p.settings?.reminder },
          },
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state) setDateOverride(state.settings.dateOverride);
      },
    },
  ),
);

// The date can change while the app stays open, or while it waits in the background overnight (usual on
// Android). Screens re-render when it does: checked every minute and whenever the app comes back into view.
const dayListeners = new Set<() => void>();
let lastDay = '';
function checkDay() {
  const now = todayKey();
  if (now !== lastDay) {
    lastDay = now;
    dayListeners.forEach((l) => l());
  }
}
let dayTimer: number | undefined;
function subscribeDay(listener: () => void) {
  if (dayListeners.size === 0) {
    lastDay = todayKey();
    dayTimer = window.setInterval(checkDay, 60_000);
    document.addEventListener('visibilitychange', checkDay);
    window.addEventListener('focus', checkDay);
  }
  dayListeners.add(listener);
  return () => {
    dayListeners.delete(listener);
    if (dayListeners.size === 0) {
      window.clearInterval(dayTimer);
      document.removeEventListener('visibilitychange', checkDay);
      window.removeEventListener('focus', checkDay);
    }
  };
}

/** Today's date (or the testing override), re-rendering when it changes. */
export function useToday(): DayKey {
  useStore((s) => s.settings.dateOverride);
  return useSyncExternalStore(subscribeDay, todayKey);
}

export function exportData(): string {
  const s = useStore.getState();
  return JSON.stringify(
    {
      app: 'scripture-year',
      exportedOn: todayKey(),
      settings: s.settings,
      days: s.days,
      activity: s.activity,
      cards: s.cards,
      memory: s.memory,
      customVerses: s.customVerses,
      reviews: s.reviews,
    },
    null,
    1,
  );
}
