import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Image,
} from 'react-native';
import { Link } from 'expo-router';
import { useAuthStore } from '../../src/stores/auth';
import {
  useColors,
  fontSize,
  font,
  borderRadius,
  spacing,
  makeStyles,
} from '../../src/utils/theme';

export default function LoginScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { login, isLoading, error, clearError } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [showTotp, setShowTotp] = useState(false);

  useEffect(() => {
    if (error?.toLowerCase().includes('totp')) {
      setShowTotp(true);
    }
  }, [error]);

  async function handleLogin() {
    if (!email.trim() || !password.trim()) return;
    clearError();
    try {
      await login({
        email: email.trim(),
        password,
        totpCode: totpCode.trim() || undefined,
      });
    } catch {
      // Error is handled by the store
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Logo area */}
        <View style={styles.logoContainer}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.logoImage}
            accessibilityIgnoresInvertColors
          />
          <Text style={styles.logoTitle}>Finance Owl</Text>
          <Text style={styles.logoSubtitle}>Sign in to your account</Text>
        </View>

        {/* Error message */}
        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Form */}
        <View style={styles.form}>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.subtleForeground}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor={colors.subtleForeground}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              returnKeyType={showTotp ? 'next' : 'done'}
              onSubmitEditing={showTotp ? undefined : handleLogin}
            />
          </View>

          {showTotp ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Authenticator Code</Text>
              <TextInput
                style={styles.input}
                value={totpCode}
                onChangeText={setTotpCode}
                placeholder="000000"
                placeholderTextColor={colors.subtleForeground}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
              <Text style={styles.helperText}>
                Enter the 6-digit code from your authenticator app.
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={() => setShowTotp(true)}
              style={({ pressed }) => [
                styles.secondaryAction,
                pressed && styles.secondaryActionPressed,
              ]}
            >
              <Text style={styles.secondaryActionText}>Use an authenticator code</Text>
            </Pressable>
          )}

          <Pressable
            style={({ pressed }) => [
              styles.button,
              pressed && styles.buttonPressed,
              isLoading && styles.buttonDisabled,
            ]}
            onPress={handleLogin}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color={colors.onPrimary} size="small" />
            ) : (
              <Text style={styles.buttonText}>Sign In</Text>
            )}
          </Pressable>
        </View>

        {/* Register link */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Don't have an account? </Text>
          <Link href="/(auth)/register" asChild>
            <Pressable>
              <Text style={styles.footerLink}>Create one</Text>
            </Pressable>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing['3xl'],
    paddingVertical: spacing['5xl'],
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: spacing['4xl'],
  },
  logoIcon: {
    marginBottom: spacing.lg,
  },
  logoImage: {
    width: 72,
    height: 72,
    borderRadius: borderRadius.xl,
    marginBottom: spacing.lg,
  },
  logoTitle: {
    fontSize: fontSize['2xl'],
    ...font.display,
    color: colors.foreground,
    letterSpacing: -0.5,
  },
  logoSubtitle: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
    marginTop: spacing.xs,
  },
  errorBox: {
    backgroundColor: colors.destructive + '15',
    borderWidth: 1,
    borderColor: colors.destructive + '30',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  errorText: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.destructive,
    textAlign: 'center',
  },
  form: {
    gap: spacing.lg,
  },
  fieldGroup: {
    gap: spacing.sm,
  },
  label: {
    fontSize: fontSize.sm,
    ...font.medium,
    color: colors.foregroundSoft,
  },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    fontSize: fontSize.base,
    ...font.regular,
    color: colors.foreground,
    minHeight: 44,
  },
  helperText: {
    fontSize: fontSize.xs,
    ...font.regular,
    color: colors.mutedForeground,
    lineHeight: 18,
  },
  secondaryAction: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  secondaryActionPressed: {
    opacity: 0.7,
  },
  secondaryActionText: {
    fontSize: fontSize.sm,
    ...font.medium,
    color: colors.primary,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.xl,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
    minHeight: 44,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    fontSize: fontSize.base,
    ...font.semibold,
    color: colors.onPrimary,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing['3xl'],
  },
  footerText: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
  },
  footerLink: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.primary,
  },
}));
