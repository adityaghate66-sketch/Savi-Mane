const { FOOD_PREFERENCES, CUISINES } = require('@savimane/constants');

const tiers = [
  {
    key: 'lite',
    name: 'Essential Monthly',
    tagline: 'Balanced homestyle meals without the fuss',
    priceVeg: 3999,
    priceNonVeg: 4499,
    nutrition: {
      VEG: { calories: 1650, protein: 62, fiber: 32 },
      NON_VEG: { calories: 1750, protein: 88, fiber: 28 },
    },
    highlights: [
      'Standard seasonal thali portions',
      'Low-oil home-style tempering',
      'Digital nutrition label for every meal',
      'Skip a meal up to 10 PM the night before',
    ],
    isPopular: false,
  },
  {
    key: 'classic',
    name: 'Classic Monthly',
    tagline: 'Our most-loved everyday variety & taste',
    priceVeg: 4999,
    priceNonVeg: 5499,
    nutrition: {
      VEG: { calories: 1900, protein: 76, fiber: 36 },
      NON_VEG: { calories: 2050, protein: 108, fiber: 34 },
    },
    highlights: [
      'Curated 4-week rotating menu (minimal repeats)',
      'Millet or brown rice option at lunch',
      'Fresh paneer / curd / seasonal non-veg 3x a week',
      'Free meal skip & flexible delivery address',
      'Priority customer support',
    ],
    isPopular: true,
  },
  {
    key: 'protein',
    name: 'Protein Plus Monthly',
    tagline: 'Higher protein for active lifestyles',
    priceVeg: 5999,
    priceNonVeg: 6499,
    nutrition: {
      VEG: { calories: 2150, protein: 98, fiber: 40 },
      NON_VEG: { calories: 2300, protein: 132, fiber: 38 },
    },
    highlights: [
      'Extra protein serving at lunch & dinner',
      'High-protein breakfasts (moong/paneer/egg/chicken)',
      'Sprouts, legumes & lean cuts prioritised',
      'Weekly nutrition report & dietitian chat',
      'Free insulated weekend box upgrade',
    ],
    isPopular: false,
  },
];

const combinations = [
  { diet: FOOD_PREFERENCES.VEG, cuisine: CUISINES.NORTH_INDIAN, code: 'ni-veg' },
  { diet: FOOD_PREFERENCES.NON_VEG, cuisine: CUISINES.NORTH_INDIAN, code: 'ni-nv' },
  { diet: FOOD_PREFERENCES.VEG, cuisine: CUISINES.SOUTH_INDIAN, code: 'si-veg' },
  { diet: FOOD_PREFERENCES.NON_VEG, cuisine: CUISINES.SOUTH_INDIAN, code: 'si-nv' },
];

const DELIVERY_SLOTS = [
  'Breakfast: 7:30 AM – 9:30 AM',
  'Lunch: 12:30 PM – 2:30 PM',
  'Dinner: 7:30 PM – 9:30 PM',
];

const plans = combinations.flatMap((combo) =>
  tiers.map((tier) => {
    const isVeg = combo.diet === FOOD_PREFERENCES.VEG;
    const monthlyPrice = isVeg ? tier.priceVeg : tier.priceNonVeg;
    const durationDays = 30;
    const totalMeals = durationDays * 3;

    return {
      id: `${combo.code}-${tier.key}`,
      name: tier.name,
      tagline: tier.tagline,
      diet: combo.diet,
      cuisine: combo.cuisine,
      monthlyPrice,
      currency: 'INR',
      durationDays,
      mealsPerDay: 3,
      totalMeals,
      perMealPrice: Math.round((monthlyPrice / totalMeals) * 10) / 10,
      nutritionPerDay: tier.nutrition[combo.diet],
      mealDetails: [
        'Breakfast, Lunch & Dinner every day (90 meals total)',
        combo.diet === FOOD_PREFERENCES.VEG
          ? '100% vegetarian kitchen preparation'
          : 'Non-veg preference menu (egg, chicken & seafood specials)',
        combo.cuisine === CUISINES.NORTH_INDIAN
          ? 'North Indian regional recipes and breads/rice'
          : 'South Indian regional recipes (Tamil, Karnataka, Kerala, Andhra)',
        ...tier.highlights,
      ],
      deliveryDetails: {
        isFreeDelivery: true,
        slots: DELIVERY_SLOTS,
        radiusKm: 12,
        packaging: 'Tamper-proof, food-grade eco-friendly insulated packaging',
      },
      isPopular: tier.isPopular,
      isActive: true,
    };
  })
);

module.exports = {
  plans,
};
