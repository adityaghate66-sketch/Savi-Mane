const {
  FOOD_PREFERENCES,
  CUISINES,
  MEAL_TYPES,
} = require('@savimane/constants');
const { getDayOffset, getISODateKey, getMealWindowLabel } = require('./dateCore');

const MEAL_ORDER = [MEAL_TYPES.BREAKFAST, MEAL_TYPES.LUNCH, MEAL_TYPES.DINNER];

const MEAL_TITLES = {
  [MEAL_TYPES.BREAKFAST]: 'Breakfast',
  [MEAL_TYPES.LUNCH]: 'Lunch',
  [MEAL_TYPES.DINNER]: 'Dinner',
};

const MEAL_ICONS = {
  [MEAL_TYPES.BREAKFAST]: 'sunny-outline',
  [MEAL_TYPES.LUNCH]: 'partly-sunny-outline',
  [MEAL_TYPES.DINNER]: 'moon-outline',
};

function getBadgeLabel(offset) {
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  return 'Upcoming';
}

function formatTabDate(date) {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatWeekdayShort(date) {
  return date.toLocaleDateString('en-IN', { weekday: 'short' });
}

function formatFullDate(date) {
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

/**
 * Pure menu builder shared by the Express API (fed from PostgreSQL rows) and the
 * customer app's local sample mode (fed from @savimane/catalog-data).
 *
 * For each meal type it picks 2 dishes from the active pool using a sliding
 * window ((offset * 2) % pool.length), so Today, Tomorrow and Upcoming days vary
 * while NEVER mixing incompatible diet or cuisine dishes.
 */
function buildDailyMenuFromItems({
  allItems,
  offset = 0,
  foodPreference,
  cuisine,
  // Optional admin-curated override for the exact date, keyed by meal type.
  // Any meal without a curated selection falls back to the rotating pool.
  curatedByMeal = null,
}) {
  const safeOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  const date = getDayOffset(safeOffset);
  const badge = getBadgeLabel(safeOffset);
  const catalog = Array.isArray(allItems) ? allItems : [];

  const sections = MEAL_ORDER.map((mealType) => {
    const pool = catalog.filter(
      (item) =>
        item &&
        item.isActive &&
        item.diet === foodPreference &&
        item.cuisine === cuisine &&
        item.mealType === mealType
    );

    const curated = Array.isArray(curatedByMeal?.[mealType])
      ? curatedByMeal[mealType]
          .filter(
            (item) =>
              item &&
              item.isActive !== false &&
              item.diet === foodPreference &&
              item.cuisine === cuisine &&
              item.mealType === mealType
          )
          .slice(0, 2)
      : [];

    const startIndex =
      pool.length > 0 ? (safeOffset * 2) % pool.length : 0;
    const selectedItems =
      curated.length > 0
        ? curated
        : pool.length
          ? [pool[startIndex], pool[(startIndex + 1) % pool.length]]
          : [];

    return {
      mealType,
      title: MEAL_TITLES[mealType],
      icon: MEAL_ICONS[mealType],
      window: getMealWindowLabel(mealType),
      items: selectedItems,
    };
  });

  return {
    id: `menu-${getISODateKey(date)}-${cuisine}-${foodPreference}`,
    offset: safeOffset,
    badge,
    dateISO: getISODateKey(date),
    tabTitle: safeOffset <= 1 ? badge : formatWeekdayShort(date),
    tabSubtitle: formatTabDate(date),
    fullDateLabel: formatFullDate(date),
    foodPreference,
    cuisine,
    sections,
  };
}

function buildDateTabs(daysCount = 5) {
  const tabs = [];
  for (let offset = 0; offset < daysCount; offset += 1) {
    const date = getDayOffset(offset);
    tabs.push({
      offset,
      badge: getBadgeLabel(offset),
      title: offset <= 1 ? getBadgeLabel(offset) : formatWeekdayShort(date),
      subtitle: formatTabDate(date),
    });
  }
  return tabs;
}

const dietLabels = {
  [FOOD_PREFERENCES.VEG]: 'Veg',
  [FOOD_PREFERENCES.NON_VEG]: 'Non-Veg',
};

const cuisineLabels = {
  [CUISINES.NORTH_INDIAN]: 'North Indian',
  [CUISINES.SOUTH_INDIAN]: 'South Indian',
};

module.exports = {
  MEAL_ORDER,
  MEAL_TITLES,
  MEAL_ICONS,
  buildDailyMenuFromItems,
  buildDateTabs,
  dietLabels,
  cuisineLabels,
};
