const { Course, Enrollment } = require('../models');
const { ApiError, pick, requireStrings, randomCode } = require('../shared/utils');
const { ownedCourse } = require('../services/access');
const audit = require('../services/audit');

exports.create = async (req, res) => {
  requireStrings(req.body, ['title', 'code']);
  // Retry on the (unlikely) chance that the 6-character join code is already taken
  for (let i = 0; ; i++) {
    try {
      const course = await Course.create({
        ...pick(req.body, ['title', 'code', 'departmentId']),
        joinCode: randomCode(6),
        teacherId: req.user._id,
      });
      await audit(req.user, 'course.create', course._id);
      return res.status(201).json(course);
    } catch (err) {
      if (err.code !== 11000 || i >= 4) throw err;
    }
  }
};

exports.mine = async (req, res) => {
  if (req.user.role === 'student') {
    const rows = await Enrollment.find({ userId: req.user._id }).populate('courseId', 'title code teacherId');
    return res.json(rows.map((r) => r.courseId).filter(Boolean));
  }
  res.json(await Course.find(req.user.role === 'teacher' ? { teacherId: req.user._id } : {}));
};

exports.join = async (req, res) => {
  requireStrings(req.body, ['joinCode']);
  const course = await Course.findOne({ joinCode: req.body.joinCode.trim().toUpperCase() });
  if (!course) throw new ApiError(404, 'No course with that join code');
  if (await Enrollment.exists({ userId: req.user._id, courseId: course._id })) {
    throw new ApiError(409, 'You are already enrolled in this course');
  }
  await Enrollment.create({ userId: req.user._id, courseId: course._id, section: req.body.section });
  res.status(201).json({ courseId: course._id, title: course.title, code: course.code });
};

exports.roster = async (req, res) => {
  const course = await ownedCourse(req.user, req.params.id);
  res.json(await Enrollment.find({ courseId: course._id }).populate('userId', 'name email rollNo'));
};
