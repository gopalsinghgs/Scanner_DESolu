/**
 * HomeScreen.js
 *
 * Landing screen with a big "Scan QR Code" button that opens the scanner.
 */

import React from 'react';
import {
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const HomeScreen = ({onStartScan}) => (
  <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor="#121212" />

    <View style={styles.container}>
      {/* App icon / logo */}
      <Text style={styles.logo}>{'▣'}</Text>
      <Text style={styles.title}>QR Scanner</Text>
      <Text style={styles.subtitle}>
        Scan any QR code and the link opens right here inside the app.
      </Text>

      <TouchableOpacity style={styles.scanBtn} onPress={onStartScan}>
        <Text style={styles.scanBtnIcon}>📷</Text>
        <Text style={styles.scanBtnText}>Scan QR Code</Text>
      </TouchableOpacity>
    </View>
  </SafeAreaView>
);

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#121212',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  logo: {
    fontSize: 84,
    color: '#00C853',
    marginBottom: 8,
  },
  title: {
    fontSize: 30,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 15,
    color: '#8a8a8a',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 40,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00C853',
    paddingVertical: 16,
    paddingHorizontal: 36,
    borderRadius: 14,
    shadowColor: '#00C853',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 6},
    elevation: 8,
  },
  scanBtnIcon: {
    fontSize: 20,
    marginRight: 10,
  },
  scanBtnText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
});

export default HomeScreen;
