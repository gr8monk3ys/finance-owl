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
    userInterfaceStyle: 'automatic',
    newArchEnabled: true,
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
        backgroundColor: '#184e35',
      },
      package: 'com.financeowl.app',
      versionCode: 1,
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      [
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          imageWidth: 200,
          resizeMode: 'contain',
          backgroundColor: '#f9f8f5',
          dark: {
            image: './assets/splash-icon-dark.png',
            backgroundColor: '#111317',
          },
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
