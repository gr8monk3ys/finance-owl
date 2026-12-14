import React from 'react';
import { View, Text } from 'react-native';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { fontSize, font, spacing, makeStyles } from '../utils/theme';

/**
 * Banner displayed at the top of the tab navigator when the device is offline.
 * Amber/yellow background to be noticeable without blocking interaction.
 */
export default function OfflineBanner() {
  const styles = useStyles();
  const { isConnected, isInternetReachable } = useNetworkStatus();

  // Show banner when we know the device is offline
  const isOffline = !isConnected || isInternetReachable === false;

  if (!isOffline) {
    return null;
  }

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>You're offline. Some features may be unavailable.</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  banner: {
    backgroundColor: colors.warning,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  text: {
    fontSize: fontSize.xs,
    ...font.semibold,
    color: colors.background,
    textAlign: 'center',
  },
}));
