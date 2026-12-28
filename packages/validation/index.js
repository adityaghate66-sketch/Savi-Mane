const {
  FOOD_PREFERENCES,
  CUISINES,
  DEFAULT_COUNTRY_CODE,
  OTP_CONFIG,
} = require('@savimane/constants');

function isValidFoodPreference(value) {
  return Object.values(FOOD_PREFERENCES).includes(value);
}

function isValidCuisine(value) {
  return Object.values(CUISINES).includes(value);
}

function isValidPersonName(value) {
  return typeof value === 'string' && value.trim().length >= 2;
}

function isValidEmail(value) {
  return (
    typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  );
}

function isValidPhoneNumber(value) {
  return (
    typeof value === 'string' && value.replace(/\D/g, '').length >= 10
  );
}

/**
 * E.164 format: "+" followed by 8 to 15 digits (ITU-T E.164 standard).
 * Example: +919876543210
 */
function isValidE164Phone(value) {
  return typeof value === 'string' && /^\+[1-9]\d{7,14}$/.test(value);
}

/**
 * Converts user phone input into E.164 format, or returns '' if invalid.
 *
 * Examples (with defaultCountryCode = '+91'):
 *  - '98765 43210'        -> '+919876543210'
 *  - '098765 43210'       -> '+919876543210' (leading trunk 0 removed)
 *  - '+91-98765-43210'    -> '+919876543210'
 *  - '919876543210'       -> '+919876543210' (12 digits starting with country code)
 *  - '0091 9876543210'    -> '+919876543210' (00 international dialing prefix)
 *  - '+1 (415) 555-2671'  -> '+14155552671'  (explicit '+' keeps international code)
 */
function normalizePhoneToE164(rawInput, defaultCountryCode = DEFAULT_COUNTRY_CODE) {
  if (typeof rawInput !== 'string') return '';

  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Reject letters/other garbage characters; allow digits, spaces, +, -, (, ), .
  if (/[^0-9+\-\s().]/.test(trimmed)) return '';

  // Count '+' signs: only one '+' allowed and only at the very start (or after 00).
  const plusMatches = trimmed.match(/\+/g);
  if (plusMatches && plusMatches.length > 1) return '';
  if (plusMatches && !trimmed.startsWith('+')) return '';

  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  let candidate = '';

  if (trimmed.startsWith('+')) {
    candidate = `+${digits}`;
  } else if (digits.startsWith('00') && digits.length > 10) {
    // International dialing prefix 00 -> +
    candidate = `+${digits.slice(2)}`;
  } else if (defaultCountryCode) {
    const ccDigits = String(defaultCountryCode).replace(/\D/g, '');
    if (!ccDigits) return '';

    // Local trunk prefix '0' (common in India: 09876543210 -> 9876543210).
    if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }

    if (digits.startsWith(ccDigits) && digits.length === ccDigits.length + 10) {
      candidate = `+${digits}`;
    } else {
      candidate = `+${ccDigits}${digits}`;
    }
  } else {
    candidate = `+${digits}`;
  }

  return isValidE164Phone(candidate) ? candidate : '';
}

/**
 * Formats an E.164 phone number for human display.
 * Indian (+91 + 10 digits) -> '+91 98765 43210'.
 * Other numbers -> '+<cc> <rest>' in groups of 5/4.
 */
function formatPhoneForDisplay(e164Phone) {
  if (!isValidE164Phone(e164Phone)) return e164Phone || '';
  const digits = e164Phone.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return e164Phone.replace(/(\+\d{1,3})(\d{4,5})(\d+)/, (_, cc, mid, rest) => {
    return `${cc} ${mid} ${rest}`.trim();
  });
}

/**
 * OTP codes in Firebase Phone Auth are 6 numeric digits.
 */
function isValidOtpCode(value) {
  return (
    typeof value === 'string' &&
    new RegExp(`^\\d{${OTP_CONFIG.LENGTH}}$`).test(value.trim())
  );
}

module.exports = {
  isValidFoodPreference,
  isValidCuisine,
  isValidPersonName,
  isValidEmail,
  isValidPhoneNumber,
  isValidE164Phone,
  normalizePhoneToE164,
  formatPhoneForDisplay,
  isValidOtpCode,
};
