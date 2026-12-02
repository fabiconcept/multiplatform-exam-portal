export type RootStackParamList = {
  // Unauthenticated
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  ResetPassword: { token?: string } | undefined;
  VerifyEmail: { token?: string } | undefined;

  // Authenticated
  Dashboard: undefined;
  Exams: undefined;
  ExamSetup: { examId: string };
  Practice: { sessionId: string };
  SessionResult: { sessionId: string };
  History: undefined;
  Bookmarks: undefined;
  Profile: undefined;
  Settings: undefined;
  Analytics: undefined;
  Help: undefined;
  Keypoints: undefined;
  MyKey: undefined;
  Activate: undefined;
  PaymentResult: { reference: string };
};
