/**
 * WebViewScreen.js
 *
 * Renders any URL inside the app — no external browser is ever opened.
 *
 * Features:
 * - Full-screen WebView with an in-app header (title + back / close buttons).
 * - Loading spinner + error state with a Retry button.
 * - Intercepts every navigation request so external deep-links and
 *   non-web schemes (tel:, mailto:, etc.) are handled via Linking instead
 *   of crashing the WebView; http/https stays inside the app.
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {WebView} from 'react-native-webview';

// ─── component ────────────────────────────────────────────────────────────────

const WebViewScreen = ({url, onClose}) => {
  const webRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pageTitle, setPageTitle] = useState('Loading…');
  const [canGoBack, setCanGoBack] = useState(false);

  // ── navigation interceptor ────────────────────────────────────────────────
  // For http/https → load inside WebView.
  // For anything else (tel:, mailto:, intent:, …) → hand off to OS.
  const onShouldStartLoadWithRequest = useCallback(request => {
    const {url: reqUrl} = request;
    if (/^https?:\/\//i.test(reqUrl)) {
      return true; // stay in-app
    }
    // Non-web scheme — open externally (e.g. tel:, mailto:)
    Linking.canOpenURL(reqUrl).then(supported => {
      if (supported) {
        Linking.openURL(reqUrl);
      }
    });
    return false; // block from loading in WebView
  }, []);

  // ── back navigation ───────────────────────────────────────────────────────
  const handleBack = useCallback(() => {
    if (canGoBack && webRef.current) {
      webRef.current.goBack();
    } else {
      onClose();
    }
  }, [canGoBack, onClose]);

  // Android hardware back button → go back in WebView history, else close.
  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        handleBack();
        return true; // we handled it — never exit the app from here
      },
    );
    return () => subscription.remove();
  }, [handleBack]);

  // iOS: pages that use target="_blank" try to open a NEW window. We capture
  // the URL and load it in this same WebView so everything stays in-app.
  const onOpenWindow = useCallback(
    syntheticEvent => {
      const nativeEvent = syntheticEvent.nativeEvent;
      const newURL =
        nativeEvent.targetUrl ||
        (nativeEvent.url && nativeEvent.url.current);
      if (newURL && webRef.current) {
        webRef.current.stopLoading();
        webRef.current.injectJavaScript(
          `window.location.href = ${JSON.stringify(newURL)};`,
        );
      }
    },
    [],
  );

  // ── reload on error ───────────────────────────────────────────────────────
  const handleRetry = useCallback(() => {
    setError(null);
    setLoading(true);
    webRef.current?.reload();
  }, []);

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#1a1a2e" />

      {/* ── Header ── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={handleBack}
          accessibilityLabel={canGoBack ? 'Go back' : 'Close'}>
          <Text style={styles.headerBtnText}>{canGoBack ? '‹' : '✕'}</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {pageTitle}
        </Text>

        <TouchableOpacity
          style={styles.headerBtn}
          onPress={onClose}
          accessibilityLabel="Close browser">
          <Text style={styles.headerBtnText}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* ── URL bar (read-only) ── */}
      <View style={styles.urlBar}>
        <Text style={styles.urlText} numberOfLines={1}>
          🔒 {url}
        </Text>
      </View>

      {/* ── Error state ── */}
      {error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorTitle}>Page couldn't load</Text>
          <Text style={styles.errorMsg}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Go back to Scanner</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.webContainer}>
          {/* ── WebView ── */}
          <WebView
            ref={webRef}
            source={{uri: url}}
            style={styles.webView}
            // Keep all navigation inside the app
            onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            // iOS: new windows (target="_blank") → same WebView
            onOpenWindow={onOpenWindow}
            // Android: never spawn external browser windows
            setSupportMultipleWindows={false}
            javaScriptCanOpenWindowsAutomatically={false}
            // Track title + back state
            onNavigationStateChange={navState => {
              setCanGoBack(navState.canGoBack);
              if (navState.title) {
                setPageTitle(navState.title);
              }
            }}
            // Loading
            onLoadStart={() => {
              setLoading(true);
              setError(null);
            }}
            onLoadEnd={() => setLoading(false)}
            onError={syntheticEvent => {
              const {nativeEvent} = syntheticEvent;
              setLoading(false);
              setError(nativeEvent.description || 'Unknown error');
            }}
            onHttpError={syntheticEvent => {
              const {nativeEvent} = syntheticEvent;
              setLoading(false);
              setError(
                `HTTP ${nativeEvent.statusCode}: ${nativeEvent.description}`,
              );
            }}
            // Android: open links in-app, not Chrome
            originWhitelist={['*']}
            // Extra Android hardening
            androidLayerType="hardware"
            // Allow mixed content on HTTP QR targets (Android)
            mixedContentMode="always"
            // Smooth scrolling — use a number on Android, string on iOS
            decelerationRate={Platform.OS === 'android' ? 0.998 : 'normal'}
            // Show JS alerts inside the WebView
            javaScriptEnabled
            domStorageEnabled
          />

          {/* ── Spinner overlay while loading ── */}
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#00C853" />
              <Text style={styles.loadingText}>Loading page…</Text>
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  );
};

// ─── styles ───────────────────────────────────────────────────────────────────

const HEADER_BG = '#1a1a2e';

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: HEADER_BG,
  },

  // ── header ──────────────────────────────────────────────────────────────
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HEADER_BG,
    height: 52,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.15)',
  },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  headerBtnText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '300',
  },
  headerTitle: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginHorizontal: 4,
  },

  // ── URL bar ──────────────────────────────────────────────────────────────
  urlBar: {
    backgroundColor: '#0d0d1a',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  urlText: {
    color: '#8a9bb3',
    fontSize: 12,
  },

  // ── WebView ──────────────────────────────────────────────────────────────
  webContainer: {
    flex: 1,
  },
  webView: {
    flex: 1,
  },

  // ── loading overlay ───────────────────────────────────────────────────────
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(13,13,26,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#aaa',
    marginTop: 12,
    fontSize: 14,
  },

  // ── error state ───────────────────────────────────────────────────────────
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0d0d1a',
    padding: 32,
  },
  errorIcon: {
    fontSize: 52,
    marginBottom: 16,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8,
  },
  errorMsg: {
    fontSize: 14,
    color: '#888',
    textAlign: 'center',
    marginBottom: 28,
    lineHeight: 20,
  },
  retryBtn: {
    backgroundColor: '#00C853',
    paddingHorizontal: 36,
    paddingVertical: 13,
    borderRadius: 10,
    marginBottom: 14,
  },
  retryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  closeBtn: {
    paddingHorizontal: 36,
    paddingVertical: 13,
  },
  closeBtnText: {
    color: '#00C853',
    fontSize: 15,
  },
});

export default WebViewScreen;
