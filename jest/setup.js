/**
 * Jest setup — mocks the native modules used by App.js and its imports so the
 * default render test works without a running native runtime.
 */

// AsyncStorage official mock
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Clipboard (imported by screens in the bundle graph)
jest.mock('@react-native-clipboard/clipboard', () => ({
  default: {
    setString: jest.fn(),
    getString: jest.fn(async () => ''),
  },
  setString: jest.fn(),
  getString: jest.fn(async () => ''),
}));

// react-native-maps — plain View stub
jest.mock('react-native-maps', () => {
  const React = require('react');
  const {View} = require('react-native');
  const stub = props => React.createElement(View, props);
  return {
    __esModule: true,
    default: stub,
    Marker: stub,
    Polygon: stub,
    Circle: stub,
    PROVIDER_GOOGLE: 'google',
  };
});

// react-native-webview — plain View stub
jest.mock('react-native-webview', () => {
  const React = require('react');
  const {View} = require('react-native');
  return {
    __esModule: true,
    default: props => React.createElement(View, props),
  };
});

// react-native-camera-kit — stub the native camera module
jest.mock('react-native-camera-kit', () => ({
  __esModule: true,
  CameraKitScreen: {scanFromURLAsync: jest.fn()},
  Camera: () => null,
}));

// react-native-geolocation-service — stubbed watch/clear
jest.mock('react-native-geolocation-service', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: jest.fn(),
    watchPosition: jest.fn(() => 1),
    clearWatch: jest.fn(),
    stopObserving: jest.fn(),
  },
}));
