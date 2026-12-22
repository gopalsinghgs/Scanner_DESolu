/**
 * QRByLocationScreen.js
 *
 * "QR Code By Location" â€” 4-step staff workflow:
 *
 *  Step 3: Menu â†’ QR Code By Location
 *    â€¢ GPS off  â†’ "Location Access Required" modal â†’ Enable Location / Cancel
 *    â€¢ GPS on   â†’ silent coordinate check in background
 *
 *  Step 4: Coordinate Check (FULLY SILENT â€” no "checking" UI shown)
 *
 *  Geofence priority (uses coordinates from DrawPolygonScreen / ReviewPolygonScreen):
 *    1. Polygon from PolygonService (@hospital_polygons_v1) â€” drawn via DrawPolygonScreen
 *       â†’ Uses real hospital boundary coordinates  (most accurate)
 *    2. Hospital radius config from HospitalConfigService â€” if polygon not available
 *    3. Any polygon saved â€” if no hospital assigned to user, use first available polygon
 *    4. Allow through â€” if no polygon configured at all
 *
 *  SUCCESS: Phone IS inside the polygon boundary
 *    â†’ Live QR camera opens
 *    â†’ Scan QR â†’ if URL â†’ open the link in WebView
 *    â†’ If not URL â†’ show scanned text
 *
 *  FAILURE: Phone is OUTSIDE the polygon boundary
 *    â†’ Orange "Error: Outside Unit Perimeter" banner
 *    â†’ "Location Verification Failed" modal
 *    â†’ "Action halted: Location mismatch" footer
 *
 * Props
 *   session        â€” { username, displayName, assignedUnit? }
 *   assignedUnit   â€” { hospitalName, latitude, longitude, radius } (optional override)
 *   onScanned(raw) â€” QR value returned after successful scan (URL â†’ open, text â†’ show)
 *   onBack()       â€” return to menu
 *   onOpenURL(url) â€” navigate to WebViewScreen with the scanned URL
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';

import {
  getCurrentPosition,
  haversineMetres,
  formatDistance,
  requestLocationPermission,
  isPointInPolygon,
} from '../services/GeoVerificationService';
import { getHospitalForUser }   from '../services/HospitalConfigService';
import { loadPolygons }         from '../services/PolygonService';
import { getLastKnownLocation } from '../services/BackgroundGPS';

// â”€â”€â”€ Design tokens â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const BG        = '#0C1A2E';
const SURFACE   = '#132035';
const PRIMARY   = '#1565C0';
const PRIMARY_L = '#2196F3';
const ACCENT    = '#4CAF50';
const DANGER    = '#EF5350';
const ORANGE    = '#FF9800';
const BORDER    = '#1E3A6E';
const TEXT1     = '#FFFFFF';
const TEXT2     = '#90A4AE';
const TEXT3     = '#546E7A';
const GREEN     = '#00C853';

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  Animated scan-line inside the QR viewfinder
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function ScanLine({ winSize }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: winSize - 4, duration: 2000, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0,           duration: 2000, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim, winSize]);
  return (
    <Animated.View style={[sl.line, { transform: [{ translateY: anim }], width: winSize - 8 }]} />
  );
}
const sl = StyleSheet.create({
  line: {
    height: 2, backgroundColor: GREEN,
    shadowColor: GREEN, shadowOpacity: 0.9, shadowRadius: 6, elevation: 4,
    position: 'absolute', left: 4,
  },
});

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  "Location Access Required" modal â€” matches Step 3 image exactly
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function LocationAccessModal({ visible, onEnable, onCancel }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={m.overlay}>
        <View style={m.card}>
          <View style={m.iconWrap}><Text style={m.icon}>ðŸ“</Text></View>
          <Text style={m.title}>Location Access Required</Text>
          <Text style={m.msg}>
            Please enable device location (GPS){'\n'}to continue scanning location QR codes.
          </Text>
          <TouchableOpacity style={m.enableBtn} onPress={onEnable} activeOpacity={0.84}>
            <Text style={m.enableTxt}>Enable Location</Text>
          </TouchableOpacity>
          <TouchableOpacity style={m.cancelBtn} onPress={onCancel} activeOpacity={0.8}>
            <Text style={m.cancelTxt}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
const m = StyleSheet.create({
  overlay:   { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  card:      { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 24, width: '100%', maxWidth: 340, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 20, elevation: 12 },
  iconWrap:  { width: 60, height: 60, borderRadius: 30, backgroundColor: '#E3F2FD', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  icon:      { fontSize: 28 },
  title:     { color: '#0D1B2A', fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  msg:       { color: '#546E7A', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  enableBtn: { width: '100%', height: 48, borderRadius: 10, backgroundColor: PRIMARY_L, alignItems: 'center', justifyContent: 'center', marginBottom: 10, shadowColor: PRIMARY_L, shadowOpacity: 0.4, shadowRadius: 8, elevation: 4 },
  enableTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  cancelBtn: { paddingVertical: 10 },
  cancelTxt: { color: TEXT3, fontSize: 14, fontWeight: '600' },
});

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  "Location Verification Failed" modal â€” Step 4 error path
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function LocationFailedModal({ visible, unitName, distance, onRetry, onSupport, onDismiss }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss}>
      <View style={ef.overlay}>
        <View style={ef.card}>
          <View style={ef.iconWrap}><Text style={ef.icon}> </Text></View>
          <Text style={ef.title}>Location Verification Failed</Text>
          <Text style={ef.msg}>
            Current coordinates do not match{' '}
            <Text style={ef.bold}>{unitName || 'assigned unit'}</Text>{' '}
            coordinates.{'\n\n'}
            You must be at the assigned unit location to continue QR code workflow.
          </Text>
          {distance > 0 && (
            <View style={ef.distRow}>
              <Text style={ef.distTxt}>
                ðŸ“ You are <Text style={ef.distVal}>{formatDistance(distance)}</Text> away from the hospital boundary
              </Text>
            </View>
          )}
          <TouchableOpacity style={ef.retryBtn} onPress={onRetry} activeOpacity={0.84}>
            <Text style={ef.retryTxt}>Retry Location Check</Text>
          </TouchableOpacity>
          <TouchableOpacity style={ef.supportBtn} onPress={onSupport} activeOpacity={0.8}>
            <Text style={ef.supportTxt}>Contact Support</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
const ef = StyleSheet.create({
  overlay:   { flex: 1, backgroundColor: 'rgba(0,0,0,0.70)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  card:      { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 24, width: '100%', maxWidth: 360, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, elevation: 16 },
  iconWrap:  { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFF3E0', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  icon:      { fontSize: 30 },
  title:     { color: '#B71C1C', fontSize: 18, fontWeight: '900', textAlign: 'center', marginBottom: 12 },
  msg:       { color: '#37474F', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 16 },
  bold:      { fontWeight: '800', color: '#0D1B2A' },
  distRow:   { backgroundColor: '#FFF3E0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 20, borderWidth: 1, borderColor: '#FFCC80', width: '100%' },
  distTxt:   { color: '#E65100', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  distVal:   { fontWeight: '900' },
  retryBtn:  { width: '100%', height: 48, borderRadius: 10, backgroundColor: PRIMARY_L, alignItems: 'center', justifyContent: 'center', marginBottom: 10, shadowColor: PRIMARY_L, shadowOpacity: 0.4, shadowRadius: 8, elevation: 4 },
  retryTxt:  { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  supportBtn:{ paddingVertical: 10 },
  supportTxt:{ color: TEXT3, fontSize: 14, fontWeight: '600' },
});

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  "Outside Location â€” QR Blocked" result card
//  Shown after scanning a QR when the user is OUTSIDE the hospital boundary
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function OutsideResultModal({ visible, hospitalName, distance, scannedUrl, onRetry, onDismiss }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={or.overlay}>
        <View style={or.card}>
          <View style={or.iconWrap}><Text style={or.icon}>ðŸš«</Text></View>
          <Text style={or.title}>Outside Hospital Location</Text>
          <Text style={or.msg}>
            You are not inside <Text style={or.bold}>{hospitalName || 'the hospital'}</Text> boundary.{'\n\n'}
            Please enter the hospital premises to scan this QR code.
          </Text>
          {distance > 0 && (
            <View style={or.distRow}>
              <Text style={or.distTxt}>
                ðŸ“ You are <Text style={or.distVal}>{formatDistance(distance)}</Text> away from the hospital
              </Text>
            </View>
          )}
          {!!scannedUrl && (
            <View style={or.urlRow}>
              <Text style={or.urlLbl}>QR Content:</Text>
              <Text style={or.urlTxt} numberOfLines={2}>{scannedUrl}</Text>
            </View>
          )}
          <TouchableOpacity style={or.retryBtn} onPress={onRetry} activeOpacity={0.84}>
            <Text style={or.retryTxt}>Try Again</Text>
          </TouchableOpacity>
          <TouchableOpacity style={or.dismissBtn} onPress={onDismiss} activeOpacity={0.8}>
            <Text style={or.dismissTxt}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
const or = StyleSheet.create({
  overlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.70)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  card:       { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 24, width: '100%', maxWidth: 360, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, elevation: 16 },
  iconWrap:   { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFEBEE', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  icon:       { fontSize: 30 },
  title:      { color: '#B71C1C', fontSize: 18, fontWeight: '900', textAlign: 'center', marginBottom: 10 },
  msg:        { color: '#37474F', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 14 },
  bold:       { fontWeight: '800', color: '#0D1B2A' },
  distRow:    { backgroundColor: '#FFEBEE', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, borderWidth: 1, borderColor: '#FFCDD2', width: '100%' },
  distTxt:    { color: '#C62828', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  distVal:    { fontWeight: '900' },
  urlRow:     { backgroundColor: '#F5F5F5', borderRadius: 8, padding: 10, marginBottom: 18, width: '100%' },
  urlLbl:     { color: TEXT3, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  urlTxt:     { color: '#37474F', fontSize: 12 },
  retryBtn:   { width: '100%', height: 48, borderRadius: 10, backgroundColor: PRIMARY_L, alignItems: 'center', justifyContent: 'center', marginBottom: 10, shadowColor: PRIMARY_L, shadowOpacity: 0.4, shadowRadius: 8, elevation: 4 },
  retryTxt:   { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  dismissBtn: { paddingVertical: 10 },
  dismissTxt: { color: TEXT3, fontSize: 14, fontWeight: '600' },
});

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  SILENT coordinate check using POLYGON COORDINATES
//
//  Priority:
//   1. DrawPolygonScreen polygon for user's assigned hospital (from PolygonService)
//   2. Any available polygon (first one) if user has no specific assignment
//   3. Hospital radius config from HospitalConfigService
//   4. Allow through if nothing is configured
//
//  Returns:
//   { ok, distance, unitName, hospitalId, polygonCoords, status,
//     accuracy, userLat, userLon }
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
async function runSilentCoordinateCheck(username) {   // SILENT â€” no UI during this
  let cfg          = null;
  let polygonCoords = null;
  let hospitalName  = 'your assigned unit';
  let hospitalId    = null;

  // 1. Try to get hospital assignment for this user
  try { cfg = await getHospitalForUser(username); } catch {}

  // 2. Load all saved polygons (from DrawPolygonScreen / ReviewPolygonScreen)
  let allPolygons = [];
  try { allPolygons = await loadPolygons(); } catch {}

  if (allPolygons.length > 0) {
    // Find the polygon for the user's assigned hospital first
    let matchedPoly = null;
    if (cfg) {
      matchedPoly = allPolygons.find(p => String(p.hospitalId) === String(cfg.hospitalId));
    }
    // Fall back to first available polygon
    if (!matchedPoly) { matchedPoly = allPolygons[0]; }

    if (matchedPoly?.geometry?.coordinates?.length >= 3) {
      polygonCoords = matchedPoly.geometry.coordinates;
      hospitalName  = matchedPoly.properties?.hospitalName || hospitalName;
      hospitalId    = matchedPoly.hospitalId;
    }
  }

  // Also use cfg name if available
  if (cfg?.hospitalName) { hospitalName = cfg.hospitalName; }
  if (cfg?.hospitalId)   { hospitalId   = cfg.hospitalId;   }

  // 3. Get current GPS fix (one-shot, 12 second timeout)
  let loc = await getCurrentPosition(12000);
  if (!loc) { loc = getLastKnownLocation(); }

  if (!loc) {
    return {
      ok: false, status: 'GPS_DISABLED',
      distance: 0, unitName: hospitalName, hospitalId,
      polygonCoords, accuracy: null, userLat: null, userLon: null,
    };
  }

  const userLat  = loc.latitude;
  const userLon  = loc.longitude;
  const accuracy = Math.round(loc.accuracy ?? 99);

  // 4a. Point-in-polygon check (uses DrawPolygonScreen coordinates)
  if (polygonCoords && polygonCoords.length >= 3) {
    const inside = isPointInPolygon(userLat, userLon, polygonCoords);

    // Compute distance to polygon centroid for display
    let cLat = 0, cLon = 0;
    polygonCoords.forEach(([la, lo]) => { cLat += la; cLon += lo; });
    cLat /= polygonCoords.length;
    cLon /= polygonCoords.length;
    const distance = Math.round(haversineMetres(userLat, userLon, cLat, cLon));

    return {
      ok: inside, status: inside ? 'INSIDE' : 'OUTSIDE',
      distance, unitName: hospitalName, hospitalId,
      polygonCoords, accuracy, userLat, userLon,
    };
  }

  // 4b. Radius check using HospitalConfigService
  if (cfg && typeof cfg.latitude === 'number') {
    const distance = Math.round(haversineMetres(userLat, userLon, cfg.latitude, cfg.longitude));
    const inside   = distance <= (cfg.radius ?? 300);
    return {
      ok: inside, status: inside ? 'INSIDE' : 'OUTSIDE',
      distance, unitName: hospitalName, hospitalId,
      polygonCoords: null, accuracy, userLat, userLon,
    };
  }

  // 4c. No polygon, no config â†’ allow through
  return {
    ok: true, status: 'NO_CONFIG',
    distance: 0, unitName: hospitalName, hospitalId,
    polygonCoords: null, accuracy, userLat, userLon,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  Verify a scanned QR against the hospital polygon AGAIN at scan time
//  (second independent check â€” in case user walked out after the initial check)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
async function verifyScanLocation(polygonCoords, hospitalCfg) {
  let loc = await getCurrentPosition(8000);
  if (!loc) { loc = getLastKnownLocation(); }
  if (!loc) { return { ok: false, status: 'GPS_DISABLED', distance: 0 }; }

  if (polygonCoords && polygonCoords.length >= 3) {
    const inside = isPointInPolygon(loc.latitude, loc.longitude, polygonCoords);
    let cLat = 0, cLon = 0;
    polygonCoords.forEach(([la, lo]) => { cLat += la; cLon += lo; });
    cLat /= polygonCoords.length;
    cLon /= polygonCoords.length;
    const distance = Math.round(haversineMetres(loc.latitude, loc.longitude, cLat, cLon));
    return { ok: inside, status: inside ? 'INSIDE' : 'OUTSIDE', distance };
  }

  if (hospitalCfg && typeof hospitalCfg.latitude === 'number') {
    const distance = Math.round(haversineMetres(loc.latitude, loc.longitude, hospitalCfg.latitude, hospitalCfg.longitude));
    const inside   = distance <= (hospitalCfg.radius ?? 300);
    return { ok: inside, status: inside ? 'INSIDE' : 'OUTSIDE', distance };
  }

  return { ok: true, status: 'NO_CONFIG', distance: 0 };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//  Main Screen
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export default function QRByLocationScreen({ session, assignedUnit, onScanned, onBack, onOpenURL }) {
  // phase: 'initializing' | 'checking' | 'location_modal' | 'ready' | 'outside'
  const [phase,           setPhase]           = useState('initializing');
  const [verifyResult,    setVerifyResult]     = useState(null);
  const [showLocModal,    setShowLocModal]     = useState(false);
  const [showFailModal,   setShowFailModal]    = useState(false);
  const [showOutsideModal,setShowOutsideModal] = useState(false);
  const [cameraGranted,   setCameraGranted]    = useState(null);
  const [checking,        setChecking]         = useState(false);
  const [scannedQRValue,  setScannedQRValue]   = useState('');
  const [scanVerifying,   setScanVerifying]    = useState(false);

  const lockRef  = useRef(false);
  const scanLock = useRef(false);

  const username  = session?.username  || '';
  const unitName  = verifyResult?.unitName ?? assignedUnit?.hospitalName ?? 'your assigned unit';

  // â”€â”€ Camera permission â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const askCameraPermission = useCallback(async () => {
    if (Platform.OS !== 'android') { setCameraGranted(true); return true; }
    try {
      const { PermissionsAndroid } = require('react-native');
      const have = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA);
      if (have) { setCameraGranted(true); return true; }
      const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
        title: 'Camera Permission', message: 'Camera is needed to scan QR codes.',
        buttonPositive: 'Allow', buttonNegative: 'Deny',
      });
      const granted = r === PermissionsAndroid.RESULTS.GRANTED;
      setCameraGranted(granted);
      return granted;
    } catch { setCameraGranted(false); return false; }
  }, []);

  // â”€â”€ Run silent coordinate check â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const doCoordinateCheck = useCallback(async () => {
    if (checking) { return; }
    setChecking(true);
    setPhase('checking');

    // Check GPS permission
    const hasPerm = await requestLocationPermission();
    if (!hasPerm) {
      setChecking(false);
      setShowLocModal(true);
      setPhase('location_modal');
      return;
    }

    // Quick GPS probe
    let probe = await getCurrentPosition(5000);
    if (!probe) { probe = getLastKnownLocation(); }

    if (!probe) {
      setChecking(false);
      setShowLocModal(true);
      setPhase('location_modal');
      return;
    }

    // SILENT polygon-based coordinate check
    const result = await runSilentCoordinateCheck(username);
    setVerifyResult(result);
    setChecking(false);

    if (result.ok) {
      await askCameraPermission();
      setPhase('ready');
    } else {
      setPhase('outside');
      setShowFailModal(true);
    }
  }, [checking, username, askCameraPermission]);

  // Run on mount
  useEffect(() => {
    if (!lockRef.current) {
      lockRef.current = true;
      doCoordinateCheck();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // â”€â”€ Enable Location â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleEnableLocation = useCallback(() => {
    setShowLocModal(false);
    if (Platform.OS === 'ios') { Linking.openURL('app-settings:'); }
    else { Linking.openSettings(); }
  }, []);

  // â”€â”€ Retry â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleRetry = useCallback(() => {
    setShowFailModal(false);
    setShowLocModal(false);
    setShowOutsideModal(false);
    scanLock.current = false;
    setScanVerifying(false);
    lockRef.current = false;
    setChecking(false);
    setPhase('initializing');
    setTimeout(() => {
      lockRef.current = true;
      doCoordinateCheck();
    }, 300);
  }, [doCoordinateCheck]);

  // ── QR scan handler ───────────────────────────────────────────────────────
  // Step 4 — After scan: silently re-verify location BEFORE delivering result.
  // No confirmation shown to user.
  //
  //  INSIDE  + URL   → open WebViewScreen directly via onOpenURL  (no MapScreen)
  //  INSIDE  + text  → pass raw value to onScanned (ResultScreen)
  //  OUTSIDE → block → show "Outside Hospital Location" error modal
  const handleQRRead = useCallback(async e => {
    const val = e?.nativeEvent?.codeStringValue || e?.nativeEvent?.rawData;
    if (!val || scanLock.current) { return; }
    scanLock.current = true;
    Vibration.vibrate(80);
    setScanVerifying(true);

    // Silent second location check at scan time (catches staff who walked outside)
    const scanCheck = await verifyScanLocation(
      verifyResult?.polygonCoords ?? null,
      null,
    );

    setScanVerifying(false);

    if (!scanCheck.ok && scanCheck.status !== 'NO_CONFIG') {
      // Staff is outside — block the QR result
      setScannedQRValue(val);
      setShowOutsideModal(true);
      scanLock.current = false;
      return;
    }

    // Staff is confirmed inside — deliver the result
    const url = (val || '').trim();
    if (/^https?:\/\//i.test(url)) {
      // URL → open WebView directly (no MapScreen)
      if (onOpenURL) { onOpenURL(url); }
    } else {
      // Plain text → show ResultScreen
      if (onScanned) { onScanned(val); }
    }
  }, [verifyResult, onScanned, onOpenURL]);

  // â”€â”€ Contact support â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSupport = useCallback(() => {
    setShowFailModal(false);
    Alert.alert(
      'Contact Support',
      'Please contact your IT support team or hospital administrator if you believe your location is correct.',
      [{ text: 'OK' }],
    );
  }, []);

  // â”€â”€ Dismiss outside modal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleDismissOutside = useCallback(() => {
    setShowOutsideModal(false);
    setScannedQRValue('');
    scanLock.current = false;
  }, []);

  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const WIN = 240;

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* â”€â”€ Header â”€â”€ */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={onBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.backArrow}>â€¹</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>QR Code Scanner</Text>
        <View style={{ width: 36 }} />
      </View>

      {/* â”€â”€ Sub-header â”€â”€ */}
      <View style={s.subHeader}>
        <Text style={s.subHeaderTxt}>Scan Unit QR Code to verify arrival</Text>
      </View>

      {/* â”€â”€ SILENT coordinate check runs in background.
           During checking: show camera UI immediately (no "Verifying..." spinner visible)
           The requirement says: "silently compare coordinates without showing a confirmation"
           So the user sees the QR scanner right away, check happens invisibly. â”€â”€ */}

      {/* Show camera placeholder while checking, ready, or scanning */}
      {(phase === 'initializing' || phase === 'checking' || phase === 'ready') && (
        <View style={s.scannerWrap}>
          {/* Camera + overlay */}
          <View style={s.cameraArea}>
            {/* Show camera only when ready AND permission granted */}
            {phase === 'ready' && cameraGranted ? (
              <>
                <Camera
                  style={StyleSheet.absoluteFill}
                  cameraType={CameraType.Back}
                  scanBarcode
                  allowedBarcodeTypes={['qr']}
                  onReadCode={handleQRRead}
                  scanThrottleDelay={1500}
                  resizeMode="cover"
                />
                {/* Dim overlay + viewfinder */}
                <View style={s.overlayFull} pointerEvents="none">
                  <View style={s.dimTop} />
                  <View style={[s.dimRow, { height: WIN }]}>
                    <View style={s.dimSide} />
                    <View style={{ width: WIN, height: WIN, position: 'relative' }}>
                      {[
                        { top: 0,    left: 0,    borderTopWidth: 4,    borderLeftWidth: 4,    borderTopLeftRadius: 6 },
                        { top: 0,    right: 0,   borderTopWidth: 4,    borderRightWidth: 4,   borderTopRightRadius: 6 },
                        { bottom: 0, left: 0,    borderBottomWidth: 4, borderLeftWidth: 4,    borderBottomLeftRadius: 6 },
                        { bottom: 0, right: 0,   borderBottomWidth: 4, borderRightWidth: 4,   borderBottomRightRadius: 6 },
                      ].map((st, i) => <View key={i} style={[s.corner, st]} />)}
                      <ScanLine winSize={WIN} />
                      <View style={s.qrLabel}>
                        <Text style={s.qrLabelTxt}>{unitName.toUpperCase()}</Text>
                      </View>
                    </View>
                    <View style={s.dimSide} />
                  </View>
                  <View style={s.dimBot} />
                </View>
                {/* Scan verifying overlay */}
                {scanVerifying && (
                  <View style={s.scanVerifyOverlay}>
                    <ActivityIndicator color={GREEN} size="large" />
                    <Text style={s.scanVerifyTxt}>Verifying locationâ€¦</Text>
                  </View>
                )}
              </>
            ) : (
              /* While checking silently OR camera not granted:
                 Show dark camera placeholder â€” user sees the scanner frame
                 but the check is happening in the background invisibly */
              <View style={s.cameraPlaceholder}>
                {(phase === 'initializing' || phase === 'checking') ? (
                  /* SILENT check â€” show minimal waiting UI, NOT a full spinner screen */
                  <>
                    <View style={s.silentCheckWrap}>
                      <View style={s.silentDots}>
                        <ActivityIndicator color={PRIMARY_L} size="small" />
                      </View>
                      <Text style={s.silentTxt}>Preparing scannerâ€¦</Text>
                    </View>
                  </>
                ) : (
                  /* Camera permission denied */
                  <>
                    <Text style={s.cameraPlaceholderIcon}>ðŸ“·</Text>
                    <Text style={s.cameraPlaceholderTxt}>Camera permission required</Text>
                    <TouchableOpacity style={s.cameraPermBtn} onPress={askCameraPermission} activeOpacity={0.84}>
                      <Text style={s.cameraPermBtnTxt}>Grant Camera Access</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </View>

          {/* Ready to scan section with green badges â€” only shown when check passed */}
          <View style={s.readySection}>
            {phase === 'ready' ? (
              <>
                <Text style={s.readyTitle}>Ready to Scan</Text>
                <View style={s.badgesWrap}>
                  <View style={s.badge}>
                    <View style={s.badgeDot} />
                    <Text style={s.badgeTxt}>Location Verified</Text>
                  </View>
                  <View style={s.badge}>
                    <View style={s.badgeDot} />
                    <Text style={s.badgeTxt}>Unit Perimeter Check Passed</Text>
                  </View>
                  {verifyResult?.polygonCoords && (
                    <View style={s.badge}>
                      <View style={[s.badgeDot, { backgroundColor: PRIMARY_L }]} />
                      <Text style={s.badgeTxt}>Polygon Boundary Active</Text>
                    </View>
                  )}
                </View>
                {verifyResult?.distance > 0 && (
                  <Text style={s.distInfo}>
                    ðŸ“ {formatDistance(verifyResult.distance)} from hospital centre Â· Â±{verifyResult.accuracy}m GPS
                  </Text>
                )}
                <TouchableOpacity
                  style={s.scanBtn}
                  onPress={() => { scanLock.current = false; }}
                  activeOpacity={0.84}>
                  <Text style={s.scanBtnTxt}>Scan QR Code</Text>
                </TouchableOpacity>
              </>
            ) : (
              /* During silent check: show minimal placeholder */
              <View style={s.preparingSection}>
                <Text style={s.preparingTxt}>Checking your locationâ€¦</Text>
              </View>
            )}
          </View>
        </View>
      )}
      {/* â”€â”€ Outside â€” coordinate mismatch error â”€â”€ */}
      {phase === 'outside' && !showFailModal && (
        <View style={s.outsideWrap}>
          <View style={s.errorBanner}>
            <Text style={s.errorBannerIcon}>âš </Text>
            <Text style={s.errorBannerTxt}>Error: Outside Unit Perimeter</Text>
          </View>
          <View style={[s.cameraArea, { backgroundColor: '#060E1A', alignItems: 'center', justifyContent: 'center' }]}>
            <View style={{ width: WIN, height: WIN, opacity: 0.3, alignItems: 'center', justifyContent: 'center' }}>
              {[
                { top: 0,    left: 0,    borderTopWidth: 4,    borderLeftWidth: 4,    borderTopLeftRadius: 6 },
                { top: 0,    right: 0,   borderTopWidth: 4,    borderRightWidth: 4,   borderTopRightRadius: 6 },
                { bottom: 0, left: 0,    borderBottomWidth: 4, borderLeftWidth: 4,    borderBottomLeftRadius: 6 },
                { bottom: 0, right: 0,   borderBottomWidth: 4, borderRightWidth: 4,   borderBottomRightRadius: 6 },
              ].map((st, i) => <View key={i} style={[s.corner, st, { borderColor: ORANGE }]} />)}
            </View>
          </View>
          <View style={s.haltedFooter}>
            <Text style={s.haltedTxt}>Action halted: Location mismatch</Text>
          </View>
        </View>
      )}

      {/* â”€â”€ Modals â”€â”€ */}
      <LocationAccessModal
        visible={showLocModal}
        onEnable={handleEnableLocation}
        onCancel={() => { setShowLocModal(false); onBack && onBack(); }}
      />
      <LocationFailedModal
        visible={showFailModal}
        unitName={verifyResult?.unitName ?? unitName}
        distance={verifyResult?.distance ?? 0}
        onRetry={handleRetry}
        onSupport={handleSupport}
        onDismiss={() => setShowFailModal(false)}
      />
      {/* Outside modal â€” shown when user scans QR but is outside the boundary */}
      <OutsideResultModal
        visible={showOutsideModal}
        hospitalName={verifyResult?.unitName ?? unitName}
        distance={verifyResult?.distance ?? 0}
        scannedUrl={scannedQRValue}
        onRetry={handleRetry}
        onDismiss={handleDismissOutside}
      />
    </View>
  );
}

// â”€â”€â”€ Styles â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  header: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: SURFACE,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 14, paddingHorizontal: 16, gap: 10,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  backBtn:     { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  backArrow:   { color: TEXT1, fontSize: 22, fontWeight: '700', lineHeight: 26, marginTop: -2 },
  headerTitle: { flex: 1, color: TEXT1, fontSize: 17, fontWeight: '800', textAlign: 'center' },

  subHeader:    { backgroundColor: SURFACE, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: BORDER },
  subHeaderTxt: { color: TEXT2, fontSize: 12, textAlign: 'center' },

  checkingWrap:  { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  checkingTitle: { color: TEXT1, fontSize: 18, fontWeight: '800', marginTop: 20, marginBottom: 10 },
  checkingMsg:   { color: TEXT2, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  checkingUnit:  { color: PRIMARY_L, fontWeight: '800' },

  // Silent check minimal UI (shown instead of full spinner screen)
  silentCheckWrap: { alignItems: 'center', justifyContent: 'center', flex: 1, gap: 10 },
  silentDots:      {},
  silentTxt:       { color: TEXT3, fontSize: 12 },

  // Preparing section footer (shown while checking)
  preparingSection: { paddingVertical: 16, alignItems: 'center' },
  preparingTxt:     { color: TEXT3, fontSize: 12 },

  scannerWrap:  { flex: 1, flexDirection: 'column' },
  cameraArea:   { flex: 1, backgroundColor: '#000', position: 'relative' },
  overlayFull:  { ...StyleSheet.absoluteFillObject },
  dimTop:       { flex: 1, backgroundColor: 'rgba(0,0,0,0.60)' },
  dimRow:       { flexDirection: 'row' },
  dimSide:      { flex: 1, backgroundColor: 'rgba(0,0,0,0.60)' },
  dimBot:       { flex: 1, backgroundColor: 'rgba(0,0,0,0.60)' },
  corner:       { position: 'absolute', width: 24, height: 24, borderColor: GREEN },
  qrLabel:      { position: 'absolute', bottom: -24, left: 0, right: 0, alignItems: 'center' },
  qrLabelTxt:   { color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: '700', letterSpacing: 1 },

  scanVerifyOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center', gap: 14 },
  scanVerifyTxt:     { color: GREEN, fontSize: 14, fontWeight: '700' },

  cameraPlaceholder:    { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#060E1A' },
  cameraPlaceholderIcon:{ fontSize: 48, marginBottom: 16 },
  cameraPlaceholderTxt: { color: TEXT2, fontSize: 14, marginBottom: 20 },
  cameraPermBtn:        { backgroundColor: PRIMARY_L, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12 },
  cameraPermBtnTxt:     { color: TEXT1, fontSize: 14, fontWeight: '800' },

  readySection: { backgroundColor: SURFACE, paddingHorizontal: 20, paddingVertical: 18, borderTopWidth: 1, borderTopColor: BORDER },
  readyTitle:   { color: TEXT1, fontSize: 16, fontWeight: '800', marginBottom: 12 },
  badgesWrap:   { marginBottom: 10 },
  badge:        { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  badgeDot:     { width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENT },
  badgeTxt:     { color: TEXT1, fontSize: 13, fontWeight: '600' },
  distInfo:     { color: TEXT3, fontSize: 11, marginBottom: 14, marginTop: 2 },

  scanBtn: {
    height: 52, borderRadius: 14, backgroundColor: PRIMARY_L,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: PRIMARY_L, shadowOpacity: 0.5, shadowRadius: 10, elevation: 6,
  },
  scanBtnTxt: { color: TEXT1, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },

  outsideWrap: { flex: 1, flexDirection: 'column' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(239,83,80,0.15)',
    borderBottomWidth: 1, borderBottomColor: 'rgba(239,83,80,0.4)',
    paddingHorizontal: 16, paddingVertical: 12,
  },
  errorBannerIcon: { fontSize: 16, color: DANGER },
  errorBannerTxt:  { color: DANGER, fontSize: 13, fontWeight: '800', flex: 1 },

  haltedFooter: {
    backgroundColor: 'rgba(239,83,80,0.08)',
    paddingHorizontal: 20, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: 'rgba(239,83,80,0.3)',
    alignItems: 'center',
  },
  haltedTxt: { color: DANGER, fontSize: 12, fontWeight: '700' },
});

