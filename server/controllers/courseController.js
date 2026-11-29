// US-02: courses and join codes
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const { httpError, getMyCourse, addAuditLog } = require('../utils/helpers');

// 6 random characters like K7PQ2M
function createJoinCode() {
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += characters[Math.floor(Math.random() * characters.length)];
  }
  return code;
}

async function createCourse(req, res) {
  const { title, code, departmentId } = req.body;
  const course = await Course.create({
    title, code, departmentId, teacherId: req.user._id, joinCode: createJoinCode(),
  });
  await addAuditLog(req.user, `created course ${course.code}`);
  res.status(201).json(course);
}

// Teacher sees own courses, student sees joined courses
async function getMyCourses(req, res) {
  if (req.user.role === 'student') {
    const enrollments = await Enrollment.find({ userId: req.user._id }).populate('courseId', 'title code');
    return res.json(enrollments.map((enrollment) => enrollment.courseId));
  }
  if (req.user.role === 'teacher') {
    return res.json(await Course.find({ teacherId: req.user._id }));
  }
  res.json(await Course.find()); // admin
}

async function joinCourse(req, res) {
  const joinCode = String(req.body.joinCode || '').toUpperCase();
  const course = await Course.findOne({ joinCode });
  if (!course) throw httpError(404, 'Wrong join code');

  const already = await Enrollment.findOne({ userId: req.user._id, courseId: course._id });
  if (already) throw httpError(409, 'You already joined this course');

  await Enrollment.create({ userId: req.user._id, courseId: course._id });
  res.status(201).json({ message: `Joined ${course.title}`, courseId: course._id });
}

// List of students in a course
async function getRoster(req, res) {
  const course = await getMyCourse(req.user, req.params.id);
  const enrollments = await Enrollment.find({ courseId: course._id }).populate('userId', 'name email rollNo');
  res.json(enrollments);
}

module.exports = { createCourse, getMyCourses, joinCourse, getRoster };
