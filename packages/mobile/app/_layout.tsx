import React, { useCallback, useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { useAuthStore } from '../src/stores/auth';
import { useRouter, useSegments } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useColors, makeStyles } from '../src/utils/theme';
import ErrorBoundary from '../src/components/ErrorBoundary';
import BiometricLockScreen from '../src/components/BiometricLockScreen';
import { useBiometricAuth } from '../src/hooks/useBiometricAuth';
import { useAppStateTimeout } from '../src/hooks/useAppStateTimeout';
import { configureSentry, Sentry } from '../src/lib/sentry';

// Initialize Sentry as early as possible
configureSentry();
SplashScreen.preventAutoHideAsync();

/**
 * Root layout. Handles:
 * 1. Initializing auth state on mount
 * 2. Redirecting to auth screens when not authenticated
 * 3. Redirecting to tabs when authenticated
 * 4. Showing biometric lock after 5+ minutes in background
 */
function RootLayout() {
  const styles = useStyles();
  const colors = useColors();
  const { isAuthenticated, isLoading, initialize } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const { isBiometricAvailable, authenticate, isLocked, unlock } = useBiometricAuth();
  const { requiresAuth, clearAuth } = useAppStateTimeout();

  useEffect(() => {
    initialize();
  }, []);

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!isAuthenticated && !inAuthGroup) {
      // Redirect to login if not authenticated and not already in auth group
      router.replace('/(auth)/login');
    } else if (isAuthenticated && inAuthGroup) {
      // Redirect to main tabs if authenticated but still on auth screen
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isLoading, segments]);

  const handleBiometricAuth = useCallback(async () => {
    const success = await authenticate();
    if (success) {
      clearAuth();
    }
  }, [authenticate, clearAuth]);

  // Determine whether the biometric lock should be shown:
  // - User must be authenticated (not on auth screens)
  // - Either it's the initial lock or the app returned from background after timeout
  // - The device supports biometrics and user has enrolled
  const inAuthGroup = segments[0] === '(auth)';
  const showBiometricLock =
    isAuthenticated && !inAuthGroup && isBiometricAvailable && (isLocked || requiresAuth);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <StatusBar style="auto" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
      </Stack>
      {showBiometricLock && <BiometricLockScreen onAuthenticate={handleBiometricAuth} />}
    </>
  );
}

export default Sentry.wrap(function App() {
  // Keys must match `fontFamily` in src/utils/theme.ts.
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_600SemiBold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
    IBMPlexMono_500Medium,
  });
  const fontsReady = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (fontsReady) {
      SplashScreen.hideAsync();
    }
  }, [fontsReady]);

  if (!fontsReady) {
    return null;
  }

  return (
    <ErrorBoundary>
      <RootLayout />
    </ErrorBoundary>
  );
});

const useStyles = makeStyles((colors) => ({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
}));
