/**
 * Veterinary RAG Service
 * =====================
 * Hybrid vector + keyword search for disease card retrieval.
 * Supports pgvector (PostgreSQL), with fallback to in-memory search.
 */

const { pool } = require('../config/database');
const fs = require('fs');
const path = require('path');

class VeterinaryRAGService {
  constructor() {
    this.initialized = false;
    this.cardsCache = new Map(); // cardId -> full card
    this.chunksCache = []; // For in-memory fallback
    this.embeddingDim = 768; // Adjust based on embedding model
  }

  /**
   * Initialize the service - load chunks from JSONL or database
   */
  async initialize() {
    if (this.initialized) return;

    try {
      // Try to load from processed data directory
      const dataDir = path.join(__dirname, '../../data/processed');
      const chunksFile = path.join(dataDir, 'all_chunks.jsonl');
      const cardsFile = path.join(dataDir, 'all_disease_cards.jsonl');

      if (fs.existsSync(chunksFile)) {
        await this._loadFromJSONL(chunksFile, cardsFile);
        console.log(`✅ Veterinary RAG loaded: ${this.chunksCache.length} chunks, ${this.cardsCache.size} cards`);
      } else {
        console.log('⚠️ No processed veterinary data found. Run parse_veterinary_manuals.py first.');
        // Create empty pgvector table if using PostgreSQL
        await this._ensurePgVectorTable();
      }

      this.initialized = true;
    } catch (error) {
      console.error('Failed to initialize Veterinary RAG:', error);
      // Don't throw - allow fallback to rule-based system
      this.initialized = true;
    }
  }

  async _loadFromJSONL(chunksFile, cardsFile) {
    // Load chunks
    const chunksContent = fs.readFileSync(chunksFile, 'utf-8');
    this.chunksCache = chunksContent.trim().split('\n').map(line => JSON.parse(line));

    // Load full cards for detailed retrieval
    if (fs.existsSync(cardsFile)) {
      const cardsContent = fs.readFileSync(cardsFile, 'utf-8');
      const cards = cardsContent.trim().split('\n').map(line => JSON.parse(line));
      for (const card of cards) {
        this.cardsCache.set(card.cardId, card);
      }
    }

    // Also try to load into pgvector if database available
    await this._loadIntoPgVector();
  }

  async _ensurePgVectorTable() {
    try {
      await pool.query(`
        CREATE EXTENSION IF NOT EXISTS vector;
        CREATE TABLE IF NOT EXISTS veterinary_chunks (
          id UUID PRIMARY KEY,
          card_id UUID NOT NULL,
          chunk_type VARCHAR(50) NOT NULL,
          text TEXT NOT NULL,
          metadata JSONB NOT NULL,
          embedding vector(${this.embeddingDim}),
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_card_id ON veterinary_chunks(card_id);
        CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_type ON veterinary_chunks(chunk_type);
        CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_embedding ON veterinary_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
      `);
      console.log('✅ pgvector table ready');
    } catch (error) {
      console.log('ℹ️ pgvector not available, using in-memory search');
    }
  }

  async _loadIntoPgVector() {
    try {
      // Check if already loaded
      const countResult = await pool.query('SELECT COUNT(*) FROM veterinary_chunks');
      if (parseInt(countResult.rows[0].count) > 0) {
        console.log('✅ Veterinary chunks already in pgvector');
        return;
      }

      // Generate embeddings and insert
      // Note: In production, use a proper embedding model (e.g., sentence-transformers, OpenAI, Gemini)
      console.log('📥 Loading veterinary chunks into pgvector...');

      for (const chunk of this.chunksCache) {
        const embedding = await this._generateEmbedding(chunk.text);
        await pool.query(
          `INSERT INTO veterinary_chunks (id, card_id, chunk_type, text, metadata, embedding)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO NOTHING`,
          [
            chunk.id,
            chunk.card_id,
            chunk.chunk_type,
            chunk.text,
            JSON.stringify(chunk.metadata),
            `[${embedding.join(',')}]`
          ]
        );
      }
      console.log(`✅ Loaded ${this.chunksCache.length} chunks into pgvector`);
    } catch (error) {
      console.log('ℹ️ Could not load into pgvector, using in-memory:', error.message);
    }
  }

  /**
   * Generate embedding for text (placeholder - replace with real embedding model)
   */
  async _generateEmbedding(text) {
    // TODO: Replace with actual embedding model
    // Options: sentence-transformers (Python), OpenAI embeddings, Gemini embeddings, Cohere
    // For now, return deterministic hash-based vector for testing
    const hash = this._hashString(text);
    const vec = new Array(this.embeddingDim).fill(0);
    for (let i = 0; i < this.embeddingDim; i++) {
      vec[i] = Math.sin(hash + i * 0.1) * 0.5 + 0.5;
    }
    // Normalize
    const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
    return vec.map(v => v / norm);
  }

  _hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash);
  }

  /**
   * Hybrid search: vector similarity + keyword matching
   */
  async search(query, options = {}) {
    await this.initialize();

    const {
      species = null,
      chunkTypes = ['summary', 'visual_lesions', 'clinical_signs', 'differentials', 'treatment', 'biosecurity_alert', 'farmer_actions'],
      topK = 10,
      minScore = 0.3,
      season = null,
      region = null
    } = options;

    // Build filter
    const filters = [];
    const params = [];
    let paramIndex = 1;

    if (species) {
      filters.push(`metadata->>'species' @> $${paramIndex}`);
      params.push(JSON.stringify([species]));
      paramIndex++;
    }

    if (chunkTypes.length > 0) {
      filters.push(`chunk_type = ANY($${paramIndex})`);
      params.push(chunkTypes);
      paramIndex++;
    }

    // Try pgvector first
    try {
      const embedding = await this._generateEmbedding(query);
      const vectorStr = `[${embedding.join(',')}]`;

      let sql = `
        SELECT id, card_id, chunk_type, text, metadata,
               1 - (embedding <=> $${paramIndex}::vector) AS similarity
        FROM veterinary_chunks
      `;
      params.push(vectorStr);
      paramIndex++;

      if (filters.length > 0) {
        sql += ` WHERE ${filters.join(' AND ')}`;
      }

      sql += ` ORDER BY similarity DESC LIMIT $${paramIndex}`;
      params.push(topK * 2); // Get more for reranking

      const result = await pool.query(sql, params);
      let chunks = result.rows.map(row => ({
        ...row,
        similarity: parseFloat(row.similarity)
      }));

      // Rerank with keyword boost
      chunks = this._rerankWithKeywords(chunks, query);
      return chunks.slice(0, topK);
    } catch (error) {
      console.log('pgvector search failed, using in-memory:', error.message);
      return this._inMemorySearch(query, { species, chunkTypes, topK, minScore });
    }
  }

  /**
   * In-memory fallback search using cosine similarity
   */
  _inMemorySearch(query, options) {
    const { species, chunkTypes, topK, minScore } = options;
    const queryEmbedding = this._generateEmbeddingSync(query);
    const queryKeywords = this._extractKeywords(query);

    let candidates = this.chunksCache;

    // Filter by chunk type
    if (chunkTypes.length > 0) {
      candidates = candidates.filter(c => chunkTypes.includes(c.chunk_type));
    }

    // Filter by species
    if (species) {
      candidates = candidates.filter(c =>
        c.metadata.species && c.metadata.species.includes(species)
      );
    }

    // Score each chunk
    const scored = candidates.map(chunk => {
      const chunkEmbedding = this._generateEmbeddingSync(chunk.text);
      const vectorScore = this._cosineSimilarity(queryEmbedding, chunkEmbedding);
      const keywordScore = this._keywordOverlap(queryKeywords, this._extractKeywords(chunk.text));
      const combinedScore = 0.7 * vectorScore + 0.3 * keywordScore;

      return { ...chunk, similarity: combinedScore };
    });

    // Filter and sort
    return scored
      .filter(c => c.similarity >= minScore)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }

  _generateEmbeddingSync(text) {
    const hash = this._hashString(text);
    const vec = new Array(this.embeddingDim).fill(0);
    for (let i = 0; i < this.embeddingDim; i++) {
      vec[i] = Math.sin(hash + i * 0.1) * 0.5 + 0.5;
    }
    const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
    return vec.map(v => v / norm);
  }

  _cosineSimilarity(a, b) {
    let dot = 0, normA = 0, normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  _extractKeywords(text) {
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those']);
    return text.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w));
  }

  _keywordOverlap(queryKeywords, chunkKeywords) {
    if (queryKeywords.length === 0 || chunkKeywords.length === 0) return 0;
    const querySet = new Set(queryKeywords);
    const overlap = chunkKeywords.filter(k => querySet.has(k)).length;
    return overlap / Math.max(queryKeywords.length, chunkKeywords.length);
  }

  _rerankWithKeywords(chunks, query) {
    const queryKeywords = this._extractKeywords(query);
    return chunks.map(chunk => {
      const chunkKeywords = this._extractKeywords(chunk.text);
      const keywordBoost = this._keywordOverlap(queryKeywords, chunkKeywords) * 0.1;
      return { ...chunk, similarity: Math.min(1.0, chunk.similarity + keywordBoost) };
    }).sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Get full disease card by ID
   */
  async getCard(cardId) {
    await this.initialize();

    // Check cache first
    if (this.cardsCache.has(cardId)) {
      return this.cardsCache.get(cardId);
    }

    // Try database
    try {
      const result = await pool.query(
        'SELECT * FROM veterinary_cards WHERE card_id = $1',
        [cardId]
      );
      if (result.rows.length > 0) {
        return result.rows[0];
      }
    } catch (error) {
      // Table might not exist
    }

    return null;
  }

  /**
   * Get multiple full cards by IDs
   */
  async getCards(cardIds) {
    const cards = [];
    for (const id of cardIds) {
      const card = await this.getCard(id);
      if (card) cards.push(card);
    }
    return cards;
  }

  /**
   * Search specifically for visual lesion matches (for image-based retrieval)
   */
  async searchVisualLesions(visionDescription, species = null, topK = 5) {
    // Enhance query with vision-specific terms
    const enhancedQuery = `visual lesions ${visionDescription} morphology location`;
    return this.search(enhancedQuery, {
      species,
      chunkTypes: ['visual_lesions', 'summary'],
      topK
    });
  }

  /**
   * Search for differential diagnoses
   */
  async searchDifferentials(diseaseName, species = null, topK = 5) {
    const query = `differential diagnosis ${diseaseName} distinguishing features`;
    return this.search(query, {
      species,
      chunkTypes: ['differentials', 'summary'],
      topK
    });
  }

  /**
   * Search for treatment protocols
   */
  async searchTreatment(diseaseName, species = null) {
    const query = `treatment protocol ${diseaseName} supportive care medication`;
    return this.search(query, {
      species,
      chunkTypes: ['treatment', 'summary'],
      topK: 3
    });
  }

  /**
   * Search for biosecurity alerts (notifiable diseases)
   */
  async searchAlerts(species = null) {
    const query = 'notifiable disease emergency biosecurity alert';
    return this.search(query, {
      species,
      chunkTypes: ['biosecurity_alert', 'summary'],
      topK: 10
    });
  }

  /**
   * Search for farmer action cards
   */
  async searchFarmerActions(actionType, species = null) {
    const query = `farmer action ${actionType} isolation restraint dipping drenching injection`;
    return this.search(query, {
      species,
      chunkTypes: ['farmer_actions', 'summary'],
      topK: 5
    });
  }

  /**
   * Get statistics about the knowledge base
   */
  async getStats() {
    await this.initialize();

    const stats = {
      totalChunks: this.chunksCache.length,
      totalCards: this.cardsCache.size,
      byChunkType: {},
      bySpecies: {},
      bySource: {}
    };

    for (const chunk of this.chunksCache) {
      stats.byChunkType[chunk.chunk_type] = (stats.byChunkType[chunk.chunk_type] || 0) + 1;
      if (chunk.metadata.species) {
        for (const s of chunk.metadata.species) {
          stats.bySpecies[s] = (stats.bySpecies[s] || 0) + 1;
        }
      }
      if (chunk.metadata.source) {
        stats.bySource[chunk.metadata.source] = (stats.bySource[chunk.metadata.source] || 0) + 1;
      }
    }

    return stats;
  }
}

module.exports = new VeterinaryRAGService();