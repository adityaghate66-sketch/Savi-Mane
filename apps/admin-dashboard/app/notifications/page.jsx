'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import {
  Badge, Card, EmptyState, ErrorBanner, Loading, PageHeader, SuccessBanner, TableWrap, Td, Th, fmtDateTime,
} from '../../components/ui';

const TYPES = ['announcement', 'menu', 'delivery', 'subscription', 'general'];

function NotificationsContent() {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState('announcement');
  const [audience, setAudience] = useState('all');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data, isLoading, error: queryError, refetch } = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: () => apiFetch('/admin/notifications'),
  });
  const notifications = data?.notifications || [];

  const sendMutation = useMutation({
    mutationFn: () => apiFetch('/admin/notifications', { method: 'POST', body: { title, body, type, audience } }),
    onSuccess: (res) => {
      setError('');
      setTitle(''); setBody('');
      const push = res.push || {};
      setNotice(
        `Notification saved for ${audience === 'all' ? 'all customers' : 'delivery audience'}. ` +
          (push.configured
            ? `FCM push sent to ${push.sent ?? 0} device(s), skipped ${push.skipped ?? 0}.`
            : 'Push was not sent because FCM is not configured on the backend (FCM_NOT_CONFIGURED); it still appears in-app.')
      );
      qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (e) => { setNotice(''); setError(e.message); },
  });

  return (
    <>
      <PageHeader title="Notifications" subtitle="In-app announcements and best-effort FCM push" />
      <ErrorBanner error={error || queryError} />
      <SuccessBanner message={notice} />

      <Card className="mb-5">
        <h2 className="text-base font-semibold">New broadcast</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="block text-sm md:col-span-2">
            <span className="font-medium text-gray-700">Title</span>
            <input maxLength={140} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Type</span>
            <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="block text-sm md:col-span-3">
            <span className="font-medium text-gray-700">Message</span>
            <textarea maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Audience</span>
            <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="all">All customers (feed + push attempt)</option>
              <option value="delivery">Delivery staff broadcast</option>
            </select>
          </label>
        </div>
        <button
          onClick={() => sendMutation.mutate()}
          disabled={sendMutation.isPending || title.trim().length === 0 || body.trim().length === 0}
          className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {sendMutation.isPending ? 'Sending…' : 'Publish broadcast'}
        </button>
      </Card>

      {isLoading ? <Loading /> : null}
      {!isLoading && notifications.length === 0 ? <EmptyState>No broadcasts yet.</EmptyState> : null}
      {notifications.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Created</Th><Th>Audience</Th><Th>Type</Th><Th>Title &amp; message</Th><Th>Reads</Th>
            </tr>
          </thead>
          <tbody>
            {notifications.map((n) => (
              <tr key={n.id} className="border-b last:border-0">
                <Td className="whitespace-nowrap text-xs text-gray-500">{fmtDateTime(n.createdAt)}</Td>
                <Td><Badge color={n.audience === 'all' ? 'blue' : 'amber'}>{n.audience}</Badge></Td>
                <Td className="text-xs">{n.type}</Td>
                <Td>
                  <p className="text-sm font-semibold">{n.title}</p>
                  <p className="mt-0.5 text-xs text-gray-600">{n.body}</p>
                </Td>
                <Td>{n.readCount ?? 0}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : null}
    </>
  );
}

export default function NotificationsPage() {
  return <AppShell><NotificationsContent /></AppShell>;
}
