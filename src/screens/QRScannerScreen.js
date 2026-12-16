/**
 * QRScannerScreen.js
 *
 * Direct QR camera — camera opens immediately.
 * No permission step cards. No location cards.
 *
 * While the camera is live the app already has the user's GPS position
 * from BackgroundGPS (started silently in App.js on mount).
 *
 * Props
 *   onScanned(rawValue: string)  — called with raw QR string
 *   onBack()                     — close camera, return to map
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  PermissionsAndroid,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';

async function askCamera() {
  if (Platform.OS !== 'android') { return true; }
  try {
    const ok = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA);
    if (ok) { return true; }
    const r = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
      {
        title:          'Camera Permission',
        message:        'Allow camera to scan QR codes.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      },
    );
    return r === PermissionsAndroid.RESULTS.GRANTED;
  } catch { return false; }
}

export default function QRScannerScreen({ onScanned, onBack }) {
  const [granted, setGranted] = useState(null);
  const lock = useRef(false);

  useEffect(() => {
    askCamera().then(setGranted);
  }, []);

  const handleRead = useCallback(e => {
    const val = e?.nativeEvent?.codeStringValue || e?.nativeEvent?.rawData;
    if (!val || lock.current) { return; }
    lock.current = true;
    Vibration.vibrate(80);
    onScanned(val);
  }, [onScanned]);

  /* Checking */
  if (granted === null) { return <View style={S.black} />; }

  /* Denied */
  if (!granted) {
    return (
      <View style={S.denied}>
        <Text style={S.deniedIcon}>📷</Text>
        <Text style={S.deniedTitle}>Camera permission required</Text>
        <Text style={S.deniedSub}>
          Please enable camera access in Settings to scan QR codes.
        </Text>
        <TouchableOpacity style={S.settingsBtn} onPress={() =>
          Platform.OS === 'ios' ? Linking.openURL('app-settings:') : Linking.openSettings()}>
          <Text style={S.settingsTxt}>Open Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={S.backBtn2} onPress={onBack}>
          <Text style={S.backBtn2Txt}>← Back to Map</Text>
        </TouchableOpacity>
      </View>
    );
  }

  /* Live camera */
  const WIN = 240; const CT = 4; const CS = 24;
  return (
    <View style={S.root}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />

      <TouchableOpacity style={S.back} onPress={onBack}>
        <Text style={S.backTxt}>‹  Back</Text>
      </TouchableOpacity>

      <Camera
        style={StyleSheet.absoluteFill}
        cameraType={CameraType.Back}
        scanBarcode
        allowedBarcodeTypes={['qr']}
        onReadCode={handleRead}
        scanThrottleDelay={1500}
        resizeMode="cover"
      />

      {/* Overlay */}
      <View style={S.overlay} pointerEvents="none">
        <View style={S.dimTop} />
        <View style={[S.dimRow, { height: WIN }]}>
          <View style={S.dimSide} />
          <View style={{ width: WIN, height: WIN }}>
            {[
              { top:0,    left:0,  borderTopWidth:CT,    borderLeftWidth:CT,    borderTopLeftRadius:4    },
              { top:0,    right:0, borderTopWidth:CT,    borderRightWidth:CT,   borderTopRightRadius:4   },
              { bottom:0, left:0,  borderBottomWidth:CT, borderLeftWidth:CT,    borderBottomLeftRadius:4 },
              { bottom:0, right:0, borderBottomWidth:CT, borderRightWidth:CT,   borderBottomRightRadius:4 },
            ].map((style, i) => (
              <View key={i} style={[S.corner, style]} />
            ))}
          </View>
          <View style={S.dimSide} />
        </View>
        <View style={S.dimBot}>
          <Text style={S.hint}>Point camera at a QR code</Text>
          <Text style={S.hintSub}>Location is verified automatically in background</Text>
        </View>
      </View>
    </View>
  );
}

const GREEN = '#00C853';
const S = StyleSheet.create({
  root:  { flex:1, backgroundColor:'#000' },
  black: { flex:1, backgroundColor:'#000' },
  back:  {
    position:'absolute', top:50, left:16, zIndex:30,
    backgroundColor:'rgba(0,0,0,0.55)', borderRadius:20,
    paddingHorizontal:14, paddingVertical:8,
  },
  backTxt: { color:'#fff', fontSize:16, fontWeight:'600' },
  overlay: { ...StyleSheet.absoluteFillObject },
  dimTop:  { flex:1, backgroundColor:'rgba(0,0,0,0.60)' },
  dimRow:  { flexDirection:'row' },
  dimSide: { flex:1, backgroundColor:'rgba(0,0,0,0.60)' },
  dimBot:  {
    flex:1, backgroundColor:'rgba(0,0,0,0.60)',
    alignItems:'center', justifyContent:'center',
    paddingTop:24, paddingHorizontal:28,
  },
  corner: { position:'absolute', width:24, height:24, borderColor:GREEN },
  hint:    { color:'#fff', fontSize:16, fontWeight:'600', marginBottom:8, textAlign:'center' },
  hintSub: { color:'rgba(255,255,255,0.65)', fontSize:12, textAlign:'center', lineHeight:18 },

  denied: { flex:1, alignItems:'center', justifyContent:'center', backgroundColor:'#060614', padding:32 },
  deniedIcon:  { fontSize:56, marginBottom:16 },
  deniedTitle: { fontSize:20, fontWeight:'700', color:'#fff', marginBottom:8, textAlign:'center' },
  deniedSub:   { fontSize:14, color:'#7a7a9a', textAlign:'center', lineHeight:22, marginBottom:28 },
  settingsBtn: { backgroundColor:GREEN, paddingHorizontal:36, paddingVertical:14, borderRadius:12, marginBottom:12 },
  settingsTxt: { color:'#fff', fontSize:16, fontWeight:'700' },
  backBtn2:    { paddingVertical:10, paddingHorizontal:24 },
  backBtn2Txt: { color:'#7a7a9a', fontSize:15 },
});
