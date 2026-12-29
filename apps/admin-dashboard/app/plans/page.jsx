'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import { Badge, Card, EmptyState, ErrorBanner, Loading, PageHeader, TableWrap, Td, Th, fmtMoney } from '../../components/ui';

const EMPTY = {
  id: '', name: '', tagline: '', diet: 'VEG', cuisine: 'NORTH_INDIAN',
  monthlyPrice: '', currency: 'INR', durationDays: 30, mealsPerDay: 3,
  totalMeals: 90, perMealPrice: '', isPopular: false, isActive: true,
  sortOrder: 0, nutritionPerDay: '{"calories":2000,"protein":60,"carbs":250,"fat":55,"fiber":30}',
  mealDetails: '[]', deliveryDetails: '{"slots":["Breakfast 7-9 AM","Lunch 12-2 PM","Dinner 7-9 PM"],"radiusKm":8,"packaging":"Eco-friendly sealed boxes"}',
};

function parseJson(text, label) {
  try { return JSON.parse(text || '{}'); }
  catch { throw new Error(`Invalid JSON in ${label}`); }
}

function PlansContent() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const { data, isLoading, error: queryError } = useQuery({
    queryKey: ['admin', 'plans'],
    queryFn: () => apiFetch('/admin/plans'),
  });
  const plans = data?.plans || [];

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        id: form.id.trim(),
        monthlyPrice: Number(form.monthlyPrice),
        durationDays: Number(form.durationDays),
        mealsPerDay: Number(form.mealsPerDay),
        totalMeals: Number(form.totalMeals),
        perMealPrice: Number(form.perMealPrice),
        sortOrder: Number(form.sortOrder),
        nutritionPerDay: parseJson(form.nutritionPerDay, 'nutritionPerDay'),
        mealDetails: parseJson(form.mealDetails, 'mealDetails'),
        deliveryDetails: parseJson(form.deliveryDetails, 'deliveryDetails'),
      };
      if (editing === 'new') return apiFetch('/admin/plans', { method: 'POST', body: payload });
      const { id, ...patch } = payload;
      return apiFetch(`/admin/plans/${encodeURIComponent(editing)}`, { method: 'PATCH', body: patch });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'plans'] });
      setEditing(null); setForm(EMPTY); setError('');
    },
    onError: (e) => setError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => apiFetch(`/admin/plans/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'plans'] }),
    onError: (e) => setError(e.message),
  });

  function startEdit(p) {
    setEditing(p.id);
    setForm({
      id: p.id, name: p.name || '', tagline: p.tagline || '', diet: p.diet, cuisine: p.cuisine,
      monthlyPrice: p.monthlyPrice ?? '', currency: p.currency || 'INR',
      durationDays: p.durationDays ?? 30, mealsPerDay: p.mealsPerDay ?? 3,
      totalMeals: p.totalMeals ?? 90, perMealPrice: p.perMealPrice ?? '',
      isPopular: Boolean(p.isPopular), isActive: Boolean(p.isActive),
      sortOrder: p.sortOrder ?? 0,
      nutritionPerDay: JSON.stringify(p.nutritionPerDay || {}, null, 2),
      mealDetails: JSON.stringify(p.mealDetails || [], null, 2),
      deliveryDetails: JSON.stringify(p.deliveryDetails || {}, null, 2),
    });
    setError('');
  }

  const field = (key, label, type = 'text', opts = {}) => (
    <label className="block text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      <input
        type={type}
        className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        {...opts}
      />
    </label>
  );

  return (
    <>
      <PageHeader
        title="Subscription Plans"
        subtitle="Plan catalog served to the customer app (strictly filtered by diet + cuisine)"
        actions={
          <button
            onClick={() => { setEditing('new'); setForm(EMPTY); setError(''); }}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
          >
            + New plan
          </button>
        }
      />
      <ErrorBanner error={error || queryError} />

      {editing && (
        <Card className="mb-5">
          <h2 className="mb-3 text-lg font-semibold">{editing === 'new' ? 'Create plan' : `Edit ${editing}`}</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {editing === 'new' ? field('id', 'ID (optional slug)') : null}
            {field('name', 'Name')}
            {field('tagline', 'Tagline')}
            <label className="block text-sm">
              <span className="font-medium text-gray-700">Diet</span>
              <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.diet} onChange={(e) => setForm({ ...form, diet: e.target.value })}>
                <option value="VEG">VEG</option><option value="NON_VEG">NON_VEG</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium text-gray-700">Cuisine</span>
              <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.cuisine} onChange={(e) => setForm({ ...form, cuisine: e.target.value })}>
                <option value="NORTH_INDIAN">NORTH_INDIAN</option><option value="SOUTH_INDIAN">SOUTH_INDIAN</option>
              </select>
            </label>
            {field('monthlyPrice', 'Monthly price (INR)', 'number', { min: 0, step: '0.01' })}
            {field('currency', 'Currency')}
            {field('durationDays', 'Duration days', 'number', { min: 1 })}
            {field('mealsPerDay', 'Meals per day (1-3)', 'number', { min: 1, max: 3 })}
            {field('totalMeals', 'Total meals', 'number', { min: 1 })}
            {field('perMealPrice', 'Per meal price', 'number', { min: 0, step: '0.01' })}
            {field('sortOrder', 'Sort order', 'number')}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isPopular} onChange={(e) => setForm({ ...form, isPopular: e.target.checked })} /> Popular
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active
            </label>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {['nutritionPerDay', 'mealDetails', 'deliveryDetails'].map((key) => (
              <label key={key} className="block text-sm">
                <span className="font-medium text-gray-700">{key} (JSON)</span>
                <textarea className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs" rows={4}
                  value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saveMutation.isPending ? 'Saving…' : 'Save plan'}
            </button>
            <button onClick={() => { setEditing(null); setForm(EMPTY); setError(''); }} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
          </div>
        </Card>
      )}

      {isLoading ? <Loading /> : null}
      {!isLoading && plans.length === 0 ? <EmptyState>No plans yet.</EmptyState> : null}
      {plans.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Plan</Th><Th>Category</Th><Th>Price</Th><Th>Duration</Th><Th>Meals/day</Th><Th>Status</Th><Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <Td>
                  <p className="font-medium">{p.name}</p>
                  <p className="font-mono text-[11px] text-gray-400">{p.id}</p>
                </Td>
                <Td className="text-xs">{p.diet} · {p.cuisine}</Td>
                <Td>{fmtMoney(p.monthlyPrice)}</Td>
                <Td>{p.durationDays} days · {p.totalMeals} meals</Td>
                <Td>{p.mealsPerDay}</Td>
                <Td>
                  <div className="flex gap-1">
                    <Badge color={p.isActive ? 'green' : 'gray'}>{p.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge>
                    {p.isPopular ? <Badge color="amber">POPULAR</Badge> : null}
                  </div>
                </Td>
                <Td>
                  <div className="flex gap-3">
                    <button onClick={() => startEdit(p)} className="text-xs font-semibold text-emerald-700 hover:underline">Edit</button>
                    {p.isActive ? (
                      <button
                        onClick={() => { if (window.confirm('Deactivate this plan?')) deleteMutation.mutate(p.id); }}
                        className="text-xs font-semibold text-red-600 hover:underline"
                      >
                        Deactivate
                      </button>
                    ) : null}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : null}
    </>
  );
}

export default function PlansPage() {
  return <AppShell><PlansContent /></AppShell>;
}
