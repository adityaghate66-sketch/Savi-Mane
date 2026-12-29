'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import { Card, EmptyState, ErrorBanner, Loading, PageHeader, SuccessBanner, TableWrap, Td, Th, fmtDateTime } from '../../components/ui';

const MEALS = ['BREAKFAST', 'LUNCH', 'DINNER'];
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = () => ({ date: today(), diet: 'VEG', cuisine: 'NORTH_INDIAN', selected: [] });

function MenusContent() {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data, isLoading, error: menusError } = useQuery({
    queryKey: ['admin', 'menus'],
    queryFn: () => apiFetch('/admin/menus'),
  });
  const menus = data?.menus || [];

  const { data: foodData } = useQuery({
    queryKey: ['admin', 'food'],
    queryFn: () => apiFetch('/admin/food'),
  });
  const foodItems = foodData?.food || [];

  // Strict combo isolation: only active dishes matching the chosen diet and
  // cuisine can be picked. The backend validates the same rule again.
  const eligible = useMemo(
    () => foodItems.filter((f) => f.isActive && f.diet === form.diet && f.cuisine === form.cuisine),
    [foodItems, form.diet, form.cuisine]
  );

  function onCategoryChange(key, value) {
    // Clear selected dishes that would violate strict combo isolation.
    const nextSelected = form.selected.filter((id) => {
      const item = foodItems.find((f) => f.id === id);
      if (!item) return false;
      if (key === 'diet') return item.diet === value && item.cuisine === form.cuisine;
      if (key === 'cuisine') return item.cuisine === value && item.diet === form.diet;
      return true;
    });
    setForm({ ...form, [key]: value, selected: nextSelected });
  }

  function toggleDish(id) {
    setForm((prev) => {
      if (prev.selected.includes(id)) return { ...prev, selected: prev.selected.filter((x) => x !== id) };
      const item = foodItems.find((f) => f.id === id);
      const sameMealCount = prev.selected.filter((sid) => {
        const s = foodItems.find((f) => f.id === sid);
        return s && s.mealType === item.mealType;
      }).length;
      if (sameMealCount >= 2) return prev;
      return { ...prev, selected: [...prev.selected, id] };
    });
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = { date: form.date, diet: form.diet, cuisine: form.cuisine, foodItemIds: form.selected };
      if (editingId) return apiFetch(`/admin/menus/${editingId}`, { method: 'PATCH', body: payload });
      return apiFetch('/admin/menus', { method: 'POST', body: payload });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'menus'] });
      setForm(EMPTY()); setEditingId(null); setError(''); setNotice('Daily menu saved.');
    },
    onError: (e) => setError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => apiFetch(`/admin/menus/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'menus'] });
      setNotice('Menu deleted.');
    },
    onError: (e) => setError(e.message),
  });

  function startEdit(m) {
    setEditingId(m.id);
    setForm({ date: m.menuDate, diet: m.diet, cuisine: m.cuisine, selected: m.foodItemIds || [] });
    setError(''); setNotice('');
  }

  function cancelEdit() {
    setEditingId(null); setForm(EMPTY()); setError(''); setNotice('');
  }

  const selectedByMeal = {};
  for (const meal of MEALS) {
    selectedByMeal[meal] = form.selected.filter((id) => {
      const item = foodItems.find((f) => f.id === id);
      return item && item.mealType === meal;
    });
  }

  return (
    <>
      <PageHeader
        title="Daily Menus"
        subtitle="Curated date-specific menus override the rotating fallback. Max 2 dishes per meal."
      />
      <ErrorBanner error={error || menusError} />
      <SuccessBanner message={notice} />

      <Card className="mb-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{editingId ? 'Edit daily menu' : 'Create / replace daily menu'}</h2>
          {editingId ? (
            <button onClick={cancelEdit} className="rounded-lg border px-3 py-1.5 text-xs">Cancel edit</button>
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Date</span>
            <input type="date" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Diet</span>
            <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.diet} onChange={(e) => onCategoryChange('diet', e.target.value)}>
              <option value="VEG">VEG</option><option value="NON_VEG">NON_VEG</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Cuisine</span>
            <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.cuisine} onChange={(e) => onCategoryChange('cuisine', e.target.value)}>
              <option value="NORTH_INDIAN">NORTH_INDIAN</option><option value="SOUTH_INDIAN">SOUTH_INDIAN</option>
            </select>
          </label>
        </div>

        <p className="mt-4 text-xs text-gray-500">
          Showing active dishes for <span className="font-semibold">{form.diet} · {form.cuisine}</span> only. Pick 1–2 per meal (max 8 total).
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {MEALS.map((meal) => {
            const mealItems = eligible.filter((f) => f.mealType === meal);
            return (
              <div key={meal} className="rounded-lg border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold">{meal}</p>
                  <span className={`text-[11px] font-semibold ${selectedByMeal[meal].length === 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {selectedByMeal[meal].length}/2 selected
                  </span>
                </div>
                {mealItems.length === 0 ? (
                  <p className="text-xs text-gray-400">No active dishes for this combo and meal.</p>
                ) : (
                  <div className="space-y-1.5">
                    {mealItems.map((f) => {
                      const checked = form.selected.includes(f.id);
                      const count = selectedByMeal[meal].length;
                      return (
                        <label key={f.id} className={`flex cursor-pointer items-start gap-2 rounded p-1.5 text-xs ${checked ? 'bg-emerald-50' : 'hover:bg-gray-50'}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && count >= 2}
                            onChange={() => toggleDish(f.id)}
                            className="mt-0.5"
                          />
                          <span>
                            <span className="font-medium text-gray-800">{f.name}</span>
                            <span className="block text-gray-500">{f.portion} · {f.nutrition?.calories ?? '—'} kcal</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex gap-2">
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || !form.date || form.selected.length === 0}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saveMutation.isPending ? 'Saving…' : editingId ? 'Update menu' : 'Save menu'}
          </button>
        </div>
      </Card>

      {isLoading ? <Loading /> : null}
      {!isLoading && menus.length === 0 ? <EmptyState>No curated daily menus yet. Customers see the rotating fallback menu.</EmptyState> : null}
      {menus.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Date</Th><Th>Diet</Th><Th>Cuisine</Th><Th>Dishes</Th><Th>Updated</Th><Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {menus.map((m) => (
              <tr key={m.id} className="border-b last:border-0">
                <Td className="whitespace-nowrap font-medium">{m.menuDate}</Td>
                <Td>{m.diet}</Td>
                <Td>{m.cuisine}</Td>
                <Td className="text-xs">
                  {(m.items || []).map((i) => `${i.mealType.slice(0, 1)}: ${i.name}`).join(' · ') || '—'}
                </Td>
                <Td className="whitespace-nowrap text-xs text-gray-500">{fmtDateTime(m.updatedAt)}</Td>
                <Td>
                  <div className="flex gap-3">
                    <button onClick={() => startEdit(m)} className="text-xs font-semibold text-emerald-700 hover:underline">Edit</button>
                    <button
                      onClick={() => { if (window.confirm('Delete this curated menu?')) deleteMutation.mutate(m.id); }}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Delete
                    </button>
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

export default function MenusPage() {
  return <AppShell><MenusContent /></AppShell>;
}
