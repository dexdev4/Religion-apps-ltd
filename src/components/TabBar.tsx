import { NavLink } from 'react-router-dom';
import { BookIcon, BookmarkIcon, ChartIcon, GemIcon, SunIcon } from './Icons';

const TABS = [
  { to: '/', label: 'Today', icon: SunIcon, end: true },
  { to: '/read', label: 'Read', icon: BookIcon },
  { to: '/memorize', label: 'Memorize', icon: BookmarkIcon },
  { to: '/collection', label: 'Collection', icon: GemIcon },
  { to: '/progress', label: 'Progress', icon: ChartIcon },
];

export default function TabBar() {
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar-inner">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
            <Icon size={22} />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
