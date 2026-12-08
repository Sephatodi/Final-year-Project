/**
 * riderController.js - Rider/Field Agent controller for FarmAID
 * Handles photo uploads with access codes
 */

const { asyncHandler } = require('../utils/helpers');
const { AppError, ERROR_CODES } = require('../utils/constants');
const { pgPool } = require('../config/database');
const logger = require('../utils/logger');
const { sendNotification } = require('../services/notificationService');
const { AuditLog } = require('../models');

// In-memory store for upload codes (in production, use database)
// This mirrors the admin controller's upload codes
const uploadCodesStore = new Map();

// Initialize with some demo codes
uploadCodesStore.set('FARM2024', {
  id: 'code_1',
  code: 'FARM2024',
  description: 'Main collection upload code for field agents',
  expiresAt: new Date('2024-12-31T23:59:59Z'),
  maxUploads: 50,
  usedUploads: 12,
  allowedCollections: ['our-collection', 'success-stories'],
  status: 'active',
  createdBy: 'admin_1',
  createdAt: new Date('2024-01-01T00:00:00Z')
});

uploadCodesStore.set('RIDER001', {
  id: 'code_2',
  code: 'RIDER001',
  description: 'Code for Rider John - livestock photography',
  expiresAt: new Date('2024-06-30T23:59:59Z'),
  maxUploads: 20,
  usedUploads: 20,
  allowedCollections: ['our-collection'],
  status: 'used',
  createdBy: 'admin_1',
  createdAt: new Date('2024-01-15T00:00:00Z')
});

uploadCodesStore.set('DEMO2024', {
  id: 'code_3',
  code: 'DEMO2024',
  description: 'Demo code for testing',
  expiresAt: new Date('2025-12-31T23:59:59Z'),
  maxUploads: 100,
  usedUploads: 5,
  allowedCollections: ['our-collection', 'success-stories', 'field-reports'],
  status: 'active',
  createdBy: 'admin_1',
  createdAt: new Date('2024-01-01T00:00:00Z')
});

/**
 * Verify an upload access code
 */
exports.verifyCode = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const upperCode = code.toUpperCase();

  const codeData = uploadCodesStore.get(upperCode);

  if (!codeData) {
    return res.json({
      success: true,
      valid: false,
      message: 'Invalid access code'
    });
  }

  // Check if code is expired
  if (new Date(codeData.expiresAt) < new Date()) {
    return res.json({
      success: true,
      valid: false,
      message: 'Access code has expired'
    });
  }

  // Check if code is revoked
  if (codeData.status === 'revoked') {
    return res.json({
      success: true,
      valid: false,
      message: 'Access code has been revoked'
    });
  }

  // Check if max uploads reached
  if (codeData.usedUploads >= codeData.maxUploads) {
    return res.json({
      success: true,
      valid: false,
      message: 'Maximum uploads reached for this code'
    });
  }

  // Code is valid
  res.json({
    success: true,
    valid: true,
    message: 'Code verified successfully',
    data: {
      code: codeData.code,
      description: codeData.description,
      maxUploads: codeData.maxUploads,
      usedUploads: codeData.usedUploads,
      uploadsRemaining: codeData.maxUploads - codeData.usedUploads,
      allowedCollections: codeData.allowedCollections,
      expiresAt: codeData.expiresAt
    }
  });
});

/**
 * Get code details (public info)
 */
exports.getCodeDetails = asyncHandler(async (req, res) => {
  const { code } = req.params;
  const upperCode = code.toUpperCase();

  const codeData = uploadCodesStore.get(upperCode);

  if (!codeData) {
    throw new AppError('Code not found', 404, ERROR_CODES.CODE_NOT_FOUND);
  }

  // Return limited public info
  res.json({
    success: true,
    data: {
      code: codeData.code,
      description: codeData.description,
      maxUploads: codeData.maxUploads,
      usedUploads: codeData.usedUploads,
      uploadsRemaining: Math.max(0, codeData.maxUploads - codeData.usedUploads),
      allowedCollections: codeData.allowedCollections,
      expiresAt: codeData.expiresAt,
      status: codeData.status
    }
  });
});

/**
 * Upload photos with access code
 */
exports.uploadPhotos = asyncHandler(async (req, res) => {
  const { code, title, description, location, tags, collection } = req.body;
  const files = req.files;

  if (!files || files.length === 0) {
    throw new AppError('No files uploaded', 400, ERROR_CODES.NO_FILES_UPLOADED);
  }

  if (!title || !title.trim()) {
    throw new AppError('Title is required', 400, ERROR_CODES.MISSING_REQUIRED_FIELD);
  }

  const upperCode = code.toUpperCase();
  const codeData = uploadCodesStore.get(upperCode);

  if (!codeData) {
    throw new AppError('Invalid access code', 401, ERROR_CODES.INVALID_CODE);
  }

  // Validate code
  if (new Date(codeData.expiresAt) < new Date()) {
    throw new AppError('Access code has expired', 401, ERROR_CODES.CODE_EXPIRED);
  }

  if (codeData.status === 'revoked') {
    throw new AppError('Access code has been revoked', 401, ERROR_CODES.CODE_REVOKED);
  }

  if (codeData.usedUploads >= codeData.maxUploads) {
    throw new AppError('Maximum uploads reached for this code', 400, ERROR_CODES.UPLOAD_LIMIT_REACHED);
  }

  // Validate collection
  if (collection && !codeData.allowedCollections.includes(collection)) {
    throw new AppError(`This code does not allow uploads to ${collection} collection`, 403, ERROR_CODES.COLLECTION_NOT_ALLOWED);
  }

  const targetCollection = collection || codeData.allowedCollections[0] || 'our-collection';

  // Process uploaded files
  const uploadedMedia = [];
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
  const maxFileSize = 10 * 1024 * 1024; // 10MB

  for (const file of files) {
    // Validate file type
    if (!allowedTypes.includes(file.mimetype)) {
      throw new AppError(`${file.originalname}: Only JPEG, PNG, WebP, and HEIC images are allowed`, 400, ERROR_CODES.INVALID_FILE_TYPE);
    }

    // Validate file size
    if (file.size > maxFileSize) {
      throw new AppError(`${file.originalname}: File size must be less than 10MB`, 400, ERROR_CODES.FILE_TOO_LARGE);
    }

    // In production, save file to storage (S3, local, etc.)
    // For now, create a mock URL
    const fileUrl = `${process.env.BASE_URL || 'http://localhost:3000'}/uploads/${file.filename}`;

    const mediaItem = {
      id: 'media_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
      filename: file.filename,
      originalName: file.originalname,
      path: file.path,
      url: fileUrl,
      size: file.size,
      mimetype: file.mimetype,
      title: title.trim(),
      description: description?.trim() || '',
      location: location?.trim() || '',
      tags: tags ? tags.split(',').map(t => t.trim()).filter(t => t) : [],
      collection: targetCollection,
      status: 'pending', // Requires admin approval
      uploadedBy: `rider_${upperCode}`,
      uploadCode: upperCode,
      uploadedAt: new Date()
    };

    uploadedMedia.push(mediaItem);

    // In production, save to database
    // await saveMediaMetadata(mediaItem);
  }

  // Update code usage
  codeData.usedUploads += files.length;
  uploadCodesStore.set(upperCode, codeData);

  // Log the upload
  await AuditLog.create({
    userId: `rider_${upperCode}`,
    action: 'RIDER_UPLOAD',
    resource: 'media',
    details: { 
      code: upperCode, 
      fileCount: files.length, 
      collection: targetCollection,
      files: uploadedMedia.map(f => f.id)
    },
    ipAddress: req.ip,
    userAgent: req.get('User-Agent')
  });

  // Notify admins of new uploads
  try {
    // In production, notify admin users
    // await sendNotification('admin_group', { ... });
  } catch (notifyErr) {
    logger.warn('Failed to notify admins of new upload:', notifyErr);
  }

  res.status(201).json({
    success: true,
    data: uploadedMedia,
    message: `${files.length} photo(s) uploaded successfully and pending admin review`,
    codeInfo: {
      code: codeData.code,
      uploadsRemaining: codeData.maxUploads - codeData.usedUploads
    }
  });
});

/**
 * Get upload history for a code
 */
exports.getUploadHistory = asyncHandler(async (req, res) => {
  const { code } = req.params;
  const upperCode = code.toUpperCase();

  const codeData = uploadCodesStore.get(upperCode);

  if (!codeData) {
    throw new AppError('Code not found', 404, ERROR_CODES.CODE_NOT_FOUND);
  }

  // In production, fetch from database
  // For now, return mock history
  const mockHistory = [
    {
      id: 'upload_1',
      code: upperCode,
      files: [
        { id: 'media_1', filename: 'cattle-01.jpg', title: 'Healthy Cattle', status: 'approved', uploadedAt: '2024-01-15T10:30:00Z' },
        { id: 'media_2', filename: 'cattle-02.jpg', title: 'Grazing Herd', status: 'approved', uploadedAt: '2024-01-15T10:35:00Z' }
      ],
      uploadedAt: '2024-01-15T10:30:00Z',
      status: 'approved'
    },
    {
      id: 'upload_2',
      code: upperCode,
      files: [
        { id: 'media_3', filename: 'goats-01.jpg', title: 'Boer Goats', status: 'pending', uploadedAt: '2024-01-20T14:20:00Z' }
      ],
      uploadedAt: '2024-01-20T14:20:00Z',
      status: 'pending'
    }
  ];

  res.json({
    success: true,
    data: mockHistory,
    codeInfo: {
      code: codeData.code,
      totalUploads: codeData.usedUploads,
      maxUploads: codeData.maxUploads,
      uploadsRemaining: codeData.maxUploads - codeData.usedUploads
    }
  });
});

module.exports = uploadCodesStore; // Export for admin controller to access