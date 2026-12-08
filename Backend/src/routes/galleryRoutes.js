// src/routes/galleryRoutes.js - Public Gallery/Collection routes
const express = require('express');
const router = express.Router();
const { query, param } = require('express-validator');
const { validate } = require('../middleware/validation');
const galleryController = require('../controllers/galleryController');

// Public routes (no authentication required)

// Get gallery/collection items
router.get(
  '/',
  [
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 50 }).toInt(),
    query('collection').optional().isIn(['our-collection', 'success-stories', 'field-reports']),
    query('type').optional().isString(),
    query('search').optional().isString().trim(),
    query('status').optional().isIn(['approved', 'pending', 'rejected']).default('approved')
  ],
  validate,
  galleryController.getGallery
);

// Get available collections
router.get('/collections', galleryController.getCollections);

// Get single gallery item
router.get(
  '/:id',
  [
    param('id').isString().trim()
  ],
  validate,
  galleryController.getGalleryItem
);

// Increment view count
router.post(
  '/:id/view',
  [
    param('id').isString().trim()
  ],
  validate,
  galleryController.incrementViews
);

// Like a gallery item
router.post(
  '/:id/like',
  [
    param('id').isString().trim()
  ],
  validate,
  galleryController.likeItem
);

// Share a gallery item
router.post(
  '/:id/share',
  [
    param('id').isString().trim()
  ],
  validate,
  galleryController.shareItem
);

module.exports = router;