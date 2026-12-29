'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import AppShell from '../components/AppShell';
import { apiFetch } from '../lib/api';
import { Card, ErrorBanner, PageHeader, SuccessBanner, Loading, fmtMoney } from '../components/ui';

const cards = [
  ['totalCustomers', 'Total Customers'],
  ['activeSubscriptions', 'Active Subscriptions'],
  ['revenue', 'Revenue (INR)', true],
  ['todayMeals', "Today's Meals"],
  ['todayDeliveries', "Today's Deliveries"],
  ['pendingDeliveries', 'Pending Deliveries'],
  ['expiringSubscriptions', 'Expiring in 7 days'],
  ['failedPayments', 'Failed Payments'],
  ['pendingPayments', 'Pending Payments'],
  ['openTickets', 'Open Support Tickets'],
  ['totalRatings', 'Total Ratings'],
  ['averageRating', 'Average Rating'],
];

const quickLinks = [
  ['/customers', 'Customers'],
  ['/plans', 'Subscription Plans'],
  ['/food', 'Food Items'],
  ['/menus', 'Daily Menus'],
  ['/orders', 'Orders'],
  ['/delivery', 'Delivery & Dispatch'],
  ['/payments', 'Payments'],
  ['/feedback', 'Ratings & Reviews'],
  ['/tickets', 'Support Tickets'],
  ['/notifications', 'Notifications'],
];

function JobsCard() {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [days, setDays] = useState(3);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const generate = useMutation({
    mutationFn: () => apiFetch('/admin/jobs/generate-orders', { method: 'POST', body: { date } }),
    onSuccess: (data) => {
      setResult(`Order generation (${date}): ${data.created ?? 0} created, ${data.skipped ?? 0} already existed.`);
      setError('');
      qc.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (e) => setError(e.message),
  });
  const reminders = useMutation({
    mutationFn: () => apiFetch('/admin/jobs/expiry-reminders', { method: 'POST', body: { days: Number(days) } }),
    onSuccess: (data) => {
      setResult(`Expiry reminders: ${data.notified ?? 0} subscription(s) notified.`);
      setError('');
    },
    onError: (e) => setError(e.message),
  });
  const expire = useMutation({
    mutationFn: () => apiFetch('/admin/jobs/expire-subscriptions', { method: 'POST', body: {} }),
    onSuccess: (data) => {
      setResult(`Expired ${data.expired ?? 0} subscription(s) past their end date.`);
      setError('');
      qc.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (e) => setError(e.message),
  });

  const busy = generate.isPending || reminders.isPending || expire.isPending;
  return (
    <Card className="mt-6">
      <h2 className="text-base font-semibold text-gray-900">Scheduled jobs (manual triggers)</h2>
      <p className="mt-1 text-xs text-gray-500">
        The same idempotent functions run automatically via BullMQ when Redis is configured. Safe to run repeatedly.
      </p>
      <ErrorBanner error={error} />
      <SuccessBanner message={result} />
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-xs">
          <span className="block font-medium text-gray-600">Order date</span>
          <input type="date" className="mt-1 rounded border px-2 py-1.5 text-sm" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <button
          onClick={() => generate.mutate()}
          disabled={busy || !date}
          className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          {generate.isPending ? 'Generating…' : 'Generate daily orders'}
        </button>
        <label className="text-xs">
          <span className="block font-medium text-gray-600">Remind before (days)</span>
          <input type="number" min="1" max="14" className="mt-1 w-24 rounded border px-2 py-1.5 text-sm" value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
        <button
          onClick={() => reminders.mutate()}
          disabled={busy}
          className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {reminders.isPending ? 'Sending…' : 'Send expiry reminders'}
        </button>
        <button
          onClick={() => expire.mutate()}
          disabled={busy}
          className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {expire.isPending ? 'Expiring…' : 'Expire ended subscriptions'}
        </button>
      </div>
    </Card>
  );
}

function DashboardContent() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => apiFetch('/admin/analytics'),
    refetchInterval: 30000,
  });
  const analytics = data?.analytics || {};

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Live platform overview from PostgreSQL"
        actions={
          <button onClick={() => refetch()} className="rounded-lg border px-3 py-1.5 text-xs font-medium">
            Refresh
          </button>
        }
      />
      <ErrorBanner error={error} onRetry={refetch} />
      {isLoading ? <Loading label="Loading analytics…" /> : null}
      {data ? (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          {cards.map(([key, label, isMoney]) => (
            <div key={key} className="rounded-xl border bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {key === 'averageRating'
                  ? Number(analytics[key] || 0).toFixed(2)
                  : isMoney
                    ? fmtMoney(analytics[key])
                    : analytics[key] ?? 0}
              </p>
            </div>
          ))}
        </section>
      ) : null}

      <JobsCard />

      <section className="mt-6">
        <h2 className="mb-2 text-base font-semibold text-gray-900">Quick links</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {quickLinks.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg border bg-white px-4 py-3 text-sm font-medium hover:border-emerald-500"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

export default function Page() {
  return (
    <AppShell>
      <DashboardContent />
    </AppShell>
  );
}
