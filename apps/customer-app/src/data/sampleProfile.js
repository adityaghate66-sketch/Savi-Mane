const { FOOD_PREFERENCES, MEAL_TYPES, SUPPORT_TICKET_CATEGORIES } = require('@savimane/constants');

const sampleCustomer = {
  name: 'Aarav Sharma',
  email: 'aarav.sharma@example.com',
  phone: '+91 98765 43210',
  memberSince: 'November 2026',
};

const sampleAddresses = [
  {
    id: 'addr-home',
    label: 'Home',
    line1: 'Flat 402, Green Meadows Apartment',
    line2: '100 Feet Road, Indiranagar',
    city: 'Bengaluru',
    pincode: '560038',
    landmark: 'Near CMH Road junction',
    isDefault: true,
  },
  {
    id: 'addr-work',
    label: 'Work',
    line1: 'Tower B, 5th Floor, Tech Park One',
    line2: 'HSR Layout Sector 2',
    city: 'Bengaluru',
    pincode: '560102',
    landmark: 'Opposite Agara Lake Gate 2',
    isDefault: false,
  },
];

// Clearly labelled sample subscription used ONLY for Stage 1 UI preview.
const sampleSubscription = {
  isSample: true,
  planName: 'Classic Monthly',
  status: 'ACTIVE',
  daysRemaining: 18,
  totalDays: 30,
  renewsOn: '15 Jan 2027',
  mealsDelivered: 36,
  totalMeals: 90,
};

// Sample delivery statuses so the Home delivery tracker can be tested end-to-end.
const sampleDeliveriesByMeal = {
  [MEAL_TYPES.BREAKFAST]: {
    mealType: MEAL_TYPES.BREAKFAST,
    currentStepIndex: 4,
    partnerName: 'Ravi Kumar',
    partnerRating: 4.9,
    eta: 'Delivered at 8:12 AM',
  },
  [MEAL_TYPES.LUNCH]: {
    mealType: MEAL_TYPES.LUNCH,
    currentStepIndex: 3,
    partnerName: 'Vikram Singh',
    partnerRating: 4.8,
    eta: 'Arriving in 12 mins',
  },
  [MEAL_TYPES.DINNER]: {
    mealType: MEAL_TYPES.DINNER,
    currentStepIndex: 0,
    partnerName: 'Assigned after 5:30 PM',
    partnerRating: null,
    eta: 'Preparing in kitchen',
  },
};

const DELIVERY_STEPS = [
  'Order prepared',
  'Accepted by staff',
  'Picked up',
  'Out for delivery',
  'Delivered',
];

const supportCategories = ['All', ...SUPPORT_TICKET_CATEGORIES];

const sampleFaqs = [
  {
    id: 'faq-1',
    category: 'Preferences',
    question: 'How do I switch between Veg and Non-Veg?',
    answer:
      'Tap VEG or NON-VEG at the very top of the Home screen. Menus, plans and food details update immediately and incompatible dishes are hidden.',
  },
  {
    id: 'faq-2',
    category: 'Preferences',
    question: 'Can I get North Indian food with Non-Veg preference?',
    answer:
      'Yes! You can choose any of the four combinations: North Indian Veg, North Indian Non-Veg, South Indian Veg, or South Indian Non-Veg.',
  },
  {
    id: 'faq-3',
    category: 'Plans',
    question: 'What is included in a monthly subscription?',
    answer:
      'Every monthly plan includes 3 meals a day (Breakfast, Lunch and Dinner) for 30 days — 90 meals in total — matched to your cuisine and Veg/Non-Veg preference.',
  },
  {
    id: 'faq-4',
    category: 'Plans',
    question: 'When do I see my real active subscription?',
    answer:
      'Your profile, preferences, addresses, favorites and support tickets sync to our PostgreSQL backend in Stage 3. Real subscriptions activate in Stage 4 after verified Razorpay payment.',
  },
  {
    id: 'faq-5',
    category: 'Delivery',
    question: 'What are the daily delivery windows?',
    answer:
      'Breakfast is delivered between 7:30 AM and 9:30 AM, Lunch between 12:30 PM and 2:30 PM, and Dinner between 7:30 PM and 9:30 PM.',
  },
  {
    id: 'faq-6',
    category: 'Delivery',
    question: 'How does live delivery tracking work?',
    answer:
      'Orders move through five stages: Order prepared, Accepted by delivery staff, Picked up, Out for delivery and Delivered. Live Socket.IO tracking goes live in Stage 7.',
  },
  {
    id: 'faq-7',
    category: 'Payment',
    question: 'Which payment methods will be supported?',
    answer:
      'Razorpay Checkout will support UPI, credit/debit cards and netbanking. Subscriptions are only activated after secure server-side verification (Stage 4).',
  },
  {
    id: 'faq-8',
    category: 'Payment',
    question: 'What happens if a payment fails?',
    answer:
      'A failed payment will never activate a subscription. You can safely retry from your payment history, and verified webhook events keep your plan status accurate.',
  },
];

module.exports = {
  sampleCustomer,
  sampleAddresses,
  sampleSubscription,
  sampleDeliveriesByMeal,
  DELIVERY_STEPS,
  supportCategories,
  sampleFaqs,
};
