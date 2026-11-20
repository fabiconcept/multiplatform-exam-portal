// npm cannot hoist react-native to the repo root: the web workspace pins
// react@18.3.1 while react-native@0.74.5 peers on react@18.2.0, so the
// package stays nested under apps/mobile/node_modules. Root-level tooling
// (@expo/metro-config's hermes export) resolves react-native from the repo
// root via require.resolve and fails without this link.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const linkPath = path.join(root, 'node_modules', 'react-native');
const targetPath = path.join(root, 'apps', 'mobile', 'node_modules', 'react-native');

try {
  if (!fs.existsSync(linkPath) && fs.existsSync(targetPath)) {
    fs.symlinkSync(path.relative(path.dirname(linkPath), targetPath), linkPath, 'dir');
    console.log('postinstall: linked node_modules/react-native -> apps/mobile/node_modules/react-native');
  }
} catch (err) {
  console.warn(`postinstall: could not link react-native (${err.message}) — \`expo export\` hermes bytecode may fail`);
}
