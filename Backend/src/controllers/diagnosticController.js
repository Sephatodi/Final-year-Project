const { v4: uuidv4 } = require('uuid');
const { pool } = require('../config/database');
const aiDiagnosticService = require('../services/aiDiagnosticService');
const veterinaryRAG = require('../services/veterinaryRAGService');
const { AppError } = require('../middleware/errorHandler');

/**
 * Analyze a diagnostic case using RAG-grounded AI
 * POST /api/diagnostic/analyze
 */
async function analyzeDiagnosticCase(req, res, next) {
  try {
    const userId = req.user.id;
    const farmerInput = req.body;
    const images = farmerInput.images || [];

    // Validate required fields
    if (!farmerInput.species) {
      throw new AppError('Species is required', 400);
    }

    // Run diagnostic analysis
    const diagnosis = await aiDiagnosticService.analyzeCase(farmerInput, images);

    // Save diagnostic record to database
    const diagnosticId = uuidv4();
    await pool.query(
      `INSERT INTO diagnostic_records (
        id, user_id, species, symptoms, free_text, region, season,
        herd_size, affected_count, duration_days, images, result, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())`,
      [
        diagnosticId,
        userId,
        farmerInput.species,
        JSON.stringify(farmerInput.symptoms || []),
        farmerInput.freeText || '',
        farmerInput.region || null,
        farmerInput.season || null,
        farmerInput.herdSize || null,
        farmerInput.affectedCount || null,
        farmerInput.durationDays || null,
        JSON.stringify(images),
        JSON.stringify(diagnosis)
      ]
    );

    // Return result with diagnostic ID
    res.status(200).json({
      success: true,
      diagnosticId,
      ...diagnosis
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get diagnostic history for current user
 * GET /api/diagnostic/history
 */
async function getDiagnosticHistory(req, res, next) {
  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = (page - 1) * limit;
    const species = req.query.species;

    let query = `
      SELECT id, species, symptoms, free_text, region, season,
             herd_size, affected_count, duration_days,
             result->>'disclaimer' as disclaimer,
             result->'differentials' as differentials,
             result->'metadata' as metadata,
             created_at
      FROM diagnostic_records
      WHERE user_id = $1
    `;
    const params = [userId];

    if (species) {
      query += ` AND species = $2`;
      params.push(species);
    }

    query += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);

    // Get total count
    let countQuery = `SELECT COUNT(*) FROM diagnostic_records WHERE user_id = $1`;
    const countParams = [userId];
    if (species) {
      countQuery += ` AND species = $2`;
      countParams.push(species);
    }
    const countResult = await pool.query(countQuery, countParams);

    res.status(200).json({
      success: true,
      data: result.rows,
      pagination: {
        page,
        limit,
        total: parseInt(countResult.rows[0].count),
        pages: Math.ceil(countResult.rows[0].count / limit)
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get specific diagnostic result by ID
 * GET /api/diagnostic/:id
 */
async function getDiagnosticById(req, res, next) {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const result = await pool.query(
      `SELECT * FROM diagnostic_records WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Diagnostic record not found', 404);
    }

    res.status(200).json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get veterinary knowledge base statistics
 * GET /api/diagnostic/knowledge/stats
 */
async function getVeterinaryKnowledgeStats(req, res, next) {
  try {
    const stats = await veterinaryRAG.getStats();

    // Also get database stats if available
    let dbStats = {};
    try {
      const cardsResult = await pool.query('SELECT COUNT(*) FROM veterinary_cards');
      const chunksResult = await pool.query('SELECT COUNT(*) FROM veterinary_chunks');
      const speciesResult = await pool.query(`
        SELECT species, COUNT(*) as count
        FROM veterinary_cards, jsonb_array_elements_text(species) as species
        GROUP BY species
      `);
      const sourceResult = await pool.query(`
        SELECT source_document, COUNT(*) as count
        FROM veterinary_cards
        GROUP BY source_document
      `);

      dbStats = {
        totalCards: parseInt(cardsResult.rows[0].count),
        totalChunks: parseInt(chunksResult.rows[0].count),
        bySpecies: {},
        bySource: {}
      };

      for (const row of speciesResult.rows) {
        dbStats.bySpecies[row.species] = parseInt(row.count);
      }
      for (const row of sourceResult.rows) {
        dbStats.bySource[row.source_document] = parseInt(row.count);
      }
    } catch (e) {
      // Tables might not exist yet
    }

    res.status(200).json({
      success: true,
      data: {
        inMemory: stats,
        database: dbStats
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Search veterinary knowledge base directly
 * GET /api/diagnostic/knowledge/search
 */
async function searchVeterinaryKnowledge(req, res, next) {
  try {
    const query = req.query.q;
    const species = req.query.species;
    const chunkTypes = req.query.chunkTypes ? req.query.chunkTypes.split(',') : null;
    const topK = parseInt(req.query.topK) || 10;

    if (!query) {
      throw new AppError('Query parameter q is required', 400);
    }

    const results = await veterinaryRAG.search(query, {
      species,
      chunkTypes,
      topK
    });

    res.status(200).json({
      success: true,
      data: results
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  analyzeDiagnosticCase,
  getDiagnosticHistory,
  getDiagnosticById,
  getVeterinaryKnowledgeStats,
  searchVeterinaryKnowledge
};