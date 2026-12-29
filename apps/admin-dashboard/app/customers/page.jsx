'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { apiFetch } from '../../lib/api';
import { Badge, EmptyState, ErrorBanner, Loading, PageHeader, TableWrap, Td, Th, fmtDateTime, fmtMoney } from '../../components/ui';

function CustomersContent() {
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['customers', applied],
    queryFn: () => apiFetch(`/admin/customers${applied ? `?search=${encodeURIComponent(applied)}` : ''}`),
  });
  const customers = data?.customers || [];

  return (
    <>
      <PageHeader title="Customers" subtitle="Accounts created on first Firebase sign-in" />
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(search.trim());
        }}
      >
        <input
          className="w-full max-w-sm rounded-lg border px-3 py-2 text-sm"
          placeholder="Search name, phone, email or UID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Search</button>
      </form>
      <ErrorBanner error={error} onRetry={refetch} />
      {isLoading ? <Loading /> : null}
      {!isLoading && customers.length === 0 ? <EmptyState>No customers found.</EmptyState> : null}
      {customers.length > 0 ? (
        <TableWrap>
          <thead>
            <tr className="border-b bg-gray-50">
              <Th>Customer</Th><Th>Contact</Th><Th>Preference</Th><Th>Active Subs</Th><Th>Orders</Th><Th>Total Paid</Th><Th>Status</Th><Th>Joined</Th><Th />
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.uid} className="border-b last:border-0">
                <Td>
                  <p className="font-medium text-gray-900">{c.name}</p>
                  <p className="font-mono text-[11px] text-gray-400">{c.uid}</p>
                </Td>
                <Td>
                  <p>{c.phone || '—'}</p>
                  <p className="text-xs text-gray-500">{c.email || '—'}</p>
                </Td>
                <Td>
                  <span className="text-xs">{c.foodPreference} · {c.cuisine}</span>
                </Td>
                <Td>{c.activeSubscriptions}</Td>
                <Td>{c.ordersCount}</Td>
                <Td>{fmtMoney(c.totalPaid)}</Td>
                <Td>{c.isActive ? <Badge color="green">ACTIVE</Badge> : <Badge color="red">DISABLED</Badge>}</Td>
                <Td className="whitespace-nowrap text-xs text-gray-500">{fmtDateTime(c.createdAt)}</Td>
                <Td>
                  <Link href={`/customers/${c.uid}`} className="text-xs font-semibold text-emerald-700 hover:underline">
                    View
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : null}
    </>
  );
}

export default function CustomersPage() {
  return (
    <AppShell>
      <CustomersContent />
    </AppShell>
  );
}
