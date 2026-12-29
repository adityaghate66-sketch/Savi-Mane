'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import {
  Card, EmptyState, ErrorBanner, Loading, PageHeader, StatusBadge, SuccessBanner, fmtDateTime,
} from '../../components/ui';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

function TicketCard({ ticket, onSaved, onError }) {
  const [status, setStatus] = useState(ticket.status);
  const [response, setResponse] = useState(ticket.adminResponse || '');

  const saveMutation = useMutation({
    mutationFn: () => apiFetch(`/admin/support-tickets/${ticket.id}`, { method: 'PATCH', body: { status, response } }),
    onSuccess: () => onSaved(),
    onError: (e) => onError(e.message),
  });

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">
            {ticket.ticketCode} <span className="ml-1 font-normal text-gray-500">· {ticket.category}</span>
          </p>
          <p className="text-xs text-gray-500">
            {ticket.userName || 'Customer'} {ticket.userPhone ? `· ${ticket.userPhone}` : ''} · {fmtDateTime(ticket.createdAt)}
          </p>
        </div>
        <StatusBadge status={ticket.status} />
      </div>
      <p className="mt-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-800">{ticket.message}</p>
      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-[160px_1fr_auto] md:items-start">
        <select className="rounded-lg border px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <textarea
          rows={2}
          className="rounded-lg border px-3 py-2 text-sm"
          placeholder="Reply to the customer (sent as an in-app notification when changed)…"
          value={response}
          onChange={(e) => setResponse(e.target.value)}
        />
        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saveMutation.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
      {ticket.adminResponse ? (
        <p className="mt-2 text-[11px] text-gray-500">
          Last reply {fmtDateTime(ticket.respondedAt)}: “{ticket.adminResponse}”
        </p>
      ) : null}
    </Card>
  );
}

function TicketsContent() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data, isLoading, error: queryError, refetch } = useQuery({
    queryKey: ['admin', 'support-tickets', status],
    queryFn: () => apiFetch(`/admin/support-tickets${status ? `?status=${status}` : ''}`),
  });
  const tickets = data?.tickets || [];

  return (
    <>
      <PageHeader
        title="Support Tickets"
        subtitle="Customer support requests stored in PostgreSQL"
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
      {!isLoading && tickets.length === 0 ? <EmptyState>No support tickets found.</EmptyState> : null}
      <div className="space-y-3">
        {tickets.map((t) => (
          <TicketCard
            key={t.id}
            ticket={t}
            onSaved={() => {
              setError(''); setNotice(`Ticket ${t.ticketCode} updated.`);
              qc.invalidateQueries({ queryKey: ['admin', 'support-tickets'] });
            }}
            onError={(msg) => { setNotice(''); setError(msg); }}
          />
        ))}
      </div>
    </>
  );
}

export default function TicketsPage() {
  return <AppShell><TicketsContent /></AppShell>;
}
