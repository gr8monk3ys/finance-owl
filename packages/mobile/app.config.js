function readEnv(name) {
  const value = process.env[name];
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

module.exports = () => {
  const owner = readEnv('EXPO_OWNER');
  const projectId = readEnv('EXPO_PROJECT_ID');
  const ascAppId = readEnv('EXPO_ASC_APP_ID');

  const extra = {};

  const easConfig = {};

  if (projectId) {
    easConfig.projectId = projectId;
  }

  if (Object.keys(easConfig).length > 0) {
    extra.eas = easConfig;
  }

  if (ascAppId) {
    extra.ascAppId = ascAppId;
  }

  return {
    name: 'Finance Owl',
    slug: 'finance-owl',
    version: '1.0.0',
    runtimeVersion: {
      policy: 'appVersion',
    },
    scheme: 'financeowl',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'dark',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.financeowl.app',
      buildNumber: '1',
      config: {
        usesNonExemptEncryption: false,
      },
    },
    android: {
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0f172a',
      },
      package: 'com.financeowl.app',
      versionCode: 1,
    },
    // SDK 55+ runs on the New Architecture only (`newArchEnabled` is gone), and
    // the top-level `splash` key is no longer read: the splash screen is set
    // through the expo-splash-screen config plugin. The plugin draws a centred
    // image on a solid colour (the Android 12+ splash model on both platforms),
    // so it takes the app icon rather than the old full-screen splash-icon.png.
    plugins: [
      'expo-router',
      'expo-secure-store',
      [
        'expo-splash-screen',
        {
          image: './assets/icon.png',
          imageWidth: 200,
          resizeMode: 'contain',
          backgroundColor: '#0f172a',
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    ...(owner ? { owner } : {}),
    ...(Object.keys(extra).length > 0 ? { extra } : {}),
  };
};
