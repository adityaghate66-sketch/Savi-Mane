const DELIVERY_STEPS = [
  'Order prepared',
  'Accepted by staff',
  'Picked up',
  'Out for delivery',
  'Delivered',
];

const STATUS_META = {
  PREPARING: {
    label: 'Preparing in kitchen',
    badgeClass: 'bg-amber-100',
    textClass: 'text-amber-800',
    stepIndex: 0,
  },
  READY: {
    label: 'Order prepared',
    badgeClass: 'bg-sky-100',
    textClass: 'text-sky-800',
    stepIndex: 0,
  },
  ASSIGNED: {
    label: 'Delivery partner assigned',
    badgeClass: 'bg-sky-100',
    textClass: 'text-sky-800',
    stepIndex: 1,
  },
  ACCEPTED: {
    label: 'Accepted by staff',
    badgeClass: 'bg-sky-100',
    textClass: 'text-sky-800',
    stepIndex: 1,
  },
  PICKED_UP: {
    label: 'Picked up',
    badgeClass: 'bg-indigo-100',
    textClass: 'text-indigo-800',
    stepIndex: 2,
  },
  OUT_FOR_DELIVERY: {
    label: 'Out for delivery',
    badgeClass: 'bg-indigo-100',
    textClass: 'text-indigo-800',
    stepIndex: 3,
  },
  DELIVERED: {
    label: 'Delivered',
    badgeClass: 'bg-green-100',
    textClass: 'text-green-800',
    stepIndex: 4,
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'bg-red-100',
    textClass: 'text-red-700',
    stepIndex: -1,
  },
  FAILED: {
    label: 'Delivery failed',
    badgeClass: 'bg-red-100',
    textClass: 'text-red-700',
    stepIndex: -1,
  },
};

function getOrderStatusMeta(status) {
  return (
    STATUS_META[status] || {
      label: status || 'Unknown',
      badgeClass: 'bg-stone-100',
      textClass: 'text-stone-700',
      stepIndex: -1,
    }
  );
}

function getTrackingStepIndex(status) {
  return getOrderStatusMeta(status).stepIndex;
}

function getDeliveryHeadline(status, deliveredAt) {
  if (status === 'DELIVERED') {
    if (!deliveredAt) return 'Delivered';
    const when = new Date(deliveredAt);
    if (Number.isNaN(when.getTime())) return 'Delivered';
    const time = when.toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `Delivered at ${time}`;
  }
  return getOrderStatusMeta(status).label;
}

function formatDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

module.exports = {
  DELIVERY_STEPS,
  getOrderStatusMeta,
  getTrackingStepIndex,
  getDeliveryHeadline,
  formatDateTime,
};
