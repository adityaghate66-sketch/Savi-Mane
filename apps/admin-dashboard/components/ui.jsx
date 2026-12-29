'use client';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-emerald-800">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({ children, className = '' }) {
  return <div className={`rounded-xl border bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : error.message || 'Something went wrong.';
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
      <span>{message}</span>
      {onRetry ? (
        <button onClick={onRetry} className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function SuccessBanner({ message }) {
  if (!message) return null;
  return <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>;
}

export function Badge({ children, color = 'gray' }) {
  const styles = {
    green: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-700',
    blue: 'bg-blue-100 text-blue-700',
    gray: 'bg-gray-100 text-gray-700',
  };
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${styles[color] || styles.gray}`}>
      {children}
    </span>
  );
}

const STATUS_COLORS = {
  ACTIVE: 'green', CAPTURED: 'green', DELIVERED: 'green', RESOLVED: 'green', COMPLETED: 'green',
  PENDING: 'amber', CREATED: 'amber', AUTHORIZED: 'amber', OPEN: 'amber', PREPARING: 'amber',
  ASSIGNED: 'blue', ACCEPTED: 'blue', PICKED_UP: 'blue', OUT_FOR_DELIVERY: 'blue', READY: 'blue',
  IN_PROGRESS: 'blue',
  FAILED: 'red', CANCELLED: 'red', REFUNDED: 'red', EXPIRED: 'red', CLOSED: 'gray',
};

export function StatusBadge({ status }) {
  return <Badge color={STATUS_COLORS[status] || 'gray'}>{status || '—'}</Badge>;
}

export function EmptyState({ children }) {
  return <div className="rounded-xl border border-dashed bg-white p-8 text-center text-sm text-gray-500">{children}</div>;
}

export function Loading({ label = 'Loading…' }) {
  return <p className="py-6 text-sm text-gray-500">{label}</p>;
}

export function Th({ children }) {
  return <th className="whitespace-nowrap p-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">{children}</th>;
}

export function Td({ children, className = '' }) {
  return <td className={`p-2.5 align-top ${className}`}>{children}</td>;
}

export function TableWrap({ children }) {
  return (
    <div className="overflow-auto rounded-xl border bg-white shadow-sm">
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}

export function fmtDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtMoney(value) {
  const n = Number(value || 0);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
