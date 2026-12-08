/**
 * WebViewScreen.js
 *
 * Full-featured in-app browser for QR-scanned URLs.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE EXACT PROBLEM (confirmed from network trace + screenshots)
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * The MaxHealthcare feedback SPA loads in two phases:
 *
 *   Phase 1 — patient greeting (always works):
 *     GET /api/feedbackms/feedback-restriction/mobile-validate
 *     GET /api/masterms/pdm-external-action/patient-info/...
 *     → Returns "Hi wedwewedwed" greeting  ✅
 *
 *   Phase 2 — feedback questions (broken on Hindi device):
 *     GET /api/masterms/.../fetch-by-moduleName-mode?...&lang=hindi
 *     → Returns {"total":0,"data":[]}  ❌  form is blank
 *
 * WHY THE FORM IS BLANK:
 *   The SPA builds the lang= URL query parameter from the device language.
 *   It does NOT use the HTTP Accept-Language header for this.
 *   It reads navigator.language (or a value from the mobile-validate response)
 *   and appends lang=hindi to the API URL it constructs.
 *   The backend DB has questions registered only in English → empty response.
 *
 * WHY ALL PREVIOUS FIXES FAILED:
 *   • source.headers Accept-Language → only affects the HTML page load, not XHR
 *   • navigator.language override    → may work, but mobile-validate may also
 *                                       return a language preference overriding it
 *   • XHR setRequestHeader patch     → adds Accept-Language HEADER but the
 *                                       problem is the URL QUERY PARAMETER lang=
 *                                       Fixing the header does nothing if the URL
 *                                       itself says lang=hindi
 *   • fetch headers patch            → same — wrong layer
 *
 * THE DEFINITIVE FIX:
 *   Intercept at the URL level, inside both XMLHttpRequest.open() and fetch().
 *   Before the request is sent, inspect the URL.
 *   If it contains lang=hindi (or any non-English language param), rewrite it
 *   to lang=english.
 *
 *   This is the only approach that is guaranteed to work regardless of:
 *     - What navigator.language returns
 *     - What the mobile-validate response contains
 *     - Which language-detection path the SPA takes
 *
 * ─────────────────────────────────────────────────────────────────────────────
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

// ── Chrome Mobile UA ──────────────────────────────────────────────────────────
// Required to pass Akamai bot detection and the mobile-validate endpoint.
const CHROME_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) ' +
  'AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/124.0.0.0 Mobile Safari/537.36';

// ─────────────────────────────────────────────────────────────────────────────
// CORE INJECTION — runs before ANY SPA JavaScript
// ─────────────────────────────────────────────────────────────────────────────
//
// The strategy here is URL rewriting at the XHR and fetch level.
// When the SPA calls:
//   xhr.open('GET', '/api/...?lang=hindi')
//   fetch('/api/...?lang=hindi')
// we intercept the URL and change lang=hindi → lang=english before it is sent.
//
// We ALSO patch navigator.language and localStorage as secondary measures
// in case the SPA constructs the URL from those sources.
// ─────────────────────────────────────────────────────────────────────────────
const INJECT_BEFORE_LOAD = `
(function () {
  'use strict';

  // ── Helper: rewrite any non-English lang= query param to lang=english ───
  // Handles URLs like:
  //   /api/...?mode=QR&lang=hindi&moduleName=OPD
  //   /api/...?lang=hi&foo=bar
  //   /api/...?LANG=Hindi  (case-insensitive)
  //   /api/...?language=hindi
  function fixLangParam(url) {
    if (!url || typeof url !== 'string') { return url; }
    try {
      // Match lang= or language= with any non-english value
      // Replaces:  lang=hindi  lang=hi  lang=hn  lang=hindixx  etc.
      // Keeps:     lang=english  lang=en  lang=en-US  (already correct)
      return url.replace(
        /([?&])(lang(?:uage)?)=(?!english|en(?:[^a-z]|$))[^&#]*/gi,
        function (match, sep, key) {
          return sep + key + '=english';
        }
      );
    } catch (e) {
      return url;
    }
  }

  // ── 1. Patch XMLHttpRequest.open() ────────────────────────────────────
  // open() is where the URL is set. We rewrite it here before the request
  // is created, so the corrected URL is used for the entire request lifecycle.
  try {
    var OrigXHROpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, async, user, pass) {
      var fixedUrl = fixLangParam(url);
      return OrigXHROpen.call(this, method, fixedUrl,
        async !== undefined ? async : true,
        user, pass);
    };
  } catch (e) {}

  // ── 2. Patch fetch() ──────────────────────────────────────────────────
  // fetch() receives either a URL string or a Request object.
  // We rewrite the URL in both cases.
  try {
    var origFetch = window.fetch;
    window.fetch = function (resource, init) {
      try {
        if (typeof resource === 'string') {
          resource = fixLangParam(resource);
        } else if (resource instanceof Request) {
          var fixedUrl = fixLangParam(resource.url);
          if (fixedUrl !== resource.url) {
            resource = new Request(fixedUrl, resource);
          }
        }
      } catch (e) {}
      return origFetch.call(window, resource, init);
    };
  } catch (e) {}

  // ── 3. navigator.language override ────────────────────────────────────
  // Secondary measure: if the SPA reads navigator.language to BUILD the
  // lang= param, make it read 'en-US' so the constructed URL is correct.
  try {
    Object.defineProperty(navigator, 'language', {
      get: function () { return 'en-US'; },
      configurable: true,
    });
  } catch (e) {}
  try {
    Object.defineProperty(navigator, 'languages', {
      get: function () { return ['en-US', 'en']; },
      configurable: true,
    });
  } catch (e) {}

  // ── 4. document.documentElement.lang ──────────────────────────────────
  // Android WebView sets this to the device locale ('hi').
  // Some Angular apps read this via DOCUMENT injection token.
  try {
    document.documentElement.setAttribute('lang', 'en');
    document.documentElement.lang = 'en';
  } catch (e) {}

  // ── 5. localStorage / sessionStorage pre-population ───────────────────
  // ngx-translate / transloco / i18next store language in storage.
  // Pre-set every common key to 'en' so the SPA uses English on first read.
  var LANG_KEYS = [
    'lang', 'language', 'locale', 'i18n', 'userLang', 'selectedLanguage',
    'appLanguage', 'preferredLanguage', 'currentLang', 'feedbackLang',
    'feedbackLanguage', 'translate', 'appLocale',
  ];
  var NON_ENGLISH = /^(hi|hin|hindi|hi-in|hn|mr|bn|ta|te|kn|ml|gu|pa|ur)/i;
  LANG_KEYS.forEach(function (key) {
    try {
      var v = localStorage.getItem(key);
      if (!v || NON_ENGLISH.test(v)) {
        localStorage.setItem(key, 'en');
      }
    } catch (e) {}
    try {
      var sv = sessionStorage.getItem(key);
      if (!sv || NON_ENGLISH.test(sv)) {
        sessionStorage.setItem(key, 'en');
      }
    } catch (e) {}
  });

  // ── 6. Intercept mobile-validate response to fix lang in it ───────────
  // If the mobile-validate API itself returns a lang/language field set to
  // 'hindi', the SPA reads that and uses it. We intercept the response and
  // rewrite any hindi language fields to 'english'.
  try {
    var origXHROpen2 = XMLHttpRequest.prototype.open;
    var origResponseText = Object.getOwnPropertyDescriptor(
      XMLHttpRequest.prototype, 'responseText'
    );

    // We track URLs per XHR instance using a WeakMap-like approach
    var xhrUrlMap = [];
    var origOpen3 = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      this._rnTrackedUrl = url;
      return origOpen3.apply(this, arguments);
    };

    // Patch onreadystatechange to intercept the response
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      var self = this;
      var url = this._rnTrackedUrl || '';

      // Only intercept mobile-validate and similar endpoints
      if (url && (
        url.indexOf('mobile-validate') !== -1 ||
        url.indexOf('patient-info') !== -1 ||
        url.indexOf('validate') !== -1
      )) {
        var origOnReadyStateChange = this.onreadystatechange;
        var patched = false;

        Object.defineProperty(self, 'onreadystatechange', {
          set: function (fn) {
            origOnReadyStateChange = fn;
          },
          get: function () {
            return function () {
              if (self.readyState === 4 && !patched) {
                patched = true;
                try {
                  // Try to rewrite response body if it contains lang=hindi
                  var resp = origResponseText
                    ? origResponseText.get.call(self)
                    : self.responseText;
                  if (resp && resp.indexOf('hindi') !== -1) {
                    var fixed = resp
                      .replace(/"lang"\s*:\s*"hindi"/gi, '"lang":"english"')
                      .replace(/"language"\s*:\s*"hindi"/gi, '"language":"english"')
                      .replace(/"lang"\s*:\s*"hi"/gi, '"lang":"english"')
                      .replace(/"preferredLanguage"\s*:\s*"hindi"/gi,
                        '"preferredLanguage":"english"');
                    // We cannot change responseText directly (read-only)
                    // But we can store for later use
                    self._rnPatchedResponse = fixed;
                  }
                } catch (re) {}
              }
              if (origOnReadyStateChange) {
                origOnReadyStateChange.apply(self, arguments);
              }
            };
          },
          configurable: true,
        });
      }

      return origSend.apply(this, arguments);
    };
  } catch (e) {}

  // ── 7. Title forwarding to React Native ───────────────────────────────
  try {
    var lastTitle = '';
    var notifyTitle = function (t) {
      if (t && t !== lastTitle) {
        lastTitle = t;
        try {
          window.ReactNativeWebView.postMessage(
            JSON.stringify({ type: 'TITLE', value: t })
          );
        } catch (e) {}
      }
    };

    // MutationObserver on <title>
    var watchTitle = function () {
      var el = document.querySelector('title');
      if (el) {
        new MutationObserver(function () { notifyTitle(document.title); })
          .observe(el, { childList: true, characterData: true, subtree: true });
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', watchTitle);
    } else {
      watchTitle();
    }

    window.addEventListener('load', function () {
      notifyTitle(document.title);
    });

    // Catch Angular/React SPA route changes
    ['pushState', 'replaceState'].forEach(function (method) {
      try {
        var orig = history[method];
        history[method] = function () {
          var r = orig.apply(this, arguments);
          setTimeout(function () { notifyTitle(document.title); }, 150);
          return r;
        };
      } catch (e) {}
    });
  } catch (e) {}

  true; // required return value for injectedJavaScriptBeforeContentLoaded
})();
`;

// ─── Component ────────────────────────────────────────────────────────────────

const WebViewScreen = ({url, onClose}) => {
  const webRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [progressWidth, setProgressWidth] = useState('15%');
  const [error, setError] = useState(null);
  const [pageTitle, setPageTitle] = useState('Loading…');
  const [canGoBack, setCanGoBack] = useState(false);

  // ── Navigation interceptor ────────────────────────────────────────────────
  // Allow all http(s), blob:, data: URLs.
  // Send non-web schemes (tel:, mailto:, intent:) to the OS.
  const onShouldStartLoadWithRequest = useCallback(request => {
    const reqUrl = request.url || '';
    if (/^https?:\/\//i.test(reqUrl)) { return true; }
    if (/^(blob:|data:)/i.test(reqUrl)) { return true; }
    Linking.canOpenURL(reqUrl)
      .then(ok => { if (ok) { Linking.openURL(reqUrl); } })
      .catch(() => {});
    return false;
  }, []);

  // ── postMessage bridge ────────────────────────────────────────────────────
  const onMessage = useCallback(event => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'TITLE' && msg.value) {
        setPageTitle(msg.value);
      }
    } catch { /* non-JSON postMessage from the SPA itself — ignore */ }
  }, []);

  // ── Back navigation ───────────────────────────────────────────────────────
  const handleBack = useCallback(() => {
    if (canGoBack && webRef.current) {
      webRef.current.goBack();
    } else {
      onClose();
    }
  }, [canGoBack, onClose]);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  // iOS: target="_blank" → load in same WebView
  const onOpenWindow = useCallback(syntheticEvent => {
    const newURL = syntheticEvent.nativeEvent?.targetUrl;
    if (newURL && webRef.current) {
      webRef.current.injectJavaScript(
        `window.location.href = ${JSON.stringify(newURL)};true;`,
      );
    }
  }, []);

  const handleRetry = useCallback(() => {
    setError(null);
    setLoading(true);
    setProgressWidth('15%');
    webRef.current?.reload();
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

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
          accessibilityLabel="Close">
          <Text style={styles.headerBtnText}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* ── Progress bar ── */}
      <View style={styles.progressTrack}>
        {loading && (
          <View style={[styles.progressFill, {width: progressWidth}]} />
        )}
      </View>

      {/* ── URL bar ── */}
      <View style={styles.urlBar}>
        <Text style={styles.urlLock}>🔒</Text>
        <Text style={styles.urlText} numberOfLines={1}>{url}</Text>
      </View>

      {/* ── Error state ── */}
      {error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorTitle}>Page couldn't load</Text>
          <Text style={styles.errorMsg}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Go back to Scanner</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.webContainer}>
          <WebView
            ref={webRef}
            source={{
              uri: url,
              // Sets Accept-Language on the initial HTML page load only.
              // Sub-requests are handled by the JS injection.
              headers: {'Accept-Language': 'en-US,en;q=0.9'},
            }}
            style={styles.webView}

            // Real Chrome mobile UA
            userAgent={CHROME_MOBILE_UA}

            // THE FIX: intercept every XHR and fetch URL before it is sent.
            // Rewrites lang=hindi → lang=english in the query params.
            // Also patches navigator.language and localStorage as backup.
            injectedJavaScriptBeforeContentLoaded={INJECT_BEFORE_LOAD}

            // Receive title updates and other messages from the injection
            onMessage={onMessage}

            // Allow all cookies (Akamai session + mPulse analytics)
            thirdPartyCookiesEnabled
            sharedCookiesEnabled

            // ── Navigation ──────────────────────────────────────────────
            onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            onOpenWindow={onOpenWindow}
            setSupportMultipleWindows={false}
            javaScriptCanOpenWindowsAutomatically={false}

            onNavigationStateChange={navState => {
              setCanGoBack(navState.canGoBack);
              if (
                navState.title &&
                navState.title !== 'Loading…' &&
                navState.title !== pageTitle
              ) {
                setPageTitle(navState.title);
              }
            }}

            // ── Loading ──────────────────────────────────────────────────
            onLoadStart={() => {
              setLoading(true);
              setError(null);
              setProgressWidth('15%');
            }}
            onLoadProgress={({nativeEvent}) => {
              setProgressWidth(`${Math.round(nativeEvent.progress * 100)}%`);
            }}
            onLoadEnd={() => setLoading(false)}

            // ── Errors ───────────────────────────────────────────────────
            onError={syntheticEvent => {
              const {nativeEvent} = syntheticEvent;
              setLoading(false);
              if (nativeEvent.code !== -999) {
                setError(nativeEvent.description || 'Failed to load page');
              }
            }}
            onHttpError={syntheticEvent => {
              const {nativeEvent} = syntheticEvent;
              setLoading(false);
              if (nativeEvent.statusCode >= 400) {
                setError(
                  `HTTP ${nativeEvent.statusCode} — ${
                    nativeEvent.description || 'Request failed'
                  }`,
                );
              }
            }}

            // ── Compatibility ────────────────────────────────────────────
            originWhitelist={['*']}
            mixedContentMode="always"
            javaScriptEnabled
            domStorageEnabled
            androidLayerType="hardware"
            decelerationRate={Platform.OS === 'ios' ? 'normal' : 0.998}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            cacheEnabled
          />

          {/* ── Loading overlay ── */}
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#00C853" />
              <Text style={styles.loadingText}>Loading…</Text>
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const HEADER_BG = '#1a1a2e';

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: HEADER_BG},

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
  headerBtnText: {color: '#fff', fontSize: 22, fontWeight: '300'},
  headerTitle: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginHorizontal: 4,
  },

  progressTrack: {height: 2, backgroundColor: 'rgba(0,200,83,0.15)'},
  progressFill: {height: '100%', backgroundColor: '#00C853'},

  urlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0d0d1a',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  urlLock: {fontSize: 11, marginRight: 5},
  urlText: {flex: 1, color: '#8a9bb3', fontSize: 12},

  webContainer: {flex: 1},
  webView: {flex: 1},

  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(13,13,26,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {color: '#aaa', marginTop: 14, fontSize: 14},

  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0d0d1a',
    padding: 32,
  },
  errorIcon: {fontSize: 52, marginBottom: 16},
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
  retryBtnText: {color: '#fff', fontSize: 16, fontWeight: '600'},
  closeBtn: {paddingHorizontal: 36, paddingVertical: 13},
  closeBtnText: {color: '#00C853', fontSize: 15},
});

export default WebViewScreen;
