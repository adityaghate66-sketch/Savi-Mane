const test = require('node:test');
const assert = require('node:assert/strict');
const {
  nextStatuses,
  statusActionLabel,
  isActiveAssignment,
  formatAddress,
  formatAssignmentAddress,
  buildMapsUrl,
  validateLocationFix,
  buildStatusPayload,
  TRANSITIONS,
} = require('../utils/delivery');

test('delivery state machine exposes only valid next statuses', () => {
  assert.deepEqual(nextStatuses('ASSIGNED'), ['ACCEPTED']);
  assert.deepEqual(nextStatuses('ACCEPTED'), ['PICKED_UP', 'FAILED']);
  assert.deepEqual(nextStatuses('PICKED_UP'), ['OUT_FOR_DELIVERY', 'FAILED']);
  assert.deepEqual(nextStatuses('OUT_FOR_DELIVERY'), ['DELIVERED', 'FAILED']);
  assert.deepEqual(nextStatuses('DELIVERED'), []);
  assert.deepEqual(nextStatuses('FAILED'), []);
  assert.deepEqual(nextStatuses('UNKNOWN'), []);
  // Picked up, out-for-delivery and delivered cannot be skipped.
  assert.ok(!nextStatuses('ASSIGNED').includes('DELIVERED'));
  assert.ok(!nextStatuses('ACCEPTED').includes('OUT_FOR_DELIVERY'));
  assert.ok(!Object.values(TRANSITIONS).flat().includes('ASSIGNED'));
});

test('status action labels exist for every transition target', () => {
  for (const target of Object.values(TRANSITIONS).flat()) {
    assert.ok(statusActionLabel(target));
    assert.notEqual(statusActionLabel(target), target);
  }
});

test('active assignment predicate matches server active statuses', () => {
  for (const status of ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY']) {
    assert.equal(isActiveAssignment({ status }), true);
  }
  for (const status of ['DELIVERED', 'FAILED', 'CANCELLED']) {
    assert.equal(isActiveAssignment({ status }), false);
  }
  assert.equal(isActiveAssignment(null), false);
});

test('address formatting skips empty parts and includes landmark', () => {
  const address = { line1: '12 Green Park', line2: 'Flat 4B', city: 'Jaipur', pincode: '302001', landmark: 'Near Metro' };
  assert.equal(formatAddress(address), '12 Green Park, Flat 4B, Jaipur, 302001');
  assert.equal(formatAssignmentAddress({ address }), '12 Green Park, Flat 4B, Jaipur, 302001 (Landmark: Near Metro)');
  assert.equal(formatAddress({ line1: 'Only line', city: 'Pune', pincode: '411001' }), 'Only line, Pune, 411001');
  assert.equal(formatAssignmentAddress({}), '');
});

test('maps URL is built only when address is present', () => {
  assert.equal(buildMapsUrl({}), '');
  const url = buildMapsUrl({ line1: '12 Green Park', city: 'Jaipur', pincode: '302001' });
  assert.equal(url, 'https://www.google.com/maps/dir/?api=1&destination=12%20Green%20Park%2C%20Jaipur%2C%20302001&travelmode=driving');
});

test('location validation rejects out-of-range or missing coordinates', () => {
  assert.deepEqual(validateLocationFix({ latitude: 26.9, longitude: 75.8 }), { ok: true, latitude: 26.9, longitude: 75.8 });
  assert.equal(validateLocationFix(null).ok, false);
  assert.equal(validateLocationFix({ latitude: 91, longitude: 75.8 }).ok, false);
  assert.equal(validateLocationFix({ latitude: 26.9, longitude: -181 }).ok, false);
  assert.equal(validateLocationFix({ latitude: 'abc', longitude: 75.8 }).ok, false);
});

test('status payload trims note and omits blank notes', () => {
  assert.deepEqual(buildStatusPayload('ACCEPTED', ''), { status: 'ACCEPTED' });
  assert.deepEqual(buildStatusPayload('FAILED', '  Gate locked  '), { status: 'FAILED', note: 'Gate locked' });
  assert.equal(buildStatusPayload('PICKED_UP', 'x'.repeat(400)).note.length, 300);
});
