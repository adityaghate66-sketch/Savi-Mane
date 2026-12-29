/**
 * Client-side address validation mirroring the backend's validateAddressInput
 * rules so users get instant field errors before hitting the API.
 */
function validateAddressForm(input = {}) {
  const errors = {};
  const value = (field) =>
    typeof input[field] === 'string' ? input[field].trim() : '';

  const label = value('label');
  const line1 = value('line1');
  const line2 = value('line2');
  const city = value('city');
  const pincode = value('pincode');
  const landmark = value('landmark');

  if (label.length < 1 || label.length > 40) {
    errors.label = 'Label is required (1–40 characters, e.g. Home or Work).';
  }
  if (line1.length < 3 || line1.length > 160) {
    errors.line1 = 'Address line 1 must be 3–160 characters.';
  }
  if (line2.length > 160) {
    errors.line2 = 'Address line 2 must be 160 characters or fewer.';
  }
  if (city.length < 2 || city.length > 80) {
    errors.city = 'City must be 2–80 characters.';
  }
  if (!/^[0-9]{6}$/.test(pincode)) {
    errors.pincode = 'Pincode must be exactly 6 digits.';
  }
  if (landmark.length > 120) {
    errors.landmark = 'Landmark must be 120 characters or fewer.';
  }

  return errors;
}

function cleanAddressInput(input = {}) {
  return {
    label: String(input.label || '').trim(),
    line1: String(input.line1 || '').trim(),
    line2: String(input.line2 || '').trim(),
    city: String(input.city || '').trim(),
    pincode: String(input.pincode || '').trim(),
    landmark: String(input.landmark || '').trim(),
    isDefault: Boolean(input.isDefault),
  };
}

module.exports = { validateAddressForm, cleanAddressInput };
