'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import {
  EmptyState, ErrorBanner, Loading, PageHeader, StatusBadge, SuccessBanner, TableWrap, Td, Th, fmtDateTime, fmtMoney,
} from '../../components/ui';

const STATUSES = ['CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED'];

function PaymentsContent() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refundDraft, setRefundDraft] = useState({});

  const { data, isLoading, error: queryError, refetch } = useQuery({
    queryKey: ['admin', 'payments', status],
    queryFn: () => apiFetch(`/admin/payments${status ? `?status=${status}` : ''}`),
  });
  const payments = data?.payments || [];

  const refundMutation = useMutation({
    mutationFn: ({ id, amount, notes }) => {
      const body = { notes };
      if (amount !== '' && amount !== undefined) body.amount = Number(amount);
      return apiFetch(`/admin/payments/${id}/refund`, { method: 'POST', body });
    },
    onSuccess: (res) => {
      setError('');
      setNotice(`Refund ${res.refundId} processed for ${fmtMoney(res.amount)}.`);
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (e) => { setNotice(''); setError(e.message); },
  });

  function refund(p) {
    const draft = refundDraft[p.id] || { amount: '', notes: '' };
    const amountNum = draft.amount === '' ? null : Number(draft.amount);
    if (amountNum !== null && (!Number.isFinite(amountNum) || amountNum <= 0 || amountNum > p.amount)) {
      setError(`Refund amount must be between 0 and ${p.amount}.`);
      return;
    }
    const label = amountNum === null ? `the full amount of ${fmtMoney(p.amount)}` : fmtMoney(amountNum);
    if (!window.confirm(`Refund ${label} via Razorpay? This cannot be undone.`)) return;
    refundMutation.mutate({ id: p.id, amount: draft.amount, notes: draft.notes });
  }

  return (
    <>
      <PageHeader
        title="Payments"
        subtitle="Razorpay payments and admin refunds. Refunds call the real Razorpay API."
        actions={
          <>
            <select className="rounded-lg border px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button onClick={() => refetch()} className="rounded-lg border px-3 py-2 text-xs font-medium">Refresh</button>
          </>
        }
      />
      <ErrorBanner error={error || queryError} onRetry={refetch} />
      <SuccessBanner message={notice} />
      {isLoading ? <Loading /> : null}
      {!isLoading && payments.length === 0 ? <EmptyState>No payments found.</EmptyState> : null}
      {payments.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Created</Th><Th>Customer</Th><Th>Amount</Th><Th>Status</Th><Th>Razorpay IDs</Th><Th>Refund</Th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const draft = refundDraft[p.id] || { amount: '', notes: '' };
              return (
                <tr key={p.id} className="border-b last:border-0">
                  <Td className="whitespace-nowrap text-xs text-gray-600">{fmtDateTime(p.createdAt)}</Td>
                  <Td>
                    <p className="text-xs font-medium">{p.userName || 'Customer'}</p>
                    <p className="text-[11px] text-gray-500">{p.userPhone || p.userId}</p>
                  </Td>
                  <Td className="whitespace-nowrap font-semibold">{fmtMoney(p.amount)}</Td>
                  <Td>
                    <StatusBadge status={p.status} />
                    {p.method ? <p className="mt-1 text-[10px] text-gray-500">{p.method}</p> : null}
                  </Td>
                  <Td className="font-mono text-[10px] text-gray-500">
                    <p>order: {p.razorpayOrderId || '—'}</p>
                    <p>payment: {p.razorpayPaymentId || '—'}</p>
                  </Td>
                  <Td>
                    {p.status === 'CAPTURED' ? (
                      <div className="flex min-w-[200px] flex-col gap-1.5">
                        <input
                          type="number"
                          min="0"
                          max={p.amount}
                          step="0.01"
                          placeholder={`Amount (blank = full ${p.amount})`}
                          className="rounded border px-2 py-1 text-xs"
                          value={draft.amount}
                          onChange={(e) => setRefundDraft({ ...refundDraft, [p.id]: { ...draft, amount: e.target.value } })}
                        />
                        <input
                          placeholder="Reason / notes"
                          className="rounded border px-2 py-1 text-xs"
                          value={draft.notes}
                          onChange={(e) => setRefundDraft({ ...refundDraft, [p.id]: { ...draft, notes: e.target.value } })}
                        />
                        <button
                          onClick={() => refund(p)}
                          disabled={refundMutation.isPending}
                          className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                        >
                          {refundMutation.isPending ? 'Processing…' : 'Refund via Razorpay'}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-gray-400">—</span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      ) : null}
    </>
  );
}

export default function PaymentsPage() {
  return <AppShell><PaymentsContent /></AppShell>;
}
