/**
 * Step 0 smoke test: exercises the shared api-client against the live Rust API.
 * Run: npx tsx scripts/smoke-api-client.ts
 */
import { createApiClient, ApiError, DEFAULT_API_BASE } from '../packages/api-client/src/index';

const client = createApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_BASE,
});

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
}

async function main() {
  const base = client.baseUrl;
  console.log(`base = ${base}`);

  // 1. Public exams (no auth)
  const exams = await client.exams.list();
  console.log(`exams: total=${exams.total} names=${exams.exams.map((e) => e.name).join(', ')}`);
  assert(exams.total > 0, 'expected at least one exam');
  const jamb = exams.exams.find((e) => e.slug.includes('jamb') || e.name.includes('JAMB')) || exams.exams[0];
  console.log(`chosen exam: name=${jamb.name} slug=${jamb.slug}`);

  // 2. Subjects + topics for first exam
  const subjects = await client.exams.subjects(jamb.id);
  console.log(`subjects(${jamb.name}): total=${subjects.total}`);
  assert(subjects.total > 0, 'expected subjects');

  const topics = await client.exams.topics(subjects.subjects[0].id);
  console.log(`topics(${subjects.subjects[0].name}): total=${topics.total}`);

  // 3. Register a fresh user
  const email = `smoke-${Date.now()}@example.com`;
  const reg = await client.auth.register({ name: 'Smoke Test', email, password: 'Password123!' });
  console.log(`register: user=${reg.user.email} token=${reg.token.slice(0, 12)}...`);
  assert(reg.token && reg.user?.email === email, 'register should return token+user');

  // 4. Login with same credentials (fresh client bound to login token)
  const login = await client.auth.login({ email, password: 'Password123!' });
  console.log(`login: token=${login.token.slice(0, 12)}...`);
  assert(login.token, 'login should return token');

  const authed = createApiClient({
    baseUrl: base,
    getToken: () => login.token,
  });

  // 5. me + usage + stats
  const me = await authed.auth.me();
  console.log(`me: ${me.name} <${me.email}> active=${me.is_active}`);
  assert(me.email === email, 'me should return the logged-in user');

  const usage = await authed.auth.usageStatus();
  console.log(`usage: used=${usage.total_used}/${usage.limit} remaining=${usage.remaining} activated=${usage.is_activated}`);

  const stats = await authed.sessions.stats();
  console.log(`stats: sessions=${stats.total_sessions} answered=${stats.total_answered}`);

  // 6. Create an exam session and fetch questions (exam_type must be the slug)
  const session = await authed.sessions.create({
    exam_type: jamb.slug,
    mode: 'practice',
    question_count: 5,
    duration_minutes: 10,
  });
  console.log(`session: id=${session.id} status=${session.status} questions=${session.question_count}`);
  assert(session.id, 'session should have id');

  const withQ = await authed.sessions.get(session.id);
  console.log(`session questions: ${withQ.questions.length}`);
  assert(withQ.questions.length > 0, 'session should include questions');
  const q0 = withQ.questions[0];
  console.log(`q0: ${q0.question_text.slice(0, 60)}... opts=${q0.options.length}`);

  // 7. Answer first question + submit remaining unanswered
  const ans = await authed.sessions.submitAnswer(session.id, {
    question_id: q0.id,
    selected_answer: q0.options[0],
    time_spent_seconds: 5,
  });
  console.log(`answer: correct=${ans.correct} correct_answer=${ans.correct_answer}`);
  assert(typeof ans.correct === 'boolean', 'answer should report correctness');

  const answers = withQ.questions.map((q, i) => ({
    question_id: q.id,
    selected_answer: i === 0 ? q0.options[0] : q.options[0],
    time_spent_seconds: 3,
  }));
  const result = await authed.sessions.submit(session.id, {
    answers,
    time_spent_seconds: 30,
  });
  console.log(`submit: score=${result.score} correct=${result.total_correct}/${result.total_answered}`);
  assert(result.session.status === 'completed' || result.total_answered === answers.length, 'submit should complete session');

  // 8. Results + list + 401 behavior
  const results = await authed.sessions.results(session.id);
  console.log(`results: by_subject=${results.by_subject.length} by_difficulty=${results.by_difficulty.length}`);

  const list = await authed.sessions.list();
  console.log(`session list: total=${list.total}`);

  let unauthorizedFired = false;
  const anon = createApiClient({ baseUrl: base, onUnauthorized: () => { unauthorizedFired = true; } });
  try {
    await anon.sessions.list();
    throw new Error('expected 401');
  } catch (e) {
    assert(e instanceof ApiError && e.status === 401, `expected ApiError 401, got ${e}`);
    assert(unauthorizedFired, 'onUnauthorized should fire on 401');
    console.log('401 handling: OK (ApiError + onUnauthorized)');
  }

  console.log('\nSMOKE TEST PASSED');
}

main().catch((e) => {
  console.error('SMOKE TEST FAILED:', e);
  process.exit(1);
});
