function toIso(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

/**
 * `pg` returns NUMERIC columns as strings (e.g. "44.40"). Always Number() them
 * so the JSON response has real JS numbers, identical to client shapes.
 */
function mapFoodRow(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    diet: row.diet,
    cuisine: row.cuisine,
    mealType: row.meal_type,
    ingredients: row.ingredients || [],
    nutrition: row.nutrition || {},
    imageKey: row.image_key,
    imageUrl: row.image_url || null,
    allergens: row.allergens || [],
    spiceLevel: row.spice_level,
    portion: row.portion,
    rating: Number(row.rating),
    ratingCount: Number(row.rating_count),
    isActive: Boolean(row.is_active),
    isChefSpecial: Boolean(row.is_chef_special),
  };
}

function mapPlanRow(row) {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    diet: row.diet,
    cuisine: row.cuisine,
    monthlyPrice: Number(row.monthly_price),
    currency: row.currency,
    durationDays: Number(row.duration_days),
    mealsPerDay: Number(row.meals_per_day),
    totalMeals: Number(row.total_meals),
    perMealPrice: Number(row.per_meal_price),
    nutritionPerDay: row.nutrition_per_day || {},
    mealDetails: row.meal_details || [],
    deliveryDetails: row.delivery_details || {},
    isPopular: Boolean(row.is_popular),
    isActive: Boolean(row.is_active),
  };
}

function mapUserRow(row) {
  const createdAt = toIso(row.created_at);
  const memberSince = createdAt
    ? new Date(createdAt).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      })
    : '';
  return {
    uid: row.firebase_uid,
    displayName: row.display_name || '',
    name: row.display_name || '',
    email: row.email || '',
    phone: row.phone_e164 || '',
    foodPreference: row.food_preference,
    cuisine: row.cuisine,
    notificationsEnabled: Boolean(row.notifications_enabled),
    selectedAddressId: row.selected_address_id || null,
    memberSince,
  };
}

function mapAddressRow(row) {
  return {
    id: row.id,
    label: row.label,
    line1: row.line1,
    line2: row.line2 || '',
    city: row.city,
    pincode: row.pincode,
    landmark: row.landmark || '',
    isDefault: Boolean(row.is_default),
  };
}

function mapTicketRow(row) {
  return {
    id: row.ticket_code,
    category: row.category,
    message: row.message,
    createdAt: toIso(row.created_at),
    // Frontend distinguishes server-persisted tickets from guest device tickets.
    status: 'SAVED_ON_SERVER',
    supportStatus: row.status,
    adminResponse: row.admin_response || '',
    respondedAt: toIso(row.responded_at) || null,
  };
}

module.exports = {
  mapFoodRow,
  mapPlanRow,
  mapUserRow,
  mapAddressRow,
  mapTicketRow,
};
