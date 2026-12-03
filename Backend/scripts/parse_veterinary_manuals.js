#!/usr/bin/env node
/**
 * Veterinary Manuals → diseaseCard Parser
 * ========================================
 * Parses two PDF manuals into diseaseCard JSON entries matching
 * Backend/src/schemas/veterinaryKnowledgeBase.schema.json
 *
 * Sources:
 *   1. Tanzania Standard Treatment Guidelines (2022) — 132 pages
 *      Structure: SECTION > Category (Viral/Bacterial/Parasitic/Metabolic) > Numbered disease (2.2.1, 2.3.1, ...)
 *      Each disease: Definition, Transmission, Clinical signs, Lesions, Diagnosis,
 *                    Differential diagnosis, Treatment and control, Biosecurity measures
 *
 *   2. Sheep and Goat Medicine (Pugh & Baird) — 633 pages
 *      Structure: CHAPTER 1-20, diseases organised by organ system
 *      Each disease: Etiology, Clinical Signs, Diagnosis, Treatment, Prevention
 *
 * Usage:
 *   node parse_veterinary_manuals.js --pdf-dir <dir> --output <file.json>
 *
 * Requires: pdf-parse (npm install pdf-parse)
 */

const fs = require('fs');
const path = require('path');
const { PDFParse } = require('pdf-parse');

// ─── Configuration ────────────────────────────────────────────────────────────

const DOCUMENTS = {
  tanzania: {
    enum: 'Tanzania Veterinary Standard Treatment Guidelines 2022',
    id: 'tanzania-stg-2022',
    filename: 'cc030c5f-4935-48fb-875b-40ff91cf2c05.pdf'
  },
  sheepGoat: {
    enum: 'Sheep and Goat Medicine (Pugh & Baird)',
    id: 'sheep-goat-medicine',
    filename: 'ef6020da-fe5a-4960-9564-d95f1c696a4a.pdf'
  }
};

// Species normalisation map
const SPECIES_MAP = {
  cattle: 'cattle', bovine: 'cattle', cow: 'cattle', cows: 'cattle',
  sheep: 'sheep', ovine: 'sheep', lamb: 'sheep', lambs: 'sheep', ewe: 'sheep',
  goat: 'goat', goats: 'goat', caprine: 'goat', kid: 'goat', kids: 'goat',
  pig: 'pig', pigs: 'pig', swine: 'pig', porcine: 'pig',
  poultry: 'poultry', chicken: 'poultry', chickens: 'poultry', bird: 'poultry', birds: 'poultry', fowl: 'poultry',
  horse: 'horse', horses: 'horse', equine: 'horse',
  dog: 'dog', dogs: 'dog', canine: 'dog',
  cat: 'cat', cats: 'cat', feline: 'cat'
};

// Category inference keywords
const CATEGORY_KEYWORDS = {
  bacterial: ['bacteri', 'bacillus', 'coccus', 'clostridi', 'mycobacteri', 'salmonell', 'pasteurell', 'mycoplasm', 'brucell', 'campylobact', 'escherichia', 'coli', 'staphylococc', 'streptococc', 'listeri'],
  viral: ['virus', 'viral', 'poxvirus', 'picornavir', 'paramyxovir', 'rhabdovir', 'herpesvir', 'orthomyxovir', 'coronavir', 'togavir', 'orbivir', 'parvovir', 'adenovir'],
  'parasitic-internal': ['nematode', 'helminth', 'fluke', 'trematode', 'cestode', 'tapeworm', 'roundworm', 'hookworm', 'fasciol', 'strongyl'],
  'parasitic-external': ['tick', 'mite', 'lice', 'fly', 'botfly', 'warble', 'screw-worm', 'mange', 'myiasis', 'dermatophil'],
  protozoal: ['protozo', 'coccidi', 'trypanosom', 'babesi', 'anaplasm', 'toxoplasm', 'cryptosporid', 'giardia', 'eimeria', 'sarcocystis', 'neospora'],
  fungal: ['fung', 'dermatophyt', 'ringworm', 'candidi', 'aspergill', 'mycetoma', 'sporotrich'],
  metabolic: ['milk fever', 'hypocalc', 'ketosis', 'aceton', 'grass tetany', 'hypomagnes', 'bloat', 'acidosis', 'laminitis', 'founder'],
  nutritional: ['deficienc', 'nutritional', 'vitamin', 'mineral', 'selenium', 'copper', 'cobalt', 'iodine', 'zinc', 'phosphorus', 'calcium'],
  toxic: ['poison', 'toxic', 'intoxication', 'toxicity', 'venom', 'snakebite', 'plant poisoning', 'hepatotoxic'],
  reproductive: ['abort', 'infertil', 'dystocia', 'retain', 'metritis', 'pyometra', 'prolapse', 'orchitis', 'epididymitis', 'brucell'],
  traumatic: ['trauma', 'fracture', 'wound', 'laceration', 'bruise', 'sprain', 'dislocation'],
  other: []
};

// Notifiable disease patterns (from Tanzania STG + WOAH list)
const NOTIFIABLE_KEYWORDS = [
  'foot and mouth', 'fmd', 'rinderpest', 'peste des petits', 'ppr',
  'lumpy skin', 'bluetongue', 'rift valley', 'rvf',
  'contagious bovine pleuropneumonia', 'cbpp',
  'sheep and goat pox', 'sheep pox', 'goat pox',
  'newcastle', 'avian influenza', 'fowl cholera',
  'african swine fever', 'classical swine fever', 'swine fever',
  'anthrax', 'brucell', 'tuberculosis', 'rabies',
  'african horse sickness', 'african swine fever',
  'scrapie', 'bovine spongiform', 'bse',
  'japanese encephalitis', 'west nile',
  'goat plague', 'peste'
];

// Zoonotic disease patterns
const ZOONOTIC_KEYWORDS = [
  'anthrax', 'brucell', 'tuberculosis', 'rabies', 'rift valley', 'rvf',
  'leptospirosis', 'toxoplasm', 'cryptosporid', 'salmonell', 'campylobact',
  'listeri', 'q fever', 'coxiell', 'orf', 'contagious ecthyma',
  'ringworm', 'dermatophyt', 'mycobacteri', 'erysipelothrix',
  'pasteurell', 'swine erysipel', 'leishman',
  'japanese encephalitis', 'west nile', 'zika',
  'tuberculosis', 'mycobacter', 'paratubercul', 'johne',
  'e. coli', 'escherichia coli o157'
];

// ─── PDF Extraction ───────────────────────────────────────────────────────────

async function extractPDF(filePath) {
  const buf = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: buf });
  const result = await parser.getText();
  const fullText = result.text || '';

  // Split into pages by the page marker
  const pagePattern = /--\s*(\d+)\s+of\s+(\d+)\s*--/g;
  const pages = [];
  let lastIndex = 0;
  let match;
  const markers = [];
  while ((match = pagePattern.exec(fullText)) !== null) {
    markers.push({ index: match.index, pageNum: parseInt(match[1]), length: match[0].length });
  }

  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].index + markers[i].length;
    const end = i + 1 < markers.length ? markers[i + 1].index : fullText.length;
    pages.push({
      pageNum: markers[i].pageNum,
      text: fullText.substring(start, end).trim()
    });
  }

  return { pages, totalPages: result.numpages || markers.length };
}

// ─── Text Normalisation ───────────────────────────────────────────────────────

function normaliseText(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanPageText(text) {
  // Remove running headers/footers like "Chapter 10 • Diseases of the Integumentary System  264"
  let cleaned = text
    .replace(/^Chapter\s+\d+\s*[•·]\s*[^\n]+\n?/gm, '')
    .replace(/^\d+\s+Chapter\s+\d+.*$/gm, '')
    .replace(/^\s*\d+\s*$/gm, '');

  // Join hyphenated line breaks
  cleaned = cleaned.replace(/-\n([a-z])/g, '$1');

  return cleaned;
}

// ─── Species Inference ────────────────────────────────────────────────────────

function inferSpecies(text) {
  const lower = text.toLowerCase();
  const found = new Set();

  // Check explicit species mentions with word boundaries
  for (const [pattern, species] of Object.entries(SPECIES_MAP)) {
    const regex = new RegExp(`\\b${pattern}\\b`, 'i');
    if (regex.test(lower)) {
      found.add(species);
    }
  }

  // If ruminants mentioned but no specific species, default to cattle+sheep+goat
  if (found.size === 0) {
    if (/\bruminant\b|\bcloven.hoof\b/.test(lower)) {
      found.add('cattle'); found.add('sheep'); found.add('goat');
    }
  }

  // Default for ruminant diseases
  if (found.size === 0) {
    found.add('cattle');
  }

  return Array.from(found);
}

// ─── Category Inference ───────────────────────────────────────────────────────

function inferCategory(text, sectionHeading) {
  const combined = (text + ' ' + (sectionHeading || '')).toLowerCase();

  // Check section heading for category keywords first
  const heading = (sectionHeading || '').toLowerCase();
  if (/viral/.test(heading)) return 'viral';
  if (/bacteri/.test(heading)) return 'bacterial';
  if (/parasitic/.test(heading)) return 'parasitic-internal';
  if (/metabolic/.test(heading)) return 'metabolic';
  if (/fungal/.test(heading)) return 'fungal';

  // Score each category
  const scores = {};
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    scores[cat] = 0;
    for (const kw of keywords) {
      if (combined.includes(kw)) scores[cat]++;
    }
  }

  // Return highest scoring category
  let best = 'other';
  let bestScore = 0;
  for (const [cat, score] of Object.entries(scores)) {
    if (score > bestScore) {
      best = cat;
      bestScore = score;
    }
  }

  return best;
}

// ─── Biosecurity Alert Detection ──────────────────────────────────────────────

function detectBiosecurityAlert(text, diseaseName) {
  const lower = text.toLowerCase();
  const nameLower = (diseaseName || '').toLowerCase();

  // Check if THIS disease is notifiable (match disease name, not just any mention)
  const isNotifiable = NOTIFIABLE_KEYWORDS.some(kw => {
    if (nameLower.includes(kw)) return true;
    // Also check if disease name appears near notifiable keywords
    return false;
  });

  const isZoonotic = ZOONOTIC_KEYWORDS.some(kw => nameLower.includes(kw));

  const isolateNeeded = isNotifiable || isZoonotic ||
    /isolat|quarantine|movement restriction/.test(lower);

  let instructions = '';
  if (isNotifiable) {
    instructions = 'This is a notifiable disease. Isolate affected animals immediately, restrict animal movements, and contact the district veterinary officer within 24 hours. Do not move animals or animal products off the farm.';
  } else if (isZoonotic) {
    instructions = 'This disease can infect humans. Avoid handling carcasses, birth fluids, or manure without gloves. Isolate affected animals and consult a veterinarian.';
  } else if (/biosecurity measure/.test(lower)) {
    instructions = 'Maintain strict biosecurity: clean and disinfect equipment, restrict visitors, and isolate new or sick animals.';
  }

  return {
    notifiable: isNotifiable,
    zoonotic: isZoonotic,
    isolateImmediately: isolateNeeded,
    instructions: instructions
  };
}

// ─── Red Flags Detection ──────────────────────────────────────────────────────

function detectRedFlags(text) {
  const lower = text.toLowerCase();
  const flags = [];

  const redFlagPatterns = [
    { pattern: /sudden death|high mortality|death in \d+|fatal/, flag: 'Sudden death or high mortality' },
    { pattern: /difficulty breathing|respiratory distress|dyspnoea|dyspnea|gasping/, flag: 'Difficulty breathing' },
    { pattern: /collapse|recumbent|downer|unable to rise/, flag: 'Collapse or inability to rise' },
    { pattern: /severe bleeding|haemorrhag|hemorrhag/, flag: 'Severe bleeding' },
    { pattern: /bloat|tympany|distended/, flag: 'Bloat' },
    { pattern: /neurologic|staggering|circling|head press|tremor|convuls|seizure/, flag: 'Neurological signs (staggering, circling, head pressing, seizures)' },
    { pattern: /abort|dystocia|difficult birth/, flag: 'Reproductive emergency (abortion, dystocia)' },
    { pattern: /shock|septic|tox_aem/, flag: 'Signs of shock or septicaemia' }
  ];

  for (const { pattern, flag } of redFlagPatterns) {
    if (pattern.test(lower)) {
      flags.push(flag);
    }
  }

  return flags;
}

// ─── Treatment Extraction ─────────────────────────────────────────────────────

function extractTreatment(text) {
  const sections = extractSections(text);
  const treatmentSection = sections['treatment and control'] ||
    sections['treatment'] ||
    sections['therapy'];

  if (!treatmentSection) {
    // Look for treatment keywords in full text
    const match = text.match(/(?:treatment|therapy)[:.\s]+([\s\S]{20,800}?)(?:\n\n\n|\n(?:biosecurity|control|prevention|prognosis)\b|$)/i);
    if (match) {
      return {
        firstLine: match[1].trim().substring(0, 500),
        supportive: '',
        vetOnly: true,
        withdrawalNote: /withdrawal|withhold|residue/.test(text) ? 'Observe drug withdrawal periods before sending animals or milk to market.' : ''
      };
    }
    return { firstLine: '', supportive: '', vetOnly: true, withdrawalNote: '' };
  }

  const firstLineMatch = treatmentSection.match(/treatment[:.\s]+([\s\S]{20,500}?)(?:\ncontrol\b|\n\n|$)/i);
  const supportiveMatch = treatmentSection.match(/supportive[\s\S]{0,300}/i);
  const withdrawalMatch = text.match(/(?:withdrawal|withhold|residue)[\s\S]{0,200}/i);

  return {
    firstLine: firstLineMatch ? firstLineMatch[1].trim() : treatmentSection.substring(0, 500).trim(),
    supportive: supportiveMatch ? supportiveMatch[0].trim() : '',
    vetOnly: true,
    withdrawalNote: withdrawalMatch ? withdrawalMatch[0].trim() : ''
  };
}

// ─── Section Extraction ───────────────────────────────────────────────────────

function extractSections(text) {
  const sections = {};

  // Common section headers in veterinary texts
  const sectionHeaders = [
    { key: 'definition', pattern: /(?:definition(?:\s+and\s+causative\s+agent)?|causative\s+agent|aetiology|etiology)\s*[:.\n]/i },
    { key: 'transmission', pattern: /transmission\s*[:.\n]/i },
    { key: 'clinical_signs', pattern: /clinical\s+signs?\s*[:.\n]/i },
    { key: 'lesions', pattern: /lesions?\s*[:.\n]/i },
    { key: 'diagnosis', pattern: /diagnosis\s*[:.\n]/i },
    { key: 'differential', pattern: /differential\s+diagnos[ei]s\s*[:.\n]/i },
    { key: 'treatment_and_control', pattern: /treatment\s+and\s+control\s*[:.\n]/i },
    { key: 'treatment', pattern: /treatment\s*[:.\n]/i },
    { key: 'control', pattern: /control\s*[:.\n]/i },
    { key: 'biosecurity', pattern: /biosecurity\s+measures?\s*[:.\n]/i },
    { key: 'prevention', pattern: /prevention\s*[:.\n]/i },
    { key: 'prognosis', pattern: /prognosis\s*[:.\n]/i }
  ];

  for (const { key, pattern } of sectionHeaders) {
    const match = pattern.exec(text);
    if (match) {
      const start = match.index + match[0].length;
      // Find next section header
      let end = text.length;
      for (const { pattern: nextPattern } of sectionHeaders) {
        const rest = text.substring(start);
        const nextMatch = nextPattern.exec(rest);
        if (nextMatch && nextMatch.index > 0) {
          end = Math.min(end, start + nextMatch.index);
        }
      }
      sections[key] = text.substring(start, end).trim();
    }
  }

  return sections;
}

// ─── Clinical Signs Extraction ────────────────────────────────────────────────

function extractClinicalSigns(text) {
  const sections = extractSections(text);
  const signsText = sections['clinical_signs'] || '';

  if (!signsText) {
    // Fallback: look for symptom sentences
    const symptomPattern = /(?:fever|anorexia|depression|lameness|diarrh|discharge|cough|nasal|salivat|emaciat|weight loss|letharg|weakness|dull|recumen|abort|mastitis|oedema|edema)[^.\n]*/gi;
    const matches = signsText.match(symptomPattern) || text.match(symptomPattern) || [];
    return matches.slice(0, 15).map(m => m.trim().replace(/\s+/g, ' '));
  }

  // Split into individual signs
  const sentences = signsText
    .replace(/\n/g, ' ')
    .split(/[.;]/)
    .map(s => s.trim())
    .filter(s => s.length > 8 && s.length < 300);

  return sentences.slice(0, 15);
}

// ─── Visual Lesions Extraction ────────────────────────────────────────────────

function extractVisualLesions(text) {
  const sections = extractSections(text);
  const lesionsText = sections['lesions'] || '';

  if (!lesionsText) return [];

  const lesions = [];

  // Common body sites and lesion patterns
  const bodySites = [
    'mouth', 'oral cavity', 'lips', 'tongue', 'dental pad', 'gums',
    'nose', 'nasal', 'nostril', 'muzzle',
    'eye', 'eyes', 'conjunctiva', 'eyelid',
    'skin', 'body', 'head', 'neck', 'flank', 'perineum',
    'udder', 'teat', 'mammary',
    'hoof', 'hooves', 'coronary band', 'interdigital', 'foot', 'feet', 'toe',
    'lung', 'respiratory', 'trachea', 'bronchi',
    'intestine', 'abomasum', 'rumen', 'gastrointestinal', 'stomach',
    'placenta', 'uterus', 'reproductive'
  ];

  const morphologyPatterns = [
    { pattern: /vesicle|blister/i, morphology: 'vesicle' },
    { pattern: /ulcer|erosion/i, morphology: 'ulcer' },
    { pattern: /nodule|lump/i, morphology: 'nodule' },
    { pattern: /papule|pimple/i, morphology: 'papule' },
    { pattern: /pustule|pustular/i, morphology: 'pustule' },
    { pattern: /crust|scab|scabby/i, morphology: 'crust' },
    { pattern: /haemorrhag|hemorrhag|bleed/i, morphology: 'hemorrhage' },
    { pattern: /necros/i, morphology: 'necrosis' },
    { pattern: /exudate|discharge|pus/i, morphology: 'exudate' },
    { pattern: /swelling|edema|oedema/i, morphology: 'swelling' },
    { pattern: /emphysema/i, morphology: 'emphysema' },
    { pattern: /lesion| eruption| rash|spot|patch/i, morphology: 'lesion' }
  ];

  // Sentences that describe lesions must contain a morphology keyword
  // AND either a body site OR an explicit lesion description
  const sentences = lesionsText
    .replace(/\n/g, ' ')
    .split(/[.;]/)
    .map(s => s.trim())
    .filter(s => s.length > 10 && s.length < 400);

  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();

    // Find morphology - required for a valid lesion
    let morphology = '';
    for (const { pattern, morphology: morph } of morphologyPatterns) {
      if (pattern.test(sentence)) {
        morphology = morph;
        break;
      }
    }

    // Skip if no morphology found (not a lesion description)
    if (!morphology) continue;

    // Find body site
    let bodySite = 'body';
    for (const site of bodySites) {
      if (lower.includes(site)) {
        bodySite = site;
        break;
      }
    }

    // Skip sentences that are clearly about diagnosis/treatment, not lesions
    if (/diagnos|treatment|prevention|prognosis|confir|measure|assay|blood|serum|tissue concentration/i.test(sentence)) {
      continue;
    }

    lesions.push({
      bodySite: bodySite,
      description: sentence.substring(0, 300),
      colour: extractColour(sentence),
      pattern: morphology
    });
  }

  return lesions.slice(0, 10);
}

function extractColour(text) {
  const colours = {
    red: /red|erythem|erythema|congest|rubor/i,
    pale: /pale|white|anaemi|anemi|blanch/i,
    yellow: /yellow|icteric|jaundic|xanth/i,
    blue: /blue|cyan|cyanoti/i,
    black: /black|dark|necrot|melan/i,
    green: /green|bil/i,
    brown: /brown|hemorrhag|hemorrhag/i,
    purple: /purple|livid/i
  };

  for (const [colour, pattern] of Object.entries(colours)) {
    if (pattern.test(text)) return colour;
  }
  return '';
}

// ─── Physical Exam Checks ─────────────────────────────────────────────────────

function extractPhysicalExamChecks(text) {
  const checks = [];

  // Vital signs
  const tempMatch = text.match(/temperature[^\n]{0,100}?(?:°C|°F|degrees|40|41|39)/i);
  if (tempMatch) {
    checks.push({
      check: 'Rectal temperature',
      whyItMatters: tempMatch[0].trim()
    });
  }

  // Mucous membrane
  const mucousMatch = text.match(/(?:mucous membrane|conjunctiva|oral mucosa)[^\n]{0,150}/i);
  if (mucousMatch) {
    checks.push({
      check: 'Mucous membrane colour and capillary refill time',
      whyItMatters: mucousMatch[0].trim()
    });
  }

  // Heart/respiratory
  const heartMatch = text.match(/(?:heart rate|respiratory rate|pulse)[^\n]{0,100}/i);
  if (heartMatch) {
    checks.push({
      check: 'Heart and respiratory rate',
      whyItMatters: heartMatch[0].trim()
    });
  }

  // Specific exam findings from disease text
  const examPatterns = [
    { pattern: /oral cavity|mouth.*exam|inspect.*mouth/i, check: 'Oral cavity examination', why: 'Check for vesicles, ulcers, erosions on lips, tongue, dental pad' },
    { pattern: /coronary band|hoof.*exam|foot.*exam/i, check: 'Coronary band and hoof examination', why: 'Check for lesions, swelling, lameness' },
    { pattern: /udder|teat.*exam|mastitis/i, check: 'Udder and teat examination', why: 'Check for swelling, discoloration, abnormalities' },
    { pattern: /lymph node|lymphaden|enlarg/i, check: 'Peripheral lymph node palpation', why: 'Check for enlargement' },
    { pattern: /skin.*exam|integument|dermat/i, check: 'Skin examination', why: 'Check for nodules, lesions, hair loss, crusts' },
    { pattern: /respiratory|lung|auscult/i, check: 'Respiratory auscultation', why: 'Check for abnormal lung sounds' }
  ];

  const combined = text.toLowerCase();
  for (const { pattern, check, why } of examPatterns) {
    if (pattern.test(combined)) {
      // Avoid duplicates
      if (!checks.some(c => c.check === check)) {
        checks.push({ check, whyItMatters: why });
      }
    }
  }

  return checks.slice(0, 8);
}

// ─── Differential Diagnosis Extraction ────────────────────────────────────────

function extractDifferentials(text) {
  const sections = extractSections(text);
  const diffText = sections['differential'] || '';

  if (!diffText) return [];

  const differentials = [];

  // Split by common separators
  const parts = diffText
    .replace(/\n/g, ' ')
    .split(/[;,]/)
    .map(s => s.trim())
    .filter(s => s.length > 5 && s.length < 300);

  for (const part of parts) {
    // Try to extract disease name
    const nameMatch = part.match(/^([A-Z][a-zA-Z\s\-()]+?)(?:\s*[-–—:]|\s+is|\s+should|\s+may|\s+can)/);
    const diseaseId = slugify(nameMatch ? nameMatch[1] : part.substring(0, 60));

    differentials.push({
      diseaseId: diseaseId,
      discriminatingFeature: part.substring(0, 250)
    });
  }

  return differentials.slice(0, 5);
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 60);
}

// ─── Tanzania STG Parser ──────────────────────────────────────────────────────

function parseTanzaniaSTG(pages) {
  const cards = [];
  const doc = DOCUMENTS.tanzania;

  // Skip front matter and table of contents (pages 1-9 contain TOC, foreword, etc.)
  // Body starts at page 10 (SECTION 1)
  const bodyPages = pages.filter(p => p.pageNum >= 10);

  // Disease entry pattern: numbered sections like "2.2.1 Foot and Mouth Disease (FMD)"
  // Must NOT match TOC entries (which have dot leaders and page numbers)
  const diseasePattern = /(\d+\.\d+(?:\.\d+)?)\s+([A-Z][^\n]{3,80})/g;

  // Category context tracking
  let currentCategory = '';
  const categoryPattern = /(\d+\.\d+)\s+(Ruminant\s+(?:Viral|Bacterial|Parasitic)|Poultry\s+(?:Viral|Bacterial|Parasitic)|Metabolic\s+Conditions)/gi;

  // Build a map of all disease entries with their page numbers
  const entries = [];

  for (const page of bodyPages) {
    let cleanedText = cleanPageText(page.text);

    // Skip TOC-like content (lines with dot leaders)
    cleanedText = cleanedText.replace(/\.{5,}\s*\d+\s*/g, '');

    // Track category
    let catMatch;
    categoryPattern.lastIndex = 0;
    while ((catMatch = categoryPattern.exec(cleanedText)) !== null) {
      const catText = catMatch[0].toLowerCase();
      if (/viral/.test(catText)) currentCategory = 'viral';
      else if (/bacteri/.test(catText)) currentCategory = 'bacterial';
      else if (/parasitic/.test(catText)) currentCategory = 'parasitic-internal';
      else if (/metabolic/.test(catText)) currentCategory = 'metabolic';
    }

    // Find disease entries - must start with number and have a clean disease name
    diseasePattern.lastIndex = 0;
    let match;
    while ((match = diseasePattern.exec(cleanedText)) !== null) {
      const sectionNum = match[1];
      let diseaseName = match[2].trim();

      // Remove trailing dot leaders, page numbers, and artifacts
      diseaseName = diseaseName
        .replace(/\.{3,}.*$/g, '')
        .replace(/\s*\d+\s*$/g, '')
        .trim();

      // Skip sub-sections like 2.4.7.1 (already captured by 2.4.7)
      if (sectionNum.split('.').length > 3) continue;

      // Skip non-disease entries (preamble, introduction, background, etc.)
      if (/preamble|introduction|background|objective|general|key feature|section \d/i.test(diseaseName)) continue;

      // Skip category headers (end with "Diseases", "Parasites", "Conditions")
      if (/(?:Diseases|Parasites|Conditions|Toxicoses|Deficiencies|Disorders)\s*$/i.test(diseaseName)) continue;

      // Must have at least 3 chars and look like a disease name
      if (diseaseName.length < 3 || diseaseName.length > 60) continue;

      // Skip if it looks like a page number or dot leader remnant
      if (/^\d+$/.test(diseaseName)) continue;

      // Skip lines that start with lowercase (continuation)
      if (/^[a-z]/.test(diseaseName)) continue;

      entries.push({
        sectionNum,
        diseaseName,
        pageNum: page.pageNum,
        category: currentCategory
      });
    }
  }

  // Deduplicate entries (same disease may appear on multiple pages)
  const seenIds = new Set();
  const uniqueEntries = [];
  for (const entry of entries) {
    const id = slugify(entry.diseaseName);
    if (!seenIds.has(id)) {
      seenIds.add(id);
      uniqueEntries.push(entry);
    }
  }

  // Now extract full text for each disease entry
  for (let i = 0; i < uniqueEntries.length; i++) {
    const entry = uniqueEntries[i];
    const startPage = entry.pageNum;
    const endPage = i + 1 < uniqueEntries.length ? uniqueEntries[i + 1].pageNum : startPage + 3;

    // Collect text from start to end page
    const diseaseText = bodyPages
      .filter(p => p.pageNum >= startPage && p.pageNum <= endPage)
      .map(p => cleanPageText(p.text))
      .join('\n');

    // Build the card
    const category = entry.category || inferCategory(diseaseText, entry.diseaseName);
    const species = inferSpecies(diseaseText);
    const biosecurity = detectBiosecurityAlert(diseaseText, entry.diseaseName);
    const treatment = extractTreatment(diseaseText);
    const clinicalSigns = extractClinicalSigns(diseaseText);
    const visualLesions = extractVisualLesions(diseaseText);
    const physicalExamChecks = extractPhysicalExamChecks(diseaseText);
    const differentials = extractDifferentials(diseaseText);
    const redFlags = detectRedFlags(diseaseText);

    // Extract prevention info
    const sections = extractSections(diseaseText);
    const prevention = [];
    if (sections['prevention']) {
      const prevLines = sections['prevention'].split(/[.;]/).map(s => s.trim()).filter(s => s.length > 10);
      prevention.push(...prevLines.slice(0, 5));
    }
    if (sections['biosecurity']) {
      prevention.push(sections['biosecurity'].substring(0, 300));
    }

    const card = {
      cardType: 'disease',
      id: slugify(entry.diseaseName),
      name: entry.diseaseName,
      species: species,
      category: category,
      clinicalSigns: clinicalSigns,
      visualLesions: visualLesions,
      physicalExamChecks: physicalExamChecks,
      differentialDiagnoses: differentials,
      treatment: treatment,
      prevention: prevention,
      biosecurityAlert: biosecurity,
      redFlags: redFlags,
      farmerActionCardIds: [],
      sourceCitations: [{
        document: doc.enum,
        section: `${category.charAt(0).toUpperCase() + category.slice(1)} Diseases > ${entry.diseaseName}`,
        pageRange: `${startPage}-${endPage}`
      }]
    };

    // Only include cards that have meaningful content
    if (card.clinicalSigns.length > 0 || card.visualLesions.length > 0 || card.treatment.firstLine.length > 20) {
      cards.push(card);
    }
  }

  return cards;
}

// ─── Sheep and Goat Medicine Parser ───────────────────────────────────────────

function parseSheepAndGoatMedicine(pages) {
  const cards = [];
  const doc = DOCUMENTS.sheepGoat;

  // Chapter mapping
  const chapterMap = {
    1: 'Handling and Examining',
    2: 'Body Condition and Nutrition',
    3: 'Gastrointestinal Diseases',
    4: 'Liver and Pancreatic Diseases',
    5: 'Respiratory Diseases',
    6: 'Cardiovascular Diseases',
    7: 'Hematologic Diseases',
    8: 'Dermatologic Diseases',
    9: 'Reproductive Diseases',
    10: 'Diseases of the Integumentary System',
    11: 'Diseases of the Musculoskeletal System',
    12: 'Diseases of the Urinary System',
    13: 'Diseases of the Neurologic System',
    14: 'Diseases of the Eye',
    15: 'Diseases of the Mammary Gland',
    16: 'Diseases of the Hematologic, Immunologic, and Lymphatic Systems',
    17: 'Diseases of the Cardiovascular System',
    18: 'Anesthetic Management',
    19: 'Flock and Herd Health',
    20: 'Necropsy'
  };

  // Track current chapter from page headers (detect BEFORE cleaning)
  let currentChapter = 10; // default to a disease chapter
  let currentChapterTitle = 'Diseases';

  // Build disease entries
  const entries = [];

  for (const page of pages) {
    if (page.pageNum < 12) continue; // Skip front matter

    // Detect chapter from original text BEFORE cleanPageText strips it
    const chapterMatch = page.text.match(/Chapter\s+(\d+)\s*[•·]\s*([^\n]+)/i);
    if (chapterMatch) {
      currentChapter = parseInt(chapterMatch[1]);
      currentChapterTitle = chapterMatch[2].trim();
    }

    let cleanedText = cleanPageText(page.text);

    // Skip non-disease chapters
    if ([1, 18, 20].includes(currentChapter)) continue;

    // Find disease headings - Title Case lines that are standalone
    // and are followed by section headers (Clinical Signs, Diagnosis, etc.)
    const lines = cleanedText.split('\n');
    const sectionHeaderPattern = /^(?:Etiology|Clinical Signs?|Diagnosis|Treatment|Prevention|Prognosis|Pathogenesis|Pathology|Signalment|History|Epidemiology|Management|Control|Transmission|Symptoms?|Signs?|Pathophysiology|Anatomy|Physiology|Overview|Introduction|Background|Definition|Summary|References|Complications|Zoonotic|Public Health)/i;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx].trim();

      // Title Case heading: starts with capital, has lowercase, not ALL CAPS
      // Must be short (disease names are typically < 40 chars)
      if (line.length >= 5 && line.length <= 45 &&
          /^[A-Z][a-z]/.test(line) &&
          !/^[A-Z\s\-\(\)/&,]+$/.test(line) &&  // not all caps
          !/\.$/.test(line) &&  // not a sentence (no trailing period)
          !/^\d+\./.test(line)) {  // not a numbered item

        // Check if a section header appears within the next 15 lines
        const nextLines = lines.slice(lineIdx + 1, lineIdx + 16);
        const hasSectionHeader = nextLines.some(l => sectionHeaderPattern.test(l.trim()));

        if (!hasSectionHeader) continue;

        // Skip common non-disease headings
        if (/^(?:FOREWORD|PREFACE|CONTRIBUTORS|ACKNOWLEDG|CONTENTS|REFERENCES|INDEX|APPENDIX|TABLE OF|CHAPTER \d)/.test(line)) continue;

        // Skip common section labels (including compound ones)
        const sectionLabels = [
          'CLINICAL SIGNS', 'CLINICAL', 'SIGNS', 'ETIOLOGY', 'ETIOLOGIC',
          'DIAGNOSIS', 'TREATMENT', 'PREVENTION', 'PROGNOSIS', 'PATHOLOGY',
          'PATHOGENESIS', 'TRANSMISSION', 'CONTROL', 'MANAGEMENT',
          'INTRODUCTION', 'PHYSICAL EXAMINATION', 'EXAMINATION',
          'REFERENCES', 'SUMMARY', 'ANATOMY', 'PHYSIOLOGY',
          'OTHER FUNGAL CONDITIONS', 'OTHER CONDITIONS', 'OTHER DISEASES',
          'NEOPLASIA', 'HEREDITARY DISEASES', 'CONGENITAL DEFECTS',
          'SIGNALMENT AND HISTORY', 'SIGNALMENT', 'HISTORY',
          'DIAGNOSIS AND TREATMENT', 'TREATMENT AND PREVENTION',
          'DIAGNOSIS AND MANAGEMENT', 'CLINICAL PRESENTATION',
          'CLINICAL FEATURES', 'DIAGNOSTIC APPROACH',
          'ETIOLOGY AND PATHOPHYSIOLOGY', 'ETIOLOGY AND PATHOGENESIS',
          'CLINICAL SIGNS AND SYMPTOMS', 'SYMPTOMS AND SIGNS',
          'PATHOPHYSIOLOGY', 'EPIDEMIOLOGY', 'OVERVIEW',
          'BACKGROUND', 'DEFINITION', 'INTRODUCTION AND EPIDEMIOLOGY',
          'HERD HEALTH', 'FLOCK HEALTH', 'POPULATION MEDICINE',
          'PRODUCTION MEDICINE', 'MANAGEMENT AND PREVENTION',
          'THERAPY', 'CLINICAL PATHOLOGY', 'GENERAL CONSIDERATIONS',
          'DIAGNOSTIC PROCEDURES', 'DIAGNOSTIC PLAN', 'OUTBREAK ASSESSMENT',
          'SCHEDULED MANAGEMENT', 'INTERVENTION(S)', 'INTEGRATED CONTROL',
          'INTEGRATED PARASITE MANAGEMENT', 'MISCELLANEOUS VACCINE NOTES',
          'OTHER VACCINES', 'VACCINES TO CONTROL ABORTION',
          'BRED DOES AND DRY DOES', 'BUCKS', 'WEANLINGS',
          'PATHOGENESIS AND CLINICAL SIGNS', 'CLINICAL SIGNS AND PATHOLOGY',
          'TRANSMISSION AND PATHOGENESIS', 'LOCALIZATION OF NEUROLOGIC LESIONS',
          'NEUROLOGIC', 'BRAIN STEM AND CRANIAL NERVE DISEASES',
          'THYROID HORMONE AND REPRODUCTION',
          'MANAGEMENT OF BACTERIAL', 'GENERAL CONSIDERATIONS IN'
        ];
        if (sectionLabels.includes(line.toUpperCase().trim())) continue;

        // Skip category headers (end with "Diseases", "Parasites", "Conditions")
        if (/(?:Diseases|Parasites|Conditions|Toxicoses|Deficiencies|Disorders)\s*$/i.test(line)) continue;

        // Skip "Causes of..." and "Miscellaneous Causes of..." section headers
        if (/^(?:Miscellaneous\s+)?(?:Causes|Risk Factors|Predisposing Factors|Epidemiology|Pathogenesis|Clinical Signs|Clinical Features|Diagnosis|Treatment|Prevention|Management|Control|Prognosis|Complications|Summary|Overview|Introduction|Background|Definition|Anatomy|Physiology|Signalment|History|Locations|Changes|No Changes)\s+(?:of|in|and|for|with|due|to)\s+/i.test(line)) continue;

        // Skip fragments with colons or specific non-disease patterns
        if (/^(?:Egg yolk|No changes|Neuroanatomic|Mentation)\b/i.test(line)) continue;

        // Skip diagnostic/procedure names that aren't diseases
        if (/\b(?:Testing|Test|Screening|Procedure|Technique|Method|Approach|Plan|Strategy|Protocol|Cytology|Biopsy|Smear|Flush|Lavage|Culture|Assay|Panel|Profile|Count|Score|Index|Ratio|Calculation|Measurement|Determination|Assessment|Evaluation|Examination|Inspection|Palpation|Auscultation|Percussion|Observation|Monitoring|Surveillance|Screening|Diagnosis|Diagnostics|Therapy|Therapeutic|Treatment|Management|Surgery|Surgical|Operation|Anesthesia|Anesthetic|Analgesia|Analgesic|Sedation|Sedative|Restraint|Immobilization|Capture|Handling|Transport|Sorting|Weighing|Measuring|Recording|Documentation|Identification|Marking|Tagging|Banding|Tattooing|Branding|Registration|Reporting|Notification|Surveillance|Monitoring|Quarantine|Isolation|Biosecurity|Sanitation|Disinfection|Hygiene|Safety|Welfare|Quality|Assurance|Control|Prevention|Management)\b/i.test(line)) continue;

        // Skip procedure names (not diseases)
        if (/\b(?:Laparotomy|Mastectomy|Cryopreservation|Biopsy|Impression Smear|Flushing|Cytology|Resection|Repar|Castration|Amputation|Enucleation|Enterectomy|Gastrostomy|Rumenotomy|Abdominocentesis|Thoracocentesis|Cystocentesis|Arthrocentesis|Synoviocentesis|Tracheostomy|Esophagostomy|Gastrotomy|Enterotomy|Colectomy|Proctopexy|Colopexy|Bursoscopy|Arthroscopy|Laparoscopy|Endoscopy|Radiography|Ultrasonography|CT Scan|MRI|Electrocardiography|Echocardiography|Blood Gas Analysis|Culture|Sensitivity Testing|PCR|ELISA|Serology|Hematology|Biochemistry|Urinalysis|Fecal Flotation|McMaster|Chamber Counting|Hematocrit|Total Protein|Fibrinogen|Blood Smear|Differential Count|Platelet Count|Coagulation Profile|Thyroid Testing|Adrenal Testing|Insulin Testing|Ovulation Testing|Pregnancy Testing|Progesterone Testing|Relaxin Testing|Amylase|Lipase|Bile Acids|Ammonia|Glucose Tolerance|ACTH Stimulation|Dexamethasone Suppression|Methionine Loading|Protein Losing|Enteropathy|Loss|Ratio|Clearance|Fraction|Excretion|Reabsorption|Temperature|Pulse|Respiration|Mucous Membrane|Capillary Refill|Condition Score|Weight|Height|Length|Girth|Angle|Gauge|Caliper|Measure)\b/i.test(line)) continue;

        // Skip management/production category names
        if (/^(?:Bred Does|Dry Does|Milking Does|Feeder Lambs|Backgrounding|Grower|Finisher|Prestarter|Starter|Developer|Teaser Animals|Infertile Rams|Intact Males|Castrated Males|Rams|Bucks|Ewes|Does|Kids|Lambs|Neonates|Weanlings|Yearlings|Adults|Seniors|Geriatric|Prepubertal|Postpubertal|Pregnant|Lactating|Dry|Milking|Open|Bred|Flushing|Teasing|Bedding|Housing|Feeding|Watering|Mineral|Vitamin|Protein|Energy|Fiber|Forage|Concentrate|Pasture|Silage|Hay|Grain|Supplement|Premix|Additive|Probiotic|Prebiotic|Enzyme|Hormone|Antibiotic|Anthelmintic|Vaccine|Drug|Medication|Treatment|Prevention|Control|Management|Production|Economics|Marketing|Records|Identification|Tagging|Banding|Tattooing|Registration|Certification|Quarantine|Biosecurity|Sanitation|Disinfection|Hygiene|Safety|Welfare|Ethics|Behavior|Handling|Restraint|Transport|Loading|Unloading|Sorting|Shearing|Hoof Trimming|Teat Dipping|Udder Care|Naval Care|Ear Tagging|Castration|Dehorning|Disbudding|Tattooing|Branding|Cutting|Docking|Tailing|Crutching|Dagging|Scorching|Mulesing|Intramammary|Injection|Infusion|Oral Dosing|Drenching|Pour-on|Spray|Dip|Bath|Wash|Flush|Lavage|Instillation|Application|Topical|Subcutaneous|Intramuscular|Intravenous|Epidural|Intrathecal|Intraperitoneal|Intrapleural|Intr articular|Intrabursal|Intralesional|Intraocular|Intranasal|Intraaural|Intrauterine|Intravaginal|Intramammary|Intramural|Intradermal|Intragastric|Intraruminal|Intraperitoneal|Intravesical|Intrathecal|Intratracheal|Intrabronchial|Intra-alveolar|Intra-osseous|Intra-articular|Intra-bursal|Intra-lesional|Intra-ocular|Intra-nasal|Intra-aural|Intra-uterine|Intra-vaginal|Intra-mammary|Intra-mural|Intra-dermal|Intra-gastric|Intra-ruminal|Intra-peritoneal|Intra-vesical|Intra-thecal|Intra-tracheal|Intra-bronchial|Intra-alveolar|Intra-osseous)\b/i.test(line)) continue;

        // Skip sentence fragments (contain common sentence words and verbs)
        if (/\b(?:is|are|was|were|been|has|have|had|may|can|should|will|would|could|this|that|these|those|after|before|during|because|since|when|where|while|although|however|therefore|thus|hence|also|which|who|whom|whose|what|why|how|associated|related|caused|predisposed|due|secondary|primary|result|following|develop|occur|include|characterized|manifest|present|typically|usually|often|rarely|commonly|generally|frequently|occasionally|sometimes|variable|depending|maintain|ensure|introduce|perform|scores|decreased|proprioception|localization|infection|abscess|forming|bacteria|virus|mouth|vibriosis|mad|itch|angora|goats|solanum|amaranthus|pigweed|la|crosse|san|angelo|nairobi|flaviviridae|reoviridae|herpesvirus|food|drug|administration|fda)\b/i.test(line)) continue;

        // Skip lines that are too long to be headings (> 40 chars)
        if (line.length > 40) continue;

        // Skip lines ending with commas, colons, semicolons, dashes, or open/close parens
        if (/[,:\-—;]$/.test(line)) continue;
        if (/[()]$/.test(line) && !/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s*\([A-Z]+\)$/.test(line)) continue;

        // Skip lines with trailing page numbers or fragments
        if (/\.\d+$/.test(line)) continue;
        if (/\s+\([A-Z]+\)$/.test(line) && !/^[A-Z]/.test(line)) continue;

        // Skip "Clinical Signs and Diagnosis" and similar compound section headers
        if (/^(?:Clinical|Diagnosis|Treatment|Prevention|Etiology|Pathogenesis|Pathology|Management|Control|Prognosis|Signalment|History|Epidemiology|Overview|Introduction|Background|Definition|Summary|Causes|Symptoms|Signs|Complications)\s+(?:and|&|\/)\s+(?:Diagnosis|Treatment|Prevention|Etiology|Pathogenesis|Pathology|Management|Control|Prognosis|Signalment|History|Epidemiology|Overview|Introduction|Background|Definition|Summary|Causes|Symptoms|Signs|Complications)/i.test(line)) continue;

        // Skip single-word generic headings
        if (/^(?:MINERALS?|VITAMINS?|PROTEINS?|FATS?|FEED|FEEDING|NUTRITION|WATER|SALT|ADDITIVES?|GENERAL|ANATOMY|PHYSIOLOGY|METHODS|TECHNIQUES|SUMMARY|REFERENCES|HERD|FLOCK|MANAGEMENT|PRODUCTION|ECONOMICS|HOUSING|FACILITIES|EQUIPMENT|BIOSECURITY|QUARANTINE|VACCINATION|PARASITES?|DEWORMING|DIPPING|SPRAYING|SURGERY|ANESTHESIA|ANALGESIA|SEDATION|REPRODUCTION|BREEDING|LACTATION|NEONATE|NEONATAL|NEOPLASIA|NEOPLASTIC|DEVELOPMENTAL|HEREDITARY|CONGENITAL|IDIOPATHIC|SIGNS|DIAGNOSIS|TREATMENT|PREVENTION|PROGNOSIS|DISEASE|SYNDROME|TOXICITY|INFECTION|ZOONOSIS|GESTATION|MAMMARY|UREMI|GASTRITIS|ENTERITIS|COLITIS|ARTHRITIS|PNEUMONIA|MASTITIS|METRITIS|PYOMETRA|ABORTION|DYSTOCIA|INFERTILITY|CACHECTIC|EMACIATED|DEHYDRATED|ANEMIC|ICTERIC|OEDMATOUS|CYANOTIC|FEBRILE|PYREXIC|TACHYCARDIC|BRADYCARDIC|TACHYPNEIC|BRADYPNEIC|POLYPNEIC|APNEIC|DYSPNEIC|ORTHOPNEIC|HYPOPNEIC|HYPERVENTILATING|COUGHING|SNEEZING|NASAL|DISCHARGE|OCULAR|CONJUNCTIVAL|CORNEAL|RETINAL|LENS|UVEAL|IRIDAL|PUPILLARY|OPTIC|AUDITORY|AURICULAR|OTITIC|NASAL|ORAL|DENTAL|PHARYNGEAL|LARYNGEAL|TRACHEAL|BRONCHIAL|PULMONARY|THORACIC|ABDOMINAL|GASTRIC|INTESTINAL|COLONIC|RECTAL|HEPATIC|PANCREATIC|SPLENIC|RENAL|URETERAL|VESICAL|URETHRAL|PROSTATIC|TESTICULAR|EPIDIDYMAL|SCROTAL|PHALLIC|PREPUTIAL|VULVAR|VAGINAL|UTERINE|OVARIAN|MAMMARY|TEAT|UDDER|ABDOMINAL|PERITONEAL|PLEURAL|PERICARDIAL|MEDIASINAL|RETROPERITONEAL|SUBCUTANEOUS|INTRAMUSCULAR|SUBCUTANEOUS|MUSCULAR|TENDINOUS|LIGAMENTOUS|ARTICULAR|CARTILAGINOUS|OSTEAL|PERIOSTEAL|BONE|JOINT|MUSCLE|TENDON|LIGAMENTOUS|FASCIAL|SKIN|HAIR|WOOL|INTEGUMENTARY|LYMPHATIC|HEMATOPOIETIC|IMMUNE|CARDIOVASCULAR|RESPIRATORY|GASTROINTESTINAL|HEPATOBILIARY|URINARY|REPRODUCTIVE|MUSCULOSKELETAL|NEUROLOGIC|ENDOCRINE|OCULAR|AUDITORY|INTEGUMENTARY)\s*$/i.test(line)) continue;

        // Skip names that are just a single generic word
        if (/^(?:Disease|Diseases|Syndrome|Syndromes|Condition|Conditions|Disorder|Disorders|Deficiency|Deficiencies|Toxicity|Toxicosis|Toxicoses|Intoxication|Poisoning|Infection|Infections|Infestation|Infestations|Parasite|Parasites|Parasitic|Bacterial|Viral|Fungal|Protozoal|Metabolic|Nutritional|Toxic|Traumatic|Degenerative|Neoplastic|Congenital|Hereditary|Developmental|Anomaly|Anomalies|Abscess|Abscesses|Tumor|Tumors|Tumour|Tumours|Neoplasia|Neoplasias|Cancer|Cancers|Carcinoma|Carcinomas|Sarcoma|Sarcomas|Lymphoma|Lymphomas|Leukemia|Leukemias|Lymphoproliferative|Myeloproliferative|Hematologic|Immunologic|Lymphatic|Cardiovascular|Respiratory|Gastrointestinal|Hepatic|Renal|Urinary|Reproductive|Mammary|Neurologic|Musculoskeletal|Integumentary|Ocular|Auditory|Endocrine|Metabolic|Nutritional|Toxic|Traumatic|Degenerative|Neoplastic|Congenital|Hereditary|Developmental|Anomaly|Anomalies|Abscess|Abscesses|Tumor|Tumors|Tumour|Tumours|Neoplasia|Neoplasias|Cancer|Cancers|Carcinoma|Carcinomas|Sarcoma|Sarcomas|Lymphoma|Lymphomas|Leukemia|Leukemias|Hematologic|Immunologic|Lymphatic|Cardiovascular|Respiratory|Gastrointestinal|Hepatic|Renal|Urinary|Reproductive|Mammary|Neurologic|Musculoskeletal|Integumentary|Ocular|Auditory|Endocrine)\s*$/i.test(line)) continue;

        // Skip lines that start with lowercase (continuation of previous line)
        if (/^[a-z]/.test(line)) continue;

        // Skip lines with more than 2 words that don't look like a disease name
        // (disease names are typically 1-5 words, title case)
        if (line.split(/\s+/).length > 6) continue;

        // Avoid duplicates
        const id = slugify(line);
        if (entries.some(e => e.id === id)) continue;

        entries.push({
          diseaseName: line,
          id,
          pageNum: page.pageNum,
          chapter: currentChapter,
          chapterTitle: currentChapterTitle,
          lineIdx
        });
      }
    }
  }

  // Extract full text for each disease entry
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    // Determine text range: from this entry to the next
    const startPage = entry.pageNum;
    const endPage = i + 1 < entries.length && entries[i + 1].chapter === entry.chapter
      ? entries[i + 1].pageNum
      : startPage + 2;

    // Collect text
    let diseaseText = pages
      .filter(p => p.pageNum >= startPage && p.pageNum <= endPage)
      .map(p => cleanPageText(p.text))
      .join('\n');

    // Try to isolate this disease's section (from heading to next heading)
    const headingIndex = diseaseText.toUpperCase().indexOf(entry.diseaseName.toUpperCase());
    if (headingIndex >= 0) {
      diseaseText = diseaseText.substring(headingIndex);
      // Find next ALL CAPS heading
      const afterHeading = diseaseText.substring(entry.diseaseName.length);
      const nextHeadingMatch = afterHeading.match(/\n([A-Z][A-Z\s\-\(\)/&,]{5,70})\n/);
      if (nextHeadingMatch) {
        diseaseText = diseaseText.substring(0, entry.diseaseName.length + (nextHeadingMatch.index || 0));
      }
    }

    // Skip if text is too short or looks like a table/figure caption
    if (diseaseText.length < 100) continue;

    const category = inferCategory(diseaseText, entry.chapterTitle);
    const species = ['sheep', 'goat']; // This manual covers sheep and goats
    const biosecurity = detectBiosecurityAlert(diseaseText, entry.diseaseName);
    const treatment = extractTreatment(diseaseText);
    const clinicalSigns = extractClinicalSigns(diseaseText);
    const visualLesions = extractVisualLesions(diseaseText);
    const physicalExamChecks = extractPhysicalExamChecks(diseaseText);
    const differentials = extractDifferentials(diseaseText);
    const redFlags = detectRedFlags(diseaseText);

    const sections = extractSections(diseaseText);
    const prevention = [];
    if (sections['prevention']) {
      prevention.push(sections['prevention'].substring(0, 300));
    }

    const card = {
      cardType: 'disease',
      id: entry.id,
      name: entry.diseaseName,
      species: species,
      category: category,
      clinicalSigns: clinicalSigns,
      visualLesions: visualLesions,
      physicalExamChecks: physicalExamChecks,
      differentialDiagnoses: differentials,
      treatment: treatment,
      prevention: prevention,
      biosecurityAlert: biosecurity,
      redFlags: redFlags,
      farmerActionCardIds: [],
      sourceCitations: [{
        document: doc.enum,
        section: `Chapter ${entry.chapter}: ${entry.chapterTitle} > ${entry.diseaseName}`,
        pageRange: `${startPage}-${endPage}`
      }]
    };

    // Only include cards with meaningful content
    if (card.clinicalSigns.length > 0 || card.visualLesions.length > 0 || card.treatment.firstLine.length > 20) {
      cards.push(card);
    }
  }

  return cards;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function titleCase(text) {
  return text
    .toLowerCase()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .replace(/\bAnd\b/g, 'and')
    .replace(/\bOf\b/g, 'of')
    .replace(/\bIn\b/g, 'in')
    .replace(/\bTo\b/g, 'to')
    .replace(/\bThe\b/g, 'the');
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  let pdfDir = 'data/pdfs';
  let outputFile = 'data/processed/all_disease_cards.json';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pdf-dir' && args[i + 1]) { pdfDir = args[++i]; }
    else if (args[i] === '--output' && args[i + 1]) { outputFile = args[++i]; }
    else if (args[i] === '--tanzania-only') { process.env.TANZANIA_ONLY = '1'; }
    else if (args[i] === '--sheep-goat-only') { process.env.SHEEP_GOAT_ONLY = '1'; }
  }

  const allCards = [];

  // Parse Tanzania STG
  if (!process.env.SHEEP_GOAT_ONLY) {
    const tanzaniaPath = path.join(pdfDir, DOCUMENTS.tanzania.filename);
    if (fs.existsSync(tanzaniaPath)) {
      console.log(`\n📖 Parsing Tanzania STG: ${tanzaniaPath}`);
      const { pages } = await extractPDF(tanzaniaPath);
      console.log(`   Extracted ${pages.length} pages`);
      const tanzaniaCards = parseTanzaniaSTG(pages);
      console.log(`   Extracted ${tanzaniaCards.length} disease cards`);
      allCards.push(...tanzaniaCards);
    } else {
      console.log(`⚠️  Tanzania STG not found: ${tanzaniaPath}`);
    }
  }

  // Parse Sheep and Goat Medicine
  if (!process.env.TANZANIA_ONLY) {
    const sheepGoatPath = path.join(pdfDir, DOCUMENTS.sheepGoat.filename);
    if (fs.existsSync(sheepGoatPath)) {
      console.log(`\n📖 Parsing Sheep and Goat Medicine: ${sheepGoatPath}`);
      const { pages } = await extractPDF(sheepGoatPath);
      console.log(`   Extracted ${pages.length} pages`);
      const sheepGoatCards = parseSheepAndGoatMedicine(pages);
      console.log(`   Extracted ${sheepGoatCards.length} disease cards`);
      allCards.push(...sheepGoatCards);
    } else {
      console.log(`⚠️  Sheep and Goat Medicine not found: ${sheepGoatPath}`);
    }
  }

  // Deduplicate by id (keep first occurrence, merge citations)
  const cardMap = new Map();
  for (const card of allCards) {
    if (cardMap.has(card.id)) {
      const existing = cardMap.get(card.id);
      // Merge source citations
      existing.sourceCitations.push(...card.sourceCitations);
      // Fill missing fields from the second card
      if (!existing.clinicalSigns.length) existing.clinicalSigns = card.clinicalSigns;
      if (!existing.visualLesions.length) existing.visualLesions = card.visualLesions;
      if (!existing.treatment.firstLine) existing.treatment = card.treatment;
    } else {
      cardMap.set(card.id, card);
    }
  }

  const dedupedCards = Array.from(cardMap.values());

  // Build output
  const output = {
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    cards: dedupedCards
  };

  // Ensure output directory exists
  const outputPath = path.resolve(outputFile);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  // Write output
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));

  console.log(`\n✅ Done: ${dedupedCards.length} disease cards written to ${outputPath}`);

  // Print summary stats
  const stats = { byCategory: {}, bySpecies: {}, notifiable: 0, zoonotic: 0, withVisualLesions: 0 };
  for (const card of dedupedCards) {
    stats.byCategory[card.category] = (stats.byCategory[card.category] || 0) + 1;
    for (const s of card.species) stats.bySpecies[s] = (stats.bySpecies[s] || 0) + 1;
    if (card.biosecurityAlert.notifiable) stats.notifiable++;
    if (card.biosecurityAlert.zoonotic) stats.zoonotic++;
    if (card.visualLesions.length > 0) stats.withVisualLesions++;
  }

  console.log('\n📊 Summary:');
  console.log('   By category:', JSON.stringify(stats.byCategory));
  console.log('   By species:', JSON.stringify(stats.bySpecies));
  console.log(`   Notifiable: ${stats.notifiable}, Zoonotic: ${stats.zoonotic}, With visual lesions: ${stats.withVisualLesions}`);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});