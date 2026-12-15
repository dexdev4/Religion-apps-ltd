// The bridge to the Android app (android/app/src/main/java/.../NativeBridge.java).
// Undefined in the browser, where everything here is a no-op.

export type NotificationStatus = 'granted' | 'prompt' | 'denied';

export interface NativeApp {
  /** System bar and cutout insets in CSS pixels, as JSON {top, right, bottom, left}. */
  insets(): string;
  setDarkTheme(dark: boolean): void;
  /** Reminder settings and reading state as JSON (see reminderPayload). Returns false if rejected. */
  setReminder(json: string): boolean;
  notificationStatus(): NotificationStatus;
  /** Answers with a "scriptureyear-notifications" window event whose detail is the new status. */
  requestNotificationPermission(): void;
  openNotificationSettings(): void;
  /** False only when the phone has no working speech engine. */
  canSpeak(): boolean;
  /**
   * Reads a JSON array of strings aloud in order, at a rate where 1 is normal. "scriptureyear-speech" window
   * events follow, with detail "part:TOKEN:INDEX" as each starts, then "done:TOKEN" or "stopped:TOKEN".
   */
  speak(partsJson: string, rate: number, token: number): void;
  stopSpeaking(): void;
  /** Opens the phone's text-to-speech settings (voice, speed, more voices). */
  openSpeechSettings(): void;
  /** Keeps the screen from sleeping while the app's own voice reads (it stops when the app is hidden). */
  keepScreenOn?(on: boolean): void;
  /** Opens the system share sheet with plain text. */
  share(text: string): void;
  /** Asks where to save a file and writes the text there; a "scriptureyear-file-saved" event reports back. */
  saveFile(name: string, text: string): void;
}

export const nativeApp: NativeApp | undefined = (window as unknown as { ScriptureYearApp?: NativeApp })
  .ScriptureYearApp;

export const NOTIFICATIONS_EVENT = 'scriptureyear-notifications';
export const SPEECH_EVENT = 'scriptureyear-speech';
/** Its detail is "saved", "cancelled" or "failed". */
export const FILE_SAVED_EVENT = 'scriptureyear-file-saved';

/** Sets --native-inset-* before the first render, so nothing jumps; the app updates them after that. */
export function applyNativeInsets(): void {
  if (!nativeApp) return;
  try {
    const insets = JSON.parse(nativeApp.insets()) as Record<string, number>;
    for (const side of ['top', 'right', 'bottom', 'left']) {
      document.documentElement.style.setProperty(`--native-inset-${side}`, `${insets[side] ?? 0}px`);
    }
  } catch {
    // Leave the CSS defaults (0px).
  }
}
