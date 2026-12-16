import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import TabBar from './components/TabBar';
import { nativeApp } from './lib/native';
import { reminderPayload } from './lib/reminders';
import { useStore } from './lib/store';
import { Licenses, Privacy } from './screens/About';
import Memorize from './screens/MemorizeRoutes';
import Onboarding from './screens/Onboarding';
import Progress from './screens/Progress';
import Calendar from './screens/Calendar';
import { BookList, ChapterGrid, ChapterView } from './screens/Reader';
import Review from './screens/Review';
import Session from './screens/Session';
import Settings from './screens/Settings';
import Today from './screens/Today';

// The 3D collection pulls in three.js, so it loads only when opened.
const Collection = lazy(() => import('./screens/Collection'));

const TAB_ROOTS = ['/', '/read', '/memorize', '/collection', '/progress'];

function showsTabs(path: string): boolean {
  if (path === '/') return true;
  return TAB_ROOTS.some((root) => root !== '/' && (path === root || path.startsWith(root + '/')))
    && !/^\/memorize\/./.test(path) && !/^\/collection\/./.test(path);
}

function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const onboarded = useStore((s) => s.settings.onboarded);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  if (!onboarded && pathname !== '/welcome') return <Navigate to="/welcome" replace />;
  return (
    <div className="app">
      <main>{children}</main>
      {showsTabs(pathname) && <TabBar />}
    </div>
  );
}

function Appearance() {
  const theme = useStore((s) => s.settings.theme);
  const textSize = useStore((s) => s.settings.textSize);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    root.setAttribute('data-text', textSize);
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#12151c' : '#1f2a44');
      nativeApp?.setDarkTheme(dark);
    };
    apply();
    // "Automatic" follows the system as it changes.
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme, textSize]);
  return null;
}

/** Keeps the Android app's reminder schedule in step with the settings and the days read. */
function ReminderSync() {
  const reminder = useStore((s) => s.settings.reminder);
  const preview = useStore((s) => s.settings.preview);
  const activity = useStore((s) => s.activity);
  useEffect(() => {
    if (!nativeApp) return;
    const sync = () => nativeApp?.setReminder(reminderPayload(reminder, activity, preview));
    sync();
    // Dates move on while the app sits in the background.
    const onShow = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [reminder, preview, activity]);
  return null;
}

function Loading() {
  return <div className="screen center muted" style={{ paddingTop: 120 }}>Loading…</div>;
}

export default function App() {
  return (
    <HashRouter>
      <Appearance />
      <ReminderSync />
      <Shell>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/welcome" element={<Onboarding />} />
            <Route path="/session/:date" element={<Session />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/read" element={<BookList />} />
            <Route path="/read/:book" element={<ChapterGrid />} />
            <Route path="/read/:book/:chapter" element={<ChapterView />} />
            <Route path="/memorize/*" element={<Memorize />} />
            <Route path="/collection" element={<Collection />} />
            <Route path="/collection/:month" element={<Collection />} />
            <Route path="/review/:ym" element={<Review />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/privacy" element={<Privacy />} />
            <Route path="/settings/licenses" element={<Licenses />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </HashRouter>
  );
}
