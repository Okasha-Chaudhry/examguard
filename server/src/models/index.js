const { Schema, model } = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES, QUESTION_TYPES, DIFFICULTIES, VIOLATION_WEIGHTS } = require('../shared/constants');

const ref = (name, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required });
const text = (extra = {}) => ({ type: String, required: true, trim: true, ...extra });
const opts = { timestamps: true };

/* 1. users */
const userSchema = new Schema({
  name: text({ maxlength: 100 }),
  email: text({ unique: true, lowercase: true, match: [/^\S+@\S+\.\S+$/, 'Invalid email'] }),
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: Object.values(ROLES), default: ROLES.STUDENT },
  rollNo: { type: String, trim: true },
  departmentId: ref('Department', false),
  isActive: { type: Boolean, default: true },
}, opts);
userSchema.statics.hashPassword = (plain) => bcrypt.hash(plain, 10);
userSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};
userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    return ret;
  },
});

/* 2. departments */
const departmentSchema = new Schema({ name: text({ unique: true }), code: text({ uppercase: true }) }, opts);

/* 3. courses */
const courseSchema = new Schema({
  title: text(),
  code: text(),
  joinCode: text({ unique: true }),
  teacherId: ref('User'),
  departmentId: ref('Department', false),
}, opts);

/* 4. enrollments */
const enrollmentSchema = new Schema({
  userId: ref('User'),
  courseId: ref('Course'),
  section: String,
  joinedAt: { type: Date, default: Date.now },
});
enrollmentSchema.index({ userId: 1, courseId: 1 }, { unique: true });

/* 5. question_banks */
const questionBankSchema = new Schema({ courseId: ref('Course'), name: text(), createdBy: ref('User') }, opts);

/* 6. questions */
const questionSchema = new Schema({
  bankId: ref('QuestionBank'),
  type: { type: String, enum: QUESTION_TYPES, required: true },
  text: text(),
  topic: text({ lowercase: true }),
  difficulty: { type: String, enum: DIFFICULTIES, default: 'medium' },
  options: [String],
  correctAnswer: { type: String, trim: true },
  marks: { type: Number, default: 1, min: 0 },
}, opts);
questionSchema.index({ bankId: 1, topic: 1, difficulty: 1 });
questionSchema.pre('validate', function () {
  if (this.type === 'true_false') this.options = ['True', 'False'];
  if (this.type === 'short_answer') this.options = [];
  if (this.type === 'mcq' && (this.options.length < 2 || new Set(this.options).size !== this.options.length)) {
    this.invalidate('options', 'MCQ needs at least two distinct options');
  }
  if (this.type !== 'short_answer' && !this.options.includes(this.correctAnswer)) {
    this.invalidate('correctAnswer', 'correctAnswer must be one of the options');
  }
});

/* 7. exams */
const examSchema = new Schema({
  courseId: ref('Course'),
  bankId: ref('QuestionBank'),
  createdBy: ref('User'),
  title: text(),
  durationMin: { type: Number, required: true, min: 1, max: 600 },
  opensAt: { type: Date, required: true },
  closesAt: { type: Date, required: true },
  maxViolations: { type: Number, default: 5, min: 1 },
  requireWebcam: { type: Boolean, default: true },
  distribution: {
    type: [{
      _id: false,
      topic: { type: String, lowercase: true, trim: true },
      difficulty: { type: String, enum: DIFFICULTIES },
      type: { type: String, enum: QUESTION_TYPES },
      count: { type: Number, required: true, min: 1 },
    }],
    validate: [(v) => v.length > 0, 'distribution needs at least one rule'],
  },
  isPublished: { type: Boolean, default: false },
  resultsPublished: { type: Boolean, default: false },
}, opts);
examSchema.pre('validate', function () {
  if (this.opensAt && this.closesAt && this.closesAt <= this.opensAt) {
    this.invalidate('closesAt', 'closesAt must be after opensAt');
  }
});

/* 8. attempts */
const attemptSchema = new Schema({
  examId: ref('Exam'),
  studentId: ref('User'),
  startedAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  submittedAt: Date,
  status: { type: String, enum: ['in_progress', 'submitted'], default: 'in_progress' },
  submitReason: { type: String, enum: ['manual', 'time_expired', 'violation_limit'] },
  currentQuestion: { type: Number, default: 0 },
  // Frozen copy of the randomized paper; correctAnswer is never sent to students
  paper: [{
    _id: false,
    questionId: ref('Question'),
    type: { type: String },
    text: String,
    options: [String],
    correctAnswer: String,
    marks: Number,
  }],
  violationCount: { type: Number, default: 0 },
  riskScore: { type: Number, default: 0 },
  riskOverride: { level: { type: String, enum: ['low', 'medium', 'high'] }, note: String, by: ref('User', false) },
  objectiveScore: { type: Number, default: 0 },
  manualScore: { type: Number, default: 0 },
  totalScore: { type: Number, default: 0 },
  maxScore: { type: Number, default: 0 },
  gradingComplete: { type: Boolean, default: false },
}, opts);
attemptSchema.index({ examId: 1, studentId: 1 }, { unique: true });
attemptSchema.index({ status: 1, endsAt: 1 });

/* 9. answers */
const answerSchema = new Schema({
  attemptId: ref('Attempt'),
  questionId: ref('Question'),
  response: { type: String, default: '', maxlength: 5000 },
  savedAt: { type: Date, default: Date.now },
  awardedMarks: Number,
  feedback: String,
});
answerSchema.index({ attemptId: 1, questionId: 1 }, { unique: true });

/* 10. violations */
const violationSchema = new Schema({
  attemptId: ref('Attempt'),
  type: { type: String, enum: Object.keys(VIOLATION_WEIGHTS), required: true },
  weight: { type: Number, required: true },
  occurredAt: { type: Date, default: Date.now },
});
violationSchema.index({ attemptId: 1, occurredAt: 1 });

/* 11. snapshots */
const snapshotSchema = new Schema({
  attemptId: ref('Attempt'),
  violationId: ref('Violation', false),
  imageUrl: String,
  localFile: { type: String, select: false },
  capturedAt: { type: Date, default: Date.now },
});
snapshotSchema.index({ attemptId: 1, capturedAt: 1 });

/* 12. audit_logs */
const auditLogSchema = new Schema({
  actorId: ref('User', false),
  action: { type: String, required: true },
  target: String,
  at: { type: Date, default: Date.now },
});

/* 13. settings: one document holding the global security policy */
const settingSchema = new Schema({
  key: { type: String, required: true, unique: true },
  violationWeights: { type: Object },
  riskThresholds: { medium: Number, high: Number },
  defaultMaxViolations: Number,
}, opts);

module.exports = {
  Setting: model('Setting', settingSchema),
  User: model('User', userSchema),
  Department: model('Department', departmentSchema),
  Course: model('Course', courseSchema),
  Enrollment: model('Enrollment', enrollmentSchema),
  QuestionBank: model('QuestionBank', questionBankSchema, 'question_banks'),
  Question: model('Question', questionSchema),
  Exam: model('Exam', examSchema),
  Attempt: model('Attempt', attemptSchema),
  Answer: model('Answer', answerSchema),
  Violation: model('Violation', violationSchema),
  Snapshot: model('Snapshot', snapshotSchema),
  AuditLog: model('AuditLog', auditLogSchema, 'audit_logs'),
};
