/**
 * AI Diagnostic Service - RAG-Grounded Veterinary Diagnostic
 * ==========================================================
 * Uses hybrid vector/keyword search against curated veterinary manuals
 * instead of/alongside ML models. Grounded in:
 * 1. Tanzania Standard Treatment Guidelines (2022)
 * 2. Sheep and Goat Medicine (Pugh & Baird)
 * 3. AgriSETA Learner Guide (US 116219)
 */

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const veterinaryRAG = require('./veterinaryRAGService');

// Load system prompt
const SYSTEM_PROMPT_PATH = path.join(__dirname, '../prompts/veterinaryDiagnosticPrompt.txt');
let SYSTEM_PROMPT = '';
try {
  SYSTEM_PROMPT = fs.readFileSync(SYSTEM_PROMPT_PATH, 'utf-8');
} catch (e) {
  console.warn('Could not load system prompt:', e.message);
}

class AIDiagnosticService {
  constructor() {
    this.visionModel = null; // Placeholder for vision model (Gemini, GPT-4V, etc.)
    this.llmClient = null;   // Placeholder for LLM client
  }

  /**
   * Main diagnostic entry point - combines symptoms, images, and context
   */
  async analyzeCase(farmerInput, images = []) {
    try {
      // 1. Validate image quality
      const imageQuality = this._checkImageQuality(images);
      if (!imageQuality.acceptable && images.length > 0) {
        return this._buildQualityResponse(imageQuality);
      }

      // 2. Build search queries from inputs
      const queries = this._buildSearchQueries(farmerInput, images);

      // 3. Retrieve relevant disease cards from RAG
      const retrievedContext = await this._retrieveContext(queries, farmerInput.species);

      if (retrievedContext.length === 0) {
        return this._buildNoMatchResponse(farmerInput);
      }

      // 4. Run diagnostic reasoning (would call LLM with system prompt in production)
      const diagnosis = await this._runDiagnosticReasoning(farmerInput, images, retrievedContext);

      // 5. Enhance with full card details
      const enhancedDiagnosis = await this._enhanceWithFullCards(diagnosis);

      return enhancedDiagnosis;

    } catch (error) {
      console.error('Diagnostic analysis error:', error);
      return this._buildErrorResponse(error);
    }
  }

  /**
   * Check image quality and view appropriateness
   */
  _checkImageQuality(images) {
    const issues = [];
    const retakeRequests = [];

    for (const img of images) {
      if (img.qualityScore !== undefined && img.qualityScore < 0.6) {
        issues.push(`Image ${img.view}: quality score ${img.qualityScore.toFixed(2)} (minimum 0.60)`);
        retakeRequests.push({
          view: img.view,
          reason: 'Image too dark, blurry, or low resolution',
          guidance: 'Retake in good daylight, hold phone steady 30cm from subject, ensure focus'
        });
      }
    }

    return {
      acceptable: issues.length === 0,
      issues,
      retakeRequests
    };
  }

  /**
   * Build search queries for different retrieval strategies
   */
  _buildSearchQueries(farmerInput, images) {
    const queries = [];

    // Vision-based query from image descriptions
    if (images.length > 0) {
      const visionDescriptions = images
        .filter(img => img.description)
        .map(img => img.description)
        .join('; ');
      if (visionDescriptions) {
        queries.push({
          type: 'visual_lesions',
          query: `visual lesions ${visionDescriptions}`,
          chunkTypes: ['visual_lesions', 'summary'],
          priority: 1
        });
      }
    }

    // Symptom-based query
    const symptomTerms = [
      ...farmerInput.symptoms,
      ...(farmerInput.freeText ? this._extractKeywords(farmerInput.freeText) : [])
    ].join(' ');
    if (symptomTerms) {
      queries.push({
        type: 'clinical_signs',
        query: `symptoms ${symptomTerms} ${farmerInput.species}`,
        chunkTypes: ['clinical_signs', 'summary'],
        priority: 2
      });
    }

    // Differential query (will be refined after initial retrieval)
    queries.push({
      type: 'differentials',
      query: `differential diagnosis ${farmerInput.species} ${symptomTerms}`,
      chunkTypes: ['differentials', 'summary'],
      priority: 3
    });

    // Alert query for notifiable diseases
    queries.push({
      type: 'biosecurity_alert',
      query: 'notifiable disease emergency biosecurity alert',
      chunkTypes: ['biosecurity_alert', 'summary'],
      priority: 4
    });

    // Treatment query
    queries.push({
      type: 'treatment',
      query: `treatment protocol ${farmerInput.species} supportive care`,
      chunkTypes: ['treatment', 'summary'],
      priority: 5
    });

    // Farmer action query
    queries.push({
      type: 'farmer_actions',
      query: 'farmer action isolation restraint dipping drenching injection biosecurity',
      chunkTypes: ['farmer_actions', 'summary'],
      priority: 6
    });

    return queries.sort((a, b) => a.priority - b.priority);
  }

  _extractKeywords(text) {
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those', 'my', 'has', 'had']);
    return text.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w))
      .slice(0, 20)
      .join(' ');
  }

  /**
   * Retrieve context from RAG service
   */
  async _retrieveContext(queries, species) {
    const allResults = [];
    const seenCardIds = new Set();

    for (const q of queries) {
      const results = await veterinaryRAG.search(q.query, {
        species,
        chunkTypes: q.chunkTypes,
        topK: 5
      });

      for (const r of results) {
        if (!seenCardIds.has(r.card_id)) {
          seenCardIds.add(r.card_id);
          allResults.push({
            ...r,
            searchType: q.type
          });
        }
      }
    }

    // Sort by similarity and return top results
    return allResults
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 12);
  }

  /**
   * Core diagnostic reasoning - in production this calls an LLM with the system prompt
   * For now, implements structured rule-based reasoning using retrieved context
   */
  async _runDiagnosticReasoning(farmerInput, images, retrievedContext) {
    // Group retrieved chunks by cardId
    const cardsMap = new Map();
    for (const chunk of retrievedContext) {
      if (!cardsMap.has(chunk.card_id)) {
        cardsMap.set(chunk.card_id, {
          cardId: chunk.card_id,
          chunks: [],
          maxSimilarity: 0,
          searchTypes: new Set()
        });
      }
      const entry = cardsMap.get(chunk.card_id);
      entry.chunks.push(chunk);
      entry.maxSimilarity = Math.max(entry.maxSimilarity, chunk.similarity);
      entry.searchTypes.add(chunk.searchType);
    }

    // Score each candidate disease
    const candidates = [];
    for (const [cardId, entry] of cardsMap) {
      const summaryChunk = entry.chunks.find(c => c.chunk_type === 'summary');
      if (!summaryChunk) continue;

      const metadata = summaryChunk.metadata;
      const diseaseName = metadata.disease_name;

      // Calculate match scores
      const visualMatch = this._calculateVisualMatch(entry.chunks, images);
      const symptomMatch = this._calculateSymptomMatch(entry.chunks, farmerInput);
      const seasonalRelevance = this._calculateSeasonalRelevance(metadata, farmerInput);

      const combinedScore = 0.5 * visualMatch + 0.4 * symptomMatch + 0.1 * seasonalRelevance;

      // Determine confidence level
      let confidence = 'low';
      if (combinedScore >= 0.7) confidence = 'high';
      else if (combinedScore >= 0.45) confidence = 'moderate';

      // Get biosecurity alert
      const alertChunk = entry.chunks.find(c => c.chunk_type === 'biosecurity_alert');
      const biosecurityAlert = alertChunk ? alertChunk.metadata : null;

      candidates.push({
        cardId,
        diseaseName,
        diseaseNameSetswana: metadata.disease_name_setswana || null,
        confidence,
        combinedScore,
        visualMatch,
        symptomMatch,
        seasonalRelevance,
        biosecurityAlert,
        metadata,
        chunks: entry.chunks
      });
    }

    // Sort by combined score
    candidates.sort((a, b) => b.combinedScore - a.combinedScore);

    // Build differentials (top 3)
    const differentials = candidates.slice(0, 3).map((cand, index) => this._buildDifferential(cand, index + 1, farmerInput, images));

    // Get farmer action cards
    const actionChunks = retrievedContext.filter(c => c.chunk_type === 'farmer_actions');
    const farmerActionCards = this._buildFarmerActionCards(actionChunks, differentials);

    // Get general guidance
    const treatmentChunks = retrievedContext.filter(c => c.chunk_type === 'treatment');
    const generalGuidance = this._buildGeneralGuidance(treatmentChunks, differentials);

    return {
      disclaimer: 'This AI provides preliminary differential suggestions based on farmer-reported symptoms and images. It is NOT a veterinary diagnosis. Consult a licensed veterinarian or District Veterinary Officer for confirmation and treatment.',
      imageQuality: {
        acceptable: true,
        issues: [],
        retakeRequests: []
      },
      differentials,
      farmerActionCards,
      generalGuidance,
      metadata: {
        analysisTimestamp: new Date().toISOString(),
        retrievedCardsCount: retrievedContext.length,
        topCardIds: candidates.slice(0, 3).map(c => c.cardId),
        modelVersion: 'v1.0-rag-grounded'
      }
    };
  }

  _calculateVisualMatch(chunks, images) {
    if (images.length === 0) return 0.3; // Neutral when no images

    const lesionChunk = chunks.find(c => c.chunk_type === 'visual_lesions');
    if (!lesionChunk) return 0.2;

    // Simple keyword overlap between vision descriptions and lesion descriptions
    const visionTerms = new Set();
    for (const img of images) {
      if (img.description) {
        img.description.toLowerCase().split(/\s+/).forEach(w => visionTerms.add(w));
      }
    }

    const lesionTerms = new Set(
      lesionChunk.text.toLowerCase().split(/\s+/).filter(w => w.length > 3)
    );

    let overlap = 0;
    for (const term of visionTerms) {
      if (lesionTerms.has(term)) overlap++;
    }

    return visionTerms.size > 0 ? overlap / visionTerms.size : 0.2;
  }

  _calculateSymptomMatch(chunks, farmerInput) {
    const signsChunk = chunks.find(c => c.chunk_type === 'clinical_signs');
    if (!signsChunk) return 0.2;

    const farmerSymptoms = new Set([
      ...farmerInput.symptoms.map(s => s.toLowerCase()),
      ...this._extractKeywords(farmerInput.freeText || '').split(' ')
    ].filter(Boolean));

    const diseaseSigns = new Set(
      signsChunk.text.toLowerCase().split('\n').map(s => s.split('(')[0].trim())
    );

    let overlap = 0;
    for (const symptom of farmerSymptoms) {
      for (const sign of diseaseSigns) {
        if (sign.includes(symptom) || symptom.includes(sign)) {
          overlap++;
          break;
        }
      }
    }

    return farmerSymptoms.size > 0 ? overlap / farmerSymptoms.size : 0.2;
  }

  _calculateSeasonalRelevance(metadata, farmerInput) {
    // Simplified - would use seasonalRiskFactors from full card
    if (!farmerInput.season) return 0.5;
    // Could enhance with actual seasonal data from cards
    return 0.5;
  }

  _buildDifferential(cand, rank, farmerInput, images) {
    const metadata = cand.metadata;
    const chunks = cand.chunks;

    // Extract matching lesions and signs
    const lesionChunk = chunks.find(c => c.chunk_type === 'visual_lesions');
    const signsChunk = chunks.find(c => c.chunk_type === 'clinical_signs');
    const diffChunk = chunks.find(c => c.chunk_type === 'differentials');

    const keyMatchingLesions = lesionChunk ? this._extractKeyLesions(lesionChunk.text) : [];
    const keyMatchingSigns = signsChunk ? this._extractKeySigns(signsChunk.text, farmerInput.symptoms) : [];
    const mismatches = this._identifyMismatches(chunks, farmerInput, images);

    // Build follow-up questions from discriminating features
    const followUpQuestions = diffChunk ? this._extractFollowUpQuestions(diffChunk.text, cand.diseaseName) : [];

    // Build targeted physical exam checks
    const physicalExamChecks = this._buildPhysicalExamChecks(cand.diseaseName, farmerInput.species);

    return {
      rank,
      diseaseName: cand.diseaseName,
      diseaseNameSetswana: cand.diseaseNameSetswana,
      confidence: cand.confidence,
      matchReasoning: {
        visualMatch: Math.round(cand.visualMatch * 100) / 100,
        symptomMatch: Math.round(cand.symptomMatch * 100) / 100,
        keyMatchingLesions,
        keyMatchingSigns,
        mismatches
      },
      sourceCitation: {
        document: metadata.source,
        section: metadata.section,
        pageRange: metadata.page_range
      },
      biosecurityAlert: cand.biosecurityAlert ? {
        isNotifiable: cand.biosecurityAlert.is_notifiable,
        alertLevel: cand.biosecurityAlert.alert_level,
        immediateActions: cand.biosecurityAlert.immediate_actions || [
          'Isolate affected animals immediately',
          'Contact District Veterinary Officer within 24 hours',
          'Do not move animals off the farm'
        ],
        notifiableTo: cand.biosecurityAlert.notifiable_to || ['District Veterinary Officer']
      } : {
        isNotifiable: false,
        alertLevel: 'routine',
        immediateActions: [],
        notifiableTo: []
      },
      followUpQuestions,
      targetedPhysicalExamChecks: physicalExamChecks
    };
  }

  _extractKeyLesions(text) {
    // Parse lesion descriptions from text
    const lesions = [];
    const lines = text.split('\n');
    for (const line of lines.slice(0, 5)) {
      const trimmed = line.trim();
      if (trimmed.length > 10) {
        lesions.push(trimmed.substring(0, 150));
      }
    }
    return lesions;
  }

  _extractKeySigns(text, farmerSymptoms) {
    const signs = [];
    const lines = text.split('\n');
    const symptomSet = new Set(farmerSymptoms.map(s => s.toLowerCase()));
    for (const line of lines.slice(0, 8)) {
      const sign = line.split('(')[0].trim();
      if (sign && sign.length > 3) {
        signs.push(`${sign} (${symptomSet.has(sign.toLowerCase()) ? 'reported' : 'typical'})`);
      }
    }
    return signs;
  }

  _identifyMismatches(chunks, farmerInput, images) {
    const mismatches = [];

    // Check for expected signs not reported
    const signsChunk = chunks.find(c => c.chunk_type === 'clinical_signs');
    if (signsChunk) {
      const farmerSet = new Set(farmerInput.symptoms.map(s => s.toLowerCase()));
      const expectedSigns = ['fever', 'lameness', 'drooling', 'nasal_discharge', 'blisters_mouth'];
      for (const expected of expectedSigns) {
        if (signsChunk.text.toLowerCase().includes(expected) && !farmerSet.has(expected)) {
          mismatches.push(`${expected} not reported but typical for this disease`);
        }
      }
    }

    // Check image-view mismatches
    for (const img of images) {
      if (img.view === 'wide_angle' && img.description?.includes('vesicle')) {
        mismatches.push('Wide-angle photo may miss oral/foot vesicles; close-up recommended');
      }
    }

    return mismatches.slice(0, 3);
  }

  _extractFollowUpQuestions(diffText, diseaseName) {
    const questions = [];
    // Simple extraction - in production, parse structured discriminatingFeatures
    const lines = diffText.split('\n');
    for (const line of lines.slice(0, 3)) {
      if (line.length > 20) {
        questions.push(line.trim().substring(0, 200));
      }
    }
    if (questions.length === 0) {
      questions.push(`Are other animals showing similar signs to ${diseaseName}?`);
      questions.push('Any recent animal movements or new introductions?');
      questions.push('Contact with wildlife in grazing areas?');
    }
    return questions.slice(0, 3);
  }

  _buildPhysicalExamChecks(diseaseName, species) {
    // In production, pull from diagnosticApproach in full card
    // For now, return species-appropriate checks
    const checks = [
      {
        check: 'Rectal temperature',
        expectedFinding: species === 'poultry' ? '40.5-41.5°C (105-106.7°F)' : '38.5-39.5°C (101.3-103.1°F) normal; >40°C fever',
        sourceRef: 'Sheep & Goat Medicine Ch.1 > Vital Signs'
      },
      {
        check: 'Mucous membrane color and capillary refill time',
        expectedFinding: 'Pink, CRT <2 seconds; pale = anemia, yellow = jaundice, blue = cyanosis',
        sourceRef: 'Sheep & Goat Medicine Ch.1 > Physical Exam'
      }
    ];

    if (species !== 'poultry') {
      checks.push({
        check: 'Oral cavity and foot inspection',
        expectedFinding: 'Check for vesicles, erosions, ulcers on tongue, dental pad, coronary band, interdigital space',
        sourceRef: 'Sheep & Goat Medicine Ch.1 > Head & Foot Exam'
      });
    }

    return checks;
  }

  _buildFarmerActionCards(actionChunks, differentials) {
    const cards = [];
    const hasNotifiable = differentials.some(d => d.biosecurityAlert.isNotifiable);

    // Always include isolation for sick animals
    cards.push({
      action: 'Isolation of Sick Animals',
      steps: [
        'Move affected animals to separate pen at least 50m from healthy herd',
        'Use separate feeding/watering equipment for isolated animals',
        'Care for healthy animals FIRST, then isolated — change clothes/boots between',
        'Mark isolated animals with spray paint or tag for identification'
      ],
      sourceRef: 'AgriSETA US 116219 Module 3 > Biosecurity > Isolation Procedures',
      safetyPrecautions: ['Wear gloves and boots', 'Wash hands with soap after handling'],
      equipmentNeeded: ['Separate pen/enclosure', 'Dedicated buckets', 'Spray marker']
    });

    // Add notifiable disease specific actions
    if (hasNotifiable) {
      cards.push({
        action: 'Notifiable Disease Response',
        steps: [
          'Contact District Veterinary Officer IMMEDIATELY (legal requirement)',
          'Lock down farm — no animal movements on/off without permit',
          'Record all animal movements, visitors, feed deliveries for last 14 days',
          'Do NOT open carcasses — await veterinary officer for sampling',
          'Disinfect vehicle wheels, equipment, boots at farm entrance/exit'
        ],
        sourceRef: 'Tanzania STG 2022 > Notifiable Diseases + AgriSETA Biosecurity',
        safetyPrecautions: ['Full PPE when handling affected animals', 'Designate one caretaker for isolated animals'],
        equipmentNeeded: ['Disinfectant (Virkon, F10)', 'Footbath', 'PPE kit', 'Movement logbook']
      });
    }

    // Add species-specific actions from retrieved chunks
    for (const chunk of actionChunks.slice(0, 2)) {
      if (chunk.metadata && chunk.metadata.disease_name) {
        cards.push({
          action: chunk.metadata.disease_name + ' Specific Care',
          steps: chunk.text.split('\n').filter(s => s.trim()).slice(0, 4),
          sourceRef: chunk.metadata.source_ref || 'AgriSETA Learner Guide',
          safetyPrecautions: ['Follow label instructions', 'Use clean equipment'],
          equipmentNeeded: ['Basic handling equipment']
        });
      }
    }

    return cards.slice(0, 4);
  }

  _buildGeneralGuidance(treatmentChunks, differentials) {
    const supportiveCare = [
      'Provide clean fresh water at all times',
      'Offer palatable feed (molasses, fresh grass) to maintain nutrition',
      'Provide shade and shelter from weather extremes',
      'Monitor affected animals every 4-6 hours',
      'Keep detailed records: temperatures, feeding, behavior changes'
    ];

    const whatNOTtoDo = [
      'Do NOT give antibiotics without veterinary prescription',
      'Do NOT slaughter sick animals for consumption',
      'Do NOT sell or give away affected animals',
      'Do NOT treat based on this AI output alone',
      'Do NOT mix sick and healthy animals during feeding/watering'
    ];

    const whenToCallVet = [
      'Any notifiable disease alert triggered (see differentials above)',
      'More than 10% of herd/flock affected',
      'Animals dying despite supportive care',
      'No improvement in 48 hours',
      'Pregnant animals aborting',
      'Neurological signs (staggering, circling, head pressing)'
    ];

    // Add treatment-specific guidance from retrieved chunks
    for (const chunk of treatmentChunks.slice(0, 2)) {
      if (chunk.text.includes('supportive')) {
        const lines = chunk.text.split('\n');
        for (const line of lines.slice(0, 2)) {
          if (line.trim().length > 20) {
            supportiveCare.push(line.trim());
          }
        }
      }
    }

    return {
      supportiveCare: [...new Set(supportiveCare)].slice(0, 8),
      whatNOTtoDo,
      whenToCallVet
    };
  }

  _buildQualityResponse(imageQuality) {
    return {
      disclaimer: 'Image quality insufficient for reliable analysis. Please retake photos.',
      imageQuality,
      differentials: [],
      farmerActionCards: [{
        action: 'Photo Retake Guidance',
        steps: imageQuality.retakeRequests.map(r => `${r.view}: ${r.guidance}`),
        sourceRef: 'Farm-Aid Image Quality Standards',
        safetyPrecautions: [],
        equipmentNeeded: ['Smartphone with camera', 'Good daylight']
      }],
      generalGuidance: {
        supportiveCare: [],
        whatNOTtoDo: ['Do not attempt diagnosis with poor quality images'],
        whenToCallVet: ['If animals are severely ill, call vet regardless of photo quality']
      },
      metadata: {
        analysisTimestamp: new Date().toISOString(),
        retrievedCardsCount: 0,
        topCardIds: [],
        modelVersion: 'v1.0-rag-grounded'
      }
    };
  }

  _buildNoMatchResponse(farmerInput) {
    return {
      disclaimer: 'Insufficient information in knowledge base for reliable differential. Consult veterinarian.',
      imageQuality: { acceptable: true, issues: [], retakeRequests: [] },
      differentials: [{
        rank: 1,
        diseaseName: 'Undetermined - Insufficient Match',
        confidence: 'low',
        matchReasoning: {
          visualMatch: 0,
          symptomMatch: 0,
          keyMatchingLesions: [],
          keyMatchingSigns: [],
          mismatches: ['No strong matches in veterinary knowledge base for reported symptoms']
        },
        sourceCitation: { document: 'none', section: 'none', pageRange: 'none' },
        biosecurityAlert: { isNotifiable: false, alertLevel: 'routine', immediateActions: [], notifiableTo: [] },
        followUpQuestions: [
          'Can you describe the exact appearance of any lesions/abnormalities?',
          'What is the exact temperature if measured?',
          'Any recent treatments or vaccinations?'
        ],
        targetedPhysicalExamChecks: [
          { check: 'Full physical examination by veterinarian', expectedFinding: 'N/A', sourceRef: 'Standard veterinary practice' }
        ]
      }],
      farmerActionCards: [{
        action: 'Basic Supportive Care While Awaiting Vet',
        steps: [
          'Isolate affected animal(s)',
          'Provide water and palatable feed',
          'Keep animal comfortable and sheltered',
          'Call veterinarian immediately'
        ],
        sourceRef: 'General livestock care principles',
        safetyPrecautions: [],
        equipmentNeeded: []
      }],
      generalGuidance: {
        supportiveCare: ['Isolate', 'Water', 'Feed', 'Shelter', 'Call vet'],
        whatNOTtoDo: ['Do not guess treatment', 'Do not delay veterinary contact'],
        whenToCallVet: ['Immediately - no clear diagnostic match found']
      },
      metadata: {
        analysisTimestamp: new Date().toISOString(),
        retrievedCardsCount: 0,
        topCardIds: [],
        modelVersion: 'v1.0-rag-grounded'
      }
    };
  }

  _buildErrorResponse(error) {
    return {
      disclaimer: 'System error during analysis. Consult veterinarian directly.',
      imageQuality: { acceptable: true, issues: [], retakeRequests: [] },
      differentials: [],
      farmerActionCards: [{
        action: 'System Error - Manual Action Required',
        steps: ['Contact veterinarian directly', 'Describe symptoms and share photos with vet'],
        sourceRef: 'System fallback',
        safetyPrecautions: [],
        equipmentNeeded: []
      }],
      generalGuidance: {
        supportiveCare: [],
        whatNOTtoDo: ['Do not rely on this system output'],
        whenToCallVet: ['Immediately']
      },
      metadata: {
        analysisTimestamp: new Date().toISOString(),
        retrievedCardsCount: 0,
        topCardIds: [],
        modelVersion: 'v1.0-rag-grounded',
        error: error.message
      }
    };
  }

  /**
   * Enhance differentials with full card details from cache/database
   */
  async _enhanceWithFullCards(diagnosis) {
    const cardIds = diagnosis.differentials.map(d => d.sourceCitation.document !== 'none' ? d.sourceCitation.document : null).filter(Boolean);
    // In production, fetch full cards and merge additional fields
    // For now, return as-is
    return diagnosis;
  }

  /**
   * Get system prompt for LLM integration
   */
  getSystemPrompt() {
    return SYSTEM_PROMPT;
  }

  /**
   * Legacy method for backward compatibility
   */
  async analyzeSymptoms(symptoms) {
    const farmerInput = {
      species: 'cattle',
      symptoms,
      freeText: ''
    };
    const result = await this.analyzeCase(farmerInput, []);
    return {
      primaryDiagnosis: result.differentials[0]?.diseaseName || 'Unknown',
      differentialDiagnoses: result.differentials.slice(1).map(d => d.diseaseName),
      possibleDiseases: result.differentials,
      analysisMethod: 'rag-grounded',
      disclaimer: result.disclaimer
    };
  }

  /**
   * Legacy method for backward compatibility
   */
  async analyzeImages(imageUrls) {
    // Convert URLs to expected format
    const images = imageUrls.map(url => ({ url, view: 'unknown', qualityScore: 0.8, description: '' }));
    const farmerInput = { species: 'cattle', symptoms: [], freeText: '' };
    return this.analyzeCase(farmerInput, images);
  }

  async getTreatmentRecommendations(diagnosis, species) {
    // Would fetch from RAG treatment chunks
    return {
      diagnosis,
      treatment: 'Consult veterinarian for specific treatment protocol based on confirmed diagnosis',
      severity: 'unknown',
      contagious: false,
      reportable: false,
      disclaimer: 'This AI does not prescribe treatments. Veterinary consultation required.'
    };
  }
}

module.exports = new AIDiagnosticService();