import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { colors } from '../theme';
import type { RootStackParamList } from './types';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import ResetPasswordScreen from '../screens/ResetPasswordScreen';
import VerifyEmailScreen from '../screens/VerifyEmailScreen';
import DashboardScreen from '../screens/DashboardScreen';
import ExamsScreen from '../screens/ExamsScreen';
import ExamSetupScreen from '../screens/ExamSetupScreen';
import PracticeScreen from '../screens/PracticeScreen';
import SessionResultScreen from '../screens/SessionResultScreen';
import HistoryScreen from '../screens/HistoryScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary[500],
    background: colors.bg[50],
    card: colors.white,
    text: colors.neutral[900],
    border: colors.neutral[200],
  },
};

function SplashView() {
  return (
    <View style={styles.splash}>
      <View style={styles.logo}>
        <Text style={styles.logoText}>E</Text>
      </View>
      <Text style={styles.brand}>Examinery</Text>
      <ActivityIndicator color={colors.primary[500]} style={styles.spinner} />
    </View>
  );
}

function AppNavigatorInner() {
  const { user, isLoading } = useAuth();

  if (isLoading) return <SplashView />;

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.white },
        headerTintColor: colors.neutral[900],
        headerTitleStyle: { fontWeight: '700' as const },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg[50] },
      }}
    >
      {!user ? (
        <>
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
          <Stack.Screen
            name="ForgotPassword"
            component={ForgotPasswordScreen}
            options={{ title: 'Forgot Password' }}
          />
          <Stack.Screen
            name="ResetPassword"
            component={ResetPasswordScreen}
            options={{ title: 'Reset Password' }}
          />
          <Stack.Screen
            name="VerifyEmail"
            component={VerifyEmailScreen}
            options={{ title: 'Verify Email' }}
          />
        </>
      ) : (
        <>
          <Stack.Screen name="Dashboard" component={DashboardScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Exams" component={ExamsScreen} options={{ title: 'Exams' }} />
          <Stack.Screen name="ExamSetup" component={ExamSetupScreen} options={{ title: 'Exam Setup' }} />
          <Stack.Screen
            name="Practice"
            component={PracticeScreen}
            options={{ headerShown: false, gestureEnabled: false }}
          />
          <Stack.Screen
            name="SessionResult"
            component={SessionResultScreen}
            options={{ title: 'Results', headerBackVisible: false }}
          />
          <Stack.Screen name="History" component={HistoryScreen} options={{ title: 'History' }} />
        </>
      )}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg[50],
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: colors.primary[500],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoText: {
    fontSize: 36,
    fontWeight: '800',
    color: colors.neutral[900],
  },
  brand: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.neutral[900],
    marginBottom: 24,
  },
  spinner: {
    marginTop: 8,
  },
});

export default function AppNavigator() {
  return (
    <AuthProvider>
      <NavigationContainer theme={navTheme}>
        <AppNavigatorInner />
      </NavigationContainer>
    </AuthProvider>
  );
}
