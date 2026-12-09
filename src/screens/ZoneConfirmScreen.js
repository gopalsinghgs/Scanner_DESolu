/**
 * ZoneConfirmScreen.js
 *
 * Shows the saved zone JSON to the user for review before scanning a QR code.
 *
 * Requirements addressed:
 *   ✓ Show the saved coordinates in JSON form (Requirement 2 & 3)
 *   ✓ Confirm button → go to QR scanner (Requirement 3)
 *   ✓ All coordinate addresses displayed in full (not just city name)
 *
 * Props
 *   zoneJSON   — JSON string produced by saveZone()
 *   onConfirm() — user confirmed → navigate to QR scanner
 *   onBack()    — go back to coordinate picker to edit
 */

import React, {useMemo} from 'react';
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const ZoneConfirmScreen = ({zoneJSON, onConfirm, onBack}) => {
  // Parse the JSON for display
  const zone = useMemo(() => {
    try {
      return JSON.parse(zoneJSON);
    } catch {
      return null;
    }
  }, [zoneJSON]);

  if (!zone) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor="#060614" />
        <View style={styles.errorWrap}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorText}>Invalid zone data.</Text>
          <TouchableOpacity style={styles.backBtn} onPress={onBack}>
            <Text style={styles.backBtnText}>← Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#060614" />

      {/* ── HEADER ── */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.headerBack}>
          <Text style={styles.headerBackText}>‹ Edit</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Confirm Zone</Text>
          <Text style={styles.headerSub}>
            {zone.coordinateCount} coordinates saved
          </Text>
        </View>
        <View style={{width: 60}} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>

        {/* ── SUCCESS BADGE ── */}
        <View style={styles.successBadge}>
          <Text style={styles.successIcon}>✅</Text>
          <View style={styles.successTextWrap}>
            <Text style={styles.successTitle}>Zone Saved Successfully</Text>
            <Text style={styles.successSub}>
              {zone.coordinateCount} coordinates · Created{' '}
              {new Date(zone.createdAt).toLocaleString()}
            </Text>
          </View>
        </View>

        {/* ── COORDINATE LIST ── */}
        <Text style={styles.sectionLabel}>COORDINATE DETAILS</Text>
        {zone.coordinates.map(pin => (
          <View key={pin.index} style={styles.coordCard}>
            {/* Index circle */}
            <View style={styles.coordIndex}>
              <Text style={styles.coordIndexText}>{pin.index}</Text>
            </View>

            {/* Details */}
            <View style={styles.coordBody}>
              {/* Full address */}
              <Text style={styles.coordAddress}>{pin.address}</Text>

              {/* Lat / Lon */}
              <View style={styles.coordLatLonRow}>
                <View style={styles.coordLatLon}>
                  <Text style={styles.coordLatLonLabel}>LAT</Text>
                  <Text style={styles.coordLatLonValue}>
                    {pin.latitude.toFixed(6)}
                  </Text>
                </View>
                <View style={styles.coordDivider} />
                <View style={styles.coordLatLon}>
                  <Text style={styles.coordLatLonLabel}>LON</Text>
                  <Text style={styles.coordLatLonValue}>
                    {pin.longitude.toFixed(6)}
                  </Text>
                </View>
              </View>

              <Text style={styles.coordTime}>
                📌 Added{' '}
                {new Date(pin.addedAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>
          </View>
        ))}

        {/* ── RAW JSON ── */}
        <Text style={styles.sectionLabel}>RAW JSON (saved to app)</Text>
        <View style={styles.jsonCard}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}>
            <Text style={styles.jsonText} selectable>
              {zoneJSON}
            </Text>
          </ScrollView>
        </View>

        {/* ── INSTRUCTION ── */}
        <View style={styles.instructionBox}>
          <Text style={styles.instructionIcon}>📱</Text>
          <Text style={styles.instructionText}>
            Tap <Text style={styles.instructionBold}>"Scan QR Code"</Text> below.{'\n'}
            When you scan a QR code, the app will check that your current GPS
            location is <Text style={styles.instructionBold}>inside</Text> the polygon
            formed by these {zone.coordinateCount} coordinates. Only then will the
            QR link open.
          </Text>
        </View>

        {/* ── CONFIRM BUTTON ── */}
        <TouchableOpacity
          style={styles.confirmBtn}
          onPress={onConfirm}
          activeOpacity={0.85}>
          <Text style={styles.confirmBtnIcon}>📷</Text>
          <View>
            <Text style={styles.confirmBtnText}>Scan QR Code</Text>
            <Text style={styles.confirmBtnSub}>
              Zone verified · {zone.coordinateCount} coordinates active
            </Text>
          </View>
        </TouchableOpacity>

        <View style={{height: 32}} />
      </ScrollView>
    </SafeAreaView>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
const BG = '#060614';
const CARD = '#0d1a2e';
const ACCENT = '#00C853';
const BLUE = '#2979FF';

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: BG},

  // error
  errorWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorIcon: {fontSize: 56, marginBottom: 12},
  errorText: {fontSize: 18, color: '#ff5252', marginBottom: 20},
  backBtn: {paddingVertical: 12, paddingHorizontal: 24},
  backBtnText: {color: ACCENT, fontSize: 15},

  // header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0a0a1a',
    paddingHorizontal: 14,
    paddingTop: Platform.OS === 'ios' ? 50 : 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,200,83,0.15)',
  },
  headerBack: {paddingRight: 12, width: 60},
  headerBackText: {color: ACCENT, fontSize: 16, fontWeight: '600'},
  headerCenter: {flex: 1, alignItems: 'center'},
  headerTitle: {fontSize: 17, fontWeight: '800', color: '#fff'},
  headerSub: {fontSize: 11, color: '#5a5a7a', marginTop: 2},

  scroll: {flex: 1},
  scrollContent: {padding: 16},

  // success badge
  successBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,200,83,0.1)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.3)',
    padding: 14,
    marginBottom: 20,
    gap: 12,
  },
  successIcon: {fontSize: 32},
  successTextWrap: {flex: 1},
  successTitle: {fontSize: 15, fontWeight: '700', color: '#fff', marginBottom: 3},
  successSub: {fontSize: 12, color: '#6a9a6a'},

  // section label
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#555577',
    letterSpacing: 1.4,
    marginBottom: 10,
    marginTop: 4,
  },

  // coordinate card
  coordCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.15)',
    padding: 12,
    marginBottom: 10,
  },
  coordIndex: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,200,83,0.15)',
    borderWidth: 1,
    borderColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 2,
    flexShrink: 0,
  },
  coordIndexText: {color: ACCENT, fontSize: 12, fontWeight: '800'},

  coordBody: {flex: 1},
  coordAddress: {
    fontSize: 13,
    color: '#e0e0e0',
    lineHeight: 19,
    marginBottom: 8,
    fontWeight: '500',
  },

  coordLatLonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 6,
  },
  coordLatLon: {flex: 1, alignItems: 'center', paddingVertical: 6},
  coordLatLonLabel: {fontSize: 9, color: '#5a7a5a', fontWeight: '700', letterSpacing: 1},
  coordLatLonValue: {
    fontSize: 12,
    color: '#a0d0a0',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  coordDivider: {
    width: 1,
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },

  coordTime: {fontSize: 10, color: '#4a4a6a'},

  // json card
  jsonCard: {
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,200,83,0.2)',
    padding: 14,
    marginBottom: 16,
    maxHeight: 220,
  },
  jsonText: {
    fontSize: 11,
    color: '#7a9a7a',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 16,
  },

  // instruction box
  instructionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(41,121,255,0.1)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(41,121,255,0.25)',
    padding: 14,
    marginBottom: 20,
    gap: 10,
  },
  instructionIcon: {fontSize: 20, marginTop: 2},
  instructionText: {flex: 1, fontSize: 13, color: '#a0b0d0', lineHeight: 20},
  instructionBold: {color: '#fff', fontWeight: '700'},

  // confirm button
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 20,
    gap: 14,
    shadowColor: ACCENT,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 5},
    elevation: 8,
  },
  confirmBtnIcon: {fontSize: 24},
  confirmBtnText: {color: '#fff', fontSize: 17, fontWeight: '800'},
  confirmBtnSub: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    marginTop: 2,
  },
});

export default ZoneConfirmScreen;
