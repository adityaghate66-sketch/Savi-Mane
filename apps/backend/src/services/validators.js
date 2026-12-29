const {
  FOOD_PREFERENCES,
  CUISINES,
  SUPPORT_TICKET_CATEGORIES,
} = require('@savimane/constants');
const {
  isValidFoodPreference,
  isValidCuisine,
  isValidPersonName,
  isValidEmail,
} = require('@savimane/validation');
const { HttpError } = require('../utils/httpError');

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

function isValidFoodId(value) {
  return typeof value === 'string' && /^[a-z0-9-]{1,80}$/i.test(value);
}

function assertDietAndCuisine(diet, cuisine) {
  if (!isValidFoodPreference(diet) || !isValidCuisine(cuisine)) {
    throw new HttpError(
      400,
      'INVALID_PREFERENCE',
      `diet must be one of ${Object.values(FOOD_PREFERENCES).join(', ')} and cuisine must be one of ${Object.values(CUISINES).join(', ')}.`
    );
  }
}

function parseMenuOffset(rawOffset) {
  if (rawOffset === undefined || rawOffset === null || rawOffset === '') {
    return 0;
  }
  if (!/^\d+$/.test(String(rawOffset))) {
    throw new HttpError(400, 'INVALID_OFFSET', 'offset must be a whole number between 0 and 30.');
  }
  const value = Number(rawOffset);
  if (!Number.isInteger(value) || value < 0 || value > 30) {
    throw new HttpError(400, 'INVALID_OFFSET', 'offset must be between 0 and 30.');
  }
  return value;
}

/**
 * Validates PATCH /api/me fields using a strict whitelist.
 * Never trusts a user-supplied UID — ownership always comes from req.auth.uid.
 */
function validateProfilePatch(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const patch = {};
  const errors = {};

  if ('displayName' in input) {
    if (typeof input.displayName !== 'string' || input.displayName.length > 80 || !isValidPersonName(input.displayName)) {
      errors.displayName = 'displayName must be 2 to 80 characters.';
    } else {
      patch.display_name = input.displayName.trim();
    }
  }

  if ('email' in input) {
    const email = typeof input.email === 'string' ? input.email.trim() : '';
    if (email !== '' && (!isValidEmail(email) || email.length > 160)) {
      errors.email = 'Please provide a valid email address (or empty string).';
    } else {
      patch.email = email || null;
    }
  }

  if ('foodPreference' in input) {
    if (!isValidFoodPreference(input.foodPreference)) {
      errors.foodPreference = 'foodPreference must be VEG or NON_VEG.';
    } else {
      patch.food_preference = input.foodPreference;
    }
  }

  if ('cuisine' in input) {
    if (!isValidCuisine(input.cuisine)) {
      errors.cuisine = 'cuisine must be NORTH_INDIAN or SOUTH_INDIAN.';
    } else {
      patch.cuisine = input.cuisine;
    }
  }

  if ('notificationsEnabled' in input) {
    if (typeof input.notificationsEnabled !== 'boolean') {
      errors.notificationsEnabled = 'notificationsEnabled must be true or false.';
    } else {
      patch.notifications_enabled = input.notificationsEnabled;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please fix the highlighted profile fields.', errors);
  }
  return patch;
}

const ADDRESS_FIELDS = ['label', 'line1', 'line2', 'city', 'pincode', 'landmark'];

function validateAddressInput(body, { partial = false } = {}) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const patch = {};
  const errors = {};

  for (const field of ADDRESS_FIELDS) {
    if (partial && !(field in input)) continue;
    const raw = input[field];
    if (field === 'line2' || field === 'landmark') {
      if (raw === undefined || raw === null) {
        patch[field] = '';
      } else if (typeof raw !== 'string' || raw.length > (field === 'line2' ? 160 : 120)) {
        errors[field] = `${field} is too long or invalid.`;
      } else {
        patch[field] = raw.trim();
      }
      continue;
    }

    const value = typeof raw === 'string' ? raw.trim() : '';
    if (field === 'label' && (value.length < 1 || value.length > 40)) {
      errors.label = 'Label is required (1–40 characters, e.g. Home or Work).';
    } else if (field === 'line1' && (value.length < 3 || value.length > 160)) {
      errors.line1 = 'Address line 1 must be 3–160 characters.';
    } else if (field === 'city' && (value.length < 2 || value.length > 80)) {
      errors.city = 'City must be 2–80 characters.';
    } else if (field === 'pincode' && !/^[0-9]{6}$/.test(value)) {
      errors.pincode = 'Pincode must be exactly 6 digits.';
    } else {
      patch[field] = value;
    }
  }

  if ('isDefault' in input && typeof input.isDefault !== 'boolean') {
    errors.isDefault = 'isDefault must be true or false.';
  } else if (input.isDefault === true) {
    patch.is_default = true;
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please fix the address fields.', errors);
  }
  return patch;
}

function validateSupportTicketInput(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const category = typeof input.category === 'string' ? input.category.trim() : '';
  const message = typeof input.message === 'string' ? input.message.trim() : '';

  if (!SUPPORT_TICKET_CATEGORIES.includes(category)) {
    throw new HttpError(400, 'VALIDATION_ERROR', `Category must be one of: ${SUPPORT_TICKET_CATEGORIES.join(', ')}.`);
  }
  if (message.length < 10 || message.length > 2000) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Message must be between 10 and 2000 characters.');
  }
  return { category, message };
}

function validateBootstrapInput(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const result = { favorites: [], foodPreference: null, cuisine: null, displayName: null };

  if (Array.isArray(input.localFavorites)) {
    const unique = [...new Set(input.localFavorites.filter(isValidFoodId))];
    result.favorites = unique.slice(0, 300);
  }
  if (isValidFoodPreference(input.localFoodPreference)) {
    result.foodPreference = input.localFoodPreference;
  }
  if (isValidCuisine(input.localCuisine)) {
    result.cuisine = input.localCuisine;
  }
  if (typeof input.displayName === 'string' && isValidPersonName(input.displayName) && input.displayName.length <= 80) {
    result.displayName = input.displayName.trim();
  }
  return result;
}

module.exports = {
  isValidUuid,
  isValidFoodId,
  assertDietAndCuisine,
  parseMenuOffset,
  validateProfilePatch,
  validateAddressInput,
  validateSupportTicketInput,
  validateBootstrapInput,
};
