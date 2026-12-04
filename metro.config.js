const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');
const path = require('path');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 */
const config = {
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    extraNodeModules: {
      '@babel/runtime': path.resolve(
        __dirname,
        'node_modules/@babel/runtime',
      ),
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
