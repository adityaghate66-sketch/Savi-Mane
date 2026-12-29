'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import {
  Badge, Card, EmptyState, ErrorBanner, Loading, PageHeader, StatusBadge, SuccessBanner, TableWrap, Td, Th, fmtDateTime,
} from '../../components/ui';

const EMPTY_STAFF = { name: '', email: '', phone: '', password: '', vehicleType: 'bike' };
const ASSIGNMENT_STATUSES = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'CANCELLED'];

function StaffSection() {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY_STAFF);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data, isLoading, error: queryError } = useQuery({
    queryKey: ['admin', 'delivery-staff'],
    queryFn: () => apiFetch('/admin/delivery-staff'),
  });
  const staff = data?.staff || [];

  const createMutation = useMutation({
    mutationFn: () => apiFetch('/admin/delivery-staff', { method: 'POST', body: form }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin', 'delivery-staff'] });
      setForm(EMPTY_STAFF);
      setError('');
      setNotice(`Created delivery login for ${res.staff.name}. Share the temporary password securely; they can sign in on the delivery app.`);
    },
    onError: (e) => { setNotice(''); setError(e.message); },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }) => apiFetch(`/admin/delivery-staff/${id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin', 'delivery-staff'] });
      setError('');
      setNotice(`${res.staff.name} is now ${res.staff.isActive ? 'active' : 'deactivated'}.`);
    },
    onError: (e) => setError(e.message),
  });

  const field = (key, label, type = 'text', opts = {}) => (
    <label className="block text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      <input type={type} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
        value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...opts} />
    </label>
  );

  return (
    <>
      <ErrorBanner error={error || queryError} />
      <SuccessBanner message={notice} />
      <Card className="mb-5">
        <h2 className="text-base font-semibold">Add delivery partner</h2>
        <p className="mt-1 text-xs text-gray-500">
          Creates a Firebase Email/Password login plus a <code>delivery_staff</code> row. In live mode this needs
          <code> FIREBASE_SERVICE_ACCOUNT_PATH</code>; against the Auth Emulator it works locally.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-5">
          {field('name', 'Full name')}
          {field('email', 'Login email', 'email')}
          {field('phone', 'Phone (E.164)', 'tel', { placeholder: '+919876543210' })}
          {field('password', 'Temporary password (8+)', 'password')}
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Vehicle</span>
            <select className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value={form.vehicleType}
              onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
              <option value="bike">bike</option><option value="scooter">scooter</option>
              <option value="car">car</option><option value="cycle">cycle</option>
            </select>
          </label>
        </div>
        <button
          onClick={() => createMutation.mutate()}
          disabled={createMutation.isPending || !form.name || !form.email || !form.phone || form.password.length < 8}
          className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {createMutation.isPending ? 'Creating login…' : 'Create delivery login'}
        </button>
      </Card>

      {isLoading ? <Loading /> : null}
      {!isLoading && staff.length === 0 ? <EmptyState>No delivery staff yet.</EmptyState> : null}
      {staff.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Name</Th><Th>Login email</Th><Th>Phone</Th><Th>Vehicle</Th><Th>Status</Th><Th>Created</Th><Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <Td>
                  <p className="font-medium">{s.name}</p>
                  <p className="font-mono text-[10px] text-gray-400">{s.uid}</p>
                </Td>
                <Td>{s.email || '—'}</Td>
                <Td>{s.phone}</Td>
                <Td>{s.vehicleType}</Td>
                <Td><Badge color={s.isActive ? 'green' : 'red'}>{s.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge></Td>
                <Td className="text-xs text-gray-500">{fmtDateTime(s.createdAt)}</Td>
                <Td>
                  <button
                    onClick={() => toggleMutation.mutate({ id: s.id, isActive: !s.isActive })}
                    disabled={toggleMutation.isPending}
                    className={`rounded border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${
                      s.isActive ? 'border-red-300 text-red-600' : 'border-emerald-300 text-emerald-700'
                    }`}
                  >
                    {s.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : null}
    </>
  );
}

function AssignmentsSection() {
  const [scope, setScope] = useState('active');
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const params = new URLSearchParams();
  if (scope) params.set('scope', scope);
  if (status) params.set('status', status);
  if (date) params.set('date', date);
  const qs = params.toString();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'assignments', qs],
    queryFn: () => apiFetch(`/admin/assignments${qs ? `?${qs}` : ''}`),
    refetchInterval: 15000,
  });
  const assignments = data?.assignments || [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select className="rounded-lg border px-3 py-2 text-sm" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="active">Active</option>
          <option value="history">History</option>
          <option value="">All</option>
        </select>
        <select className="rounded-lg border px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {ASSIGNMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input type="date" className="rounded-lg border px-3 py-2 text-sm" value={date} onChange={(e) => setDate(e.target.value)} />
        <button onClick={() => refetch()} className="rounded-lg border px-3 py-2 text-xs font-medium">Refresh</button>
      </div>
      <ErrorBanner error={error} onRetry={refetch} />
      {isLoading ? <Loading /> : null}
      {!isLoading && assignments.length === 0 ? <EmptyState>No assignments in this view.</EmptyState> : null}
      {assignments.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Order date</Th><Th>Meal / Priority</Th><Th>Customer</Th><Th>Address</Th><Th>Partner</Th><Th>Status</Th><Th>Timeline</Th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((a) => (
              <tr key={a.id} className="border-b last:border-0">
                <Td className="whitespace-nowrap text-xs">{a.orderDate}</Td>
                <Td className="text-xs">
                  <p className="font-medium">{a.mealType}</p>
                  <p className="text-gray-500">{a.priorityLabel} ({a.priority})</p>
                </Td>
                <Td className="text-xs">
                  <p className="font-medium">{a.userName}</p>
                  <p className="text-gray-500">{a.userPhone}</p>
                </Td>
                <Td className="max-w-[220px] text-xs text-gray-600">
                  {a.address?.line1 ? `${a.address.line1}${a.address.line2 ? `, ${a.address.line2}` : ''}, ${a.address.city || ''} ${a.address.pincode || ''}` : '—'}
                </Td>
                <Td className="text-xs">{a.staffName || 'Unassigned'}</Td>
                <Td><StatusBadge status={a.status} /></Td>
                <Td className="whitespace-nowrap text-[11px] text-gray-500">
                  {a.assignedAt ? <p>A: {fmtDateTime(a.assignedAt)}</p> : null}
                  {a.pickedUpAt ? <p>P: {fmtDateTime(a.pickedUpAt)}</p> : null}
                  {a.deliveredAt ? <p>D: {fmtDateTime(a.deliveredAt)}</p> : null}
                  {a.failedAt ? <p>F: {fmtDateTime(a.failedAt)}</p> : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : null}
    </>
  );
}

function DeliveryContent() {
  const [tab, setTab] = useState('staff');
  return (
    <>
      <PageHeader title="Delivery & Dispatch" subtitle="Delivery partner accounts and live assignment monitoring" />
      <div className="mb-4 flex gap-2">
        {[['staff', 'Staff accounts'], ['assignments', 'Assignments monitor']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === key ? 'bg-emerald-700 text-white' : 'border bg-white'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'staff' ? <StaffSection /> : <AssignmentsSection />}
    </>
  );
}

export default function DeliveryPage() {
  return <AppShell><DeliveryContent /></AppShell>;
}
