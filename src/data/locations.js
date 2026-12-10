/**
 * locations.js
 *
 * Master list of locations available in the dropdown on app open.
 * Each entry has:
 *   id          — unique key
 *   name        — displayed in dropdown and on map
 *   category    — badge label (Hospital / Clinic / Lab / etc.)
 *   address     — full street address shown in UI
 *   latitude    — GPS latitude  (real India coordinates)
 *   longitude   — GPS longitude
 *   allowedRadius — metres; QR scan allowed within this radius of the location
 *   icon        — emoji used in dropdown list
 *   color       — accent color for this location's markers
 *
 * To add more locations: copy any entry, change the id, name, lat/lon, etc.
 */

export const LOCATIONS = [
  {
    id: 'hosp_a',
    name: 'Hospital A',
    category: 'Hospital',
    address: 'All India Institute of Medical Sciences, Ansari Nagar, New Delhi – 110029',
    latitude: 28.5672,
    longitude: 77.2100,
    allowedRadius: 200,
    icon: '🏥',
    color: '#FF3B30',
  },
  {
    id: 'hosp_b',
    name: 'Hospital B',
    category: 'Hospital',
    address: 'Safdarjung Hospital, Sri Aurobindo Marg, New Delhi – 110029',
    latitude: 28.5705,
    longitude: 77.2040,
    allowedRadius: 200,
    icon: '🏥',
    color: '#FF9500',
  },
  {
    id: 'hosp_c',
    name: 'Hospital C',
    category: 'Hospital',
    address: 'RML Hospital, Baba Kharak Singh Marg, Connaught Place, New Delhi – 110001',
    latitude: 28.6353,
    longitude: 77.2089,
    allowedRadius: 200,
    icon: '🏥',
    color: '#34C759',
  },
  {
    id: 'clinic_a',
    name: 'Clinic A',
    category: 'Clinic',
    address: 'Lajpat Nagar, South Delhi, New Delhi – 110024',
    latitude: 28.5700,
    longitude: 77.2400,
    allowedRadius: 150,
    icon: '🏨',
    color: '#007AFF',
  },
  {
    id: 'clinic_b',
    name: 'Clinic B',
    category: 'Clinic',
    address: 'Karol Bagh, Central Delhi, New Delhi – 110005',
    latitude: 28.6514,
    longitude: 77.1907,
    allowedRadius: 150,
    icon: '🏨',
    color: '#5856D6',
  },
  {
    id: 'lab_a',
    name: 'Diagnostic Lab A',
    category: 'Lab',
    address: 'Nehru Place, South Delhi, New Delhi – 110019',
    latitude: 28.5491,
    longitude: 77.2528,
    allowedRadius: 100,
    icon: '🔬',
    color: '#FF2D55',
  },
  {
    id: 'lab_b',
    name: 'Diagnostic Lab B',
    category: 'Lab',
    address: 'Rohini Sector 10, North West Delhi – 110085',
    latitude: 28.7148,
    longitude: 77.1134,
    allowedRadius: 100,
    icon: '🔬',
    color: '#AF52DE',
  },
  {
    id: 'pharmacy_a',
    name: 'Pharmacy A',
    category: 'Pharmacy',
    address: 'Chandni Chowk, Old Delhi, New Delhi – 110006',
    latitude: 28.6505,
    longitude: 77.2303,
    allowedRadius: 80,
    icon: '💊',
    color: '#00C7BE',
  },
  {
    id: 'pharmacy_b',
    name: 'Pharmacy B',
    category: 'Pharmacy',
    address: 'Saket, South Delhi, New Delhi – 110017',
    latitude: 28.5248,
    longitude: 77.2167,
    allowedRadius: 80,
    icon: '💊',
    color: '#30B0C7',
  },
  {
    id: 'health_center',
    name: 'Community Health Centre',
    category: 'Health Centre',
    address: 'Dwarka Sector 6, South West Delhi – 110075',
    latitude: 28.5921,
    longitude: 77.0460,
    allowedRadius: 300,
    icon: '🏪',
    color: '#00C853',
  },
];

/** Look up a location by its id. Returns undefined if not found. */
export function findLocationById(id) {
  return LOCATIONS.find(l => l.id === id);
}

/** Group locations by category for sectioned display. */
export function getLocationsByCategory() {
  const map = {};
  LOCATIONS.forEach(loc => {
    if (!map[loc.category]) { map[loc.category] = []; }
    map[loc.category].push(loc);
  });
  return Object.entries(map).map(([category, items]) => ({
    category,
    items,
  }));
}
