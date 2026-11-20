export type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  Dashboard: undefined;
  Exams: undefined;
  ExamSetup: { examId: string };
  Practice: { sessionId: string };
  SessionResult: { sessionId: string };
  History: undefined;
};
