'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import {
  EmptyState, ErrorBanner, Loading, PageHeader, StatusBadge, TableWrap, Td, Th, fmtMoney,
} from '../../components/ui';

const FILTER_STATUSES = ['PREPARING', 'READY', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'FAILED'];
// Picked-up / out-for-delivery / delivered are owned by the delivery app.
const ADMIN_NEXT_STATUSES = ['PREPARING', 'READY', 'CANCELLED'];

function OrdersContent() {
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState('');
  const [diet, setDiet] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [mealType, setMealType] = useState('');
  const [error, setError] = useState('');
  const [assignChoice, setAssignChoice] = useState({});

  const params = new URLSearchParams();
  if (date) params.set('date', date);
  if (status) params.set('status', status);
  if (diet) params.set('diet', diet);
  if (cuisine) params.set('cuisine', cuisine);
  if (mealType) params.set('mealType', mealType);
  const qs = params.toString();

  const { data, isLoading, error: queryError, refetch } = useQuery({
    queryKey: ['admin', 'orders', qs],
    queryFn: () => apiFetch(`/admin/orders${qs ? `?${qs}` : ''}`),
    refetchInterval: 20000,
  });
  const orders = data?.orders || [];

  const { data: staffData } = useQuery({
    queryKey: ['admin', 'delivery-staff'],
    queryFn: () => apiFetch('/admin/delivery-staff'),
  });
  const activeStaff = (staffData?.staff || []).filter((s) => s.isActive);

  const statusMutation = useMutation({
    mutationFn: ({ id, next }) => apiFetch(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status: next } }),
    onSuccess: () => { setError(''); qc.invalidateQueries({ queryKey: ['admin', 'orders'] }); },
    onError: (e) => setError(e.message),
  });

  const assignMutation = useMutation({
    mutationFn: ({ orderId, deliveryStaffId }) =>
      apiFetch(`/admin/orders/${orderId}/assign`, { method: 'POST', body: { deliveryStaffId } }),
    onSuccess: () => {
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
      qc.invalidateQueries({ queryKey: ['admin', 'assignments'] });
    },
    onError: (e) => setError(e.message),
  });

  function assign(order) {
    const staffId = assignChoice[order.id];
    if (!staffId) {
      setError('Pick a delivery partner first.');
      return;
    }
    assignMutation.mutate({ orderId: order.id, deliveryStaffId: staffId });
  }

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Orders are generated from active subscriptions; dispatch assigns them to delivery partners"
        actions={<button onClick={() => refetch()} className="rounded-lg border px-3 py-1.5 text-xs font-medium">Refresh</button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
        <input type="date" className="rounded-lg border px-3 py-2 text-sm" value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="rounded-lg border px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {FILTER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="rounded-lg border px-3 py-2 text-sm" value={diet} onChange={(e) => setDiet(e.target.value)}>
          <option value="">All diets</option><option value="VEG">VEG</option><option value="NON_VEG">NON_VEG</option>
        </select>
        <select className="rounded-lg border px-3 py-2 text-sm" value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
          <option value="">All cuisines</option><option value="NORTH_INDIAN">NORTH_INDIAN</option><option value="SOUTH_INDIAN">SOUTH_INDIAN</option>
        </select>
        <select className="rounded-lg border px-3 py-2 text-sm" value={mealType} onChange={(e) => setMealType(e.target.value)}>
          <option value="">All meals</option><option value="BREAKFAST">BREAKFAST</option><option value="LUNCH">LUNCH</option><option value="DINNER">DINNER</option>
        </select>
      </div>
      <ErrorBanner error={error || queryError} onRetry={refetch} />
      {isLoading ? <Loading /> : null}
      {!isLoading && orders.length === 0 ? <EmptyState>No orders match these filters. Try clearing the date or clicking “Generate daily orders” on the dashboard.</EmptyState> : null}
      {orders.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Order</Th><Th>Customer</Th><Th>Meal</Th><Th>Category</Th><Th>Items</Th><Th>Amount</Th><Th>Status</Th><Th>Admin update</Th><Th>Delivery dispatch</Th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const locked = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(o.status);
              const assigned = Boolean(o.assignmentId);
              return (
                <tr key={o.id} className="border-b last:border-0">
                  <Td>
                    <p className="whitespace-nowrap text-xs font-medium">{o.orderDate}</p>
                    <p className="font-mono text-[10px] text-gray-400">{String(o.id).slice(0, 8)}</p>
                  </Td>
                  <Td>
                    <p className="text-xs font-medium">{o.userName || 'Customer'}</p>
                    <p className="text-[11px] text-gray-500">{o.userPhone || ''}</p>
                  </Td>
                  <Td className="text-xs">{o.mealType}</Td>
                  <Td className="text-xs">{o.diet} · {o.cuisine}</Td>
                  <Td className="max-w-[220px] text-xs">
                    {o.itemsSummary || (o.items || []).map((i) => i.name).join(', ') || '—'}
                    <p className="mt-0.5 text-[10px] text-gray-400">
                      {o.addressSnapshot?.line1 ? `${o.addressSnapshot.line1}, ${o.addressSnapshot.city || ''}` : ''}
                    </p>
                  </Td>
                  <Td className="whitespace-nowrap text-xs">{fmtMoney(o.totalAmount)}</Td>
                  <Td>
                    <StatusBadge status={o.status} />
                    {o.assignmentStatus ? <p className="mt-1 text-[10px] text-gray-500">Delivery: {o.assignmentStatus}</p> : null}
                  </Td>
                  <Td>
                    {locked ? (
                      <span className="text-[11px] text-gray-400">Managed in delivery app</span>
                    ) : (
                      <select
                        className="rounded border px-2 py-1 text-xs"
                        value=""
                        onChange={(e) => { if (e.target.value) statusMutation.mutate({ id: o.id, next: e.target.value }); }}
                      >
                        <option value="">Set status…</option>
                        {ADMIN_NEXT_STATUSES.filter((s) => s !== o.status).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    )}
                  </Td>
                  <Td>
                    {locked ? (
                      <span className="text-[11px] text-gray-500">{o.staffName || 'Assigned'}</span>
                    ) : (
                      <div className="flex min-w-[180px] flex-col gap-1.5">
                        {o.staffName ? (
                          <span className="text-[11px] text-gray-600">Currently: {o.staffName}</span>
                        ) : null}
                        <select
                          className="rounded border px-2 py-1 text-xs"
                          value={assignChoice[o.id] || o.deliveryStaffId || ''}
                          onChange={(e) => setAssignChoice({ ...assignChoice, [o.id]: e.target.value })}
                        >
                          <option value="">Choose partner…</option>
                          {activeStaff.map((s) => (
                            <option key={s.id} value={s.id}>{s.name} ({s.vehicleType})</option>
                          ))}
                        </select>
                        <button
                          onClick={() => assign(o)}
                          disabled={assignMutation.isPending}
                          className="rounded bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                        >
                          {assigned ? 'Reassign' : 'Assign & dispatch'}
                        </button>
                        {activeStaff.length === 0 ? (
                          <span className="text-[10px] text-amber-700">Add delivery staff first.</span>
                        ) : null}
                      </div>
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

export default function OrdersPage() {
  return <AppShell><OrdersContent /></AppShell>;
}
