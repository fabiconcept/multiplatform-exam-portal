import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api } from '../lib/api';
import { useColors } from '../hooks/useTheme';
import { radius, type Colors } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ResetPassword'>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg[100] },
    inner: { flex: 1, paddingHorizontal: 24, paddingTop: 48, paddingBottom: 24, justifyContent: 'space-between' },
    brand: { alignItems: 'center', marginTop: 16 },
    logo: {
      width: 64,
      height: 64,
      borderRadius: radius.xl,
      backgroundColor: c.primary[500],
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    logoText: { fontSize: 34, fontWeight: '900', color: c.neutral[900] },
    title: { fontSize: 26, fontWeight: '800', color: c.neutral[900], textAlign: 'center' },
    subtitle: { fontSize: 15, color: c.neutral[600], marginTop: 8, textAlign: 'center', lineHeight: 21 },
    card: {
      backgroundColor: c.white,
      borderRadius: radius.lg,
      padding: 24,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    iconCircle: {
      width: 56,
      height: 56,
      borderRadius: radius.full,
      backgroundColor: c.primary[100],
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      marginBottom: 16,
    },
    iconText: { fontSize: 26 },
    label: { fontSize: 13, fontWeight: '600', color: c.neutral[700], marginBottom: 6, marginTop: 14 },
    inputWrap: { position: 'relative', justifyContent: 'center' },
    input: {
      borderWidth: 1.5,
      borderColor: c.neutral[200],
      borderRadius: radius.md,
      paddingHorizontal: 14,
      paddingVertical: 13,
      paddingRight: 46,
      fontSize: 16,
      color: c.neutral[900],
      backgroundColor: c.white,
    },
    eye: { position: 'absolute', right: 12, padding: 4 },
    eyeText: { fontSize: 16 },
    errorText: { fontSize: 12, color: c.error[600], marginTop: 6, lineHeight: 17 },
    button: {
      backgroundColor: c.primary[500],
      borderRadius: radius.md,
      paddingVertical: 16,
      alignItems: 'center',
      marginTop: 22,
    },
    buttonDisabled: { opacity: 0.7 },
    buttonText: { fontSize: 16, fontWeight: '700', color: c.neutral[900] },
    linkWrap: { marginTop: 18, alignItems: 'center' },
    link: { fontSize: 14, color: c.neutral[600] },
    linkStrong: { color: c.accent[600], fontWeight: '700' },
    successIcon: {
      width: 64,
      height: 64,
      borderRadius: radius.full,
      backgroundColor: c.success[100],
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      marginBottom: 16,
    },
    successIconText: { fontSize: 28 },
    darkButton: {
      backgroundColor: c.neutral[900],
      borderRadius: radius.md,
      paddingVertical: 16,
      alignItems: 'center',
      marginTop: 22,
    },
    darkButtonText: { fontSize: 16, fontWeight: '700', color: c.white },
  });

function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must contain at least one special character.';
  return null;
}

export default function ResetPasswordScreen({ route, navigation }: Props) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(c), [c]);
  const token = route.params?.token;

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    if (!token) {
      setError('Invalid reset link. Please request a new password reset link.');
      return;
    }
    const validationError = validatePassword(password);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      await api.auth.resetPassword(token, password);
      setIsSuccess(true);
    } catch (e: any) {
      setError(e?.message || 'The reset link may have expired. Please request a new one.');
    } finally {
      setLoading(false);
    }
  }

  if (!token && !isSuccess) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.inner, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>E</Text>
            </View>
            <Text style={styles.title}>Examinery</Text>
          </View>
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: c.error[100] }]}>
              <Text style={styles.iconText}>⚠️</Text>
            </View>
            <Text style={[styles.title, { fontSize: 22 }]}>Invalid reset link</Text>
            <Text style={[styles.subtitle, { marginBottom: 8 }]}>
              This password reset link is invalid or missing. Please request a new one.
            </Text>
            <TouchableOpacity
              style={styles.darkButton}
              onPress={() => navigation.replace('ForgotPassword')}
              activeOpacity={0.85}
            >
              <Text style={styles.darkButtonText}>Request new reset link</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkWrap} onPress={() => navigation.navigate('Login')}>
              <Text style={styles.link}>
                Back to <Text style={styles.linkStrong}>sign in</Text>
              </Text>
            </TouchableOpacity>
          </View>
          <View />
        </View>
      </KeyboardAvoidingView>
    );
  }

  if (isSuccess) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.inner, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>E</Text>
            </View>
            <Text style={styles.title}>Examinery</Text>
          </View>
          <View style={styles.card}>
            <View style={styles.successIcon}>
              <Text style={styles.successIconText}>✓</Text>
            </View>
            <Text style={[styles.title, { fontSize: 22 }]}>Password reset successful</Text>
            <Text style={[styles.subtitle, { marginBottom: 8 }]}>
              Your password has been updated successfully. You can now sign in with your new
              password.
            </Text>
            <TouchableOpacity
              style={styles.darkButton}
              onPress={() => navigation.replace('Login')}
              activeOpacity={0.85}
            >
              <Text style={styles.darkButtonText}>Sign in</Text>
            </TouchableOpacity>
          </View>
          <View />
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.inner, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>E</Text>
          </View>
          <Text style={styles.title}>Examinery</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Text style={styles.iconText}>🔒</Text>
          </View>
          <Text style={[styles.title, { fontSize: 22 }]}>Reset your password</Text>
          <Text style={[styles.subtitle, { marginBottom: 4 }]}>Enter your new password below.</Text>

          <Text style={styles.label}>New password</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Create a new password"
              placeholderTextColor={c.neutral[400]}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              editable={!loading}
            />
            <TouchableOpacity style={styles.eye} onPress={() => setShowPassword((v) => !v)}>
              <Text style={styles.eyeText}>{showPassword ? '🙈' : '👁'}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Confirm new password</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Confirm your new password"
              placeholderTextColor={c.neutral[400]}
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry={!showConfirm}
              editable={!loading}
            />
            <TouchableOpacity style={styles.eye} onPress={() => setShowConfirm((v) => !v)}>
              <Text style={styles.eyeText}>{showConfirm ? '🙈' : '👁'}</Text>
            </TouchableOpacity>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={() => void handleSubmit()}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={c.neutral[900]} />
            ) : (
              <Text style={styles.buttonText}>Reset password</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.linkWrap} onPress={() => navigation.navigate('Login')}>
            <Text style={styles.link}>
              Back to <Text style={styles.linkStrong}>sign in</Text>
            </Text>
          </TouchableOpacity>
        </View>

        <View />
      </View>
    </KeyboardAvoidingView>
  );
}
