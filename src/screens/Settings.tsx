import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Segmented, Switch, TopBar, useToast } from '../components/ui';
import type { Canon } from '../lib/bible';
import { TRANSLATION } from '../lib/bible';
import { todayKey } from '../lib/dates';
import { FILE_SAVED_EVENT, NOTIFICATIONS_EVENT, nativeApp, type NotificationStatus } from '../lib/native';
import { APP_VOICES } from '../lib/appVoice';
import {
  appVoiceAvailable,
  canListen,
  canUsePhoneVoice,
  currentVoice,
  formatSpeed,
  listen,
  LISTEN_SPEEDS,
  setListenSpeed,
  setListenVoice,
  stop,
  stopIf,
  useListen,
} from '../lib/readAloud';
import { realToday, type ReminderSettings } from '../lib/reminders';
import { exportData, useStore, type ListenVoice, type TextSize, type Theme } from '../lib/store';

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const resetAll = useStore((s) => s.resetAll);
  const importData = useStore((s) => s.importData);
  const [toast, showToast] = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  // In the Android app the system's save screen writes the file; the result comes back as an event.
  useEffect(() => {
    if (!nativeApp) return;
    const onSaved = (e: Event) => {
      const result = (e as CustomEvent<string>).detail;
      if (result === 'saved') showToast('Backup saved');
      else if (result === 'failed') showToast("Couldn't save the backup");
    };
    window.addEventListener(FILE_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(FILE_SAVED_EVENT, onSaved);
  }, [showToast]);

  const download = () => {
    const name = `scripture-year-backup-${todayKey()}.json`;
    if (nativeApp) {
      nativeApp.saveFile(name, exportData());
      return;
    }
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup downloaded');
  };

  return (
    <div className="screen">
      <TopBar title="Settings" back="/" />

      <section className="stack">
        <h2 className="tag">Your Bible</h2>
        <div className="card flat stack">
          <Segmented<Canon>
            label="Bible"
            value={settings.canon}
            onChange={(canon) => update({ canon })}
            options={[
              { value: 'catholic', label: 'Catholic · 73 books' },
              { value: 'protestant', label: 'Protestant · 66 books' },
            ]}
          />
          <p className="small muted" style={{ margin: 0 }}>
            Catholic Bibles include Tobit, Judith, 1–2 Maccabees, Wisdom, Sirach and Baruch, and longer Esther and Daniel.
            They appear in the reader and in the months where they belong.
          </p>
        </div>
      </section>

      <section className="stack mt-24">
        <h2 className="tag">Reading</h2>
        <div className="card flat stack">
          <div className="small" style={{ fontWeight: 600 }}>Text size</div>
          <Segmented<TextSize>
            label="Text size"
            value={settings.textSize}
            onChange={(textSize) => update({ textSize })}
            options={[
              { value: 'sm', label: 'Small' },
              { value: 'md', label: 'Medium' },
              { value: 'lg', label: 'Large' },
              { value: 'xl', label: 'Largest' },
            ]}
          />
          <p className="reading" style={{ margin: 0 }}>In the beginning, God created the heavens and the earth.</p>
          <div className="small" style={{ fontWeight: 600 }}>Appearance</div>
          <Segmented<Theme>
            label="Appearance"
            value={settings.theme}
            onChange={(theme) => update({ theme })}
            options={[
              { value: 'system', label: 'Automatic' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
          {canListen() && <ListenSettings />}
        </div>
      </section>

      {nativeApp && <ReminderSection />}

      <section className="stack mt-24">
        <h2 className="tag">Preview</h2>
        <div className="card flat stack">
          <div className="row-between">
            <div className="grow">
              <div style={{ fontWeight: 600 }}>Open every written day</div>
              <div className="small muted">Try the whole of January now instead of a day at a time.</div>
            </div>
            <Switch checked={settings.preview} onChange={(preview) => update({ preview })} label="Open every written day" />
          </div>
          <div className="divider" />
          <div className="row-between">
            <div className="grow">
              <div style={{ fontWeight: 600 }}>Pretend today is</div>
              <div className="small muted">For testing the calendar. Leave empty to use the real date.</div>
            </div>
            <input
              type="date"
              value={settings.dateOverride ?? ''}
              onChange={(e) => update({ dateOverride: e.target.value || null })}
              aria-label="Pretend today is"
              style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '6px 8px', background: 'var(--surface)' }}
            />
          </div>
        </div>
      </section>

      <section className="stack mt-24">
        <h2 className="tag">Your data</h2>
        <div className="card flat stack">
          <p className="small muted" style={{ margin: 0 }}>
            Everything is stored only on this device. There's no account, no tracking and nothing is sent anywhere. Download
            a backup to move to another device.
          </p>
          <div className="grid-2">
            <button className="btn" onClick={download}>Download backup</button>
            <button className="btn" onClick={() => file.current?.click()}>Restore backup</button>
          </div>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const ok = importData(JSON.parse(await f.text()));
                showToast(ok ? 'Backup restored' : "That file isn't a Scripture Year backup");
              } catch {
                showToast("That file couldn't be read");
              }
              e.target.value = '';
            }}
          />
          {confirmReset ? (
            <div className="feedback bad stack">
              <h3>Erase all progress?</h3>
              <p>Days completed, quiz history, memory verses and your collection will be removed from this device.</p>
              <div className="grid-2">
                <button className="btn" onClick={() => setConfirmReset(false)}>Cancel</button>
                <button
                  className="btn"
                  style={{ background: 'var(--bad)', color: '#fff', borderColor: 'transparent' }}
                  onClick={() => {
                    resetAll();
                    setConfirmReset(false);
                    showToast('Progress erased');
                  }}
                >
                  Erase
                </button>
              </div>
            </div>
          ) : (
            <button className="btn ghost small" style={{ color: 'var(--bad)' }} onClick={() => setConfirmReset(true)}>
              Erase all progress
            </button>
          )}
        </div>
      </section>

      <section className="stack mt-24">
        <h2 className="tag">About</h2>
        <div className="card flat stack small">
          <p style={{ margin: 0 }}>
            <b>Scripture Year</b> takes you through the whole Bible in a year: one section each month, a short daily
            session, and the verses worth knowing by heart.
          </p>
          <p className="muted" style={{ margin: 0 }}>Bible text: {TRANSLATION.note}</p>
          <p className="muted" style={{ margin: 0 }}>Version {__APP_VERSION__}</p>
          <div className="row wrap" style={{ gap: 16 }}>
            <Link to="/settings/privacy">Privacy policy</Link>
            <Link to="/settings/licenses">Open-source licenses</Link>
          </div>
        </div>
      </section>
      {toast}
    </div>
  );
}

/** Daily reminder settings. Shown only in the Android app, which does the scheduling. */
function ReminderSection() {
  const reminder = useStore((s) => s.settings.reminder);
  const update = useStore((s) => s.updateSettings);
  const [status, setStatus] = useState<NotificationStatus>(() => nativeApp?.notificationStatus() ?? 'denied');
  // The reader switched reminders on but Android has not allowed notifications yet.
  const [wantOn, setWantOn] = useState(false);
  const set = (patch: Partial<ReminderSettings>) => update({ reminder: { ...reminder, ...patch } });

  useEffect(() => {
    const onStatus = (e: Event) => setStatus((e as CustomEvent<NotificationStatus>).detail);
    window.addEventListener(NOTIFICATIONS_EVENT, onStatus);
    return () => window.removeEventListener(NOTIFICATIONS_EVENT, onStatus);
  }, []);

  // Turns reminders on once permission arrives, from the dialog or from the system settings.
  useEffect(() => {
    if (wantOn && status === 'granted') {
      update({ reminder: { ...reminder, enabled: true, enabledOn: realToday() } });
      setWantOn(false);
    }
  }, [wantOn, status, reminder, update]);

  const toggle = (on: boolean) => {
    if (!on) {
      set({ enabled: false });
      setWantOn(false);
      return;
    }
    const now = nativeApp?.notificationStatus() ?? 'denied';
    setStatus(now);
    if (now === 'granted') {
      set({ enabled: true, enabledOn: realToday() });
    } else {
      setWantOn(true);
      if (now === 'prompt') nativeApp?.requestNotificationPermission();
    }
  };

  const blocked = (reminder.enabled || wantOn) && status === 'denied';
  // On after a restore on another phone, which has not been asked yet.
  const notAsked = reminder.enabled && !wantOn && status === 'prompt';

  return (
    <section className="stack mt-24">
      <h2 className="tag">Reminder</h2>
      <div className="card flat stack">
        <div className="row-between">
          <div className="grow">
            <div style={{ fontWeight: 600 }}>Daily reminder</div>
            <div className="small muted">One notification a day, at the time you choose, and none on days you've already read.</div>
          </div>
          <Switch checked={reminder.enabled || wantOn} onChange={toggle} label="Daily reminder" />
        </div>
        {blocked && (
          <div className="feedback bad stack">
            <p style={{ margin: 0 }}>Notifications are turned off for Scripture Year in your phone's settings.</p>
            <button className="btn" onClick={() => nativeApp?.openNotificationSettings()}>
              Open notification settings
            </button>
          </div>
        )}
        {notAsked && (
          <div className="feedback bad stack">
            <p style={{ margin: 0 }}>Scripture Year needs permission to send notifications on this phone.</p>
            <button className="btn" onClick={() => nativeApp?.requestNotificationPermission()}>
              Allow notifications
            </button>
          </div>
        )}
        {reminder.enabled && (
          <>
            <div className="divider" />
            <div className="row-between">
              <div className="grow" style={{ fontWeight: 600 }}>Time</div>
              <input
                type="time"
                value={reminder.time}
                onChange={(e) => e.target.value && set({ time: e.target.value })}
                aria-label="Reminder time"
                style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '6px 8px', background: 'var(--surface)' }}
              />
            </div>
            <div className="divider" />
            <div className="row-between">
              <div className="grow">
                <div style={{ fontWeight: 600 }}>Gentle catch-up nudges</div>
                <div className="small muted">After two missed days, a gentler message to help you pick up again.</div>
              </div>
              <Switch checked={reminder.catchUp} onChange={(catchUp) => set({ catchUp })} label="Gentle catch-up nudges" />
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              If you miss a week, the reminder comes once a week instead, and after a month it stops until you read again.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

const SAMPLE_KEY = 'voice-sample';
const SAMPLE = { text: 'The LORD is my shepherd; I shall lack nothing.', book: 'PSA', chapter: 23, verse: 1 };

/** Reading aloud: which voice, and how fast. Choosing one of the app's voices plays a short sample. */
function ListenSettings() {
  const settings = useStore((s) => s.settings);
  const listening = useListen();
  useEffect(() => () => stopIf(SAMPLE_KEY), []);
  const both = appVoiceAvailable() && canUsePhoneVoice();
  const voice = currentVoice();
  const sampling = listening.key === SAMPLE_KEY && listening.status !== 'idle';
  const playSample = () => listen({ key: SAMPLE_KEY, label: 'Voice sample', parts: [SAMPLE] });

  return (
    <>
      {both && (
        <>
          <div className="small" style={{ fontWeight: 600 }}>Reading-aloud voice</div>
          <Segmented<ListenVoice>
            label="Reading-aloud voice"
            value={voice}
            onChange={(v) => {
              stopIf(SAMPLE_KEY);
              setListenVoice(v);
            }}
            options={[
              { value: 'app', label: 'Natural voice' },
              { value: 'phone', label: 'Phone voice' },
            ]}
          />
        </>
      )}
      {voice === 'app' ? (
        <>
          <div className="voice-grid" role="radiogroup" aria-label="Natural voice">
            {APP_VOICES.map((v) => {
              const on = settings.appVoice === v.id;
              return (
                <button
                  key={v.id}
                  role="radio"
                  aria-checked={on}
                  className={`chip${on ? ' on' : ''}`}
                  onClick={() => {
                    setListenVoice('app', v.id);
                    playSample();
                  }}
                >
                  {v.name}
                  <span className="sr-only">, {v.kind.toLowerCase()} voice</span>
                </button>
              );
            })}
          </div>
          <div className="small muted">
            The natural voice runs on your {nativeApp ? 'phone' : 'device'} itself, with no internet. Tap a name to
            hear it. It pauses if you leave the app{nativeApp ? ', and keeps the screen on while it reads' : ''}.
          </div>
          <button className="btn block" onClick={() => (sampling ? stop() : playSample())}>
            {sampling ? 'Stop the sample' : 'Hear a sample'}
          </button>
        </>
      ) : (
        <>
          <div className="small muted">
            Listen reads with your {nativeApp ? 'phone' : 'device'}'s own text-to-speech voice.
            {nativeApp && " You can choose the voice, or add voices, in your phone's settings."}
          </div>
          {nativeApp && (
            <button className="btn block" onClick={() => nativeApp?.openSpeechSettings()}>
              Voice settings
            </button>
          )}
        </>
      )}
      <div className="small" style={{ fontWeight: 600 }}>Reading-aloud speed</div>
      <Segmented<string>
        label="Reading-aloud speed"
        value={String(settings.listenSpeed ?? 1)}
        onChange={(v) => setListenSpeed(Number(v))}
        options={LISTEN_SPEEDS.map((s) => ({ value: String(s), label: formatSpeed(s) }))}
      />
    </>
  );
}
