/**
 * patch-camera-kit.js
 *
 * Patches react-native-camera-kit after every `npm install`.
 *
 * Problem:
 *   camera-kit ships dist/specs/CameraNativeComponent.js using
 *   `codegenNativeComponent('CKCamera')`. The @react-native/babel-preset
 *   codegen transform requires a full TypeScript spec file to be present
 *   alongside it at transform time — which the dist/ folder doesn't have.
 *   This causes Metro to throw "Could not find component config for native
 *   component" and refuse to bundle.
 *
 * Fix:
 *   Replace `codegenNativeComponent` with `requireNativeComponent`.
 *   The native 'CKCamera' view is already registered by Gradle/CMake codegen
 *   at build time; this JS just references it by name.
 */

const fs = require('fs');
const path = require('path');

const target = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-camera-kit',
  'dist',
  'specs',
  'CameraNativeComponent.js',
);

const patched = `/**
 * Patched by scripts/patch-camera-kit.js
 * See that file for the reason.
 */
import { requireNativeComponent } from 'react-native';
export default requireNativeComponent('CKCamera');
`;

if (!fs.existsSync(target)) {
  console.warn('[patch-camera-kit] File not found, skipping:', target);
  process.exit(0);
}

const current = fs.readFileSync(target, 'utf8');
if (current.includes('requireNativeComponent')) {
  console.log('[patch-camera-kit] Already patched, skipping.');
  process.exit(0);
}

fs.writeFileSync(target, patched, 'utf8');
console.log('[patch-camera-kit] Patched CameraNativeComponent.js successfully.');
