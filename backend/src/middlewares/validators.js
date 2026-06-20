const { body } = require('express-validator');

const validateQuestionSubmit = [
  body('question_text')
    .trim()
    .notEmpty()
    .withMessage('Question text cannot be empty'),
  body('session_id').optional().isString(),
  body('email').optional().isEmail().withMessage('Invalid email format'),
];

const validateFAQApproval = [
  body('canonical_question')
    .trim()
    .notEmpty()
    .withMessage('Canonical question is required'),
  body('answer_text')
    .trim()
    .notEmpty()
    .withMessage('Answer text is required'),
  body('section_id')
    .trim()
    .notEmpty()
    .withMessage('Section ID is required'),
  body('section_title')
    .trim()
    .notEmpty()
    .withMessage('Section title is required'),
  body('admin_username').optional().isString().default('admin'),
];

const validateFAQReject = [
  body('admin_username').optional().isString().default('admin'),
];

module.exports = {
  validateQuestionSubmit,
  validateFAQApproval,
  validateFAQReject,
};
