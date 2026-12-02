import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../hooks/useAuth';
import { useColors } from '../hooks/useTheme';
import { radius, type Colors } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg[100] },
    inner: { flex: 1, paddingHorizontal: 24, justifyContent: 'space-between' },
    brand: { alignItems: 'center', marginTop: 24 },
    logo: {
      width: 72,
      height: 72,
      borderRadius: radius.xl,
      backgroundColor: c.primary[500],
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    logoText: { fontSize: 40, fontWeight: '900', color: c.neutral[900] },
    title: { fontSize: 34, fontWeight: '800', color: c.neutral[900], letterSpacing: -0.5 },
    subtitle: {
      fontSize: 15,
      color: c.neutral[600],
      marginTop: 8,
      textAlign: 'center',
      paddingHorizontal: 16,
    },
    form: {
      backgroundColor: c.white,
      borderRadius: radius.lg,
      padding: 24,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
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
    forgotWrap: { alignSelf: 'flex-end', marginTop: 10 },
    forgot: { fontSize: 13, fontWeight: '600', color: c.accent[600] },
    button: {
      backgroundColor: c.primary[500],
      borderRadius: radius.md,
      paddingVertical: 16,
      alignItems: 'center',
      marginTop: 24,
    },
    buttonDisabled: { opacity: 0.7 },
    buttonText: { fontSize: 16, fontWeight: '700', color: c.neutral[900] },
    linkWrap: { marginTop: 18, alignItems: 'center' },
    link: { fontSize: 14, color: c.neutral[600] },
    linkStrong: { color: c.accent[600], fontWeight: '700' },
  });

export default function LoginScreen({ navigation }: Props) {
  const { login } = useAuth();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(c), [c]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    if (!email.trim() || !password) {
      Alert.alert('Missing details', 'Please enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (e: any) {
      Alert.alert('Sign in failed', e?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.inner, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>E</Text>
          </View>
          <Text style={styles.title}>Examinery</Text>
          <Text style={styles.subtitle}>Master your exams — JAMB, WAEC, NECO & more</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Email</Text>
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
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            placeholder="Your password"
            placeholderTextColor={c.neutral[400]}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <TouchableOpacity style={styles.forgotWrap} onPress={() => navigation.navigate('ForgotPassword')}>
            <Text style={styles.forgot}>Forgot password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={c.neutral[900]} />
            ) : (
              <Text style={styles.buttonText}>Sign In</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate('Register')} style={styles.linkWrap}>
            <Text style={styles.link}>
              Don't have an account? <Text style={styles.linkStrong}>Sign Up</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
