const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const question = require('../controllers/questionController');

router.use(protect, allowRoles('teacher', 'admin'));

// Question banks
router.get('/', question.getBanks);
router.post('/', question.createBank);
router.patch('/:id', question.updateBank);
router.delete('/:id', question.deleteBank);

// Questions
router.get('/:id/questions', question.getQuestions);
router.post('/:id/questions', question.addQuestion);
router.patch('/questions/:questionId', question.updateQuestion);
router.delete('/questions/:questionId', question.deleteQuestion);

module.exports = router;
