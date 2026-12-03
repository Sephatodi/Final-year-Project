#!/usr/bin/env node
/**
 * Merge disease cards + procedure cards into a single veterinaryKnowledgeBase.json
 * Also generates vector-ready chunks for retrieval
 */

const fs = require('fs');
const path = require('path');

const DISEASE_CARDS_FILE = path.join(__dirname, '../data/processed/all_disease_cards.json');
const PROCEDURE_CARDS_FILE = path.join(__dirname, '../data/processed/agriseta_procedure_cards.json');
const OUTPUT_FILE = path.join(__dirname, '../data/processed/veterinaryKnowledgeBase.json');
const CHUNKS_FILE = path.join(__dirname, '../data/processed/veterinaryChunks.json');

function main() {
  const diseaseData = JSON.parse(fs.readFileSync(DISEASE_CARDS_FILE, 'utf-8'));
  const procedureData = JSON.parse(fs.readFileSync(PROCEDURE_CARDS_FILE, 'utf-8'));

  const diseaseCards = diseaseData.cards || [];
  const procedureCards = procedureData.cards || [];

  // Merge
  const allCards = [...diseaseCards, ...procedureCards];

  // Build farmerActionCardIds mapping (disease cards can reference procedures)
  const procedureIds = new Set(procedureCards.map(c => c.id));

  for (const card of allCards) {
    if (card.cardType === 'disease') {
      card.farmerActionCardIds = [];

      // Auto-link relevant procedures based on biosecurity alert
      if (card.biosecurityAlert && card.biosecurityAlert.isolateImmediately) {
        card.farmerActionCardIds.push('biosecurity-chemical-handling');
      }

      // Link based on category
      if (card.category === 'parasitic-external') {
        card.farmerActionCardIds.push('dipping-cattle-sheep');
      }

      // Link based on disease name
      if (/mastitis/i.test(card.name)) {
        card.farmerActionCardIds.push('intramammary-mastitis');
      }

      // Link injection for bacterial/viral diseases with treatment
      if ((card.category === 'bacterial' || card.category === 'viral') && card.treatment && card.treatment.firstLine) {
        if (card.farmerActionCardIds.length < 2) {
          card.farmerActionCardIds.push('injection-routes');
        }
      }

      // Link oral dosing for parasitic-internal
      if (card.category === 'parasitic-internal') {
        card.farmerActionCardIds.push('oral-dosing-fluids');
      }
    }
  }

  // Build output
  const output = {
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    cards: allCards
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2));

  // Build chunks for retrieval
  const chunks = [];
  for (const card of allCards) {
    if (card.cardType === 'disease') {
      // Summary chunk
      const summary = buildDiseaseSummary(card);
      chunks.push({
        id: `${card.id}_summary`,
        cardId: card.id,
        cardType: 'disease',
        chunkType: 'summary',
        text: summary,
        metadata: {
          diseaseName: card.name,
          species: card.species,
          category: card.category,
          notifiable: card.biosecurityAlert?.notifiable || false,
          zoonotic: card.biosecurityAlert?.zoonotic || false,
          source: card.sourceCitations[0]?.document,
          pageRange: card.sourceCitations[0]?.pageRange
        }
      });

      // Visual lesions chunk (for vision matching)
      if (card.visualLesions && card.visualLesions.length > 0) {
        const lesionText = card.visualLesions
          .map(l => `${l.bodySite}: ${l.description} [${l.pattern}${l.colour ? ', ' + l.colour : ''}]`)
          .join('\n');
        chunks.push({
          id: `${card.id}_lesions`,
          cardId: card.id,
          cardType: 'disease',
          chunkType: 'visual_lesions',
          text: lesionText,
          metadata: {
            diseaseName: card.name,
            species: card.species,
            lesionCount: card.visualLesions.length,
            source: card.sourceCitations[0]?.document
          }
        });
      }

      // Clinical signs chunk
      if (card.clinicalSigns && card.clinicalSigns.length > 0) {
        const signsText = card.clinicalSigns.join('\n');
        chunks.push({
          id: `${card.id}_signs`,
          cardId: card.id,
          cardType: 'disease',
          chunkType: 'clinical_signs',
          text: signsText,
          metadata: {
            diseaseName: card.name,
            species: card.species,
            signCount: card.clinicalSigns.length,
            source: card.sourceCitations[0]?.document
          }
        });
      }

      // Treatment chunk
      if (card.treatment && card.treatment.firstLine) {
        const treatmentText = card.treatment.firstLine + (card.treatment.supportive ? '\nSupportive: ' + card.treatment.supportive : '');
        chunks.push({
          id: `${card.id}_treatment`,
          cardId: card.id,
          cardType: 'disease',
          chunkType: 'treatment',
          text: treatmentText,
          metadata: {
            diseaseName: card.name,
            species: card.species,
            vetOnly: card.treatment.vetOnly,
            source: card.sourceCitations[0]?.document
          }
        });
      }

      // Biosecurity alert chunk
      if (card.biosecurityAlert && (card.biosecurityAlert.notifiable || card.biosecurityAlert.zoonotic)) {
        const alertText = `ALERT: ${card.name}\nNotifiable: ${card.biosecurityAlert.notifiable}\nZoonotic: ${card.biosecurityAlert.zoonotic}\n${card.biosecurityAlert.instructions || ''}`;
        chunks.push({
          id: `${card.id}_alert`,
          cardId: card.id,
          cardType: 'disease',
          chunkType: 'biosecurity_alert',
          text: alertText,
          metadata: {
            diseaseName: card.name,
            notifiable: card.biosecurityAlert.notifiable,
            zoonotic: card.biosecurityAlert.zoonotic,
            source: card.sourceCitations[0]?.document
          }
        });
      }
    } else if (card.cardType === 'procedure') {
      // Procedure summary chunk
      const summary = buildProcedureSummary(card);
      chunks.push({
        id: `${card.id}_summary`,
        cardId: card.id,
        cardType: 'procedure',
        chunkType: 'summary',
        text: summary,
        metadata: {
          title: card.title,
          species: card.species,
          source: card.sourceCitations[0]?.document,
          pageRange: card.sourceCitations[0]?.pageRange
        }
      });

      // Steps chunk
      const stepsText = card.steps.join('\n');
      chunks.push({
        id: `${card.id}_steps`,
        cardId: card.id,
        cardType: 'procedure',
        chunkType: 'steps',
        text: stepsText,
        metadata: {
          title: card.title,
          species: card.species,
          stepCount: card.steps.length,
          source: card.sourceCitations[0]?.document
        }
      });
    }
  }

  fs.writeFileSync(CHUNKS_FILE, JSON.stringify(chunks, null, 2));

  // Print summary
  const diseaseCount = diseaseCards.length;
  const procedureCount = procedureCards.length;
  const linkedProcedures = allCards.filter(c => c.cardType === 'disease' && c.farmerActionCardIds.length > 0).length;

  console.log(`✅ Merged veterinary knowledge base written to ${OUTPUT_FILE}`);
  console.log(`   Disease cards: ${diseaseCount}`);
  console.log(`   Procedure cards: ${procedureCount}`);
  console.log(`   Total cards: ${allCards.length}`);
  console.log(`   Disease cards linked to procedures: ${linkedProcedures}`);
  console.log(`   Vector chunks: ${chunks.length}`);
  console.log(`   Chunks written to ${CHUNKS_FILE}`);
}

function buildDiseaseSummary(card) {
  const parts = [
    `Disease: ${card.name}`,
    `Species: ${(card.species || []).join(', ')}`,
    `Category: ${card.category || 'unknown'}`
  ];

  if (card.clinicalSigns && card.clinicalSigns.length > 0) {
    const signs = card.clinicalSigns.slice(0, 8).join(', ');
    parts.push(`Clinical signs: ${signs}`);
  }

  if (card.visualLesions && card.visualLesions.length > 0) {
    const lesions = card.visualLesions.slice(0, 5).map(l => `${l.bodySite} (${l.pattern})`).join(', ');
    parts.push(`Visual lesions: ${lesions}`);
  }

  if (card.treatment && card.treatment.firstLine) {
    parts.push(`Treatment: ${card.treatment.firstLine.substring(0, 200)}`);
  }

  if (card.biosecurityAlert && card.biosecurityAlert.notifiable) {
    parts.push('⚠️ NOTIFIABLE DISEASE');
  } else if (card.biosecurityAlert && card.biosecurityAlert.zoonotic) {
    parts.push('⚠️ ZOONOTIC DISEASE');
  }

  return parts.join('\n');
}

function buildProcedureSummary(card) {
  const parts = [
    `Procedure: ${card.title}`,
    `Species: ${(card.species || []).join(', ')}`,
    `Purpose: ${card.purpose || ''}`
  ];

  if (card.equipment && card.equipment.length > 0) {
    parts.push(`Equipment: ${card.equipment.join(', ')}`);
  }

  if (card.steps && card.steps.length > 0) {
    parts.push(`Steps: ${card.steps.length} steps`);
  }

  if (card.safetyWarnings && card.safetyWarnings.length > 0) {
    parts.push(`Safety: ${card.safetyWarnings.length} warnings`);
  }

  return parts.join('\n');
}

main();