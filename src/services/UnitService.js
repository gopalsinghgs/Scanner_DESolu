/**
 * UnitService.js
 *
 * Master list of hospital UNITS (branches) + the per-user unit-access
 * selection made right after login.
 *
 * FLOW
 * ────
 *  LoginScreen (Login button)
 *    └─► UnitSelectScreen
 *          • user picks a ROLE:
 *              – CXO        → MULTIPLE unit access, location based,
 *                             8 to 9 units (Delhi NCR) selected on the map
 *              – MANAGEMENT → SINGLE unit access (exactly 1 unit)
 *          • branch names come from a STATIC MASTER DROPDOWN (below), which
 *            is replaced by the real backend when UNITS_API_URL is set
 *          • selected units are mapped on a live Leaflet preview map with
 *            numbered pins + connecting lines (coordinates mapped properly)
 *    └─► saveAccess() → AsyncStorage → App.js → MapScreen (geo-fence now
 *        honours ONLY the selected units for the QR scan verdict)
 *
 * BACKEND CONTRACT (when UNITS_API_URL is set)
 * ───────────────────────────────────────────
 *  GET UNITS_API_URL → JSON array of:
 *    [{ id, name, category?, address?, latitude, longitude, allowedRadius? }]
 *  Any missing radius falls back to DEFAULT_UNIT_RADIUS metres.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

// ── Access roles ────────────────────────────────────────────────────────────
export const ROLES = {
  CXO:        'CXO',         // multiple unit access (location based, 8–9 units)
  MANAGEMENT: 'MANAGEMENT',  // single unit access (exactly 1 unit)
};

// ── Selection rules ─────────────────────────────────────────────────────────
export const ACCESS_RULES = {
  [ROLES.CXO]:        { min: 8, max: 9,  label: 'Multiple unit access · select 8–9 units (Delhi NCR)' },
  [ROLES.MANAGEMENT]: { min: 1, max: 1,  label: 'Single unit access · select exactly 1 unit' },
};

// ── Backend endpoint (null = use the static master list below) ──────────────
export const UNITS_API_URL = null;   // e.g. 'https://your-api.example.com/api/units'

const DEFAULT_UNIT_RADIUS = 200;    // metres geo-fence around a unit

const ACCESS_KEY = '@unit_access_v1';
const UNITS_CACHE_KEY = '@unit_master_cache_v1';

// ─────────────────────────────────────────────────────────────────────────────
//  STATIC MASTER LIST — Delhi NCR branches (drop-down data)
//  Coordinates are real Delhi NCR locations so the map maps them properly.
// ─────────────────────────────────────────────────────────────────────────────
const MASTER_UNITS = [
  {
    id: 'unit_max_saket',
    name: 'Max Super Speciality Hospital – Saket',
    category: 'Hospital',
    address: '1, 2 Press Enclave Road, Saket, New Delhi – 110017',
    latitude: 28.5248, longitude: 77.2167, allowedRadius: 200,
  },
  {
    id: 'unit_max_patparganj',
    name: 'Max Super Speciality Hospital – Patparganj',
    category: 'Hospital',
    address: '108 A, Indraprastha Extension, Patparganj, Delhi – 110092',
    latitude: 28.6105, longitude: 77.2870, allowedRadius: 200,
  },
  {
    id: 'unit_max_shalimar_bagh',
    name: 'Max Super Speciality Hospital – Shalimar Bagh',
    category: 'Hospital',
    address: 'FC-50, Shalimar Bagh, Delhi – 110052',
    latitude: 28.7148, longitude: 77.1610, allowedRadius: 200,
  },
  {
    id: 'unit_max_vaesali',
    name: 'Max Super Speciality Hospital – Vaishali',
    category: 'Hospital',
    address: 'Shalimar Plaza, Vaishali Sector 1, Ghaziabad, UP – 201010',
    latitude: 28.6420, longitude: 77.3490, allowedRadius: 200,
  },
  {
    id: 'unit_max_noida',
    name: 'Max Multi Speciality Centre – Noida',
    category: 'Hospital',
    address: 'Sector 19, Noida, UP – 201301',
    latitude: 28.5700, longitude: 77.3210, allowedRadius: 150,
  },
  {
    id: 'unit_max_gurgaon',
    name: 'Max Hospital – Gurgaon',
    category: 'Hospital',
    address: 'B Block, Sushant Lok Phase I, Gurugram, HR – 122001',
    latitude: 28.4600, longitude: 77.0720, allowedRadius: 200,
  },
  {
    id: 'unit_max_faridabad',
    name: 'Max Super Speciality Hospital – Faridabad',
    category: 'Hospital',
    address: 'Sector 21C, Faridabad, HR – 121001',
    latitude: 28.3800, longitude: 77.3100, allowedRadius: 150,
  },
  {
    id: 'unit_max_panipat',
    name: 'Max Super Speciality Hospital – Panipat',
    category: 'Hospital',
    address: 'Sector 11, Panipat, HR – 132103',
    latitude: 29.3850, longitude: 76.9650, allowedRadius: 150,
  },
  {
    id: 'unit_lab_saket',
    name: 'Max Diagnostics – Saket',
    category: 'Lab',
    address: 'Press Enclave Road, Saket, New Delhi – 110017',
    latitude: 28.5265, longitude: 77.2200, allowedRadius: 100,
  },
  {
    id: 'unit_lab_rajouri',
    name: 'Max Diagnostics – Rajouri Garden',
    category: 'Lab',
    address: 'Rajouri Garden, New Delhi – 110027',
    latitude: 28.6450, longitude: 77.1200, allowedRadius: 100,
  },
  {
    id: 'unit_clinic_dwarka',
    name: 'Max Smart Clinic – Dwarka',
    category: 'Clinic',
    address: 'Sector 12, Dwarka, New Delhi – 110078',
    latitude: 28.5920, longitude: 77.0480, allowedRadius: 80,
  },
  {
    id: 'unit_pharmacy_cp',
    name: 'Max Pharmacy – Connaught Place',
    category: 'Pharmacy',
    address: 'Connaught Place, New Delhi – 110001',
    latitude: 28.6315, longitude: 77.2160, allowedRadius: 80,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Unit master list (backend first, static fallback)
// ─────────────────────────────────────────────────────────────────────────────
function normalizeUnit(u, i) {
  return {
    id:            u?.id ?? `unit_${i}`,
    name:          u?.name ?? 'Unnamed Unit',
    category:      u?.category ?? 'Unit',
    address:       u?.address ?? '',
    latitude:      Number(u?.latitude),
    longitude:     Number(u?.longitude),
    allowedRadius: Number(u?.allowedRadius ?? u?.radius ?? DEFAULT_UNIT_RADIUS) || DEFAULT_UNIT_RADIUS,
  };
}

export async function loadUnits() {
  // 1. Real backend, when configured
  if (UNITS_API_URL) {
    try {
      const r = await fetch(UNITS_API_URL, { headers: { Accept: 'application/json' } });
      if (r.ok) {
        const data = await r.json();
        const list = Array.isArray(data) ? data : data?.units || [];
        const units = list.map(normalizeUnit).filter(
          u => !isNaN(u.latitude) && !isNaN(u.longitude),
        );
        if (units.length) {
          cacheUnits(units);
          return units;
        }
      }
    } catch {}
  }

  // 2. Cached copy of a previous backend fetch
  try {
    const raw = await AsyncStorage.getItem(UNITS_CACHE_KEY);
    if (raw) {
      const units = JSON.parse(raw);
      if (Array.isArray(units) && units.length) { return units; }
    }
  } catch {}

  // 3. Static master list (offline default)
  return MASTER_UNITS.map(normalizeUnit);
}

async function cacheUnits(units) {
  try { await AsyncStorage.setItem(UNITS_CACHE_KEY, JSON.stringify(units)); } catch {}
}

// ─────────────────────────────────────────────────────────────────────────────
//  Access selection persistence
// ─────────────────────────────────────────────────────────────────────────────
/**
 * Persists the post-login access choice.
 * @param {{role:string}} roleInfo        ROLES.CXO | ROLES.MANAGEMENT
 * @param {object[]} units                full unit objects the user selected
 */
export async function saveAccess(role, units) {
  try {
    await AsyncStorage.setItem(ACCESS_KEY, JSON.stringify({
      role,
      unitIds:   (units || []).map(u => u.id),
      units:     units || [],
      savedAt:   new Date().toISOString(),
    }));
  } catch {}
}

/** Returns the saved access: { role, units:[] } | null */
export async function loadAccess() {
  try {
    const raw = await AsyncStorage.getItem(ACCESS_KEY);
    if (!raw) { return null; }
    const a = JSON.parse(raw);
    return { role: a?.role ?? null, units: Array.isArray(a?.units) ? a.units : [] };
  } catch {
    return null;
  }
}

export async function clearAccess() {
  try { await AsyncStorage.removeItem(ACCESS_KEY); } catch {}
}

/** Validation summary for the current role + selection count. */
export function validateSelection(role, selectedCount) {
  const rule = ACCESS_RULES[role] || ACCESS_RULES[ROLES.MANAGEMENT];
  if (selectedCount < rule.min) {
    return { ok:false, message:`Select ${rule.min - selectedCount} more unit(s) — minimum ${rule.min}.` };
  }
  if (selectedCount > rule.max) {
    return { ok:false, message:`Too many units selected — maximum ${rule.max}. Deselect ${selectedCount - rule.max}.` };
  }
  return { ok:true, message:`Selection valid (${selectedCount} unit${selectedCount === 1 ? '' : 's'}).` };
}
