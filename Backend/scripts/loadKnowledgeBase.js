#!/usr/bin/env node
/**
 * Load veterinary knowledge base JSON into PostgreSQL with pgvector
 *
 * Usage:
 *   node scripts/loadKnowledgeBase.js --input data/processed/veterinaryKnowledgeBase.json
 *   node scripts/loadKnowledgeBase.js --input data/processed/veterinaryChunks.json
 *
 * Prerequisites:
 *   - Run create_veterinary_kb_pgvector.sql first
 *   - DATABASE_URL env var set
 *   - pgvector extension installed
 */

const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/database');

async function loadCards(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const cards = data.cards || [];

  console.log(`📥 Loading ${cards.length} cards...`);

  for (const card of cards) {
    try {
      await pool.query(
        `INSERT INTO veterinary_cards (
          id, card_type, name, species, category,
          clinical_signs, visual_lesions, physical_exam_checks,
          differential_diagnoses, treatment, prevention, biosecurity_alert,
          red_flags, farmer_action_card_ids, source_citations,
          purpose, equipment, steps, safety_warnings, complications,
          vet_required_when, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          species = EXCLUDED.species,
          category = EXCLUDED.category,
          clinical_signs = EXCLUDED.clinical_signs,
          visual_lesions = EXCLUDED.visual_lesions,
          physical_exam_checks = EXCLUDED.physical_exam_checks,
          differential_diagnoses = EXCLUDED.differential_diagnoses,
          treatment = EXCLUDED.treatment,
          prevention = EXCLUDED.prevention,
          biosecurity_alert = EXCLUDED.biosecurity_alert,
          red_flags = EXCLUDED.red_flags,
          farmer_action_card_ids = EXCLUDED.farmer_action_card_ids,
          source_citations = EXCLUDED.source_citations,
          purpose = EXCLUDED.purpose,
          equipment = EXCLUDED.equipment,
          steps = EXCLUDED.steps,
          safety_warnings = EXCLUDED.safety_warnings,
          complications = EXCLUDED.complications,
          vet_required_when = EXCLUDED.vet_required_when,
          version = EXCLUDED.version,
          updated_at = NOW()`,
        [
          card.id,
          card.cardType,
          card.name || card.title || card.id,
          card.species || [],
          card.category || null,
          JSON.stringify(card.clinicalSigns || []),
          JSON.stringify(card.visualLesions || []),
          JSON.stringify(card.physicalExamChecks || []),
          JSON.stringify(card.differentialDiagnoses || []),
          JSON.stringify(card.treatment || {}),
          JSON.stringify(card.prevention || []),
          JSON.stringify(card.biosecurityAlert || {}),
          JSON.stringify(card.redFlags || []),
          JSON.stringify(card.farmerActionCardIds || []),
          JSON.stringify(card.sourceCitations || []),
          card.purpose || null,
          JSON.stringify(card.equipment || []),
          JSON.stringify(card.steps || []),
          JSON.stringify(card.safetyWarnings || []),
          JSON.stringify(card.complications || []),
          JSON.stringify(card.vetRequiredWhen || []),
          card.version || '1.0.0'
        ]
      );
    } catch (err) {
      console.error(`❌ Failed to load card ${card.id}:`, err.message);
    }
  }

  console.log(`✅ Loaded ${cards.length} cards`);
}

async function loadChunks(filePath, generateEmbeddings = false) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const chunks = Array.isArray(data) ? data : (data.chunks || []);

  console.log(`📥 Loading ${chunks.length} chunks...`);

  let loaded = 0;
  for (const chunk of chunks) {
    try {
      let embedding = null;
      if (generateEmbeddings) {
        embedding = `[${(await generateEmbedding(chunk.text)).join(',')}]`;
      }

      await pool.query(
        `INSERT INTO veterinary_chunks (
          id, card_id, card_type, chunk_type, text, metadata, embedding
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (id) DO UPDATE SET
          text = EXCLUDED.text,
          metadata = EXCLUDED.metadata,
          embedding = COALESCE(EXCLUDED.embedding, veterinary_chunks.embedding)`,
        [
          chunk.id,
          chunk.cardId,
          chunk.cardType,
          chunk.chunkType,
          chunk.text,
          JSON.stringify(chunk.metadata || {}),
          embedding
        ]
      );
      loaded++;
    } catch (err) {
      console.error(`❌ Failed to load chunk ${chunk.id}:`, err.message);
    }
  }

  console.log(`✅ Loaded ${loaded}/${chunks.length} chunks`);
}

async function generateEmbedding(text) {
  // Placeholder: replace with real embedding model
  const hash = hashString(text);
  const vec = new Array(768).fill(0);
  for (let i = 0; i < 768; i++) {
    vec[i] = Math.sin(hash + i * 0.1) * 0.5 + 0.5;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
  return vec.map(v => v / norm);
}

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

async function showStats() {
  try {
    const result = await pool.query('SELECT * FROM veterinary_kb_stats');
    console.log('\n📊 Database stats:');
    console.log(JSON.stringify(result.rows[0], null, 2));
  } catch (err) {
    console.log('ℹ️ Stats view not available yet (run the SQL schema first)');
  }
}

async function main() {
  const args = process.argv.slice(2);
  let inputFile = null;
  let generateEmbeddings = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--input' && args[i + 1]) { inputFile = args[++i]; }
    else if (args[i] === '--generate-embeddings') { generateEmbeddings = true; }
    else if (args[i] === '--stats-only') { await showStats(); return; }
  }

  const dataDir = path.join(__dirname, '../data/processed');
  const cardsFile = inputFile || path.join(dataDir, 'veterinaryKnowledgeBase.json');
  const chunksFile = path.join(dataDir, 'veterinaryChunks.json');

  if (fs.existsSync(cardsFile)) {
    await loadCards(cardsFile);
  } else {
    console.log(`⚠️ Cards file not found: ${cardsFile}`);
  }

  if (fs.existsSync(chunksFile)) {
    await loadChunks(chunksFile, generateEmbeddings);
  } else {
    console.log(`⚠️ Chunks file not found: ${chunksFile}`);
  }

  await showStats();
  await pool.end();
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});