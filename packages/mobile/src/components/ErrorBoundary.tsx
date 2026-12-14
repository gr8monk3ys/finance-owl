import React, { Component } from 'react';
import { View, Text, Pressable } from 'react-native';
import { fontSize, font, borderRadius, spacing, makeStyles } from '../utils/theme';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Root error boundary that catches unhandled JavaScript errors
 * and shows a user-friendly recovery screen.
 */
export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log to console for development; Sentry will capture this automatically
    // when configured via Sentry.wrap() in _layout.tsx.
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback error={this.state.error} onReset={this.handleReset} />;
    }

    return this.props.children;
  }
}

function ErrorFallback({ error, onReset }: { error: Error | null; onReset: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.container}>
      <View style={styles.iconWrapper}>
        <Text style={styles.iconText}>!</Text>
      </View>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.subtitle}>
        An unexpected error occurred. Please try again. If the problem persists, restart the app.
      </Text>
      {__DEV__ && error && (
        <View style={styles.debugBox}>
          <Text style={styles.debugText} numberOfLines={6}>
            {error.toString()}
          </Text>
        </View>
      )}
      <Pressable
        style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}
        onPress={onReset}
      >
        <Text style={styles.retryButtonText}>Try Again</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: spacing['3xl'],
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: borderRadius['2xl'],
    backgroundColor: colors.destructive + '20',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing['2xl'],
  },
  iconText: {
    fontSize: fontSize['3xl'],
    ...font.bold,
    color: colors.destructive,
  },
  title: {
    fontSize: fontSize.xl,
    ...font.display,
    color: colors.foreground,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: spacing.sm,
    lineHeight: 20,
    maxWidth: 300,
  },
  debugBox: {
    marginTop: spacing.xl,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    width: '100%',
  },
  debugText: {
    fontSize: fontSize.xs,
    ...font.mono,
    color: colors.destructive,
  },
  retryButton: {
    marginTop: spacing['2xl'],
    backgroundColor: colors.primary,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing['3xl'],
    paddingVertical: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    fontSize: fontSize.base,
    ...font.semibold,
    color: colors.onPrimary,
  },
}));
