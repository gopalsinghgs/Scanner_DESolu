/**
 * authConfig.js
 *
 * Central branding + authentication configuration for the Login screen.
 * Mirrors what the web build injects from src/configs/global/CustomIcon.tsx
 * (CLIENT_NAME / logoPath) so the mobile login looks like the web login.
 *
 * HOW TO USE REAL LOGOS
 * ─────────────────────
 * 1. Copy the two images from the web project into this folder structure:
 *      src/assets/logos/max_logo.png            (full "MAX" wordmark, ~180x55)
 *      src/assets/logos/max-browser-icon.png    (square browser/app icon, 40x40)
 * 2. Uncomment the two require() lines below.
 * The LoginScreen automatically switches from the drawn fallback logo to the
 * real image as soon as LOGO / APP_ICON are not null.
 */

// import LOGO_SRC     from '../assets/logos/max_logo.png';
// import APP_ICON_SRC  from '../assets/logos/max-browser-icon.png';

export const AUTH_CONFIG = {
  // ── Branding (from the web app's global config) ──────────────────────────
  CLIENT_NAME: 'MAX Hospital',
  TAGLINE: 'Patient Delight & Helpdesk Management',
  SUBTITLE:
    'A Unified Tool to Transform Patient Experience and Drive Service Excellence',

  // Set these to bundled image sources once the PNGs exist (see header comment).
  LOGO: null,      // e.g. LOGO_SRC
  APP_ICON: null,  // e.g. APP_ICON_SRC

  // ── Look & feel (dark theme, same as the web login) ──────────────────────
  COLORS: {
    bg:        '#0D1B2A',   // deep navy backdrop
    bgAccent1: '#1B4965',   // decorative blob 1
    bgAccent2: '#2C7DA0',   // decorative blob 2
    bgAccent3: '#145374',   // decorative blob 3
    fieldBorder: '#3A5068',
    fieldBorderFocus: '#4FA3E3',
    fieldBg: '#10263A',
    inputText: '#F1F1F1',   // same as the web password input colour
    label: '#9FB3C8',
    title: '#FFFFFF',
    subtitle: '#B0BEC5',
    primary: '#1F7ACD',     // MUI outlinedPrimary blue
    primaryText: '#4FA3E3',
    link: '#4FA3E3',
    footer: '#8FA3B5',
    error: '#F27474',
  },

  // ── Real backend (fill in when the API is ready) ─────────────────────────
  // POST { username, password } → expects { token, user? } (or { access_token })
  LOGIN_API_URL: null,     // e.g. 'https://your-api.example.com/api/auth/login'

  // Demo mode: used only while LOGIN_API_URL is null. Any non-empty user with
  // a password of >= 4 characters is accepted, so the flow is fully testable.
  DEMO_MIN_PASSWORD: 4,

  POWERED_BY_URL: 'https://dreamsol.biz/',
};

// AsyncStorage keys
export const KEYS = {
  SESSION: '@auth_session_v1',
  REMEMBER: '@auth_remember_username_v1',
};
