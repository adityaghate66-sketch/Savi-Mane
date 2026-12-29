'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import { Badge, Card, EmptyState, ErrorBanner, Loading, PageHeader, SuccessBanner, TableWrap, Td, Th } from '../../components/ui';

const EMPTY = {
  id: '', name: '', description: '', diet: 'VEG', cuisine: 'NORTH_INDIAN',
  mealType: 'BREAKFAST', ingredients: '', nutrition: '{"calories":350,"protein":12,"carbs":45,"fat":14,"fiber":6}',
  imageKey: 'bowl', imageUrl: '', allergens: '', spiceLevel: 'Medium', portion: '1 serving',
  rating: 4.5, ratingCount: 0, isActive: true, isChefSpecial: false, sortOrder: 0,
};

function parseJson(text, label) {
  try { return JSON.parse(text || '{}'); }
  catch { throw new Error(`Invalid JSON in ${label}`); }
}

function FoodContent() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uploading, setUploading] = useState(false);

  const { data, isLoading, error: queryError } = useQuery({
    queryKey: ['admin', 'food'],
    queryFn: () => apiFetch('/admin/food'),
  });
  const items = data?.food || [];

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        id: form.id.trim(),
        ingredients: form.ingredients.split(',').map((s) => s.trim()).filter(Boolean),
        allergens: form.allergens.split(',').map((s) => s.trim()).filter(Boolean),
        nutrition: parseJson(form.nutrition, 'nutrition'),
        rating: Number(form.rating),
        ratingCount: Number(form.ratingCount),
        sortOrder: Number(form.sortOrder),
      };
      if (editing === 'new') return apiFetch('/admin/food', { method: 'POST', body: payload });
      const { id, ...patch } = payload;
      return apiFetch(`/admin/food/${encodeURIComponent(editing)}`, { method: 'PATCH', body: patch });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'food'] });
      qc.invalidateQueries({ queryKey: ['admin', 'menus'] });
      setEditing(null); setForm(EMPTY); setError(''); setNotice('Food item saved.');
    },
    onError: (e) => setError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => apiFetch(`/admin/food/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'food'] });
      setNotice('Food item deactivated.');
    },
    onError: (e) => setError(e.message),
  });

  function startEdit(f) {
    setEditing(f.id);
    setNotice('');
    setForm({
      id: f.id,
      name: f.name || '',
      description: f.description || '',
      diet: f.diet,
      cuisine: f.cuisine,
      mealType: f.mealType,
      ingredients: (f.ingredients || []).join(', '),
      nutrition: JSON.stringify(f.nutrition || {}, null, 2),
      imageKey: f.imageKey || 'bowl',
      imageUrl: f.imageUrl || '',
      allergens: (f.allergens || []).join(', '),
      spiceLevel: f.spiceLevel || 'Medium',
      portion: f.portion || '1 serving',
      rating: f.rating ?? 4.5,
      ratingCount: f.ratingCount ?? 0,
      isActive: Boolean(f.isActive),
      isChefSpecial: Boolean(f.isChefSpecial),
      sortOrder: f.sortOrder ?? 0,
    });
    setError('');
  }

  async function handleUpload(file) {
    if (!file) return;
    setError(''); setNotice('');
    if (!/^image\//.test(file.type)) {
      setError('Choose an image file (JPG, PNG, WebP).');
      return;
    }
    setUploading(true);
    try {
      // 1. Ask the backend for a signed direct-upload payload. If Cloudinary
      //    credentials are absent the backend returns an honest 503.
      const { upload } = await apiFetch('/admin/uploads/cloudinary-signature', {
        method: 'POST',
        body: { folder: 'savimane/food' },
      });
      if (file.size > upload.maxBytes) {
        throw new Error(`Image is too large. Maximum ${Math.round(upload.maxBytes / 1024 / 1024)} MB.`);
      }
      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', upload.apiKey);
      fd.append('timestamp', String(upload.timestamp));
      fd.append('folder', upload.folder);
      fd.append('signature', upload.signature);
      const res = await fetch(upload.uploadUrl, { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.secure_url) {
        throw new Error(json?.error?.message || `Cloudinary upload failed (${res.status}).`);
      }
      setForm((prev) => ({ ...prev, imageUrl: json.secure_url }));
      setNotice('Image uploaded to Cloudinary. Save the food item to persist the image URL.');
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  const field = (key, label, type = 'text', opts = {}) => (
    <label className="block text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      <input type={type} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
        value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...opts} />
    </label>
  );

  return (
    <>
      <PageHeader
        title="Food Items"
        subtitle="Dishes grouped by strict diet + cuisine + meal type"
        actions={
          <button
            onClick={() => { setEditing('new'); setForm(EMPTY); setError(''); setNotice(''); }}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
          >
            + New food item
          </button>
        }
      />
      <ErrorBanner error={error || queryError} />
      <SuccessBanner message={notice} />

      {editing && (
        <Card className="mb-5">
          <h2 className="mb-3 text-lg font-semibold">{editing === 'new' ? 'Create food item' : `Edit ${editing}`}</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {editing === 'new' ? field('id', 'ID (optional slug)') : null}
            {field('name', 'Name')}
            <label className="block text-sm md:col-span-3">
              <span className="font-medium text-gray-700">Description</span>
              <textarea className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" rows={2}
                value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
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
            <label className="block text-sm">
              <span className="font-medium text-gray-700">Meal type</span>
              <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.mealType} onChange={(e) => setForm({ ...form, mealType: e.target.value })}>
                <option value="BREAKFAST">BREAKFAST</option><option value="LUNCH">LUNCH</option><option value="DINNER">DINNER</option>
              </select>
            </label>
            {field('ingredients', 'Ingredients (comma separated)')}
            {field('allergens', 'Allergens (comma separated)')}
            {field('imageKey', 'Fallback image key')}
            {field('spiceLevel', 'Spice level')}
            {field('portion', 'Portion')}
            {field('rating', 'Rating (0-5)', 'number', { step: '0.1', min: 0, max: 5 })}
            {field('ratingCount', 'Rating count', 'number', { min: 0 })}
            {field('sortOrder', 'Sort order', 'number')}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isChefSpecial} onChange={(e) => setForm({ ...form, isChefSpecial: e.target.checked })} /> Chef special
            </label>
          </div>

          <div className="mt-4 rounded-lg border border-dashed p-3">
            <p className="text-sm font-semibold text-gray-800">Food image</p>
            <p className="mt-0.5 text-xs text-gray-500">
              Upload via Cloudinary (backend-signed; requires CLOUDINARY_* on the backend), or paste any secure https image URL.
            </p>
            <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium text-gray-700">Secure image URL</span>
                <input className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder="https://res.cloudinary.com/..." value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-gray-700">Upload image (max 5 MB)</span>
                <input type="file" accept="image/*" disabled={uploading} className="mt-1 block w-full text-xs"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; handleUpload(f); }} />
                {uploading ? <span className="text-xs text-gray-500">Uploading to Cloudinary…</span> : null}
              </label>
            </div>
            {form.imageUrl ? (
              <img src={form.imageUrl} alt="Food preview" className="mt-3 h-24 w-36 rounded-lg object-cover" />
            ) : null}
          </div>

          <label className="mt-3 block text-sm">
            <span className="font-medium text-gray-700">Nutrition (JSON: calories, protein, carbs, fat, fiber)</span>
            <textarea className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-xs" rows={4}
              value={form.nutrition} onChange={(e) => setForm({ ...form, nutrition: e.target.value })} />
          </label>
          <div className="mt-4 flex gap-2">
            <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || uploading}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saveMutation.isPending ? 'Saving…' : 'Save food item'}
            </button>
            <button onClick={() => { setEditing(null); setForm(EMPTY); setError(''); }} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
          </div>
        </Card>
      )}

      {isLoading ? <Loading /> : null}
      {!isLoading && items.length === 0 ? <EmptyState>No food items yet.</EmptyState> : null}
      {items.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Dish</Th><Th>Category</Th><Th>Meal</Th><Th>Image</Th><Th>Active</Th><Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {items.map((f) => (
              <tr key={f.id} className="border-b last:border-0">
                <Td>
                  <p className="font-medium">{f.name}</p>
                  <p className="font-mono text-[11px] text-gray-400">{f.id}</p>
                </Td>
                <Td className="text-xs">{f.diet} · {f.cuisine}</Td>
                <Td>{f.mealType}</Td>
                <Td>
                  {f.imageUrl ? (
                    <img src={f.imageUrl} alt={f.name} className="h-10 w-14 rounded object-cover" />
                  ) : (
                    <span className="text-xs text-gray-400">{f.imageKey}</span>
                  )}
                </Td>
                <Td>
                  <Badge color={f.isActive ? 'green' : 'gray'}>{f.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge>
                </Td>
                <Td>
                  <div className="flex gap-3">
                    <button onClick={() => startEdit(f)} className="text-xs font-semibold text-emerald-700 hover:underline">Edit</button>
                    {f.isActive ? (
                      <button
                        onClick={() => { if (window.confirm('Deactivate this food item?')) deleteMutation.mutate(f.id); }}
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

export default function FoodPage() {
  return <AppShell><FoodContent /></AppShell>;
}
