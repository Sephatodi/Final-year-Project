// src/routes/riderRoutes.js - Rider/Field Agent upload routes
const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validation');
const upload = require('../middleware/uploads');
const riderController = require('../controllers/riderController');

// Public routes (no authentication required for code verification)

// Verify upload code
router.post(
  '/verify-code',
  [
    body('code').isString().trim().isLength({ min: 4, max: 20 }).withMessage('Code must be 4-20 characters')
  ],
  validate,
  riderController.verifyCode
);

// Get code details (public)
router.get(
  '/code/:code',
  [
    param('code').isString().trim().isLength({ min: 4, max: 20 })
  ],
  validate,
  riderController.getCodeDetails
);

// Upload photos with code (multipart form data)
router.post(
  '/upload',
  upload.array('files', 10),
  riderController.uploadPhotos
);

// Get upload history for a code (requires code verification)
router.get(
  '/history/:code',
  [
    param('code').isString().trim().isLength({ min: 4, max: 20 })
  ],
  validate,
  riderController.getUploadHistory
);

module.exports = router;