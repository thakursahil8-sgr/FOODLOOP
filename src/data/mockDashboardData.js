export const IMPACT_METRICS = [
  {
    id: 'meals',
    value: '14,820',
    label: 'Total Meals Donated',
    trend: '+18% this week',
  },
  {
    id: 'ngos',
    value: '42',
    label: 'NGOs Helped',
    trend: '6 new partners',
  },
  {
    id: 'volunteers',
    value: '128',
    label: 'Active Volunteers',
    trend: '19 on active routes',
  },
];

export const RECENT_DONATIONS = [
  {
    id: 'don-1',
    foodItem: 'Herb Roasted Chicken & Rice',
    loggedAt: 'Today, 2:15 PM',
    ngo: 'Hope Kitchen NGO',
    category: 'Hot Meals',
    quantity: '45 meals',
    volunteer: 'Aarav S.',
    status: 'Delivered',
  },
  {
    id: 'don-2',
    foodItem: 'Fresh Vegetable Medley Trays',
    loggedAt: 'Today, 1:40 PM',
    ngo: 'City Harvest Pantry',
    category: 'Produce',
    quantity: '32 meals',
    volunteer: 'Maya K.',
    status: 'In Transit',
  },
  {
    id: 'don-3',
    foodItem: 'Artisan Sourdough & Pastries',
    loggedAt: 'Today, 11:20 AM',
    ngo: 'GreenBridge Community',
    category: 'Bakery',
    quantity: '60 meals',
    volunteer: 'Liam R.',
    status: 'Picked Up',
  },
  {
    id: 'don-4',
    foodItem: 'Spiced Lentil Soup & Bowls',
    loggedAt: 'Yesterday, 7:50 PM',
    ngo: 'Sunrise Youth Center',
    category: 'Prepared',
    quantity: '28 meals',
    volunteer: 'Priya N.',
    status: 'Delivered',
  },
  {
    id: 'don-5',
    foodItem: 'Seasonal Fruit & Salad Boxes',
    loggedAt: 'Yesterday, 4:10 PM',
    ngo: 'Mercy Table Collective',
    category: 'Produce',
    quantity: '38 meals',
    volunteer: 'Elena M.',
    status: 'Matched',
  },
];

export const AI_NGO_MATCHES = [
  {
    id: 'match-1',
    name: 'Hope Kitchen NGO',
    distance: '0.8 km away',
    eta: '12 min pickup',
    score: '98% AI Match',
    priority: 'High Need',
    needSummary: 'Needs 40+ warm evening meals',
  },
  {
    id: 'match-2',
    name: 'City Harvest Pantry',
    distance: '1.9 km away',
    eta: '18 min pickup',
    score: '94% AI Match',
    priority: 'Verified',
    needSummary: 'Cold storage ready for fresh produce',
  },
];

export const VOLUNTEER_ROUTES = [
  {
    id: 'route-1',
    volunteer: 'Maya K.',
    route: 'Olive & Vine → City Harvest',
    eta: 'Arriving in 6 min',
    status: 'In Transit',
  },
  {
    id: 'route-2',
    volunteer: 'Liam R.',
    route: 'Bistro Verde → GreenBridge',
    eta: 'Pickup confirmed',
    status: 'Picked Up',
  },
];
