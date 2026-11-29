// Demo data. Safe to run again: it skips if the demo admin already exists.
const mongoose = require('mongoose');
const env = require('../src/config/env');
const connectDB = require('../src/config/db');
const m = require('../src/models');

const PASSWORD = 'Password123';

(async () => {
  if (env.isProduction) throw new Error('Refusing to seed demo accounts in production');
  await connectDB(env.mongoUri);
  if (await m.User.exists({ email: 'admin@examguard.test' })) {
    console.log('Demo data already present');
    return mongoose.disconnect();
  }
  const passwordHash = await m.User.hashPassword(PASSWORD);
  const dept = await m.Department.create({ name: 'Computer Science', code: 'CS' });
  const [, teacher, student] = await m.User.create([
    { name: 'Demo Admin', email: 'admin@examguard.test', role: 'admin', passwordHash },
    { name: 'Demo Teacher', email: 'teacher@examguard.test', role: 'teacher', passwordHash, departmentId: dept._id },
    { name: 'Demo Student', email: 'student@examguard.test', role: 'student', rollNo: '000001', passwordHash },
  ]);
  const course = await m.Course.create({
    title: 'Full Stack Web Development', code: 'CS-301L', joinCode: 'FSWD26', teacherId: teacher._id, departmentId: dept._id,
  });
  await m.Enrollment.create({ userId: student._id, courseId: course._id, section: 'A' });
  const bank = await m.QuestionBank.create({ courseId: course._id, name: 'Web Basics', createdBy: teacher._id });
  const q = (type, topic, text, options, correctAnswer, marks = 1) =>
    ({ bankId: bank._id, type, topic, difficulty: 'easy', text, options, correctAnswer, marks });
  await m.Question.create([
    q('mcq', 'react', 'Which hook stores component state?', ['useState', 'useRef', 'useMemo', 'useId'], 'useState'),
    q('mcq', 'react', 'Which prop helps React identify list items?', ['key', 'id', 'name', 'index'], 'key'),
    q('mcq', 'node', 'Which module system uses require()?', ['CommonJS', 'ES Modules', 'AMD', 'UMD'], 'CommonJS'),
    q('true_false', 'node', 'Node.js runs JavaScript outside the browser.', [], 'True'),
    q('short_answer', 'express', 'What is middleware in Express?', [], undefined, 5),
  ]);
  await m.Exam.create({
    courseId: course._id, bankId: bank._id, createdBy: teacher._id, title: 'Demo Quiz', durationMin: 30,
    opensAt: new Date(), closesAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
    distribution: [{ type: 'mcq', count: 2 }, { type: 'true_false', count: 1 }, { type: 'short_answer', count: 1 }],
    isPublished: true,
  });
  console.log(`Seeded. Password for all demo users: ${PASSWORD}`);
  console.log('Logins: admin@examguard.test, teacher@examguard.test, student@examguard.test   Join code: FSWD26');
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
