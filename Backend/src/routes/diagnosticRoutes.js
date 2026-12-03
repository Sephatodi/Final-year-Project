const express = require('express');
const router = express.Router();
const { body, query } = require('express-validator');
const { protect } = require('../middleware/auth');
const {
  analyzeDiagnosticCase,
  getDiagnosticHistory,
  getDiagnosticById,
  getVeterinaryKnowledgeStats,
  searchVeterinaryKnowledge
} = require('../controllers/diagnosticController');

router.use(protect); // All diagnostic routes require authentication

// Diagnostic analysis endpoint
router.post('/analyze', [
  body('species').isIn(['cattle', 'goats', 'sheep', 'poultry', 'pigs', 'camels', 'donkeys']).withMessage('Invalid species'),
  body('ageGroup').optional().isIn(['young', 'adult', 'mixed']),
  body('symptoms').optional().isArray(),
  body('symptoms.*').optional().isString(),
  body('freeText').optional().isString(),
  body('region').optional().isString(),
  body('season').optional().isIn(['wet', 'dry', 'transition']),
  body('herdSize').optional().isInt({ min: 1 }),
  body('affectedCount').optional().isInt({ min: 0 }),
  body('durationDays').optional().isInt({ min: 0 }),
  body('images').optional().isArray(),
  body('images.*.url').optional().isURL(),
  body('images.*.view').optional().isIn(['close_up', 'wide_angle', 'oral_open', 'foot_lifted', 'ventral', 'lateral', 'dorsal']),
  body('images.*.qualityScore').optional().isFloat({ min: 0, max: 1 }),
  body('images.*.description').optional().isString()
], analyzeDiagnosticCase);

// Get diagnostic history for current user
router.get('/history', [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('species').optional().isIn(['cattle', 'goats', 'sheep', 'poultry', 'pigs'])
], getDiagnosticHistory);

// Get specific diagnostic result
router.get('/:id', getDiagnosticById);

// Veterinary knowledge base stats (admin/expert)
router.get('/knowledge/stats', getVeterinaryKnowledgeStats);

// Search veterinary knowledge base
router.get('/knowledge/search', [
  query('q').notEmpty().withMessage('Query parameter q is required'),
  query('species').optional().isIn(['cattle', 'goats', 'sheep', 'poultry', 'pigs']),
  query('chunkTypes').optional().isString(),
  query('topK').optional().isInt({ min: 1, max: 50 })
], searchVeterinaryKnowledge);

module.exports = router;