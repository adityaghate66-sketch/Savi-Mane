const FOOD_PREFERENCES = {
  VEG: 'VEG',
  NON_VEG: 'NON_VEG',
};

const CUISINES = {
  NORTH_INDIAN: 'NORTH_INDIAN',
  SOUTH_INDIAN: 'SOUTH_INDIAN',
};

const MEAL_TYPES = {
  BREAKFAST: 'BREAKFAST',
  LUNCH: 'LUNCH',
  DINNER: 'DINNER',
};

const USER_ROLES = {
  CUSTOMER: 'CUSTOMER',
  DELIVERY_STAFF: 'DELIVERY_STAFF',
  ADMIN: 'ADMIN',
};

// Stage 2: Authentication providers (values match Firebase provider IDs).
const AUTH_PROVIDERS = {
  PHONE: 'phone',
  GOOGLE: 'google.com',
};

const DEFAULT_COUNTRY_CODE = '+91';

// Stage 3: Support ticket categories shared by API validation and Support UI.
const SUPPORT_TICKET_CATEGORIES = [
  'Plans',
  'Delivery',
  'Payment',
  'Preferences',
];

const OTP_CONFIG = {
  LENGTH: 6,
  RESEND_COOLDOWN_SECONDS: 30,
};

module.exports = {
  FOOD_PREFERENCES,
  CUISINES,
  MEAL_TYPES,
  USER_ROLES,
  AUTH_PROVIDERS,
  DEFAULT_COUNTRY_CODE,
  OTP_CONFIG,
  SUPPORT_TICKET_CATEGORIES,
};
