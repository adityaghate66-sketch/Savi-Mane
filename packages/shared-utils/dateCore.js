function getISODateKey(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDayOffset(offsetDays) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return date;
}

function getMealWindowLabel(mealType) {
  const labels = {
    BREAKFAST: '7:30 AM – 9:30 AM',
    LUNCH: '12:30 PM – 2:30 PM',
    DINNER: '7:30 PM – 9:30 PM',
  };
  return labels[mealType] || '';
}

module.exports = { getISODateKey, getDayOffset, getMealWindowLabel };
