#!/usr/bin/env python3
"""
Veterinary Manuals PDF Parser & Chunker
========================================
Parses three veterinary manuals into structured disease cards per the JSON schema:
1. Tanzania Standard Treatment Guidelines (2022) - Primary disease matcher
2. Sheep and Goat Medicine (Pugh & Baird) - Physical exam & discriminating features
3. AgriSETA Learner Guide (US 116219) - Farmer action cards & biosecurity

Outputs: JSONL files ready for vector database ingestion (pgvector, Pinecone, Weaviate, Chroma)
"""

import json
import re
import uuid
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, asdict, field
from datetime import date
import hashlib

# PDF extraction libraries - install: pip install pdfplumber pymupdf langchain-text-splitters
try:
    import pdfplumber
except ImportError:
    pdfplumber = None

try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None

try:
    from langchain_text_splitters import RecursiveCharacterTextSplitter
except ImportError:
    RecursiveCharacterTextSplitter = None


# =============================================================================
# CONFIGURATION
# =============================================================================

@dataclass
class ManualConfig:
    """Configuration for each source manual"""
    doc_id: str
    display_name: str
    pdf_path: str
    # Page ranges where actual content exists (exclude blank pages noted in upload)
    content_page_ranges: List[Tuple[int, int]]
    # Chapter/section detection patterns
    chapter_pattern: str
    disease_entry_pattern: str
    # Species focus
    primary_species: List[str]


MANUALS = [
    ManualConfig(
        doc_id="tanzania-standard-treatment-guidelines-2022",
        display_name="Tanzania Standard Treatment Guidelines (2022)",
        pdf_path="data/pdfs/tanzania_stg_2022.pdf",
        content_page_ranges=[(1, 44), (133, 200)],  # Pages 45-132 reported blank
        chapter_pattern=r"(?i)^(chapter|section)\s+\d+[.:]\s*(.+)$",
        disease_entry_pattern=r"(?i)^(\d+\.\d+)\s+([A-Z][a-zA-Z\s\-\(\)]+)\s*$",
        primary_species=["cattle", "goats", "sheep", "poultry", "pigs"]
    ),
    ManualConfig(
        doc_id="sheep-goat-medicine-pugh-baird",
        display_name="Sheep and Goat Medicine (Pugh & Baird)",
        pdf_path="data/pdfs/sheep_goat_medicine.pdf",
        content_page_ranges=[(1, 44), (634, 800)],  # Pages 45-633 reported blank
        chapter_pattern=r"(?i)^chapter\s+\d+[.:]\s*(.+)$",
        disease_entry_pattern=r"(?i)^(\d+\.\d+)\s+([A-Z][a-zA-Z\s\-\(\)]+)\s*$",
        primary_species=["goats", "sheep"]
    ),
    ManualConfig(
        doc_id="agriseta-learner-guide-us116219",
        display_name="AgriSETA Learner Guide (US 116219)",
        pdf_path="data/pdfs/agriseta_guide.pdf",
        content_page_ranges=[(1, 44), (55, 120)],  # Pages 45-54 reported blank
        chapter_pattern=r"(?i)^(module|unit)\s+\d+[.:]\s*(.+)$",
        disease_entry_pattern=r"(?i)^(\d+\.\d+)\s+([A-Z][a-zA-Z\s\-\(\)]+)\s*$",
        primary_species=["cattle", "goats", "sheep", "poultry", "pigs"]
    )
]


# =============================================================================
# DATA CLASSES (matching JSON schema)
# =============================================================================

@dataclass
class SourceRef:
    document: str
    section: str
    pageRange: str
    paragraphIds: List[str] = field(default_factory=list)

@dataclass
class CausativeAgent:
    type: str
    name: str
    strainSerotype: Optional[str] = None
    transmissionRoutes: List[str] = field(default_factory=list)

@dataclass
class ClinicalSign:
    sign: str
    frequency: str  # always, common, uncommon, rare
    description: Optional[str] = None
    onsetTiming: Optional[str] = None
    speciesSpecific: List[str] = field(default_factory=list)

@dataclass
class VisualLesion:
    location: str
    description: str
    morphology: Optional[str] = None
    sizeRange: Optional[str] = None
    color: Optional[str] = None
    distribution: Optional[str] = None
    progression: Optional[str] = None
    photoView: List[str] = field(default_factory=list)

@dataclass
class DifferentialDiagnosis:
    diseaseName: str
    discriminatingFeatures: List[str]
    ruleOutTests: List[str] = field(default_factory=list)

@dataclass
class PhysicalExamCheck:
    check: str
    expectedFinding: str
    sourceRef: str
    species: List[str] = field(default_factory=list)

@dataclass
class DiagnosticApproach:
    physicalExamChecks: List[PhysicalExamCheck] = field(default_factory=list)
    vitalSigns: Dict[str, str] = field(default_factory=dict)
    labTests: List[str] = field(default_factory=list)

@dataclass
class Medication:
    name: str
    class_: str  # Python keyword conflict
    dose: str
    route: str
    duration: Optional[str] = None
    withdrawalPeriod: Optional[str] = None
    prescriptionOnly: bool = True

@dataclass
class Vaccination:
    available: bool
    vaccineTypes: List[str] = field(default_factory=list)
    schedule: Optional[str] = None
    notes: Optional[str] = None

@dataclass
class TreatmentControl:
    standardProtocol: str
    supportiveCare: List[str] = field(default_factory=list)
    medications: List[Medication] = field(default_factory=list)
    vaccination: Optional[Vaccination] = None
    biosecurityMeasures: List[str] = field(default_factory=list)
    disclaimer: str = "This information is for educational purposes. Always consult a licensed veterinarian for diagnosis and treatment. Do not administer prescription medications without veterinary supervision."

@dataclass
class BiosecurityAlert:
    isNotifiable: bool
    alertLevel: str  # routine, elevated, urgent, emergency
    notifiableTo: List[str] = field(default_factory=list)
    immediateActions: List[str] = field(default_factory=list)
    carcassHandling: Optional[str] = None
    movementRestrictions: Optional[str] = None

@dataclass
class FarmerActionCard:
    action: str
    steps: List[str]
    sourceRef: str
    safetyPrecautions: List[str] = field(default_factory=list)
    equipmentNeeded: List[str] = field(default_factory=list)

@dataclass
class SeasonalRiskFactor:
    season: str
    region: Optional[str] = None
    riskLevel: str = "moderate"
    contributingFactors: List[str] = field(default_factory=list)

@dataclass
class DiseaseCard:
    cardId: str
    source: SourceRef
    diseaseName: str
    diseaseNameSetswana: Optional[str] = None
    synonyms: List[str] = field(default_factory=list)
    species: List[str] = field(default_factory=list)
    causativeAgent: Optional[CausativeAgent] = None
    clinicalSigns: List[ClinicalSign] = field(default_factory=list)
    visualLesions: List[VisualLesion] = field(default_factory=list)
    differentialDiagnoses: List[DifferentialDiagnosis] = field(default_factory=list)
    diagnosticApproach: Optional[DiagnosticApproach] = None
    treatmentControl: Optional[TreatmentControl] = None
    biosecurityAlert: Optional[BiosecurityAlert] = None
    farmerActionCards: List[FarmerActionCard] = field(default_factory=list)
    seasonalRiskFactors: List[SeasonalRiskFactor] = field(default_factory=list)
    tags: List[str] = field(default_factory=list)
    version: int = 1
    lastReviewed: str = field(default_factory=lambda: date.today().isoformat())
    reviewedBy: Optional[str] = None

    def to_json(self) -> Dict:
        """Convert to JSON-serializable dict"""
        return json.loads(json.dumps(asdict(self), default=lambda o: o.__dict__))


# =============================================================================
# PDF EXTRACTION
# =============================================================================

class PDFExtractor:
    """Extract text from PDFs with page tracking"""

    def __init__(self, pdf_path: str):
        self.pdf_path = Path(pdf_path)
        self.pages_text: Dict[int, str] = {}
        self.pages_tables: Dict[int, List] = {}

    def extract(self, page_ranges: List[Tuple[int, int]]) -> Dict[int, str]:
        """Extract text from specified page ranges"""
        if pdfplumber:
            self._extract_with_pdfplumber(page_ranges)
        elif fitz:
            self._extract_with_pymupdf(page_ranges)
        else:
            raise RuntimeError("No PDF extraction library available. Install pdfplumber or pymupdf.")
        return self.pages_text

    def _extract_with_pdfplumber(self, page_ranges: List[Tuple[int, int]]):
        with pdfplumber.open(self.pdf_path) as pdf:
            for start, end in page_ranges:
                for page_num in range(start - 1, min(end, len(pdf.pages))):
                    page = pdf.pages[page_num]
                    text = page.extract_text()
                    if text and text.strip():
                        self.pages_text[page_num + 1] = text
                    # Extract tables too
                    tables = page.extract_tables()
                    if tables:
                        self.pages_tables[page_num + 1] = tables

    def _extract_with_pymupdf(self, page_ranges: List[Tuple[int, int]]):
        doc = fitz.open(self.pdf_path)
        for start, end in page_ranges:
            for page_num in range(start - 1, min(end, len(doc))):
                page = doc[page_num]
                text = page.get_text()
                if text and text.strip():
                    self.pages_text[page_num + 1] = text
        doc.close()

    def get_full_text(self) -> str:
        """Get all extracted text concatenated with page markers"""
        parts = []
        for page_num in sorted(self.pages_text.keys()):
            parts.append(f"\n--- PAGE {page_num} ---\n{self.pages_text[page_num]}")
        return "".join(parts)


# =============================================================================
# TEXT CHUNKING & PARSING
# =============================================================================

class VeterinaryTextParser:
    """Parse veterinary manual text into structured disease cards"""

    def __init__(self, manual: ManualConfig):
        self.manual = manual
        self.current_section = ""
        self.current_chapter = ""

    def parse(self, pages_text: Dict[int, str]) -> List[DiseaseCard]:
        """Main parsing entry point"""
        full_text = self._concatenate_pages(pages_text)
        sections = self._split_into_sections(full_text)
        disease_cards = []

        for section_title, section_text, page_range in sections:
            cards = self._parse_section(section_title, section_text, page_range)
            disease_cards.extend(cards)

        return disease_cards

    def _concatenate_pages(self, pages_text: Dict[int, str]) -> str:
        """Combine pages with markers"""
        parts = []
        for page_num in sorted(pages_text.keys()):
            parts.append(f"[PAGE {page_num}]\n{pages_text[page_num]}")
        return "\n\n".join(parts)

    def _split_into_sections(self, text: str) -> List[Tuple[str, str, str]]:
        """Split text into chapters/sections with page ranges"""
        sections = []
        lines = text.split('\n')

        current_section = "Introduction"
        current_content = []
        section_start_page = 1
        current_page = 1

        for line in lines:
            # Track page markers
            page_match = re.match(r'\[PAGE (\d+)\]', line)
            if page_match:
                current_page = int(page_match.group(1))
                continue

            # Detect chapter/section headers
            chapter_match = re.match(self.manual.chapter_pattern, line.strip())
            if chapter_match:
                # Save previous section
                if current_content:
                    page_range = f"{section_start_page}-{current_page}"
                    sections.append((current_section, "\n".join(current_content), page_range))
                # Start new section
                current_section = chapter_match.group(2).strip() if len(chapter_match.groups()) > 1 else chapter_match.group(1)
                current_content = []
                section_start_page = current_page
            else:
                current_content.append(line)

        # Don't forget last section
        if current_content:
            page_range = f"{section_start_page}-{current_page}"
            sections.append((current_section, "\n".join(current_content), page_range))

        return sections

    def _parse_section(self, section_title: str, text: str, page_range: str) -> List[DiseaseCard]:
        """Parse a section for disease entries"""
        cards = []

        # Split by disease entry pattern
        disease_splits = re.split(f"({self.manual.disease_entry_pattern})", text, flags=re.MULTILINE)

        current_disease = None
        current_content = []

        for i, part in enumerate(disease_splits):
            if re.match(self.manual.disease_entry_pattern, part.strip(), re.MULTILINE):
                # Save previous disease
                if current_disease and current_content:
                    card = self._build_disease_card(
                        current_disease, "\n".join(current_content), section_title, page_range
                    )
                    if card:
                        cards.append(card)
                # Start new disease
                current_disease = part.strip()
                current_content = []
            else:
                current_content.append(part)

        # Last disease
        if current_disease and current_content:
            card = self._build_disease_card(
                current_disease, "\n".join(current_content), section_title, page_range
            )
            if card:
                cards.append(card)

        return cards

    def _build_disease_card(
        self,
        disease_header: str,
        content: str,
        section_title: str,
        page_range: str
    ) -> Optional[DiseaseCard]:
        """Build a disease card from parsed content"""
        # Extract disease name from header
        disease_name = self._extract_disease_name(disease_header)
        if not disease_name:
            return None

        card_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{self.manual.doc_id}:{disease_name}"))

        # Create source reference
        source = SourceRef(
            document=self.manual.doc_id,
            section=section_title,
            pageRange=page_range
        )

        # Initialize card with required fields
        card = DiseaseCard(
            cardId=card_id,
            source=source,
            diseaseName=disease_name,
            species=self._infer_species(content)
        )

        # Parse content into structured fields
        self._parse_clinical_signs(content, card)
        self._parse_visual_lesions(content, card)
        self._parse_causative_agent(content, card)
        self._parse_treatment_control(content, card)
        self._parse_biosecurity_alert(content, card)
        self._parse_differentials(content, card)
        self._parse_diagnostic_approach(content, card)
        self._parse_farmer_actions(content, card)
        self._generate_tags(card)

        return card

    def _extract_disease_name(self, header: str) -> Optional[str]:
        """Extract clean disease name from header"""
        match = re.match(r"[\d\.]+\s+(.+)", header.strip())
        if match:
            return match.group(1).strip()
        return header.strip() if header.strip() else None

    def _infer_species(self, content: str) -> List[str]:
        """Infer affected species from content"""
        species_keywords = {
            "cattle": ["cattle", "bovine", "cow", "bull", "calf", "oxen"],
            "goats": ["goat", "caprine", "kid", "doe", "buck"],
            "sheep": ["sheep", "ovine", "lamb", "ewe", "ram"],
            "poultry": ["poultry", "chicken", "hen", "broiler", "layer", "bird", "fowl"],
            "pigs": ["pig", "swine", "porcine", "sow", "boar", "piglet"]
        }

        content_lower = content.lower()
        found = []
        for species, keywords in species_keywords.items():
            if any(kw in content_lower for kw in keywords):
                found.append(species)

        return found if found else self.manual.primary_species

    def _parse_clinical_signs(self, content: str, card: DiseaseCard):
        """Extract clinical signs with frequency"""
        # Look for symptom lists
        sign_patterns = [
            r"(?i)clinical signs?:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)symptoms?:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)signs and symptoms:?\s*(.+?)(?:\n\n|\n\d+\.|$)"
        ]

        for pattern in sign_patterns:
            match = re.search(pattern, content, re.DOTALL)
            if match:
                signs_text = match.group(1)
                signs = self._split_signs(signs_text)
                for sign in signs:
                    card.clinicalSigns.append(ClinicalSign(
                        sign=sign,
                        frequency="common"  # Default, could be enhanced with NLP
                    ))
                break

    def _split_signs(self, text: str) -> List[str]:
        """Split symptom text into individual signs"""
        # Split by common delimiters
        parts = re.split(r'[;,]\s*|\n\s*[-•]\s*|\n\d+\.\s*', text)
        signs = [p.strip() for p in parts if p.strip() and len(p.strip()) > 3]
        return signs[:20]  # Limit

    def _parse_visual_lesions(self, content: str, card: DiseaseCard):
        """Extract visual lesion descriptions for vision matching"""
        lesion_keywords = [
            "lesion", "vesicle", "ulcer", "erosion", "nodule", "papule",
            "blister", "pustule", "crust", "scab", "swelling", "edema",
            "hemorrhage", "necrosis", "exudate", "discharge"
        ]

        content_lower = content.lower()
        for keyword in lesion_keywords:
            if keyword in content_lower:
                # Extract surrounding context
                pattern = rf".{{0,100}}{re.escape(keyword)}.{{0,200}}"
                matches = re.findall(pattern, content, re.IGNORECASE | re.DOTALL)
                for match in matches[:3]:  # Limit matches per keyword
                    location = self._infer_lesion_location(match)
                    card.visualLesions.append(VisualLesion(
                        location=location,
                        description=match.strip()[:500],
                        morphology=keyword
                    ))

    def _infer_lesion_location(self, text: str) -> str:
        """Infer anatomical location from lesion description"""
        location_keywords = {
            "oral_cavity": ["mouth", "oral", "buccal", "tongue", "gum", "dental"],
            "lips": ["lip", "labial"],
            "nasal_planum": ["nose", "nasal", "nostril"],
            "eyes": ["eye", "ocular", "conjunctiva", "eyelid"],
            "coronary_band": ["coronary", "coronet", "hoof head"],
            "interdigital_space": ["interdigital", "between toes", "claw"],
            "hooves": ["hoof", "claw", "foot"],
            "udder": ["udder", "teat", "mammary"],
            "skin_general": ["skin", "cutaneous", "dermal"],
            "respiratory_tract": ["lung", "trachea", "bronchi", "respiratory"],
            "gastrointestinal": ["abomasum", "intestin", "rumen", "stomach", "gut"]
        }

        text_lower = text.lower()
        for location, keywords in location_keywords.items():
            if any(kw in text_lower for kw in keywords):
                return location
        return "skin_general"

    def _parse_causative_agent(self, content: str, card: DiseaseCard):
        """Extract causative agent information"""
        agent_patterns = {
            "virus": ["virus", "viral"],
            "bacterium": ["bacterium", "bacterial", "bacillus", "coccus"],
            "parasite": ["parasite", "parasitic", "worm", "fluke", "tick", "mite"],
            "fungus": ["fungus", "fungal", "yeast", "mould", "mold"],
            "toxin": ["toxin", "toxic", "poison"],
            "nutritional": ["deficiency", "nutritional", "mineral", "vitamin"]
        }

        content_lower = content.lower()
        for agent_type, keywords in agent_patterns.items():
            if any(kw in content_lower for kw in keywords):
                # Try to extract specific name
                name_match = re.search(
                    rf"(?i)({keywords[0]}\s+\w+\s+\w+|{keywords[0]}\s+\w+)",
                    content
                )
                agent_name = name_match.group(1) if name_match else agent_type.capitalize()
                card.causativeAgent = CausativeAgent(type=agent_type, name=agent_name)
                break

    def _parse_treatment_control(self, content: str, card: DiseaseCard):
        """Extract treatment and control measures"""
        treatment_patterns = [
            r"(?i)treatment:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)control:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)management:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)therapy:?\s*(.+?)(?:\n\n|\n\d+\.|$)"
        ]

        standard_protocol = "Supportive care; consult veterinarian for specific treatment."
        medications = []
        supportive_care = []
        vaccination = None
        biosecurity = []

        for pattern in treatment_patterns:
            match = re.search(pattern, content, re.DOTALL)
            if match:
                text = match.group(1).strip()
                standard_protocol = text[:500]

                # Extract medication names
                med_matches = re.findall(
                    r"(?i)\b(penicillin|oxytetracycline|sulfonamide|ivermectin|albendazole|levamisole|vitamin\s+\w+|antibiotic|anthelmintic|anti-inflammatory)\b",
                    text
                )
                for med in set(med_matches):
                    medications.append(Medication(
                        name=med.capitalize(),
                        class_="antimicrobial" if "penicillin" in med.lower() or "tetracycline" in med.lower() else "other",
                        dose="Per veterinary prescription",
                        route="As directed",
                        prescriptionOnly=True
                    ))

                # Supportive care
                if "supportive" in text.lower():
                    supportive_care.append("Provide clean water, nutrition, and shelter")
                if "isolat" in text.lower():
                    biosecurity.append("Isolate affected animals")
                break

        # Vaccination info
        vacc_match = re.search(r"(?i)vaccin\w+.+?(?:\n\n|\n\d+\.|$)", content, re.DOTALL)
        if vacc_match:
            vaccination = Vaccination(
                available=True,
                vaccineTypes=["Refer to local veterinary office"],
                schedule=vacc_match.group(0)[:200],
                notes="Consult District Veterinary Officer for current vaccine availability"
            )

        card.treatmentControl = TreatmentControl(
            standardProtocol=standard_protocol,
            supportiveCare=supportive_care,
            medications=medications,
            vaccination=vaccination,
            biosecurityMeasures=biosecurity
        )

    def _parse_biosecurity_alert(self, content: str, card: DiseaseCard):
        """Extract notifiable disease alerts"""
        notifiable_keywords = [
            "notifiable", "reportable", "scheduled disease",
            "foot-and-mouth", "fmd", "rinderpest", "cbpp", "pps",
            "anthrax", "lumpy skin", "newcastle", "avian influenza",
            "swine fever", "ppr", "blue tongue"
        ]

        content_lower = content.lower()
        is_notifiable = any(kw in content_lower for kw in notifiable_keywords)

        alert_level = "routine"
        if any(kw in content_lower for kw in ["emergency", "urgent", "immediately", "outbreak"]):
            alert_level = "emergency"
        elif any(kw in content_lower for kw in ["notifiable", "reportable", "scheduled"]):
            alert_level = "urgent"
        elif is_notifiable:
            alert_level = "elevated"

        immediate_actions = []
        if is_notifiable:
            immediate_actions = [
                "Isolate affected animals immediately",
                "Contact District Veterinary Officer within 24 hours",
                "Do not move animals off farm",
                "Restrict visitors and vehicle access"
            ]

        card.biosecurityAlert = BiosecurityAlert(
            isNotifiable=is_notifiable,
            alertLevel=alert_level,
            notifiableTo=["District Veterinary Officer", "Department of Veterinary Services"] if is_notifiable else [],
            immediateActions=immediate_actions,
            carcassHandling="Do not open carcasses; await veterinary officer for sampling" if is_notifiable else None,
            movementRestrictions="Quarantine premises; no animal movement without permit" if is_notifiable else None
        )

    def _parse_differentials(self, content: card, card: DiseaseCard):
        """Extract differential diagnoses"""
        diff_patterns = [
            r"(?i)differential diagnos\w*:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)differs from:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)distinguish from:?\s*(.+?)(?:\n\n|\n\d+\.|$)"
        ]

        for pattern in diff_patterns:
            match = re.search(pattern, content, re.DOTALL)
            if match:
                diff_text = match.group(1)
                # Simple split - would benefit from NLP
                diseases = re.split(r'[;,]\s*|\n\s*[-•]\s*', diff_text)
                for d in diseases[:5]:
                    d = d.strip()
                    if d and len(d) > 3:
                        card.differentialDiagnoses.append(DifferentialDiagnosis(
                            diseaseName=d,
                            discriminatingFeatures=[f"Distinguish from {card.diseaseName} by clinical presentation"],
                            ruleOutTests=["Laboratory confirmation required"]
                        ))
                break

    def _parse_diagnostic_approach(self, content: str, card: DiseaseCard):
        """Extract physical exam checks from Sheep & Goat Medicine"""
        if self.manual.doc_id != "sheep-goat-medicine-pugh-baird":
            return

        exam_patterns = [
            r"(?i)physical exam\w*:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)clinical exam\w*:?\s*(.+?)(?:\n\n|\n\d+\.|$)",
            r"(?i)examination:?\s*(.+?)(?:\n\n|\n\d+\.|$)"
        ]

        checks = []
        for pattern in exam_patterns:
            match = re.search(pattern, content, re.DOTALL)
            if match:
                exam_text = match.group(1)
                exam_lines = re.split(r'\n\s*[-•]\s*|\n\d+\.\s*', exam_text)
                for line in exam_lines[:10]:
                    line = line.strip()
                    if line and len(line) > 5:
                        checks.append(PhysicalExamCheck(
                            check=line,
                            expectedFinding="As per clinical presentation",
                            sourceRef=f"{self.manual.display_name} > {card.source.section}",
                            species=card.species
                        ))
                break

        if checks:
            card.diagnosticApproach = DiagnosticApproach(physicalExamChecks=checks)

    def _parse_farmer_actions(self, content: str, card: DiseaseCard):
        """Extract farmer action cards from AgriSETA guide"""
        if self.manual.doc_id != "agriseta-learner-guide-us116219":
            return

        action_keywords = [
            "isolation", "restrain", "dip", "drench", "inject",
            "vaccinat", "handl", "transport", "biosecurity"
        ]

        content_lower = content.lower()
        for keyword in action_keywords:
            if keyword in content_lower:
                pattern = rf".{{0,50}}{re.escape(keyword)}.{{0,300}}"
                matches = re.findall(pattern, content, re.IGNORECASE | re.DOTALL)
                for match in matches[:2]:
                    card.farmerActionCards.append(FarmerActionCard(
                        action=keyword.capitalize(),
                        steps=[match.strip()[:200]],
                        sourceRef=f"{self.manual.display_name} > {card.source.section}",
                        safetyPrecautions=["Wear protective equipment", "Follow label instructions"],
                        equipmentNeeded=["Basic handling equipment"]
                    ))

    def _generate_tags(self, card: DiseaseCard):
        """Generate searchable tags"""
        tags = set()

        # From disease name
        tags.add(card.diseaseName.lower().replace(" ", "_"))

        # From species
        tags.update(card.species)

        # From causative agent
        if card.causativeAgent:
            tags.add(card.causativeAgent.type)

        # From biosecurity
        if card.biosecurityAlert and card.biosecurityAlert.isNotifiable:
            tags.add("notifiable")

        # From severity indicators
        content_lower = " ".join([s.sign for s in card.clinicalSigns]).lower()
        if any(kw in content_lower for kw in ["death", "mortality", "fatal", "high"]):
            tags.add("high_mortality")

        # From lesion morphology
        for lesion in card.visualLesions:
            if lesion.morphology:
                tags.add(lesion.morphology)

        card.tags = sorted(tags)


# =============================================================================
# VECTOR DATABASE PREPARATION
# =============================================================================

class VectorDBPreparer:
    """Prepare disease cards for vector database ingestion"""

    def __init__(self, chunk_size: int = 1000, chunk_overlap: int = 200):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        if RecursiveCharacterTextSplitter:
            self.splitter = RecursiveCharacterTextSplitter(
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
                separators=["\n\n", "\n", ". ", " ", ""]
            )
        else:
            self.splitter = None

    def create_chunks(self, card: DiseaseCard) -> List[Dict]:
        """Create vector-ready chunks from a disease card"""
        chunks = []

        # Chunk 1: Full disease card summary (for retrieval)
        summary = self._create_summary(card)
        chunks.append({
            "id": f"{card.cardId}_summary",
            "card_id": card.cardId,
            "chunk_type": "summary",
            "text": summary,
            "metadata": {
                "disease_name": card.diseaseName,
                "species": card.species,
                "source": card.source.document,
                "section": card.source.section,
                "page_range": card.source.pageRange,
                "tags": card.tags,
                "is_notifiable": card.biosecurityAlert.isNotifiable if card.biosecurityAlert else False
            }
        })

        # Chunk 2: Visual lesions (for image matching)
        if card.visualLesions:
            lesions_text = "\n".join([
                f"{lesion.location}: {lesion.description}"
                for lesion in card.visualLesions
            ])
            chunks.append({
                "id": f"{card.cardId}_lesions",
                "card_id": card.cardId,
                "chunk_type": "visual_lesions",
                "text": lesions_text,
                "metadata": {
                    "disease_name": card.diseaseName,
                    "species": card.species,
                    "source": card.source.document,
                    "lesion_count": len(card.visualLesions)
                }
            })

        # Chunk 3: Clinical signs (for symptom matching)
        if card.clinicalSigns:
            signs_text = "\n".join([
                f"{sign.sign} ({sign.frequency})"
                for sign in card.clinicalSigns
            ])
            chunks.append({
                "id": f"{card.cardId}_signs",
                "card_id": card.cardId,
                "chunk_type": "clinical_signs",
                "text": signs_text,
                "metadata": {
                    "disease_name": card.diseaseName,
                    "species": card.species,
                    "source": card.source.document
                }
            })

        # Chunk 4: Differential diagnoses (for follow-up questioning)
        if card.differentialDiagnoses:
            diff_text = "\n".join([
                f"{diff.diseaseName}: {'; '.join(diff.discriminatingFeatures)}"
                for diff in card.differentialDiagnoses
            ])
            chunks.append({
                "id": f"{card.cardId}_differentials",
                "card_id": card.cardId,
                "chunk_type": "differentials",
                "text": diff_text,
                "metadata": {
                    "disease_name": card.diseaseName,
                    "species": card.species,
                    "source": card.source.document
                }
            })

        # Chunk 5: Treatment protocol (for treatment retrieval)
        if card.treatmentControl:
            treatment_text = card.treatmentControl.standardProtocol
            if card.treatmentControl.supportiveCare:
                treatment_text += "\nSupportive care: " + "; ".join(card.treatmentControl.supportiveCare)
            chunks.append({
                "id": f"{card.cardId}_treatment",
                "card_id": card.cardId,
                "chunk_type": "treatment",
                "text": treatment_text,
                "metadata": {
                    "disease_name": card.diseaseName,
                    "species": card.species,
                    "source": card.source.document,
                    "has_medications": len(card.treatmentControl.medications) > 0,
                    "vaccination_available": card.treatmentControl.vaccination.available if card.treatmentControl.vaccination else False
                }
            })

        # Chunk 6: Biosecurity alert (for emergency retrieval)
        if card.biosecurityAlert and card.biosecurityAlert.isNotifiable:
            alert_text = f"NOTIFIABLE DISEASE: {card.diseaseName}\n"
            alert_text += f"Alert level: {card.biosecurityAlert.alertLevel}\n"
            alert_text += "Immediate actions: " + "; ".join(card.biosecurityAlert.immediateActions)
            chunks.append({
                "id": f"{card.cardId}_alert",
                "card_id": card.cardId,
                "chunk_type": "biosecurity_alert",
                "text": alert_text,
                "metadata": {
                    "disease_name": card.diseaseName,
                    "species": card.species,
                    "source": card.source.document,
                    "alert_level": card.biosecurityAlert.alertLevel,
                    "notifiable_to": card.biosecurityAlert.notifiableTo
                }
            })

        # Chunk 7: Farmer action cards (for practical guidance)
        if card.farmerActionCards:
            action_text = "\n".join([
                f"{card.action}: {'; '.join(card.steps)}"
                for card in card.farmerActionCards
            ])
            chunks.append({
                "id": f"{card.cardId}_actions",
                "card_id": card.cardId,
                "chunk_type": "farmer_actions",
                "text": action_text,
                "metadata": {
                    "disease_name": card.diseaseName,
                    "species": card.species,
                    "source": card.source.document
                }
            })

        return chunks

    def _create_summary(self, card: DiseaseCard) -> str:
        """Create a comprehensive summary for retrieval"""
        parts = [
            f"Disease: {card.diseaseName}",
            f"Species: {', '.join(card.species)}"
        ]

        if card.causativeAgent:
            parts.append(f"Causative agent: {card.causativeAgent.name} ({card.causativeAgent.type})")

        if card.clinicalSigns:
            signs = ", ".join([s.sign for s in card.clinicalSigns[:10]])
            parts.append(f"Clinical signs: {signs}")

        if card.visualLesions:
            lesions = ", ".join([f"{l.location} ({l.morphology})" for l in card.visualLesions[:5]])
            parts.append(f"Visual lesions: {lesions}")

        if card.treatmentControl:
            parts.append(f"Treatment: {card.treatmentControl.standardProtocol[:200]}")

        if card.biosecurityAlert and card.biosecurityAlert.isNotifiable:
            parts.append(f"⚠️ NOTIFIABLE - Alert level: {card.biosecurityAlert.alertLevel}")

        return "\n".join(parts)


# =============================================================================
# MAIN PIPELINE
# =============================================================================

def process_manual(manual: ManualConfig, output_dir: Path) -> List[DiseaseCard]:
    """Process a single manual end-to-end"""
    print(f"\n{'='*60}")
    print(f"Processing: {manual.display_name}")
    print(f"{'='*60}")

    # Extract PDF
    print(f"Extracting text from {manual.pdf_path}...")
    extractor = PDFExtractor(manual.pdf_path)
    pages_text = extractor.extract(manual.content_page_ranges)
    print(f"Extracted {len(pages_text)} pages with content")

    # Parse into disease cards
    print("Parsing disease entries...")
    parser = VeterinaryTextParser(manual)
    cards = parser.parse(pages_text)
    print(f"Parsed {len(cards)} disease cards")

    # Save raw cards
    cards_file = output_dir / f"{manual.doc_id}_cards.jsonl"
    with open(cards_file, 'w') as f:
        for card in cards:
            f.write(json.dumps(card.to_json()) + '\n')
    print(f"Saved cards to {cards_file}")

    # Create vector chunks
    print("Creating vector chunks...")
    preparer = VectorDBPreparer()
    all_chunks = []
    for card in cards:
        all_chunks.extend(preparer.create_chunks(card))

    chunks_file = output_dir / f"{manual.doc_id}_chunks.jsonl"
    with open(chunks_file, 'w') as f:
        for chunk in all_chunks:
            f.write(json.dumps(chunk) + '\n')
    print(f"Created {len(all_chunks)} vector chunks")
    print(f"Saved chunks to {chunks_file}")

    return cards


def main():
    import argparse

    parser = argparse.ArgumentParser(description="Parse veterinary manuals into structured disease cards")
    parser.add_argument("--pdf-dir", default="data/pdfs", help="Directory containing PDF files")
    parser.add_argument("--output-dir", default="data/processed", help="Output directory for JSONL files")
    parser.add_argument("--manuals", nargs="+", choices=[m.doc_id for m in MANUALS],
                        help="Specific manuals to process (default: all)")
    args = parser.parse_args()

    pdf_dir = Path(args.pdf_dir)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    manuals_to_process = MANUALS
    if args.manuals:
        manuals_to_process = [m for m in MANUALS if m.doc_id in args.manuals]

    all_cards = []
    for manual in manuals_to_process:
        # Update PDF path
        manual.pdf_path = str(pdf_dir / Path(manual.pdf_path).name)
        if not Path(manual.pdf_path).exists():
            print(f"WARNING: PDF not found: {manual.pdf_path}")
            continue

        cards = process_manual(manual, output_dir)
        all_cards.extend(cards)

    # Create combined output
    combined_cards_file = output_dir / "all_disease_cards.jsonl"
    with open(combined_cards_file, 'w') as f:
        for card in all_cards:
            f.write(json.dumps(card.to_json()) + '\n')

    combined_chunks_file = output_dir / "all_chunks.jsonl"
    preparer = VectorDBPreparer()
    all_chunks = []
    for card in all_cards:
        all_chunks.extend(preparer.create_chunks(card))
    with open(combined_chunks_file, 'w') as f:
        for chunk in all_chunks:
            f.write(json.dumps(chunk) + '\n')

    print(f"\n{'='*60}")
    print(f"COMPLETE: {len(all_cards)} total disease cards, {len(all_chunks)} vector chunks")
    print(f"Output directory: {output_dir}")
    print(f"{'='*60}")


if __name__ == "__main__":
    main()