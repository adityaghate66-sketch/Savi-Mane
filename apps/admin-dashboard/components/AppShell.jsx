'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAdminAuth } from '../app/providers';
import { API_BASE } from '../lib/api';

const NAV = [
  { href: '/', label: 'Dashboard', icon: '▦' },
  { href: '/customers', label: 'Customers', icon: '👤' },
  { href: '/plans', label: 'Plans', icon: '▤' },
  { href: '/food', label: 'Food Items', icon: '🍲' },
  { href: '/menus', label: 'Daily Menus', icon: '📅' },
  { href: '/orders', label: 'Orders', icon: '📦' },
  { href: '/delivery', label: 'Delivery & Dispatch', icon: '🛵' },
  { href: '/payments', label: 'Payments', icon: '₹' },
  { href: '/feedback', label: 'Ratings & Reviews', icon: '★' },
  { href: '/tickets', label: 'Support Tickets', icon: '💬' },
  { href: '/notifications', label: 'Notifications', icon: '🔔' },
];

function LoginScreen() {
  const { signIn, authError, signingIn, configured } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setLocalError('');
    if (!email.trim() || !password) {
      setLocalError('Enter your admin email and password.');
      return;
    }
    try {
      await signIn(email, password);
    } catch {
      // authError from provider is shown below
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-emerald-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-7 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-xl text-amber-100">🌿</div>
          <div>
            <h1 className="text-xl font-bold text-emerald-800">SaviMane Admin</h1>
            <p className="text-xs text-gray-500">Healthy food subscription &amp; delivery platform</p>
          </div>
        </div>

        {!configured && (
          <div className="mb-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            Firebase is not configured for the admin dashboard. Copy <code>apps/admin-dashboard/.env.local.example</code> to{' '}
            <code>.env.local</code> and fill in the Firebase web app keys. For local testing, set{' '}
            <code>NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099</code> and run{' '}
            <code>npm run firebase:emulator</code>.
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Admin email</span>
            <input
              type="email"
              autoComplete="username"
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              placeholder="admin@savimane.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {localError || authError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{localError || authError}</p>
          ) : null}
          <button
            type="submit"
            disabled={signingIn}
            className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {signingIn ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-4 text-[11px] leading-4 text-gray-500">
          Sign-in uses Firebase Email/Password authentication. Only accounts present in the backend{' '}
          <code>admins</code> table can access data. API: <span className="font-mono">{API_BASE}</span>
        </p>
      </div>
    </div>
  );
}

function GateScreen({ children }) {
  const { status, authError, signOut, retryVerify, firebaseUser, configured } = useAdminAuth();

  if (status === 'signed_out' && !firebaseUser) return <LoginScreen />;

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-sm text-gray-500">Verifying admin access…</p>
      </div>
    );
  }

  if (status === 'forbidden' || status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-gray-900">
            {status === 'forbidden' ? 'Admin access required' : 'Could not verify admin session'}
          </h1>
          <p className="mt-2 text-sm text-gray-600">{authError}</p>
          {firebaseUser?.email ? (
            <p className="mt-2 text-xs text-gray-500">Signed in as {firebaseUser.email}</p>
          ) : null}
          {!configured ? (
            <p className="mt-2 text-xs text-gray-500">Configure Firebase in .env.local first.</p>
          ) : null}
          <div className="mt-4 flex gap-2">
            {status === 'error' && (
              <button onClick={retryVerify} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white">
                Retry
              </button>
            )}
            <button onClick={signOut} className="rounded-lg border px-4 py-2 text-sm">
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}

export default function AppShell({ children }) {
  const pathname = usePathname();
  const { admin, signOut } = useAdminAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <GateScreen>
      <div className="min-h-screen bg-gray-50 md:flex">
        <aside
          className={`fixed inset-y-0 left-0 z-30 w-60 transform border-r bg-white transition-transform md:static md:translate-x-0 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center gap-2 border-b px-4 py-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-lg text-amber-100">🌿</div>
            <div>
              <p className="text-sm font-bold text-emerald-800">SaviMane Admin</p>
              <p className="text-[10px] text-gray-500">Operations console</p>
            </div>
          </div>
          <nav className="space-y-0.5 p-3">
            {NAV.map((item) => {
              const active = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
                    active ? 'bg-emerald-50 font-semibold text-emerald-800' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span className="w-5 text-center text-xs">{item.icon}</span>
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => setMobileOpen(false)} />
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b bg-white px-4 py-3">
            <button
              className="rounded-lg border px-2.5 py-1.5 text-sm md:hidden"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              ☰
            </button>
            <div className="hidden text-xs text-gray-500 md:block">
              API: <span className="font-mono">{API_BASE}</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-sm font-semibold text-gray-900">{admin?.name || admin?.email || 'Admin'}</p>
                <p className="text-[11px] text-gray-500">{admin?.email || admin?.role || ''}</p>
              </div>
              <button onClick={signOut} className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium hover:bg-gray-50">
                Sign out
              </button>
            </div>
          </header>
          <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </GateScreen>
  );
}
