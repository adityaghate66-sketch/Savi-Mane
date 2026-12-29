// Pure delivery helpers shared by screens and Node unit tests.

export const TRANSITIONS = {
  ASSIGNED: ['ACCEPTED'],
  ACCEPTED: ['PICKED_UP', 'FAILED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED'],
};

export const ACTIVE_STATUSES = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];
export const HISTORY_STATUSES = ['DELIVERED', 'FAILED', 'CANCELLED'];

export const STATUS_ACTIONS = {
  ACCEPTED: 'Accept delivery',
  PICKED_UP: 'Mark picked up',
  OUT_FOR_DELIVERY: 'Start delivery (out for delivery)',
  DELIVERED: 'Mark delivered',
  FAILED: 'Report failed delivery',
};

export function nextStatuses(currentStatus) {
  return TRANSITIONS[currentStatus] || [];
}

export function statusActionLabel(status) {
  return STATUS_ACTIONS[status] || status;
}

export function isActiveAssignment(assignment) {
  return Boolean(assignment && ACTIVE_STATUSES.includes(assignment.status));
}

export function formatAddress(address) {
  if (!address || typeof address !== 'object') return '';
  return [address.line1, address.line2, address.city, address.pincode]
    .filter((part) => part && String(part).trim())
    .join(', ');
}

export function formatAssignmentAddress(assignment) {
  const address = assignment && assignment.address;
  const base = formatAddress(address);
  if (address && address.landmark) {
    return base ? `${base} (Landmark: ${address.landmark})` : `Landmark: ${address.landmark}`;
  }
  return base;
}

/**
 * Google Maps directions URL. Opening an external maps URL needs no API key;
 * an embedded map would require a Google Maps JS API key.
 */
export function buildMapsUrl(address) {
  const query = formatAddress(address);
  if (!query) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}&travelmode=driving`;
}

export function validateLocationFix(coords) {
  if (!coords) return { ok: false, error: 'Location is unavailable.' };
  const latitude = Number(coords.latitude);
  const longitude = Number(coords.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return { ok: false, error: 'Invalid latitude.' };
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return { ok: false, error: 'Invalid longitude.' };
  }
  return { ok: true, latitude, longitude };
}

export function buildStatusPayload(status, note) {
  const payload = { status };
  const clean = String(note || '').trim();
  if (clean) payload.note = clean.slice(0, 300);
  return payload;
}
