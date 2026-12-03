/**
 * Veterinary RAG Retrieval Service
 * ================================
 * Hybrid vector + keyword search over the merged veterinary knowledge base.
 * Supports pgvector (PostgreSQL) with in-memory fallback.
 *
 * Usage:
 *   const rag = require('./veterinaryRAGService');
 *   const results = await rag.search('fever blisters mouth cattle', { species: 'cattle' });
 */

const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');

class VeterinaryRAGService {
  constructor() {
    this.initialized = false;
    this.cardsCache = new Map();    // cardId -> full card
    this.chunksCache = [];           // array of chunks
    this.embeddingDim = 768;
    this.chunkIndex = new Map();     // chunkId -> chunk
  }

  async initialize() {
    if (this.initialized) return;

    const dataDir = path.join(__dirname, '../../data/processed');
    const cardsFile = path.join(dataDir, 'veterinaryKnowledgeBase.json');
    const chunksFile = path.join(dataDir, 'veterinaryChunks.json');

    if (fs.existsSync(cardsFile)) {
      const cardsData = JSON.parse(fs.readFileSync(cardsFile, 'utf-8'));
      for (const card of cardsData.cards) {
        this.cardsCache.set(card.id, card);
      }
    }

    if (fs.existsSync(chunksFile)) {
      const chunksData = JSON.parse(fs.readFileSync(chunksFile, 'utf-8'));
      this.chunksCache = chunksData;
      for (const chunk of chunksData) {
        this.chunkIndex.set(chunk.id, chunk);
      }
    }

    console.log(`✅ Veterinary RAG loaded: ${this.cardsCache.size} cards, ${this.chunksCache.length} chunks`);
    this.initialized = true;
  }

  /**
   * Hybrid search: combines vector similarity (pgvector) with keyword matching
   * Falls back to in-memory TF-IDF style search if pgvector unavailable
   */
  async search(query, options = {}) {
    await this.initialize();

    const {
      species = null,
      chunkTypes = null,       // filter by chunk type: 'summary', 'visual_lesions', etc.
      cardType = null,         // 'disease' or 'procedure'
      topK = 10,
      minScore = 0.2,
      includeCards = true      // include full card data in results
    } = options;

    // Try pgvector first
    try {
      return await this._pgvectorSearch(query, { species, chunkTypes, cardType, topK, minScore, includeCards });
    } catch (err) {
      console.log('ℹ️ pgvector unavailable, using in-memory search');
      return this._inMemorySearch(query, { species, chunkTypes, cardType, topK, minScore, includeCards });
    }
  }

  async _pgvectorSearch(query, options) {
    const { species, chunkTypes, cardType, topK, minScore, includeCards } = options;

    const embedding = await this._generateEmbedding(query);
    const vectorStr = `[${embedding.join(',')}]`;

    const filters = [];
    const params = [vectorStr];
    let idx = 2;

    if (species) {
      filters.push(`metadata->'species' @> $${idx}::jsonb`);
      params.push(JSON.stringify(species));
      idx++;
    }
    if (chunkTypes && chunkTypes.length > 0) {
      filters.push(`chunk_type = ANY($${idx}::text[])`);
      params.push(chunkTypes);
      idx++;
    }
    if (cardType) {
      filters.push(`card_type = $${idx}::text`);
      params.push(cardType);
      idx++;
    }

    let sql = `
      SELECT id, card_id, card_type, chunk_type, text, metadata,
             1 - (embedding <=> $1::vector) AS similarity
      FROM veterinary_chunks
    `;
    if (filters.length > 0) {
      sql += ` WHERE ${filters.join(' AND ')}`;
    }
    sql += ` ORDER BY similarity DESC LIMIT $${idx}`;
    params.push(topK * 2); // Over-fetch for keyword reranking

    const result = await pool.query(sql, params);
    let chunks = result.rows.map(r => ({
      ...r,
      similarity: parseFloat(r.similarity)
    }));

    // Keyword reranking boost
    chunks = this._keywordRerank(chunks, query);

    // Filter by min score and limit
    chunks = chunks.filter(c => c.similarity >= minScore).slice(0, topK);

    // Attach full cards if requested
    if (includeCards) {
      chunks = chunks.map(c => ({
        ...c,
        card: this.cardsCache.get(c.card_id) || null
      }));
    }

    return chunks;
  }

  _inMemorySearch(query, options) {
    const { species, chunkTypes, cardType, topK, minScore, includeCards } = options;

    const queryKeywords = this._tokenize(query);
    const queryTerms = new Set(queryKeywords);

    let candidates = this.chunksCache;

    // Filter
    if (species) {
      const speciesList = Array.isArray(species) ? species : [species];
      candidates = candidates.filter(c =>
        c.metadata?.species && speciesList.every(s => c.metadata.species.includes(s))
      );
    }
    if (chunkTypes && chunkTypes.length > 0) {
      candidates = candidates.filter(c => chunkTypes.includes(c.chunkType));
    }
    if (cardType) {
      candidates = candidates.filter(c => c.cardType === cardType);
    }

    // Score with TF-IDF-like approach
    const scored = candidates.map(chunk => {
      const chunkTokens = this._tokenize(chunk.text);
      const chunkTermSet = new Set(chunkTokens);

      // Term frequency overlap
      let overlap = 0;
      for (const term of queryTerms) {
        if (chunkTermSet.has(term)) overlap++;
      }
      const keywordScore = queryTerms.size > 0 ? overlap / queryTerms.size : 0;

      // BM25-style scoring
      const bm25 = this._bm25(queryTerms, chunkTokens);

      // Combined score
      const combinedScore = 0.4 * keywordScore + 0.6 * bm25;

      return { ...chunk, similarity: combinedScore };
    });

    return scored
      .filter(c => c.similarity >= minScore)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK)
      .map(c => includeCards ? { ...c, card: this.cardsCache.get(c.card_id) || null } : c);
  }

  _bm25(queryTerms, docTokens) {
    if (docTokens.length === 0 || queryTerms.size === 0) return 0;

    const k1 = 1.5;
    const b = 0.75;
    const avgDocLen = 100; // Approximate

    const docFreq = new Map();
    for (const token of docTokens) {
      docFreq.set(token, (docFreq.get(token) || 0) + 1);
    }

    let score = 0;
    for (const term of queryTerms) {
      const tf = docFreq.get(term) || 0;
      if (tf > 0) {
        const idf = Math.log(1 + (this.chunksCache.length - 1) / (1 + 1)); // Simplified
        score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docTokens.length / avgDocLen)));
      }
    }

    return score;
  }

  _tokenize(text) {
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
      'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
      'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these',
      'those', 'my', 'your', 'his', 'her', 'its', 'our', 'their'
    ]);

    return (text || '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w));
  }

  _keywordRerank(chunks, query) {
    const queryTokens = new Set(this._tokenize(query));

    return chunks.map(chunk => {
      const chunkTokens = new Set(this._tokenize(chunk.text));
      let overlap = 0;
      for (const t of queryTokens) {
        if (chunkTokens.has(t)) overlap++;
      }
      const boost = queryTokens.size > 0 ? (overlap / queryTokens.size) * 0.15 : 0;
      return { ...chunk, similarity: Math.min(1.0, chunk.similarity + boost) };
    }).sort((a, b) => b.similarity - a.similarity);
  }

  async _generateEmbedding(text) {
    // Placeholder: deterministic hash-based embedding
    // Replace with real embedding model (sentence-transformers, OpenAI, Gemini, Cohere)
    const hash = this._hashString(text);
    const vec = new Array(this.embeddingDim).fill(0);
    for (let i = 0; i < this.embeddingDim; i++) {
      vec[i] = Math.sin(hash + i * 0.1) * 0.5 + 0.5;
    }
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
    return vec.map(v => v / norm);
  }

  _hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  /**
   * Get full card by ID
   */
  async getCard(cardId) {
    await this.initialize();
    return this.cardsCache.get(cardId) || null;
  }

  /**
   * Search specifically for visual lesions (for image-based retrieval)
   */
  async searchVisualLesions(visionDescription, species = null, topK = 5) {
    return this.search(`lesions ${visionDescription}`, {
      species,
      chunkTypes: ['visual_lesions', 'summary'],
      topK
    });
  }

  /**
   * Search for treatment protocols
   */
  async searchTreatment(diseaseName, species = null) {
    return this.search(`treatment ${diseaseName} supportive care`, {
      species,
      chunkTypes: ['treatment', 'summary'],
      topK: 3
    });
  }

  /**
   * Search for biosecurity alerts
   */
  async searchAlerts(species = null) {
    return this.search('notifiable zoonotic biosecurity alert emergency', {
      species,
      chunkTypes: ['biosecurity_alert', 'summary'],
      topK: 10
    });
  }

  /**
   * Search for farmer procedures
   */
  async searchProcedures(actionType, species = null) {
    return this.search(`procedure ${actionType} isolation restraint dipping drenching injection`, {
      species,
      cardType: 'procedure',
      topK: 5
    });
  }

  /**
   * Get statistics about the knowledge base
   */
  async getStats() {
    await this.initialize();

    const stats = {
      totalCards: this.cardsCache.size,
      totalChunks: this.chunksCache.length,
      byCardType: { disease: 0, procedure: 0 },
      byChunkType: {},
      byCategory: {},
      bySpecies: {},
      bySource: {},
      notifiable: 0,
      zoonotic: 0,
      withVisualLesions: 0,
      linkedProcedures: 0
    };

    for (const card of this.cardsCache.values()) {
      stats.byCardType[card.cardType] = (stats.byCardType[card.cardType] || 0) + 1;

      if (card.cardType === 'disease') {
        if (card.category) stats.byCategory[card.category] = (stats.byCategory[card.category] || 0) + 1;
        for (const s of card.species || []) stats.bySpecies[s] = (stats.bySpecies[s] || 0) + 1;
        if (card.biosecurityAlert?.notifiable) stats.notifiable++;
        if (card.biosecurityAlert?.zoonotic) stats.zoonotic++;
        if (card.visualLesions?.length > 0) stats.withVisualLesions++;
        if (card.farmerActionCardIds?.length > 0) stats.linkedProcedures++;
        for (const cit of card.sourceCitations || []) {
          stats.bySource[cit.document] = (stats.bySource[cit.document] || 0) + 1;
        }
      }
    }

    for (const chunk of this.chunksCache) {
      stats.byChunkType[chunk.chunkType] = (stats.byChunkType[chunk.chunkType] || 0) + 1;
    }

    return stats;
  }
}

module.exports = new VeterinaryRAGService();