/**
 * ResultScreen.js
 *
 * Shown when the QR code doesn't contain a URL — displays the raw
 * scanned text with options to:
 *   - Try opening it as a link (parent converts it and shows WebView)
 *   - Scan another code
 */

import React, {useCallback} from 'react';
import {
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  Platform,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';

const ResultScreen = ({value, onOpenAsLink, onScanAgain}) => {
  const copyToClipboard = useCallback(() => {
    Clipboard.setString(value);
    if (Platform.OS === 'android') {
      ToastAndroid.show('Copied to clipboard', ToastAndroid.SHORT);
    }
  }, [value]);

  // Check whether the value could be treated as a link
  const couldBeLink = /^https?:\/\//i.test((value || '').trim()) ||
    /^[\w-]+(\.[\w-]+)+/.test((value || '').trim());

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#121212" />

      <View style={styles.container}>
        <Text style={styles.icon}>✅</Text>
        <Text style={styles.title}>QR Code Scanned</Text>
        <Text style={styles.subtitle}>Here's what we found:</Text>

        {/* Scanned value card */}
        <View style={styles.resultCard}>
          <Text style={styles.resultText} selectable>
            {value}
          </Text>
        </View>

        {/* Copy button */}
        <TouchableOpacity style={styles.copyBtn} onPress={copyToClipboard}>
          <Text style={styles.copyBtnText}>📋  Copy to Clipboard</Text>
        </TouchableOpacity>

        {/* Open as link (only shown when it makes sense) */}
        {couldBeLink && (
          <TouchableOpacity style={styles.linkBtn} onPress={onOpenAsLink}>
            <Text style={styles.linkBtnText}>🌐  Open as Link</Text>
          </TouchableOpacity>
        )}

        {/* Scan again */}
        <TouchableOpacity style={styles.scanAgainBtn} onPress={onScanAgain}>
          <Text style={styles.scanAgainBtnText}>📷  Scan Another</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#121212',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  icon: {
    fontSize: 60,
    marginBottom: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: '#888',
    marginBottom: 20,
  },
  resultCard: {
    width: '100%',
    backgroundColor: '#1e1e2e',
    borderRadius: 12,
    padding: 18,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  resultText: {
    color: '#e0e0e0',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  copyBtn: {
    backgroundColor: '#1e1e2e',
    borderWidth: 1,
    borderColor: '#00C853',
    paddingVertical: 13,
    paddingHorizontal: 32,
    borderRadius: 10,
    marginBottom: 12,
    width: '100%',
    alignItems: 'center',
  },
  copyBtnText: {
    color: '#00C853',
    fontSize: 15,
    fontWeight: '600',
  },
  linkBtn: {
    backgroundColor: '#00C853',
    paddingVertical: 13,
    paddingHorizontal: 32,
    borderRadius: 10,
    marginBottom: 12,
    width: '100%',
    alignItems: 'center',
  },
  linkBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  scanAgainBtn: {
    paddingVertical: 13,
    paddingHorizontal: 32,
    borderRadius: 10,
    width: '100%',
    alignItems: 'center',
  },
  scanAgainBtnText: {
    color: '#aaa',
    fontSize: 15,
    fontWeight: '500',
  },
});

export default ResultScreen;
