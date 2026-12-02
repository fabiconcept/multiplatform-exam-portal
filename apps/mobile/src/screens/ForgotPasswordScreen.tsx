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
import { useColors, useTheme } from '../hooks/useTheme';
import { radius, type Colors } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>;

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
    input: {
      borderWidth: 1.5,
      borderColor: c.neutral[200],
      borderRadius: radius.md,
      paddingHorizontal: 14,
      paddingVertical: 13,
      fontSize: 16,
      color: c.neutral[900],
      backgroundColor: c.white,
    },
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
    // submitted state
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
    emailLine: { fontSize: 15, color: c.neutral[900], fontWeight: '600', marginTop: 4 },
    noteBox: {
      backgroundColor: c.neutral[50],
      borderRadius: radius.md,
      padding: 14,
      marginTop: 16,
      marginBottom: 4,
    },
    noteText: { fontSize: 13, color: c.neutral[600], lineHeight: 19, textAlign: 'center' },
    secondaryButton: {
      backgroundColor: c.neutral[100],
      borderRadius: radius.md,
      paddingVertical: 14,
      alignItems: 'center',
      marginTop: 16,
    },
    secondaryButtonText: { fontSize: 15, fontWeight: '700', color: c.neutral[700] },
    footer: { alignItems: 'center', marginTop: 20 },
  });

export default function ForgotPasswordScreen({ navigation }: Props) {
  const c = useColors();
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(c), [c]);

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');

  async function handleSubmit() {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@') || !trimmed.includes('.')) {
      setIsSubmitted(true);
      setSubmittedEmail(trimmed);
      return;
    }
    setLoading(true);
    try {
      await api.auth.forgotPassword(trimmed);
      setSubmittedEmail(trimmed);
      setIsSubmitted(true);
    } catch {
      // Anti-enumeration: same UI whether or not the account exists
      setSubmittedEmail(trimmed);
      setIsSubmitted(true);
    } finally {
      setLoading(false);
    }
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

        {isSubmitted ? (
          <View style={styles.card}>
            <View style={styles.successIcon}>
              <Text style={styles.successIconText}>✉️</Text>
            </View>
            <Text style={[styles.title, { fontSize: 22 }]}>Check your email</Text>
            <Text style={[styles.subtitle, { marginBottom: 4 }]}>
              We sent a password reset link to
            </Text>
            <Text style={styles.emailLine}>{submittedEmail}</Text>

            <View style={styles.noteBox}>
              <Text style={styles.noteText}>
                Didn&apos;t receive the email? Check your spam folder or try again with a
                different email address.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => {
                setIsSubmitted(false);
                setSubmittedEmail('');
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.secondaryButtonText}>Try a different email</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.linkWrap} onPress={() => navigation.navigate('Login')}>
              <Text style={styles.link}>
                Back to <Text style={styles.linkStrong}>sign in</Text>
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>🔑</Text>
            </View>
            <Text style={[styles.title, { fontSize: 22 }]}>Forgot your password?</Text>
            <Text style={[styles.subtitle, { marginBottom: 4 }]}>
              Enter your email address and we&apos;ll send you a link to reset your password.
            </Text>

            <Text style={styles.label}>Email address</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={c.neutral[400]}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              editable={!loading}
            />

            <TouchableOpacity
              style={[styles.button, loading && styles.buttonDisabled]}
              onPress={() => void handleSubmit()}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color={c.neutral[900]} />
              ) : (
                <Text style={styles.buttonText}>Send reset link</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.linkWrap} onPress={() => navigation.navigate('Login')}>
              <Text style={styles.link}>
                Back to <Text style={styles.linkStrong}>sign in</Text>
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.footer}>
          <Text style={[styles.link, { color: isDark ? c.neutral[500] : c.neutral[400] }]}>
            Examinery · Master your exams
          </Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
