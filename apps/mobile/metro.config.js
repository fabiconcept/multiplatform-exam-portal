const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The workspace root hoists react@18.3.1 (web) while this app must run on
// react@18.2.0 (react-native 0.74 peer). Force every react import in the
// graph — including ones from root node_modules — onto the single nested copy
// so the renderer and components share one React dispatcher.
const mobileReact = path.resolve(__dirname, 'node_modules/react');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'react' || moduleName.startsWith('react/')) {
    const redirected = path.join(mobileReact, moduleName.slice('react'.length));
    return context.resolveRequest(context, redirected, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
