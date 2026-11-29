// Run once with "npm run seed" to create the first users and one demo exam
require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Course = require('./models/Course');
const Enrollment = require('./models/Enrollment');
const QuestionBank = require('./models/QuestionBank');
const Question = require('./models/Question');
const Exam = require('./models/Exam');

async function seed() {
  await connectDB();

  if (await User.findOne({ email: 'admin@examguard.test' })) {
    console.log('Demo data already exists');
    return mongoose.disconnect();
  }

  const passwordHash = await bcrypt.hash('Password123', 10);
  await User.create({ name: 'Demo Admin', email: 'admin@examguard.test', role: 'admin', passwordHash });
  const teacher = await User.create({ name: 'Demo Teacher', email: 'teacher@examguard.test', role: 'teacher', passwordHash });
  const student = await User.create({ name: 'Demo Student', email: 'student@examguard.test', rollNo: '000001', passwordHash });

  const course = await Course.create({
    title: 'Full Stack Web Development', code: 'CS-301L', joinCode: 'FSWD26', teacherId: teacher._id,
  });
  await Enrollment.create({ userId: student._id, courseId: course._id });
  const bank = await QuestionBank.create({ courseId: course._id, name: 'Web Basics', createdBy: teacher._id });

  await Question.create([
    { bankId: bank._id, type: 'mcq', topic: 'react', text: 'Which hook stores state?', options: ['useState', 'useRef', 'useMemo'], correctAnswer: 'useState' },
    { bankId: bank._id, type: 'mcq', topic: 'node', text: 'Which system uses require()?', options: ['CommonJS', 'ES Modules', 'AMD'], correctAnswer: 'CommonJS' },
    { bankId: bank._id, type: 'true_false', topic: 'node', text: 'Node.js runs outside the browser.', options: ['True', 'False'], correctAnswer: 'True' },
    { bankId: bank._id, type: 'short_answer', topic: 'express', text: 'What is middleware?', marks: 5 },
  ]);

  await Exam.create({
    courseId: course._id,
    bankId: bank._id,
    title: 'Demo Quiz',
    durationMin: 30,
    opensAt: new Date(),
    closesAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
    distribution: [{ type: 'mcq', count: 2 }, { type: 'true_false', count: 1 }, { type: 'short_answer', count: 1 }],
    isPublished: true,
  });

  console.log('Demo data created. Password for all users: Password123');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.log(err.message);
  process.exit(1);
});
