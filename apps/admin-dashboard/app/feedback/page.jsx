'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import {
  Card, EmptyState, ErrorBanner, Loading, PageHeader, SuccessBanner, fmtDateTime,
} from '../../components/ui';

function Stars({ n }) {
  return <span className="text-amber-500">{'★'.repeat(Math.max(0, Math.min(5, Number(n) || 0)))}{'☆'.repeat(Math.max(0, 5 - Math.max(0, Math.min(5, Number(n) || 0))))}</span>;
}

function FeedbackContent() {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [drafts, setDrafts] = useState({});

  const ratingsQuery = useQuery({ queryKey: ['admin', 'ratings'], queryFn: () => apiFetch('/admin/ratings') });
  const reviewsQuery = useQuery({ queryKey: ['admin', 'reviews'], queryFn: () => apiFetch('/admin/reviews') });
  const ratings = ratingsQuery.data?.ratings || [];
  const reviews = reviewsQuery.data?.reviews || [];

  const ratingMutation = useMutation({
    mutationFn: ({ id, response }) => apiFetch(`/admin/ratings/${id}/response`, { method: 'PATCH', body: { response } }),
    onSuccess: () => { setError(''); setNotice('Rating response saved and the customer was notified.'); qc.invalidateQueries({ queryKey: ['admin', 'ratings'] }); },
    onError: (e) => { setNotice(''); setError(e.message); },
  });
  const reviewMutation = useMutation({
    mutationFn: ({ id, response }) => apiFetch(`/admin/reviews/${id}/response`, { method: 'PATCH', body: { response } }),
    onSuccess: () => { setError(''); setNotice('Review response saved.'); qc.invalidateQueries({ queryKey: ['admin', 'reviews'] }); },
    onError: (e) => { setNotice(''); setError(e.message); },
  });

  return (
    <>
      <PageHeader title="Ratings & Reviews" subtitle="Order ratings and dish reviews submitted by customers" />
      <ErrorBanner error={error || ratingsQuery.error || reviewsQuery.error} />
      <SuccessBanner message={notice} />

      <h2 className="mb-2 text-base font-semibold">Order ratings ({ratings.length})</h2>
      {ratingsQuery.isLoading ? <Loading /> : null}
      {!ratingsQuery.isLoading && ratings.length === 0 ? <EmptyState>No order ratings yet.</EmptyState> : null}
      <div className="space-y-3">
        {ratings.map((r) => {
          const key = `rating-${r.id}`;
          const draft = drafts[key] ?? r.adminResponse ?? '';
          return (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{r.userName || 'Customer'} <span className="font-normal text-gray-500">· {r.userPhone || ''}</span></p>
                  <p className="text-xs text-gray-500">{r.orderDate} · {r.mealType} · {r.diet} · {r.cuisine}</p>
                </div>
                <p className="text-xs text-gray-400">{fmtDateTime(r.createdAt)}</p>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-600">
                <span>Taste {r.taste}/5</span><span>Food {r.foodQuality}/5</span>
                <span>Packaging {r.packaging}/5</span><span>Delivery {r.deliveryExperience}/5</span>
              </div>
              {r.comment ? <p className="mt-2 rounded bg-gray-50 p-2 text-sm text-gray-700">{r.comment}</p> : null}
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <textarea
                  rows={2}
                  className="min-w-[240px] flex-1 rounded-lg border px-3 py-2 text-xs"
                  placeholder="Write a response to the customer…"
                  value={draft}
                  onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })}
                />
                <button
                  onClick={() => ratingMutation.mutate({ id: r.id, response: draft })}
                  disabled={ratingMutation.isPending || !String(draft).trim()}
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Save response
                </button>
              </div>
              {r.adminResponse ? <p className="mt-1 text-[11px] text-gray-400">Last response {fmtDateTime(r.respondedAt)}</p> : null}
            </Card>
          );
        })}
      </div>

      <h2 className="mb-2 mt-7 text-base font-semibold">Dish reviews ({reviews.length})</h2>
      {reviewsQuery.isLoading ? <Loading /> : null}
      {!reviewsQuery.isLoading && reviews.length === 0 ? <EmptyState>No dish reviews yet.</EmptyState> : null}
      <div className="space-y-3">
        {reviews.map((r) => {
          const key = `review-${r.id}`;
          const draft = drafts[key] ?? r.adminResponse ?? '';
          return (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{r.foodName || r.foodItemId} <Stars n={r.rating} /></p>
                  <p className="text-xs text-gray-500">by {r.userName || 'Customer'}</p>
                </div>
                <p className="text-xs text-gray-400">{fmtDateTime(r.createdAt)}</p>
              </div>
              {r.title ? <p className="mt-2 text-sm font-semibold">{r.title}</p> : null}
              {r.body ? <p className="mt-1 text-sm text-gray-700">{r.body}</p> : null}
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <textarea
                  rows={2}
                  className="min-w-[240px] flex-1 rounded-lg border px-3 py-2 text-xs"
                  placeholder="Write a response to this review…"
                  value={draft}
                  onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })}
                />
                <button
                  onClick={() => reviewMutation.mutate({ id: r.id, response: draft })}
                  disabled={reviewMutation.isPending || !String(draft).trim()}
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Save response
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

export default function FeedbackPage() {
  return <AppShell><FeedbackContent /></AppShell>;
}
