import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

interface SidebarProps {
  isOnline: boolean;
  /** Completed local exams waiting to be uploaded. */
  pendingCount?: number;
  syncing?: boolean;
  syncNote?: string | null;
  onSync?: () => void;
}

const links = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/exams', label: 'Exams', end: false },
  { to: '/history', label: 'History', end: false },
];

export default function Sidebar({
  isOnline,
  pendingCount = 0,
  syncing = false,
  syncNote = null,
  onSync,
}: SidebarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-neutral-200 bg-white">
      <div className="border-b border-neutral-100 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500 text-base font-black text-neutral-900">
            E
          </div>
          <div>
            <h1 className="text-base font-extrabold leading-tight text-neutral-900">Examinery</h1>
            <p className="text-[11px] text-neutral-500">Desktop</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) =>
              `block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-primary-100 text-primary-800'
                  : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
              }`
            }
          >
            {link.label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-neutral-100 px-4 py-4">
        <div className="flex items-center gap-2 text-xs text-neutral-600">
          <span
            className={`h-2 w-2 rounded-full ${isOnline ? 'bg-success-500' : 'bg-error-500'}`}
          />
          {isOnline ? 'Online' : 'Offline'}
        </div>

        {pendingCount > 0 && (
          <div className="mt-2 rounded-lg bg-warning-50 px-2.5 py-2">
            <p className="text-[11px] font-semibold text-warning-600">
              {pendingCount} exam{pendingCount === 1 ? '' : 's'} saved on this device
              {isOnline ? ' — not yet synced' : ' — will sync when online'}
            </p>
            {isOnline && onSync && (
              <button
                onClick={onSync}
                disabled={syncing}
                className="mt-1.5 w-full rounded-md bg-warning-100 px-2 py-1 text-[11px] font-extrabold text-warning-700 transition-colors hover:bg-warning-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {syncing ? 'Syncing…' : 'Sync now'}
              </button>
            )}
          </div>
        )}

        {syncNote && (
          <p className="mt-2 text-[11px] font-medium text-neutral-500">{syncNote}</p>
        )}

        {user && (
          <div className="mt-3">
            <p className="truncate text-sm font-semibold text-neutral-900">{user.name}</p>
            <p className="truncate text-xs text-neutral-500">{user.email}</p>
            <button
              onClick={() => void handleLogout()}
              className="mt-2 w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-bold text-error-600 transition-colors hover:bg-error-50"
            >
              Sign Out
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
