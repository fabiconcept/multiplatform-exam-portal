import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api } from '../lib/api';
import { useColors } from '../hooks/useTheme';
import { radius, type Colors } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'VerifyEmail'>;

type Status = 'loading' | 'success' | 'error';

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
      alignItems: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    successIcon: {
      width: 64,
      height: 64,
      borderRadius: radius.full,
      backgroundColor: c.success[100],
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    successIconText: { fontSize: 28, color: c.success[700], fontWeight: '800' },
    errorIcon: {
      width: 64,
      height: 64,
      borderRadius: radius.full,
      backgroundColor: c.error[100],
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    errorIconText: { fontSize: 28 },
    darkButton: {
      backgroundColor: c.neutral[900],
      borderRadius: radius.md,
      paddingVertical: 16,
      alignItems: 'center',
      alignSelf: 'stretch',
      marginTop: 22,
    },
    darkButtonText: { fontSize: 16, fontWeight: '700', color: c.white },
    secondaryButton: {
      backgroundColor: c.neutral[100],
      borderRadius: radius.md,
      paddingVertical: 16,
      alignItems: 'center',
      alignSelf: 'stretch',
      marginTop: 12,
    },
    secondaryButtonText: { fontSize: 16, fontWeight: '700', color: c.neutral[700] },
  });

export default function VerifyEmailScreen({ route, navigation }: Props) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(c), [c]);
  const token = route.params?.token;

  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    if (!token) {
      setStatus('error');
      setMessage(
        'No verification token provided. Please check your email for the verification link.'
      );
      return;
    }

    (async () => {
      try {
        const res = await api.auth.verifyEmail(token);
        setMessage(res.message);
        setStatus('success');
      } catch {
        setMessage('This verification link has expired or is invalid. Please request a new one.');
        setStatus('error');
      }
    })();
  }, [token]);

  return (
    <View style={styles.container}>
      <View style={[styles.inner, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>E</Text>
          </View>
          <Text style={styles.title}>Examinery</Text>
        </View>

        <View style={styles.card}>
          {status === 'loading' ? (
            <>
              <ActivityIndicator size="large" color={c.primary[600]} style={{ marginBottom: 16 }} />
              <Text style={[styles.title, { fontSize: 22 }]}>Verifying your email</Text>
              <Text style={[styles.subtitle, { marginBottom: 8 }]}>
                Please wait while we verify your email address...
              </Text>
            </>
          ) : status === 'success' ? (
            <>
              <View style={styles.successIcon}>
                <Text style={styles.successIconText}>✓</Text>
              </View>
              <Text style={[styles.title, { fontSize: 22 }]}>Email verified!</Text>
              <Text style={[styles.subtitle, { marginBottom: 8 }]}>{message}</Text>
              <TouchableOpacity
                style={styles.darkButton}
                onPress={() => navigation.replace('Login')}
                activeOpacity={0.85}
              >
                <Text style={styles.darkButtonText}>Sign in to your account</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.errorIcon}>
                <Text style={styles.errorIconText}>⚠️</Text>
              </View>
              <Text style={[styles.title, { fontSize: 22 }]}>Verification failed</Text>
              <Text style={[styles.subtitle, { marginBottom: 8 }]}>{message}</Text>
              <TouchableOpacity
                style={styles.darkButton}
                onPress={() => navigation.replace('Login')}
                activeOpacity={0.85}
              >
                <Text style={styles.darkButtonText}>Back to sign in</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        <View />
      </View>
    </View>
  );
}
