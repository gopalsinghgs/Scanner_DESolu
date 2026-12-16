/**
 * ScanLogService.js
 *
 * Saves every QR scan result to a persistent JSON log in AsyncStorage.
 *
 * LOG ENTRY STRUCTURE
 * ───────────────────
 * {
 *   id:             string    unique log entry id
 *   timestamp:      string    ISO datetime of the scan
 *   qrValue:        string    raw QR code value
 *   qrUrl:          string|null
 *   userLocation: {
 *     latitude:     number
 *     longitude:    number
 *     accuracy:     number    metres
 *     address:      string    reverse-geocoded address
 *   } | null
 *   matchedZone: {
 *     id:           string
 *     name:         string
 *     latitude:     number
 *     longitude:    number
 *     radius:       number
 *   } | null
 *   distanceToZone: number    metres (Haversine)
 *   isInsideZone:   boolean
 *   result:         'OPENED' | 'OUTSIDE' | 'NO_ZONE' | 'PLAIN_TEXT'
 * }
 *
 * This JSON can be exported to a backend later.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@scan_log_v1';
const MAX_ENTRIES = 500;    // keep last 500 entries, drop older ones

// ── Save a new log entry ──────────────────────────────────────────────────────
export async function logScan(entry) {
  try {
    const raw  = await AsyncStorage.getItem(STORAGE_KEY);
    const log  = raw ? JSON.parse(raw) : [];

    const newEntry = {
      id:        `scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };

    log.unshift(newEntry);                      // newest first
    if (log.length > MAX_ENTRIES) { log.length = MAX_ENTRIES; }

    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(log));
    return newEntry;
  } catch {
    return null;
  }
}

// ── Load all log entries ──────────────────────────────────────────────────────
export async function loadScanLog() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// ── Clear the entire log ──────────────────────────────────────────────────────
export async function clearScanLog() {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {}
}

// ── Export log as a pretty-printed JSON string ────────────────────────────────
export async function exportScanLogJSON() {
  const log = await loadScanLog();
  return JSON.stringify({ exportedAt: new Date().toISOString(), entries: log }, null, 2);
}
