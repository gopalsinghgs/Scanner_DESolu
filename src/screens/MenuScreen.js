/**
 * MenuScreen.js — Step 2
 * "Open Menu"
 *
 * Blueprint image shows:
 *  • DreamSol header with hamburger icon
 *  • Menu items: Dashboard, Hospital Directory, Coordinate Configuration (highlighted/active), Reports, Settings, Logout
 *  • "Coordinate Configuration" row is highlighted in a box/active state
 */

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ScrollView,
} from 'react-native';

const PRIMARY    = '#1565C0';
const PRIMARY_LT = '#2196F3';
const BG         = '#0A1628';
const CARD       = '#102B52';
const ACTIVE     = '#1E3A6E';
const BORDER     = '#1E3A6E';
const TEXT1      = '#FFFFFF';
const TEXT2      = '#90A4AE';
const TEXT3      = '#4A6480';
const DANGER     = '#EF5350';
const ORANGE     = '#FF9800';

const MENU_ITEMS = [
  { key: 'dashboard',         icon: '🏠', label: 'Dashboard' },
  { key: 'hospitalDirectory', icon: '🏥', label: 'Hospital Directory' },
  { key: 'coordinateConfig',  icon: '📍', label: 'Coordinate Configuration', active: true },
  { key: 'qrByLocation',      icon: '📲', label: 'QR Code By Location',      highlight: true },
  { key: 'qrGenerator',       icon: '🔑', label: 'QR Code Generator' },
  { key: 'reports',           icon: '📊', label: 'Reports' },
  { key: 'settings',          icon: '⚙️',  label: 'Settings' },
];

export default function MenuScreen({ session, onNavigate, onLogout }) {
  const anims = useRef(MENU_ITEMS.map(() => new Animated.Value(0))).current;
  const headerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(headerAnim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
    MENU_ITEMS.forEach((_, i) => {
      Animated.timing(anims[i], {
        toValue: 1, duration: 280, delay: 80 + i * 55, useNativeDriver: true,
      }).start();
    });
  }, []);

  const displayName = session?.displayName || session?.username || 'Admin';

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* Header */}
      <Animated.View style={[s.header, { opacity: headerAnim }]}>
        <View style={s.headerLeft}>
          {/* Hamburger */}
          <View style={s.hamburger}>
            <View style={s.hLine} />
            <View style={s.hLine} />
            <View style={s.hLine} />
          </View>
          <View style={s.brandWrap}>
            <Text style={s.brandName}>DreamSol</Text>
            <Text style={s.brandSub}>Patient Feedback</Text>
          </View>
        </View>
        <View style={s.avatar}>
          <Text style={s.avatarTxt}>{displayName.charAt(0).toUpperCase()}</Text>
        </View>
      </Animated.View>

      {/* Welcome strip */}
      <View style={s.welcomeStrip}>
        <Text style={s.welcomeTxt}>Welcome, <Text style={s.welcomeName}>{displayName}</Text></Text>
      </View>

      {/* Menu */}
      <ScrollView style={s.scroll} contentContainerStyle={s.menuContent} showsVerticalScrollIndicator={false}>
        {MENU_ITEMS.map((item, i) => (
          <Animated.View key={item.key} style={{ opacity: anims[i], transform: [{ translateX: anims[i].interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
            <TouchableOpacity
              style={[s.row, item.active && s.rowActive, item.highlight && s.rowHighlight]}
              onPress={() => onNavigate && onNavigate(item.key)}
              activeOpacity={0.78}>
              {item.active    && <View style={s.activeBar} />}
              {item.highlight && <View style={[s.activeBar, { backgroundColor: PRIMARY_LT }]} />}
              <View style={[s.iconBox, item.active && s.iconBoxActive, item.highlight && s.iconBoxHighlight]}>
                <Text style={s.rowIcon}>{item.icon}</Text>
              </View>
              <Text style={[s.rowLabel, (item.active || item.highlight) && s.rowLabelActive]}>
                {item.label}
              </Text>
              {item.active
                ? <View style={s.activePill}><Text style={s.activePillTxt}>›</Text></View>
                : item.highlight
                  ? <View style={[s.activePill, s.highlightPill]}><Text style={s.activePillTxt}>›</Text></View>
                  : <Text style={s.rowArrow}>›</Text>}
            </TouchableOpacity>
          </Animated.View>
        ))}

        <View style={s.divider} />

        {/* Logout */}
        <TouchableOpacity style={s.logoutRow} onPress={onLogout} activeOpacity={0.78}>
          <View style={[s.iconBox, s.iconBoxDanger]}>
            <Text style={s.rowIcon}>↩</Text>
          </View>
          <Text style={s.logoutLabel}>Logout</Text>
          <Text style={[s.rowArrow, { color: DANGER }]}>›</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={s.footer}>
        <Text style={s.footerTxt}>Powered by DreamSol TeleSolutions Pvt. Ltd.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:  { flex: 1, backgroundColor: BG },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: PRIMARY, paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 16, paddingHorizontal: 20,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hamburger:  { gap: 4, padding: 2 },
  hLine:      { width: 20, height: 2.5, borderRadius: 1.5, backgroundColor: TEXT1 },
  brandWrap:  {},
  brandName:  { color: TEXT1, fontSize: 18, fontWeight: '900' },
  brandSub:   { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 1 },
  avatar:     { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  avatarTxt:  { color: TEXT1, fontSize: 15, fontWeight: '900' },

  welcomeStrip: { backgroundColor: CARD, paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  welcomeTxt:   { color: TEXT2, fontSize: 13 },
  welcomeName:  { color: PRIMARY_LT, fontWeight: '800' },

  scroll:      { flex: 1 },
  menuContent: { paddingVertical: 10, paddingHorizontal: 14 },

  row: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: CARD, borderRadius: 10, marginVertical: 4,
    paddingVertical: 14, paddingHorizontal: 14, gap: 14,
    borderWidth: 1, borderColor: BORDER, overflow: 'hidden',
  },
  rowActive: { backgroundColor: ACTIVE, borderColor: PRIMARY_LT },
  rowHighlight: { backgroundColor: 'rgba(33,150,243,0.12)', borderColor: PRIMARY_LT, borderWidth: 1.5 },
  activeBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: PRIMARY_LT },

  iconBox:       { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  iconBoxActive: { backgroundColor: 'rgba(33,150,243,0.2)', borderColor: 'rgba(33,150,243,0.5)' },
  iconBoxHighlight: { backgroundColor: 'rgba(33,150,243,0.3)', borderColor: PRIMARY_LT },
  iconBoxDanger: { backgroundColor: 'rgba(239,83,80,0.1)', borderColor: 'rgba(239,83,80,0.3)' },
  rowIcon:       { fontSize: 16 },

  rowLabel:       { flex: 1, color: TEXT2, fontSize: 14, fontWeight: '600' },
  rowLabelActive: { color: TEXT1, fontWeight: '800' },
  rowArrow:       { color: TEXT3, fontSize: 20 },
  activePill:     { backgroundColor: PRIMARY_LT, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  activePillTxt:  { color: TEXT1, fontSize: 13, fontWeight: '800' },
  highlightPill:  { backgroundColor: '#1976D2' },

  divider:     { height: 1, backgroundColor: BORDER, marginVertical: 10, marginHorizontal: 4 },
  logoutRow:   { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(239,83,80,0.06)', borderRadius: 10, marginVertical: 4, paddingVertical: 14, paddingHorizontal: 14, gap: 14, borderWidth: 1, borderColor: 'rgba(239,83,80,0.2)' },
  logoutLabel: { flex: 1, color: DANGER, fontSize: 14, fontWeight: '700' },

  footer:    { paddingVertical: 12, paddingBottom: Platform.OS === 'ios' ? 28 : 12, borderTopWidth: 1, borderTopColor: BORDER, alignItems: 'center' },
  footerTxt: { color: TEXT3, fontSize: 11 },
});
