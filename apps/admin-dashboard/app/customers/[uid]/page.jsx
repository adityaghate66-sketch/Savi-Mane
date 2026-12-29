'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import AppShell from '../../../components/AppShell';
import { apiFetch } from '../../../lib/api';
import {
  Badge, Card, EmptyState, ErrorBanner, Loading, PageHeader, StatusBadge, TableWrap, Td, Th, fmtDateTime, fmtMoney,
} from '../../../components/ui';

function CustomerDetail() {
  const params = useParams();
  const uid = params?.uid;
  const qc = useQueryClient();
  const [error, setError] = useState('');

  const { data, isLoading, error: queryError, refetch } = useQuery({
    queryKey: ['customer', uid],
    enabled: Boolean(uid),
    queryFn: () => apiFetch(`/admin/customers/${encodeURIComponent(uid)}`),
  });

  const toggleMutation = useMutation({
    mutationFn: (isActive) =>
      apiFetch(`/admin/customers/${encodeURIComponent(uid)}/active`, { method: 'PATCH', body: { isActive } }),
    onSuccess: () => {
      setError('');
      qc.invalidateQueries({ queryKey: ['customer', uid] });
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (e) => setError(e.message),
  });

  if (isLoading) return <Loading label="Loading customer…" />;
  const c = data?.customer;
  if (!c) return <ErrorBanner error={queryError || 'Customer not found.'} onRetry={refetch} />;

  return (
    <>
      <PageHeader
        title={c.name || 'Customer'}
        subtitle={c.uid}
        actions={
          <>
            <Link href="/customers" className="rounded-lg border px-3 py-1.5 text-xs font-medium">← All customers</Link>
            <button
              onClick={() => toggleMutation.mutate(!c.isActive)}
              disabled={toggleMutation.isPending}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                c.isActive ? 'bg-red-600' : 'bg-emerald-700'
              }`}
            >
              {toggleMutation.isPending ? 'Saving…' : c.isActive ? 'Disable customer' : 'Re-enable customer'}
            </button>
          </>
        }
      />
      <ErrorBanner error={error || queryError} />
      <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card>
          <p className="text-xs font-semibold uppercase text-gray-500">Contact</p>
          <p className="mt-2 text-sm">{c.phone || '—'}</p>
          <p className="text-sm text-gray-600">{c.email || '—'}</p>
          <p className="mt-2 text-xs text-gray-500">Preference: {c.foodPreference} · {c.cuisine}</p>
          <p className="text-xs text-gray-500">Notifications: {c.notificationsEnabled ? 'enabled' : 'disabled'}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase text-gray-500">Status</p>
          <div className="mt-2">{c.isActive ? <Badge color="green">ACTIVE</Badge> : <Badge color="red">DISABLED</Badge>}</div>
          <p className="mt-2 text-xs text-gray-500">Joined {fmtDateTime(c.createdAt)}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase text-gray-500">Addresses ({data.addresses?.length || 0})</p>
          {(data.addresses || []).map((a) => (
            <p key={a.id} className="mt-2 text-xs text-gray-700">
              <span className="font-semibold">{a.label}</span>{a.isDefault ? ' · default' : ''}<br />
              {a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city} – {a.pincode}
              {a.landmark ? ` (${a.landmark})` : ''}
            </p>
          ))}
          {(data.addresses || []).length === 0 ? <p className="mt-2 text-xs text-gray-400">No saved addresses.</p> : null}
        </Card>
      </div>

      <h2 className="mb-2 text-base font-semibold">Subscriptions ({data.subscriptions?.length || 0})</h2>
      {(data.subscriptions || []).length === 0 ? <EmptyState>No subscriptions.</EmptyState> : (
        <TableWrap>
          <thead><tr className="border-b bg-gray-50"><Th>Plan</Th><Th>Category</Th><Th>Status</Th><Th>Dates</Th><Th>Meals</Th><Th>Price</Th></tr></thead>
          <tbody>
            {data.subscriptions.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <Td>{s.planName}</Td>
                <Td className="text-xs">{s.diet} · {s.cuisine}</Td>
                <Td><StatusBadge status={s.status} /></Td>
                <Td className="whitespace-nowrap text-xs">{s.startDate || '—'} → {s.endDate || '—'}</Td>
                <Td className="text-xs">{s.mealsDelivered}/{s.totalMeals}</Td>
                <Td>{fmtMoney(s.priceAmount)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <h2 className="mb-2 mt-6 text-base font-semibold">Recent orders ({data.orders?.length || 0})</h2>
      {(data.orders || []).length === 0 ? <EmptyState>No orders.</EmptyState> : (
        <TableWrap>
          <thead><tr className="border-b bg-gray-50"><Th>Date</Th><Th>Meal</Th><Th>Category</Th><Th>Items</Th><Th>Status</Th><Th>Amount</Th></tr></thead>
          <tbody>
            {data.orders.map((o) => (
              <tr key={o.id} className="border-b last:border-0">
                <Td className="whitespace-nowrap text-xs">{o.orderDate}</Td>
                <Td>{o.mealType}</Td>
                <Td className="text-xs">{o.diet} · {o.cuisine}</Td>
                <Td className="text-xs">{(o.items || []).map((i) => i.name).filter(Boolean).join(', ')}</Td>
                <Td><StatusBadge status={o.status} /></Td>
                <Td>{fmtMoney(o.totalAmount)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <h2 className="mb-2 mt-6 text-base font-semibold">Payments ({data.payments?.length || 0})</h2>
      {(data.payments || []).length === 0 ? <EmptyState>No payments.</EmptyState> : (
        <TableWrap>
          <thead><tr className="border-b bg-gray-50"><Th>Created</Th><Th>Amount</Th><Th>Status</Th><Th>Razorpay Order</Th><Th>Razorpay Payment</Th></tr></thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <Td className="text-xs">{fmtDateTime(p.createdAt)}</Td>
                <Td>{fmtMoney(p.amount)}</Td>
                <Td><StatusBadge status={p.status} /></Td>
                <Td className="font-mono text-[11px]">{p.razorpayOrderId || '—'}</Td>
                <Td className="font-mono text-[11px]">{p.razorpayPaymentId || '—'}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <h2 className="mb-2 mt-6 text-base font-semibold">Support tickets ({data.tickets?.length || 0})</h2>
      {(data.tickets || []).length === 0 ? <EmptyState>No tickets.</EmptyState> : (
        <TableWrap>
          <thead><tr className="border-b bg-gray-50"><Th>Code</Th><Th>Category</Th><Th>Message</Th><Th>Status</Th><Th>Created</Th></tr></thead>
          <tbody>
            {data.tickets.map((t) => (
              <tr key={t.id} className="border-b last:border-0">
                <Td className="font-mono text-xs">{t.ticketCode}</Td>
                <Td>{t.category}</Td>
                <Td className="max-w-md text-xs">{t.message}</Td>
                <Td><StatusBadge status={t.status} /></Td>
                <Td className="text-xs">{fmtDateTime(t.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}

export default function CustomerDetailPage() {
  return (
    <AppShell>
      <CustomerDetail />
    </AppShell>
  );
}
