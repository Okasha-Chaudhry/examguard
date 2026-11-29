// NFR-01 load test: 100 concurrent students against the database server in .env,
// using a separate temporary database that is dropped afterwards.
const http = require('http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { io: connect } = require('socket.io-client');
const env = require('../src/config/env');
const app = require('../src/app');
const initSockets = require('../src/sockets');
const m = require('../src/models');

const DB_NAME = 'examguard_loadtest';
const STUDENTS = 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stats(label, times, target) {
  const s = [...times].sort((a, b) => a - b);
  const at = (p) => Math.round(s[Math.max(0, Math.ceil(p * s.length) - 1)]);
  const within = Math.round((s.filter((x) => x <= target).length / s.length) * 100);
  console.log(`${label}: n=${s.length} median=${at(0.5)}ms p95=${at(0.95)}ms max=${at(1)}ms | ${within}% within ${target}ms`);
}

async function main() {
  await mongoose.connect(env.mongoUri, { dbName: DB_NAME });
  if (mongoose.connection.db.databaseName !== DB_NAME) throw new Error('Wrong database, stopping');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((x) => x.init()));
  const server = http.createServer(app);
  const io = initSockets(server);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let socket;

  try {
    const teacher = await m.User.create({ name: 'T', email: 't@load.test', role: 'teacher', passwordHash: 'x' });
    const students = await m.User.insertMany(Array.from({ length: STUDENTS }, (_, i) =>
      ({ name: `S${i}`, email: `s${i}@load.test`, role: 'student', passwordHash: 'x' })));
    const course = await m.Course.create({ title: 'Load', code: 'L1', joinCode: 'LOAD01', teacherId: teacher._id });
    await m.Enrollment.insertMany(students.map((s) => ({ userId: s._id, courseId: course._id })));
    const bank = await m.QuestionBank.create({ courseId: course._id, name: 'B', createdBy: teacher._id });
    await m.Question.insertMany(Array.from({ length: 20 }, (_, i) =>
      ({ bankId: bank._id, type: 'mcq', topic: 'x', text: `Q${i}`, options: ['a', 'b', 'c'], correctAnswer: 'a' })));
    const exam = await m.Exam.create({
      courseId: course._id, bankId: bank._id, createdBy: teacher._id, title: 'Load', durationMin: 30, maxViolations: 50,
      opensAt: new Date(Date.now() - 1000), closesAt: new Date(Date.now() + 3600000),
      distribution: [{ count: 10 }], isPublished: true,
    });

    const sign = (u) => jwt.sign({ sub: String(u._id) }, env.jwtSecret, { expiresIn: '1h' });
    const tokens = students.map(sign);
    const post = async (url, token, body) => {
      const start = performance.now();
      const res = await fetch(`${base}/api${url}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(`${url} -> ${res.status} ${data.error}`);
      return { ms: performance.now() - start, data };
    };

    const attempts = await Promise.all(tokens.map((t) => post(`/exams/${exam._id}/attempts`, t)));
    console.log(`${attempts.length} attempts started`);

    // Each save resends all 10 answers; one of them has changed since the previous save
    let tick = 0;
    const save = (i, changed = tick % 10) => post(`/attempts/${attempts[i].data.attemptId}/autosave`, tokens[i], {
      answers: attempts[i].data.questions.map((q, n) =>
        ({ questionId: q.questionId, response: n === changed ? `b${tick}` : 'a' })),
    });
    await Promise.all(tokens.map((_, i) => save(i, -1)));
    await sleep(3000);
    const idle = [];
    for (tick = 1; tick <= 5; tick++) idle.push((await save(0)).ms);
    stats('Auto-save, one student only', idle, 200);

    // Realistic: each student saves once per 5 seconds, spread across the window
    const spread = [];
    for (let round = 0; round < 3; round++) {
      tick++;
      spread.push(...await Promise.all(tokens.map(async (_, i) => { await sleep(i * 50); return save(i); })));
    }
    stats('Auto-save, spread over 5s', spread.map((r) => r.ms), 200);

    // Worst case: all 100 at the same instant
    tick++;
    const burst = await Promise.all(tokens.map((_, i) => save(i)));
    stats('Auto-save, all at once   ', burst.map((r) => r.ms), 200);

    socket = connect(base, { auth: { token: sign(teacher) }, transports: ['websocket'] });
    await new Promise((r, j) => { socket.on('connect', r); socket.on('connect_error', j); });
    await new Promise((r) => socket.emit('monitor:join', String(exam._id), r));
    const sent = new Map();
    const push = [];
    socket.on('violation', (v) => push.push(performance.now() - sent.get(v.attemptId)));
    await Promise.all(tokens.map(async (t, i) => {
      await sleep(i * 50);
      sent.set(attempts[i].data.attemptId, performance.now());
      await post(`/attempts/${attempts[i].data.attemptId}/violations`, t, { type: 'tab_switch' });
    }));
    await sleep(1000);
    stats('Violation to teacher     ', push, 500);
  } finally {
    socket?.close();
    await io.close();
    await mongoose.connection.dropDatabase();
    console.log('Temporary database dropped');
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
