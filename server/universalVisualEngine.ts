import fs from 'node:fs';
import path from 'node:path';
import { executeUniversalAiImageGeneration } from './brainstineImageEngine.ts';
import { CURATED_EDUCATIONAL_VISUALS, type CuratedEducationalVisual } from '../src/lib/visualLearningEngine.ts';

/**
 * BRAINSTINE UNIVERSAL VISUAL LEARNING ENGINE
 *
 * General-purpose educational visual intelligence system supporting ALL academic disciplines
 * (medicine, biology, chemistry, physics, mathematics, engineering, computer science, history,
 * geography, economics, accounting, law, architecture, agriculture, literature, and arts).
 *
 * Design principles:
 * 1. Subject-aware visual classification: distinguishes subject illustrations, structural
 *    anatomies/cutaways, cyclic/process mechanisms, economic/math graphs, historical timelines,
 *    accounting frameworks, and literary models without defaulting everything to generic flowcharts.
 * 2. Curated realistic educational plates (/public/edu-visuals/*.jpg) served natively with honest
 *    resolution & attribution metadata when a high-resolution plate matches the academic subject.
 * 3. High-detail 1024x1024 domain-specific SVG educational illustrations for concepts not covered by
 *    a raster plate, with strict XML escaping and wrapped typography so text never clips.
 * 4. Multi-visual bundle generation for complex queries (up to 2-3 complementary, non-duplicate visuals).
 * 5. Honest fallback (needsVisual: false) for greetings, acknowledgements, or purely conversational inputs.
 */

export type AcademicDiscipline =
  | 'medicine_anatomy'
  | 'biology_chemistry_physics'
  | 'mathematics_statistics'
  | 'engineering'
  | 'computer_science'
  | 'history_humanities'
  | 'geography_environmental'
  | 'economics_business'
  | 'law_political_science'
  | 'architecture_design'
  | 'agriculture'
  | 'literature_arts'
  | 'interdisciplinary';

export type VisualType =
  | 'anatomical_illustration'
  | 'scientific_illustration'
  | 'technical_cutaway'
  | 'architectural_representation'
  | 'historical_scene'
  | 'geographical_map'
  | 'mathematical_graph'
  | 'statistical_chart'
  | 'molecular_structure'
  | 'computer_system_hardware'
  | 'business_economic_visualization'
  | 'legal_governance_framework'
  | 'agricultural_system'
  | 'literary_narrative_arc'
  | 'process_flowchart'
  | 'comparative_illustration'
  | 'none';

export type VisualSubType =
  | 'human_heart_anatomy'
  | 'cardiac_cycle_phases'
  | 'eukaryotic_cell'
  | 'photosynthesis_process'
  | 'chloroplast_structure'
  | 'dna_helix'
  | 'mitochondria_atp'
  | 'cerebral_cortex'
  | 'renal_nephron'
  | 'mechanical_engine'
  | 'computer_motherboard'
  | 'water_cycle'
  | 'supply_demand_equilibrium'
  | 'accounting_equation'
  | 'french_revolution'
  | 'literary_character'
  | 'literary_plot_arc'
  | 'math_function_plot'
  | 'molecular_geometry'
  | 'historical_timeline'
  | 'architectural_elevation'
  | 'legal_powers'
  | 'geological_strata'
  | 'agricultural_rotation'
  | 'decision_flowchart'
  | 'comparative_matrix'
  | 'structured_concept_map'
  | 'none';

export interface VisualSpecification {
  subject: string;
  topic: string;
  subtopic?: string;
  discipline: AcademicDiscipline;
  educationalObjective: string;
  visualType: VisualType;
  visualSubType?: VisualSubType;
  needsVisual: boolean;
  mainObjects: string[];
  spatialRelationships: string[];
  requiredLabels: string[];
  annotations: string[];
  sourceEvidence: string;
  accuracyConstraints: string[];
  composition: string;
  confidence: number;
  recommendedMethod: 'ai_generation' | 'retrieval' | 'structured_svg_render' | 'none';
}

export interface RenderedVisualOutput {
  visualType: VisualType;
  methodUsed: 'ai_generation' | 'structured_svg_render' | 'retrieval' | 'fallback';
  title: string;
  caption: string;
  svgContent?: string;
  imageUrl?: string;
  exactResolution?: string;
  attribution?: string;
  license?: string;
  modality?: 'photography' | 'diagram' | 'hybrid';
  labelDetails?: Array<{ label: string; detail?: string }>;
  specification: VisualSpecification;
  generatedAt: string;
}

const CONVERSATIONAL_ONLY_RX =
  /^\s*(?:hi+|hello+|hey+|good\s+(?:morning|afternoon|evening)|(?:many\s+)?thanks?(?:\s+(?:so|very)\s+much)?(?:\s+for\s+(?:your\s+help|the\s+help|explaining|that))?|thank\s+you(?:\s+(?:very|so)\s+much)?(?:\s+for\s+(?:your\s+help|the\s+help|explaining|that))?|ok(?:ay)?(?:[,\s]+(?:got\s+it|thanks?|thank\s+you))*|got\s+it(?:[,\s]+(?:thanks?|thank\s+you))?|understood|cool|great|awesome|bye|goodbye|yes|no|sure|hello,?\s+can you help me study today\??|can you help me(?: today)?\??)\s*[!?.]*\s*$/i;

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine - 1) + '…' : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const reconstructed = lines.join(' ');
    const full = words.join(' ');
    if (full.length > reconstructed.length + 2 && !lines[maxLines - 1].endsWith('…')) {
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(4, maxCharsPerLine - 1)) + '…';
    }
  }
  return lines;
}

function renderSvgTextLines(
  text: string,
  x: number,
  y: number,
  options: {
    maxChars?: number;
    maxLines?: number;
    lineHeight?: number;
    fill?: string;
    fontSize?: number;
    fontWeight?: string | number;
    textAnchor?: 'start' | 'middle' | 'end';
  } = {}
): string {
  const {
    maxChars = 34,
    maxLines = 2,
    lineHeight = 20,
    fill = '#e2e8f0',
    fontSize = 15,
    fontWeight = 'normal',
    textAnchor = 'middle',
  } = options;
  const lines = wrapTextLines(text, maxChars, maxLines);
  return lines
    .map(
      (line, idx) =>
        `<text x="${x}" y="${y + idx * lineHeight}" fill="${fill}" font-size="${fontSize}" font-weight="${fontWeight}" text-anchor="${textAnchor}">${escapeXml(line)}</text>`
    )
    .join('');
}

function inferCleanTopicTitle(rawContent: string, fallbackSubject?: string): string {
  const firstLine = (rawContent || '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('CONTEXT:') && !l.startsWith('ATTACHED'));

  const candidate = (firstLine || rawContent || fallbackSubject || 'Academic Concept')
    .replace(/^(?:please\s+)?(?:explain|what is|what are|describe|define|teach me about|how does|how do|show me)\s+(?:the\s+|a\s+|an\s+)?/i, '')
    .replace(/[?.!]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (fallbackSubject && fallbackSubject !== 'Academic Studies' && fallbackSubject !== 'General Studies') {
    return fallbackSubject.trim();
  }
  if (!candidate) return fallbackSubject || 'Academic Concept';
  return candidate.length > 62 ? candidate.slice(0, 59).trim() + '...' : candidate;
}

/**
 * Splits prompt text vs explanation text so core topic matching weights the student's question highest
 * while using the explanation for rich structural detail.
 */
function extractQuerySignalText(content: string): {
  primaryQuery: string;
  fullText: string;
} {
  const normalized = (content || '').trim();
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
  // In createApiApp, textPrompt is joined before cleanReply; take first ~260 chars as primary signal
  const primaryQuery = (lines.slice(0, 3).join(' ') || normalized).slice(0, 260).toLowerCase();
  return {
    primaryQuery,
    fullText: normalized.toLowerCase(),
  };
}

function scorePatterns(text: string, patterns: RegExp[]): number {
  let score = 0;
  for (const rx of patterns) {
    const flags = rx.flags.includes('g') ? rx.flags : `${rx.flags}g`;
    const matches = text.match(new RegExp(rx.source, flags));
    if (matches) score += matches.length;
  }
  return score;
}

export function findCuratedPlatesForPrompt(
  content: string,
  subjectContext?: string
): CuratedEducationalVisual[] {
  const { primaryQuery, fullText } = extractQuerySignalText(content);
  const subj = (subjectContext || '').toLowerCase();

  // Hard guard: non-biological Finance/Forex/Accounting/CS/Law prompts never match biological plates
  const isNonBioDomain =
    /\b(forex|candlestick|ohlc|currency pair|accounting|balance sheet|debit|credit|ledger|supply and demand|motherboard|pcie|dimm|mechanical engine|piston|crankshaft|french revolution|literary character|protagonist)\b/i.test(
      `${primaryQuery} ${subj}`
    );

  const scored: Array<{ plate: CuratedEducationalVisual; score: number }> = [];

  for (const plate of CURATED_EDUCATIONAL_VISUALS) {
    const isBioMedPlate =
      plate.id.startsWith('med-') || plate.id.startsWith('bio-');
    if (isNonBioDomain && isBioMedPlate) {
      continue;
    }

    const qScore = scorePatterns(primaryQuery, plate.matchPatterns) * 3;
    const fScore = scorePatterns(fullText, plate.matchPatterns);
    const total = qScore + fScore;
    if (total <= 0) continue;

    if (!plate.requiredAnchorPattern.test(`${primaryQuery} ${fullText}`)) {
      continue;
    }

    // Avoid cross-triggering "cell" for fuel cells or spreadsheet cells or battery cells
    if (
      plate.id === 'bio-eukaryotic-cell-ultrastructure' &&
      /\b(fuel cell|solar cell|photovoltaic|spreadsheet|excel|electrochemical cell|galvanic)\b/i.test(
        `${primaryQuery} ${fullText}`
      )
    ) {
      continue;
    }

    scored.push({ plate, score: total });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.plate);
}

/**
 * 1. Universal Visual Intelligence Planner
 * Classifies subject matter across all academic disciplines and selects the most accurate visual format.
 */
export class UniversalVisualPlanner {
  public static planVisual(content: string, subjectContext?: string): VisualSpecification {
    const { primaryQuery, fullText } = extractQuerySignalText(content);
    const combined = `${primaryQuery} ${fullText} ${(subjectContext || '').toLowerCase()}`;
    const subject = inferCleanTopicTitle(content, subjectContext);

    if (!content.trim() || CONVERSATIONAL_ONLY_RX.test(content.trim())) {
      return {
        subject,
        topic: primaryQuery.slice(0, 80),
        discipline: 'interdisciplinary',
        educationalObjective: 'Conversational turn without structural or empirical visual requirement',
        visualType: 'none',
        visualSubType: 'none',
        needsVisual: false,
        mainObjects: [],
        spatialRelationships: [],
        requiredLabels: [],
        annotations: [],
        sourceEvidence: '',
        accuracyConstraints: [],
        composition: 'Text only',
        confidence: 0.98,
        recommendedMethod: 'none',
      };
    }

    let discipline: AcademicDiscipline = 'interdisciplinary';
    let visualType: VisualType = 'scientific_illustration';
    let visualSubType: VisualSubType = 'structured_concept_map';
    let requiredLabels: string[] = [];
    let spatialRelationships: string[] = ['Hierarchical containment', 'Functional causal interaction'];
    let recommendedMethod: VisualSpecification['recommendedMethod'] = 'structured_svg_render';

    // Prioritize specific primary query intents first so secondary mentions in long prose don't hijack classification
    const signal = primaryQuery.length >= 12 ? primaryQuery : combined;

    // 1. Cardiology & Human Heart / Cardiac Cycle
    if (/\b(cardiac cycle|systole|diastole|lub-dub|isovolumetric|wiggers|atrioventricular valve closure)\b/i.test(signal) ||
        (/\b(cardiac cycle)\b/i.test(combined) && /\b(phase|systol|diastol|valve)\b/i.test(combined))) {
      discipline = 'medicine_anatomy';
      visualType = 'anatomical_illustration';
      visualSubType = 'cardiac_cycle_phases';
      requiredLabels = [
        'Atrial Contraction (Systole)',
        'Isovolumetric Ventricular Contraction',
        'Rapid & Reduced Ventricular Ejection',
        'Isovolumetric Relaxation',
        'Passive Ventricular Filling (Diastole)',
      ];
      spatialRelationships = ['Sequential pressure-volume phase progression', 'Synchronized AV & semilunar valve timing'];
    } else if (
      /\b(human heart|cardiovascular|ventricle|atrium|aorta|vena cava|myocardium|pulmonary artery|heart anatomy|heart chamber)\b/i.test(signal) ||
      (/\bheart\b/i.test(signal) && !/\bheartland|heartbreak|sweetheart|heart of the matter\b/i.test(signal))
    ) {
      discipline = 'medicine_anatomy';
      visualType = 'anatomical_illustration';
      visualSubType = 'human_heart_anatomy';
      requiredLabels = [
        'Superior & Inferior Vena Cava',
        'Right Atrium & Right Ventricle',
        'Pulmonary Trunk & Arteries',
        'Left Atrium & Left Ventricle',
        'Ascending Aorta & Aortic Arch',
      ];
      recommendedMethod = 'retrieval';
      spatialRelationships = ['Right heart pulmonary loop', 'Left heart systemic high-pressure loop'];
    } else if (/\b(brain|cerebr\w*|frontal lobe|parietal lobe|occipital lobe|temporal lobe|cerebellum|neuron|synapse)\b/i.test(signal)) {
      discipline = 'medicine_anatomy';
      visualType = 'anatomical_illustration';
      visualSubType = 'cerebral_cortex';
      requiredLabels = ['Frontal Lobe', 'Parietal Lobe', 'Occipital Lobe', 'Temporal Lobe', 'Cerebellum & Brainstem'];
      recommendedMethod = 'retrieval';
    } else if (/\b(nephron|glomerul\w*|kidney|renal|bowman|henle)\b/i.test(signal)) {
      discipline = 'medicine_anatomy';
      visualType = 'anatomical_illustration';
      visualSubType = 'renal_nephron';
      requiredLabels = ['Glomerulus & Bowman Capsule', 'Proximal Convoluted Tubule', 'Loop of Henle', 'Collecting Duct'];
      recommendedMethod = 'retrieval';
    } else if (/\b(anatomy|organ|circulatory|respiratory|skeleton|muscular|artery|vein)\b/i.test(combined)) {
      discipline = 'medicine_anatomy';
      visualType = 'anatomical_illustration';
      visualSubType = 'human_heart_anatomy';
      requiredLabels = ['Primary Anatomical Organ', 'Vascular Supply', 'Structural Tissue', 'Physiological Interface'];
    }
    // 2. Biology: Eukaryotic Cell, Photosynthesis, Mitochondria, DNA
    else if (
      /\b(human cell|animal cell|eukaryot\w*|cell structure|structure of (?:a |an |the )?cell|parts of (?:a |an |the )?cell|organelle|cytoplasm|endoplasmic reticulum|golgi apparatus|lysosome|plasma membrane)\b/i.test(signal) ||
      (/\bcell\b/i.test(signal) &&
        !/\b(fuel cell|solar cell|photovoltaic|spreadsheet|excel|electrochemical cell|galvanic|prison cell|jail cell|cell phone|cellphone|dry cell|battery cell)\b/i.test(combined) &&
        (/\b(nucleus|mitochondri|membrane|organelle|human|plant|animal|biology|living|anatomy|diagram|structure|function|part)\b/i.test(combined) ||
          /^\s*(?:what is|explain|show|describe|teach)\b/i.test(signal)))
    ) {
      discipline = 'biology_chemistry_physics';
      visualType = 'scientific_illustration';
      visualSubType = 'eukaryotic_cell';
      requiredLabels = [
        'Nucleus & Nucleolus',
        'Mitochondria (ATP Synthesis)',
        'Rough Endoplasmic Reticulum',
        'Golgi Apparatus',
        'Plasma Membrane',
      ];
      recommendedMethod = 'retrieval';
      spatialRelationships = ['Nuclear genetic control center', 'Endomembrane sorting & secretion pathway'];
    } else if (/\b(photosynthe\w*|chloroplast|thylakoid|calvin cycle|chlorophyll|stroma|grana|rubisco)\b/i.test(signal) || /\bphotosynthe\w*\b/i.test(combined)) {
      discipline = 'biology_chemistry_physics';
      visualType = 'scientific_illustration';
      visualSubType = 'photosynthesis_process';
      requiredLabels = [
        'Chloroplast Envelope & Stroma',
        'Thylakoid Grana (Light Reactions)',
        'Water Photolysis & O₂ Release',
        'ATP & NADPH Energy Carriers',
        'Calvin Cycle CO₂ Fixation -> Glucose',
      ];
      recommendedMethod = 'retrieval';
      spatialRelationships = ['Thylakoid light-dependent energy capture -> Stroma carbon fixation'];
    } else if (/\b(mitochondri\w*|cellular respiration|krebs cycle|electron transport chain|oxidative phosphorylation|atp synthase)\b/i.test(signal)) {
      discipline = 'biology_chemistry_physics';
      visualType = 'scientific_illustration';
      visualSubType = 'mitochondria_atp';
      requiredLabels = ['Outer Membrane', 'Intermembrane Space', 'Inner Membrane & Cristae', 'Mitochondrial Matrix & ATP Synthase'];
      recommendedMethod = 'retrieval';
    } else if (/\b(dna\b|deoxyribonucleic|double helix|nucleotide|base pair)\b/i.test(signal)) {
      discipline = 'biology_chemistry_physics';
      visualType = 'molecular_structure';
      visualSubType = 'dna_helix';
      requiredLabels = ['Sugar-Phosphate Backbone', 'Major & Minor Grooves', 'A=T Hydrogen Pair', 'G≡C Triple Pair'];
      recommendedMethod = 'retrieval';
    }
    // 3. Computer Science & Computer Systems (Motherboard strictly for actual motherboard hardware)
    else if (
      /\b(motherboard|mainboard|system board|cpu socket|pcie slots?|dimm slots?|ram slots?|vrm heatsink|chipset pch|atx form factor|cmos battery|northbridge|southbridge)\b/i.test(signal)
    ) {
      discipline = 'computer_science';
      visualType = 'computer_system_hardware';
      visualSubType = 'computer_motherboard';
      requiredLabels = [
        'CPU LGA Socket & Retention',
        'VRM Power Delivery Heatsinks',
        'DDR5 Memory DIMM Slots',
        'PCH Chipset & Copper Buses',
        'PCIe x16 & M.2 NVMe Slots',
        '24-Pin ATX Power & Rear I/O',
      ];
      spatialRelationships = ['High-speed copper bus topology connecting CPU, RAM, Chipset, and PCIe lanes'];
    } else if (
      /\b(computer hardware|cpu\b|central processing unit|alu\b|arithmetic logic|registers|von neumann|system bus|cache hierarchy|primary memory|secondary storage|input output subsystem|hardware architecture)\b/i.test(signal) ||
      (/\b(computer architecture|hardware components|von neumann|cpu|alu)\b/i.test(combined) && !/\b(combustion|piston|crankshaft|engine cylinder|spark plug)\b/i.test(combined))
    ) {
      discipline = 'computer_science';
      visualType = 'computer_system_hardware';
      visualSubType = 'structured_concept_map';
      requiredLabels = [
        'Control Unit & Instruction Decoder',
        'Arithmetic Logic Unit (ALU)',
        'Registers & Primary Cache',
        'System Address & Data Bus',
      ];
      spatialRelationships = ['Von Neumann bus interconnecting CPU, memory registers, and I/O controllers'];
    } else if (
      /\b(software|algorithm|compiler|operating system|kernel|process scheduling|binary tree|data structure|network topology|tcp\/ip|object oriented|database schema|relational database)\b/i.test(signal) ||
      /\b(software engineering|programming paradigm|algorithm design|operating system|system call)\b/i.test(combined)
    ) {
      discipline = 'computer_science';
      visualType = 'process_flowchart';
      visualSubType = 'structured_concept_map';
      requiredLabels = [
        'User Interface & Application Layer',
        'System Call Interface & API',
        'Kernel Scheduler & Resource Manager',
        'Physical Execution Hardware',
      ];
      spatialRelationships = ['Layered architectural abstraction from user application down to hardware execution'];
    }
    // 4. Mechanical Engineering & Engines (Separate cutaway renderer!)
    else if (
      /\b(mechanical engine|internal combustion|four-stroke|4-stroke|piston|crankshaft|camshaft|cylinder bore|spark plug|connecting rod|diesel engine|car engine|turbine|gearbox)\b/i.test(signal) ||
      (/\b(engine|mechanical|valve|gear|thermodynamic|circuit|transformer|bridge truss)\b/i.test(combined) &&
        !/\b(motherboard|software|search engine)\b/i.test(signal))
    ) {
      discipline = 'engineering';
      visualType = 'technical_cutaway';
      visualSubType = 'mechanical_engine';
      requiredLabels = [
        'Camshaft & Intake/Exhaust Valves',
        'Spark Plug & Combustion Chamber',
        'Piston Crown & Compression Rings',
        'Cylinder Bore & Cooling Jacket',
        'Connecting Rod & Crankshaft',
      ];
      spatialRelationships = ['Reciprocating vertical piston stroke converted into rotary crankshaft torque'];
    }
    // 5. Economics & Fundamental Accounting
    else if (
      /\b(accounting|balance sheet|accounting equation|assets\s*=\s*liabilities|double-entry|double entry|debit and credit|owner'?s equity|income statement|general ledger|trial balance)\b/i.test(
        signal
      ) ||
      /\b(accounting|assets.*liabilities|bookkeeping)\b/i.test(combined)
    ) {
      discipline = 'economics_business';
      visualType = 'business_economic_visualization';
      visualSubType = 'accounting_equation';
      requiredLabels = [
        'Assets = Liabilities + Equity',
        'Debit (Left) vs Credit (Right)',
        'Double-Entry T-Account Balance',
        'Balance Sheet (Point in Time)',
        'Income Statement (Period Flow)',
      ];
      spatialRelationships = ['Every transaction preserves dual-sided equation equilibrium'];
    } else if (
      /\b(supply and demand|supply curve|demand curve|market equilibrium|elasticity|price ceiling|price floor|consumer surplus|producer surplus|inflation|gdp|macroeconomic|fiscal|monetary)\b/i.test(
        signal
      )
    ) {
      discipline = 'economics_business';
      visualType = 'business_economic_visualization';
      visualSubType = 'supply_demand_equilibrium';
      requiredLabels = [
        'Price (P) & Quantity (Q) Axes',
        'Upward-Sloping Supply Curve (S)',
        'Downward-Sloping Demand Curve (D)',
        'Market Equilibrium (P*, Q*)',
        'Excess Supply (Surplus) & Shortage Zones',
      ];
      spatialRelationships = ['Inverse price-quantity demand meets direct price-quantity supply at clearing price P*'];
    }
    // 6. Geography & Earth Sciences (Water Cycle, Tectonics, Rock Strata)
    else if (/\b(water cycle|hydrologic\w* cycle|evaporation|transpiration|condensation|precipitation|runoff|aquifer|groundwater)\b/i.test(signal) || /\bwater cycle\b/i.test(combined)) {
      discipline = 'geography_environmental';
      visualType = 'geographical_map';
      visualSubType = 'water_cycle';
      requiredLabels = [
        'Solar Evaporation (Ocean -> Vapor)',
        'Plant Transpiration',
        'Atmospheric Condensation (Clouds)',
        'Orographic Precipitation (Rain & Snow)',
        'Surface Runoff & Groundwater Infiltration',
      ];
      spatialRelationships = ['Solar-driven closed hydrosphere circulation across ocean, atmosphere, and land'];
    } else if (/\b(plate tectonics|subduction|strata|stratigraph\w*|sedimentary|tectonic|canyon|erosion|volcan\w*|climate|continent)\b/i.test(signal)) {
      discipline = 'geography_environmental';
      visualType = 'geographical_map';
      visualSubType = 'geological_strata';
      requiredLabels = ['Sedimentary Topsoil & Caprock', 'Subsurface Crustal Strata', 'Fault & Subduction Boundary', 'Mantle Convection Core'];
      recommendedMethod = 'retrieval';
    }
    // 7. History & Humanities (French Revolution, Classical History, etc.)
    else if (/\b(french revolution|bastille|estates-general|reign of terror|robespierre|national assembly|guillotine|marie antoinette|louis xvi)\b/i.test(signal) || /\bfrench revolution\b/i.test(combined)) {
      discipline = 'history_humanities';
      visualType = 'historical_scene';
      visualSubType = 'french_revolution';
      requiredLabels = [
        'Three Estates Inequality (1789)',
        'Estates-General & Storming of the Bastille',
        'Declaration of the Rights of Man',
        'First Republic & Reign of Terror (1793–94)',
        'Directory & Napoleon Rise (1799)',
      ];
      spatialRelationships = ['Social estate hierarchy breakdown driving chronological constitutional transformation'];
    } else if (/\b(rosetta stone|parthenon|acropolis|renaissance|dynasty|treaty|war|empire|revolution|historical|century|civilization)\b/i.test(signal)) {
      discipline = 'history_humanities';
      visualType = 'historical_scene';
      visualSubType = 'historical_timeline';
      requiredLabels = ['Root Causes & Context', 'Catalytic Turning Point', 'Institutional Transformation', 'Long-Term Legacy'];
    }
    // 8. Literature & Arts (Literary Character vs Plot Arc)
    else if (/\b(literary character|characterization|protagonist|antagonist|character arc|character analysis|round character|flat character|foil character|tragic flaw|hamartia)\b/i.test(signal)) {
      discipline = 'literature_arts';
      visualType = 'literary_narrative_arc';
      visualSubType = 'literary_character';
      requiredLabels = [
        'Core Motivation & Desire',
        'Internal & External Conflict',
        'Direct vs Indirect Characterization (STEAL)',
        'Foil & Relationship Dynamics',
        'Character Arc Transformation',
      ];
      spatialRelationships = ['Concentric character traits shaped by conflict into narrative transformation'];
    } else if (/\b(novel|poem|metaphor|narrative arc|freytag|tragedy|climax|denouement|plot structure|drama)\b/i.test(signal)) {
      discipline = 'literature_arts';
      visualType = 'literary_narrative_arc';
      visualSubType = 'literary_plot_arc';
      requiredLabels = ['Exposition', 'Inciting Incident & Rising Action', 'Climax', 'Falling Action', 'Resolution'];
    }
    // 9. Mathematics & Statistics
    else if (/\b(function|equation|calculus|derivative|integral|parabola|quadratic|matrix|eigen|probability|normal distribution|standard deviation|statistics|slope|trigonometry)\b/i.test(signal)) {
      discipline = 'mathematics_statistics';
      visualType = 'mathematical_graph';
      visualSubType = 'math_function_plot';
      requiredLabels = ['Abscissa (X-Axis)', 'Ordinate (Y-Axis)', 'Function Curve f(x)', 'Tangent / Slope Rate of Change', 'Extrema & Intercepts'];
    }
    // 10. Chemistry & Physics Molecules / Optics
    else if (/\b(optics|prism|refraction|dispersion|wavelength|diffraction|snell|electromagnetic spectrum)\b/i.test(signal)) {
      discipline = 'biology_chemistry_physics';
      visualType = 'scientific_illustration';
      visualSubType = 'molecular_geometry';
      requiredLabels = ['Incident White Beam', 'Dispersive Glass Prism', 'Continuous Wavelength Spectrum', 'Differential Refraction Angles'];
      recommendedMethod = 'retrieval';
    } else if (/\b(molecule|atom|covalent|ionic|orbital|valence|electron|reaction|acid|base|compound|hybridization|chemical bond)\b/i.test(signal)) {
      discipline = 'biology_chemistry_physics';
      visualType = 'molecular_structure';
      visualSubType = 'molecular_geometry';
      requiredLabels = ['Central Atomic Core', 'Shared Covalent Electron Pairs', 'Bond Angle & Geometry', 'Orbital Valence Shells'];
    }
    // 11. Architecture & Design
    else if (/\b(architecture|building|vault|facade|truss|cathedral|doric|ionic|corinthian|brunelleschi|duomo|structural load|column)\b/i.test(signal)) {
      discipline = 'architecture_design';
      visualType = 'architectural_representation';
      visualSubType = 'architectural_elevation';
      requiredLabels = ['Pediment & Roof Load', 'Entablature & Architrave', 'Load-Bearing Columns', 'Stylobate Foundation'];
    }
    // 12. Law & Political Science
    else if (/\b(constitution|statute|jurisprudence|legislat\w*|judicia\w*|executive|court|separation of powers|legal system|law)\b/i.test(signal)) {
      discipline = 'law_political_science';
      visualType = 'legal_governance_framework';
      visualSubType = 'legal_powers';
      requiredLabels = ['Legislative Branch (Statute Enactment)', 'Executive Branch (Administration)', 'Judicial Branch (Constitutional Review)', 'Checks & Balances'];
    }
    // 13. Agriculture (Strictly agronomic topics; photosynthesis intentionally excluded above!)
    else if (/\b(crop rotation|soil health|irrigation|agronomy|fertilizer|livestock|tillage|harvest|aquaculture|farm management)\b/i.test(signal)) {
      discipline = 'agriculture';
      visualType = 'agricultural_system';
      visualSubType = 'agricultural_rotation';
      requiredLabels = ['Nitrogen-Fixing Legumes', 'Root & Tuber Crops', 'Cereal Grain Crops', 'Cover Crop / Soil Recovery'];
    }
    // 14. Genuine Flowcharts / Decision Processes (Only when specifically a sequence/decision tree)
    else if (/\b(flowchart|decision tree|workflow|algorithmic steps|step-by-step protocol|if-else)\b/i.test(signal)) {
      discipline = 'interdisciplinary';
      visualType = 'process_flowchart';
      visualSubType = 'decision_flowchart';
      requiredLabels = ['Initial Input / State', 'Decision Condition Gate', 'Primary Execution Path', 'Verified Terminal Outcome'];
    }
    // 15. General academic topics -> Structured concept schematic built from prompt/text keywords
    else {
      discipline = 'interdisciplinary';
      visualType = 'scientific_illustration';
      visualSubType = 'structured_concept_map';
      requiredLabels = [
        `${subject.slice(0, 32)} Core Concept`,
        'Structural Components',
        'Governing Mechanism',
        'Practical Application',
      ];
    }

    return {
      subject,
      topic: primaryQuery.slice(0, 100),
      discipline,
      educationalObjective: `Visually clarify the structure, mechanism, and relationships of ${subject}`,
      visualType,
      visualSubType,
      needsVisual: true,
      mainObjects: [subject, visualType.replace(/_/g, ' ')],
      spatialRelationships,
      requiredLabels,
      annotations: [
        'Grounded in subject-appropriate visual classification with labeled academic components.',
      ],
      sourceEvidence: primaryQuery.slice(0, 180),
      accuracyConstraints: [
        'Accurate discipline terminology',
        'Subject-specific layout matching domain conventions',
        'No overlapping or clipped labels',
      ],
      composition:
        recommendedMethod === 'retrieval'
          ? 'High-resolution verified educational illustration plate (1376x768) paired with labeled academic callouts'
          : 'Structured 1024x1024 educational vector schematic with labeled domain callouts',
      confidence: 0.95,
      recommendedMethod,
    };
  }
}

/**
 * 2. Structured Educational Renderer
 * Generates detailed, crisp 1024x1024 academic SVG illustrations tailored to specific disciplines and sub-topics.
 */
export class StructuredEducationalRenderer {
  public static renderSvg(spec: VisualSpecification): string {
    const w = 1024;
    const h = 1024;
    const subType = spec.visualSubType || 'structured_concept_map';

    switch (subType) {
      case 'human_heart_anatomy':
        return this.renderAnatomicalHeartSvg(spec, w, h);
      case 'cardiac_cycle_phases':
        return this.renderCardiacCycleSvg(spec, w, h);
      case 'eukaryotic_cell':
        return this.renderEukaryoticCellSvg(spec, w, h);
      case 'photosynthesis_process':
      case 'chloroplast_structure':
        return this.renderPhotosynthesisSvg(spec, w, h);
      case 'computer_motherboard':
        return this.renderMotherboardSvg(spec, w, h);
      case 'mechanical_engine':
        return this.renderMechanicalEngineSvg(spec, w, h);
      case 'water_cycle':
        return this.renderWaterCycleSvg(spec, w, h);
      case 'supply_demand_equilibrium':
        return this.renderSupplyDemandSvg(spec, w, h);
      case 'accounting_equation':
        return this.renderAccountingSvg(spec, w, h);
      case 'french_revolution':
        return this.renderFrenchRevolutionSvg(spec, w, h);
      case 'literary_character':
        return this.renderLiteraryCharacterSvg(spec, w, h);
      case 'literary_plot_arc':
        return this.renderLiteraryArcSvg(spec, w, h);
      case 'math_function_plot':
        return this.renderMathFunctionSvg(spec, w, h);
      case 'molecular_geometry':
      case 'dna_helix':
        return this.renderMolecularSvg(spec, w, h);
      case 'historical_timeline':
        return this.renderHistoricalSvg(spec, w, h);
      case 'architectural_elevation':
        return this.renderArchitecturalSvg(spec, w, h);
      case 'legal_powers':
        return this.renderLegalGovernanceSvg(spec, w, h);
      case 'geological_strata':
        return this.renderGeographicalSvg(spec, w, h);
      case 'agricultural_rotation':
        return this.renderAgriculturalSvg(spec, w, h);
      case 'decision_flowchart':
        return this.renderDecisionFlowchartSvg(spec, w, h);
      case 'structured_concept_map':
        return this.renderStructuredConceptSchematicSvg(spec, w, h);
      default:
        // Backward compatibility for callers setting only spec.visualType
        if (spec.visualType === 'anatomical_illustration') return this.renderAnatomicalHeartSvg(spec, w, h);
        if (spec.visualType === 'computer_system_hardware' && spec.visualSubType === 'computer_motherboard') {
          return this.renderMotherboardSvg(spec, w, h);
        }
        if (spec.visualType === 'technical_cutaway') return this.renderMechanicalEngineSvg(spec, w, h);
        if (spec.visualType === 'business_economic_visualization') return this.renderSupplyDemandSvg(spec, w, h);
        if (spec.visualType === 'mathematical_graph') return this.renderMathFunctionSvg(spec, w, h);
        if (spec.visualType === 'molecular_structure') return this.renderMolecularSvg(spec, w, h);
        if (spec.visualType === 'historical_scene') return this.renderHistoricalSvg(spec, w, h);
        if (spec.visualType === 'architectural_representation') return this.renderArchitecturalSvg(spec, w, h);
        if (spec.visualType === 'legal_governance_framework') return this.renderLegalGovernanceSvg(spec, w, h);
        if (spec.visualType === 'literary_narrative_arc') return this.renderLiteraryArcSvg(spec, w, h);
        if (spec.visualType === 'geographical_map') return this.renderWaterCycleSvg(spec, w, h);
        if (spec.visualType === 'agricultural_system') return this.renderAgriculturalSvg(spec, w, h);
        return this.renderStructuredConceptSchematicSvg(spec, w, h);
    }
  }

  private static svgShell(
    w: number,
    h: number,
    title: string,
    subtitle: string,
    bodySvg: string,
    footerLabel = 'BRAINSTINE EDUCATIONAL VECTOR SCHEMATIC (1024x1024)'
  ): string {
    const titleUpper = title.toUpperCase();
    const titleSize = titleUpper.length > 34 ? 26 : 31;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="background:#0B1324; font-family:'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;">
      <defs>
        <linearGradient id="bgSlate" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#0F172A"/>
          <stop offset="100%" stop-color="#080E1D"/>
        </linearGradient>
        <marker id="arrowBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8"/>
        </marker>
        <marker id="arrowRed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#f87171"/>
        </marker>
        <marker id="arrowGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399"/>
        </marker>
        <marker id="arrowAmber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#fbbf24"/>
        </marker>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bgSlate)" />
      <path d="M0 256 H1024 M0 512 H1024 M0 768 H1024 M256 0 V1024 M512 0 V1024 M768 0 V1024" stroke="rgba(148,163,184,0.06)" stroke-width="1.5"/>
      ${renderSvgTextLines(titleUpper, 512, 66, { maxChars: 42, maxLines: 1, fontSize: titleSize, fontWeight: 'bold', fill: '#f8fafc' })}
      ${renderSvgTextLines(subtitle, 512, 106, { maxChars: 68, maxLines: 1, fontSize: 18, fill: '#94a3b8' })}
      ${bodySvg}
      <rect x="64" y="936" width="896" height="52" rx="10" fill="rgba(15,23,42,0.9)" stroke="#1e293b" stroke-width="2"/>
      <text x="512" y="968" fill="#cbd5e1" font-size="15" font-weight="600" text-anchor="middle" letter-spacing="0.8">${escapeXml(footerLabel)}</text>
    </svg>`;
  }

  private static renderAnatomicalHeartSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <defs>
        <radialGradient id="myocardium" cx="55%" cy="45%" r="55%">
          <stop offset="0%" stop-color="#dc2626"/>
          <stop offset="65%" stop-color="#991b1b"/>
          <stop offset="100%" stop-color="#450a0a"/>
        </radialGradient>
      </defs>
      <!-- Superior Vena Cava (Deoxygenated Blue) -->
      <path d="M405 220 L405 360 L455 360 L455 220 Z" fill="#1d4ed8" stroke="#60a5fa" stroke-width="3"/>
      <path d="M375 220 L485 220" stroke="#60a5fa" stroke-width="4"/>
      <!-- Aortic Arch (Oxygenated Red) -->
      <path d="M510 410 C 510 210, 610 190, 635 330" fill="none" stroke="#ef4444" stroke-width="46" stroke-linecap="round"/>
      <path d="M510 410 C 510 210, 610 190, 635 330" fill="none" stroke="#fca5a5" stroke-width="3" stroke-dasharray="10,8"/>
      <!-- Brachiocephalic / Carotid / Subclavian branches -->
      <line x1="538" y1="240" x2="538" y2="180" stroke="#ef4444" stroke-width="14" stroke-linecap="round"/>
      <line x1="572" y1="232" x2="572" y2="178" stroke="#ef4444" stroke-width="12" stroke-linecap="round"/>
      <line x1="604" y1="248" x2="608" y2="185" stroke="#ef4444" stroke-width="12" stroke-linecap="round"/>
      <!-- Pulmonary Trunk -->
      <path d="M488 465 L488 320 C488 295, 420 295, 360 305" fill="none" stroke="#0284c7" stroke-width="30" stroke-linecap="round"/>
      <path d="M500 320 C545 295, 630 295, 675 308" fill="none" stroke="#0284c7" stroke-width="24" stroke-linecap="round"/>

      <!-- Main Heart Chamber Silhouette (Anatomical asymmetrical tilt to left apex) -->
      <path d="M380 350 C310 385, 295 520, 355 625 C405 715, 515 795, 615 805 C655 785, 695 660, 685 535 C675 415, 625 360, 560 355 C490 350, 440 340, 380 350 Z"
            fill="url(#myocardium)" stroke="#f87171" stroke-width="5"/>

      <!-- Right Atrium & Ventricle Interior (Deoxygenated Tint) -->
      <path d="M350 400 C335 450, 355 510, 420 520 C455 510, 465 440, 445 385 Z" fill="#1e3a8a" opacity="0.88" stroke="#93c5fd" stroke-width="2"/>
      <path d="M365 535 C375 625, 435 705, 520 745 C525 660, 505 585, 470 535 Z" fill="#1e40af" opacity="0.88" stroke="#93c5fd" stroke-width="2"/>

      <!-- Left Atrium & Thick-Walled Left Ventricle Interior (Oxygenated) -->
      <path d="M535 390 C575 385, 625 420, 635 475 C600 500, 545 495, 525 455 Z" fill="#991b1b" opacity="0.92" stroke="#fca5a5" stroke-width="2"/>
      <path d="M545 520 C585 525, 635 585, 610 745 C565 715, 540 625, 545 520 Z" fill="#b91c1c" opacity="0.95" stroke="#fca5a5" stroke-width="2"/>

      <!-- Interventricular Septum & Valves -->
      <path d="M475 510 C505 570, 528 655, 548 760" stroke="#7f1d1d" stroke-width="22" stroke-linecap="round"/>
      <path d="M385 522 L448 532" stroke="#fde047" stroke-width="7" stroke-linecap="round"/>
      <path d="M542 512 L608 518" stroke="#fde047" stroke-width="7" stroke-linecap="round"/>

      <!-- Blood flow arrows -->
      <path d="M430 245 L430 350" stroke="#38bdf8" stroke-width="4" marker-end="url(#arrowBlue)"/>
      <path d="M395 455 C405 520, 415 585, 448 635" fill="none" stroke="#38bdf8" stroke-width="4" marker-end="url(#arrowBlue)"/>
      <path d="M580 440 C580 510, 582 570, 575 620" fill="none" stroke="#f87171" stroke-width="4" marker-end="url(#arrowRed)"/>

      <!-- Callout Boxes -->
      <line x1="405" y1="275" x2="235" y2="255" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="44" y="218" width="198" height="68" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="143" y="246" fill="#38bdf8" font-size="14" font-weight="bold" text-anchor="middle">Superior Vena Cava</text>
      <text x="143" y="268" fill="#cbd5e1" font-size="12" text-anchor="middle">Venous return to Right Atrium</text>

      <line x1="365" y1="450" x2="235" y2="430" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="44" y="394" width="198" height="68" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="143" y="422" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">Right Atrium &amp; Tricuspid</text>
      <text x="143" y="444" fill="#cbd5e1" font-size="12" text-anchor="middle">Receives deoxygenated blood</text>

      <line x1="400" y1="640" x2="235" y2="660" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="44" y="625" width="198" height="68" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="143" y="653" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">Right Ventricle</text>
      <text x="143" y="675" fill="#cbd5e1" font-size="12" text-anchor="middle">Pumps blood to lungs</text>

      <line x1="590" y1="230" x2="770" y2="245" stroke="#f87171" stroke-width="2.5"/>
      <rect x="770" y="210" width="210" height="68" rx="10" fill="#1e293b" stroke="#f87171" stroke-width="2"/>
      <text x="875" y="238" fill="#fca5a5" font-size="14" font-weight="bold" text-anchor="middle">Ascending Aorta &amp; Arch</text>
      <text x="875" y="260" fill="#cbd5e1" font-size="12" text-anchor="middle">Systemic oxygenated outflow</text>

      <line x1="630" y1="435" x2="770" y2="430" stroke="#f87171" stroke-width="2.5"/>
      <rect x="770" y="394" width="210" height="68" rx="10" fill="#1e293b" stroke="#f87171" stroke-width="2"/>
      <text x="875" y="422" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">Left Atrium &amp; Mitral Valve</text>
      <text x="875" y="444" fill="#cbd5e1" font-size="12" text-anchor="middle">Receives O₂ blood from lungs</text>

      <line x1="600" y1="640" x2="770" y2="660" stroke="#f87171" stroke-width="2.5"/>
      <rect x="770" y="625" width="210" height="68" rx="10" fill="#1e293b" stroke="#f87171" stroke-width="2"/>
      <text x="875" y="653" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">Left Ventricle &amp; Septum</text>
      <text x="875" y="675" fill="#cbd5e1" font-size="12" text-anchor="middle">Thick wall drives systemic flow</text>

      <!-- Legend -->
      <circle cx="340" cy="870" r="8" fill="#38bdf8"/>
      <text x="358" y="875" fill="#cbd5e1" font-size="14">Deoxygenated (Pulmonary Circuit)</text>
      <circle cx="620" cy="870" r="8" fill="#ef4444"/>
      <text x="638" y="875" fill="#cbd5e1" font-size="14">Oxygenated (Systemic Circuit)</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Four-Chambered Anatomical Cross-Section & Pulmonary/Systemic Circulation', body);
  }

  private static renderCardiacCycleSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Pressure / Volume Synchronized Curves (Wiggers Schematic) -->
      <rect x="84" y="148" width="856" height="310" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="108" y="178" fill="#94a3b8" font-size="14" font-weight="bold">PRESSURE PROFILE (mmHg) — SYSTOLE VS. DIASTOLE (~0.8s CYCLE)</text>
      <line x1="130" y1="420" x2="900" y2="420" stroke="#475569" stroke-width="2"/>
      <line x1="130" y1="205" x2="130" y2="420" stroke="#475569" stroke-width="2"/>
      <text x="115" y="220" fill="#94a3b8" font-size="12" text-anchor="end">120</text>
      <text x="115" y="305" fill="#94a3b8" font-size="12" text-anchor="end">80</text>
      <text x="115" y="418" fill="#94a3b8" font-size="12" text-anchor="end">0</text>
      <!-- Aortic pressure (amber) -->
      <path d="M135 292 L290 302 C350 225, 420 218, 495 270 L515 262 C610 278, 760 296, 895 304" fill="none" stroke="#fbbf24" stroke-width="4"/>
      <!-- Left Ventricular Pressure (red) -->
      <path d="M135 405 L210 398 L255 305 C325 215, 430 210, 495 275 L540 402 L895 408" fill="none" stroke="#f87171" stroke-width="5"/>
      <!-- Atrial Pressure (cyan) -->
      <path d="M135 390 Q175 370 215 395 L495 385 Q525 375 560 395 L895 392" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="6,4"/>
      <!-- Curve labels -->
      <text x="365" y="205" fill="#f87171" font-size="13" font-weight="bold">Ventricular Pressure Peak (120 mmHg)</text>
      <text x="640" y="266" fill="#fbbf24" font-size="13" font-weight="bold">Aortic Dicrotic Notch (Semilunar Closure)</text>
      <text x="720" y="376" fill="#38bdf8" font-size="13" font-weight="bold">Atrial Pressure</text>

      <!-- 4-Phase Circular / Sequential Ring -->
      <g transform="translate(84, 492)">
        <rect x="0" y="0" width="202" height="190" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5"/>
        <text x="101" y="32" fill="#38bdf8" font-size="14" font-weight="bold" text-anchor="middle">1. ATRIAL SYSTOLE</text>
        <text x="101" y="54" fill="#94a3b8" font-size="12" text-anchor="middle">(0.1s · P-Wave)</text>
        ${renderSvgTextLines('AV valves open; atria contract to top off final ~20% ventricular filling.', 101, 86, { maxChars: 22, maxLines: 4, lineHeight: 19, fontSize: 13 })}

        <line x1="202" y1="95" x2="218" y2="95" stroke="#38bdf8" stroke-width="3" marker-end="url(#arrowBlue)"/>

        <rect x="218" y="0" width="202" height="190" rx="12" fill="#1e293b" stroke="#f87171" stroke-width="2.5"/>
        <text x="319" y="32" fill="#fca5a5" font-size="14" font-weight="bold" text-anchor="middle">2. ISOVOL. CONTR.</text>
        <text x="319" y="54" fill="#94a3b8" font-size="12" text-anchor="middle">(S1 "LUB" Sound)</text>
        ${renderSvgTextLines('Ventricles contract; AV valves snap shut while semilunar valves remain closed.', 319, 86, { maxChars: 22, maxLines: 4, lineHeight: 19, fontSize: 13 })}

        <line x1="420" y1="95" x2="436" y2="95" stroke="#f87171" stroke-width="3" marker-end="url(#arrowRed)"/>

        <rect x="436" y="0" width="202" height="190" rx="12" fill="#1e293b" stroke="#ef4444" stroke-width="2.5"/>
        <text x="537" y="32" fill="#f87171" font-size="14" font-weight="bold" text-anchor="middle">3. EJECTION PHASE</text>
        <text x="537" y="54" fill="#94a3b8" font-size="12" text-anchor="middle">(Ventricular Systole)</text>
        ${renderSvgTextLines('Pressure exceeds 80 mmHg; aortic & pulmonary valves open to eject stroke volume.', 537, 86, { maxChars: 22, maxLines: 4, lineHeight: 19, fontSize: 13 })}

        <line x1="638" y1="95" x2="654" y2="95" stroke="#34d399" stroke-width="3" marker-end="url(#arrowGreen)"/>

        <rect x="654" y="0" width="202" height="190" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="2.5"/>
        <text x="755" y="32" fill="#6ee7b7" font-size="14" font-weight="bold" text-anchor="middle">4. DIASTOLE FILLING</text>
        <text x="755" y="54" fill="#94a3b8" font-size="12" text-anchor="middle">(S2 "DUB" Sound)</text>
        ${renderSvgTextLines('Semilunar valves close; ventricles relax & passively fill from venous return.', 755, 86, { maxChars: 22, maxLines: 4, lineHeight: 19, fontSize: 13 })}
      </g>

      <!-- Bottom Return Loop connecting Phase 4 back to Phase 1 -->
      <path d="M839 690 L839 765 L185 765 L185 692" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="8,6" marker-end="url(#arrowBlue)"/>
      <rect x="332" y="742" width="360" height="44" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <text x="512" y="769" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">Continuous Mechanical-Electrical Cycle (~72 bpm)</text>
      <text x="512" y="845" fill="#94a3b8" font-size="15" text-anchor="middle">Stroke Volume (SV) = End-Diastolic Volume (EDV) − End-Systolic Volume (ESV) · Cardiac Output = HR × SV</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Cardiac Cycle Phases: Systolic Ejection, Diastolic Filling & Valve Mechanics', body);
  }

  private static renderEukaryoticCellSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Plasma Membrane & Cytoplasm -->
      <ellipse cx="512" cy="520" rx="345" ry="265" fill="#0f2942" stroke="#38bdf8" stroke-width="10"/>
      <ellipse cx="512" cy="520" rx="328" ry="248" fill="#132f4c" stroke="#0ea5e9" stroke-width="2" stroke-dasharray="8,6"/>

      <!-- Nucleus & Nucleolus -->
      <circle cx="480" cy="485" r="95" fill="#312e81" stroke="#818cf8" stroke-width="6"/>
      <circle cx="480" cy="485" r="36" fill="#4f46e5" stroke="#c7d2fe" stroke-width="2"/>
      <text x="480" y="548" fill="#e0e7ff" font-size="14" font-weight="bold" text-anchor="middle">NUCLEUS &amp; NUCLEOLUS</text>

      <!-- Rough ER cisternae -->
      <path d="M365 425 C340 465, 345 535, 385 570 C405 588, 360 605, 340 570 C310 515, 315 435, 355 405 Z" fill="#0369a1" stroke="#7dd3fc" stroke-width="3"/>
      <circle cx="348" cy="445" r="4" fill="#fde047"/><circle cx="342" cy="485" r="4" fill="#fde047"/><circle cx="352" cy="525" r="4" fill="#fde047"/>

      <!-- Mitochondria (2 organelles with cristae) -->
      <g transform="translate(680, 440) rotate(22)">
        <ellipse cx="0" cy="0" rx="68" ry="34" fill="#9a3412" stroke="#fb923c" stroke-width="4"/>
        <path d="M-48 0 Q-30 -20 -15 0 Q0 20 15 0 Q30 -20 48 0" fill="none" stroke="#fed7aa" stroke-width="3"/>
      </g>
      <g transform="translate(340, 650) rotate(-15)">
        <ellipse cx="0" cy="0" rx="62" ry="30" fill="#9a3412" stroke="#fb923c" stroke-width="4"/>
        <path d="M-42 0 Q-25 -18 -12 0 Q0 18 14 0 Q28 -18 42 0" fill="none" stroke="#fed7aa" stroke-width="3"/>
      </g>

      <!-- Golgi Apparatus -->
      <path d="M585 605 Q640 580 685 612 M578 625 Q640 598 695 632 M585 645 Q640 620 688 652" fill="none" stroke="#10b981" stroke-width="9" stroke-linecap="round"/>

      <!-- Lysosome & Vesicles -->
      <circle cx="620" cy="360" r="24" fill="#065f46" stroke="#34d399" stroke-width="3"/>
      <circle cx="725" cy="560" r="18" fill="#065f46" stroke="#34d399" stroke-width="3"/>

      <!-- Callout Boxes -->
      <line x1="425" y1="415" x2="215" y2="235" stroke="#818cf8" stroke-width="2.5"/>
      <rect x="44" y="190" width="210" height="64" rx="10" fill="#1e293b" stroke="#818cf8" stroke-width="2"/>
      <text x="149" y="218" fill="#c7d2fe" font-size="14" font-weight="bold" text-anchor="middle">Nucleus &amp; Chromatin</text>
      <text x="149" y="238" fill="#cbd5e1" font-size="12" text-anchor="middle">Genetic DNA &amp; rRNA assembly</text>

      <line x1="335" y1="485" x2="200" y2="440" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="34" y="405" width="180" height="64" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="124" y="433" fill="#7dd3fc" font-size="14" font-weight="bold" text-anchor="middle">Rough ER &amp; Ribosomes</text>
      <text x="124" y="453" fill="#cbd5e1" font-size="12" text-anchor="middle">Protein folding &amp; synthesis</text>

      <line x1="720" y1="440" x2="800" y2="270" stroke="#fb923c" stroke-width="2.5"/>
      <rect x="760" y="205" width="220" height="64" rx="10" fill="#1e293b" stroke="#fb923c" stroke-width="2"/>
      <text x="870" y="233" fill="#fdba74" font-size="14" font-weight="bold" text-anchor="middle">Mitochondrion</text>
      <text x="870" y="253" fill="#cbd5e1" font-size="12" text-anchor="middle">Cellular respiration &amp; ATP output</text>

      <line x1="680" y1="628" x2="780" y2="660" stroke="#34d399" stroke-width="2.5"/>
      <rect x="760" y="625" width="220" height="64" rx="10" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
      <text x="870" y="653" fill="#6ee7b7" font-size="14" font-weight="bold" text-anchor="middle">Golgi Apparatus</text>
      <text x="870" y="673" fill="#cbd5e1" font-size="12" text-anchor="middle">Protein sorting &amp; secretion</text>

      <line x1="512" y1="785" x2="512" y2="835" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="332" y="835" width="360" height="58" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="512" y="861" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">Selectively Permeable Plasma Membrane</text>
      <text x="512" y="881" fill="#cbd5e1" font-size="12" text-anchor="middle">Phospholipid bilayer with ion channels &amp; receptors</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Eukaryotic Cell Organelles & Functional Compartmentalization', body);
  }

  private static renderPhotosynthesisSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Sunlight Energy Input -->
      <circle cx="150" cy="235" r="46" fill="#f59e0b" stroke="#fde047" stroke-width="4"/>
      <text x="150" y="241" fill="#0f172a" font-size="15" font-weight="bold" text-anchor="middle">SUNLIGHT</text>
      <path d="M196 260 L290 330" stroke="#fde047" stroke-width="5" stroke-dasharray="10,6" marker-end="url(#arrowAmber)"/>

      <!-- Chloroplast Outer/Inner Double Membrane Envelope -->
      <ellipse cx="535" cy="525" rx="400" ry="270" fill="#064e3b" stroke="#34d399" stroke-width="10"/>
      <ellipse cx="535" cy="525" rx="382" ry="252" fill="#022c22" stroke="#10b981" stroke-width="3"/>
      <text x="535" y="305" fill="#a7f3d0" font-size="16" font-weight="bold" text-anchor="middle">CHLOROPLAST DOUBLE ENVELOPE &amp; STROMA MATRIX</text>

      <!-- Left Stage: Thylakoid Grana (Light-Dependent Reactions) -->
      <rect x="200" y="365" width="275" height="310" rx="22" fill="#065f46" stroke="#34d399" stroke-width="3"/>
      <text x="337" y="400" fill="#ecfdf5" font-size="17" font-weight="bold" text-anchor="middle">LIGHT REACTIONS</text>
      <text x="337" y="422" fill="#a7f3d0" font-size="13" text-anchor="middle">(Thylakoid Grana Membranes)</text>
      <!-- Stacked Thylakoid Discs -->
      <ellipse cx="285" cy="490" rx="52" ry="16" fill="#10b981" stroke="#d1fae5" stroke-width="2"/>
      <ellipse cx="285" cy="522" rx="52" ry="16" fill="#10b981" stroke="#d1fae5" stroke-width="2"/>
      <ellipse cx="285" cy="554" rx="52" ry="16" fill="#10b981" stroke="#d1fae5" stroke-width="2"/>
      <ellipse cx="385" cy="510" rx="48" ry="15" fill="#10b981" stroke="#d1fae5" stroke-width="2"/>
      <ellipse cx="385" cy="542" rx="48" ry="15" fill="#10b981" stroke="#d1fae5" stroke-width="2"/>
      <text x="337" y="612" fill="#fef08a" font-size="14" font-weight="bold" text-anchor="middle">2 H₂O  →  O₂ ↑ + 4 H⁺ + 4 e⁻</text>
      <text x="337" y="640" fill="#d1fae5" font-size="13" text-anchor="middle">Photosystems II &amp; I + ATP Synthase</text>

      <!-- Energy Carrier Arrows (ATP / NADPH) -->
      <path d="M478 465 L590 465" stroke="#fbbf24" stroke-width="5" marker-end="url(#arrowAmber)"/>
      <rect x="488" y="422" width="96" height="34" rx="8" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
      <text x="536" y="444" fill="#fde047" font-size="13" font-weight="bold" text-anchor="middle">ATP + NADPH</text>

      <path d="M590 585 L478 585" stroke="#94a3b8" stroke-width="3" stroke-dasharray="6,4" marker-end="url(#arrowBlue)"/>
      <text x="534" y="612" fill="#cbd5e1" font-size="12" text-anchor="middle">ADP + NADP⁺</text>

      <!-- Right Stage: Calvin Cycle (Stroma) -->
      <circle cx="725" cy="525" r="148" fill="#0f172a" stroke="#38bdf8" stroke-width="4" stroke-dasharray="10,6"/>
      <text x="725" y="445" fill="#38bdf8" font-size="17" font-weight="bold" text-anchor="middle">CALVIN CYCLE</text>
      <text x="725" y="468" fill="#94a3b8" font-size="13" text-anchor="middle">(Chloroplast Stroma)</text>
      <text x="725" y="512" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">1. RuBisCO CO₂ Fixation</text>
      <text x="725" y="542" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">2. Reduction to G3P</text>
      <text x="725" y="572" fill="#e2e8f0" font-size="14" font-weight="bold" text-anchor="middle">3. RuBP Regeneration</text>
      <text x="725" y="618" fill="#6ee7b7" font-size="15" font-weight="bold" text-anchor="middle">Output: C₆H₁₂O₆ (Glucose)</text>

      <!-- External Reactants & Products -->
      <rect x="65" y="510" width="110" height="58" rx="10" fill="#1e3a8a" stroke="#60a5fa" stroke-width="2"/>
      <text x="120" y="536" fill="#ffffff" font-size="14" font-weight="bold" text-anchor="middle">H₂O Input</text>
      <text x="120" y="555" fill="#bfdbfe" font-size="12" text-anchor="middle">Root Xylem</text>
      <line x1="175" y1="539" x2="200" y2="539" stroke="#60a5fa" stroke-width="3" marker-end="url(#arrowBlue)"/>

      <rect x="635" y="170" width="180" height="58" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="725" y="196" fill="#7dd3fc" font-size="14" font-weight="bold" text-anchor="middle">CO₂ Atmospheric Entry</text>
      <text x="725" y="216" fill="#cbd5e1" font-size="12" text-anchor="middle">Enters via Leaf Stomata</text>
      <line x1="725" y1="228" x2="725" y2="372" stroke="#38bdf8" stroke-width="3" marker-end="url(#arrowBlue)"/>

      <!-- Overall Balanced Equation -->
      <rect x="112" y="838" width="800" height="60" rx="12" fill="#0f172a" stroke="#10b981" stroke-width="2.5"/>
      <text x="512" y="875" fill="#a7f3d0" font-size="20" font-weight="bold" text-anchor="middle">6 CO₂ + 6 H₂O + Light Energy  →  C₆H₁₂O₆ (Glucose) + 6 O₂ ↑</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Chloroplast Bioenergetics: Light-Dependent Photolysis & Calvin Cycle', body);
  }

  private static renderMotherboardSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- ATX PCB Substrate -->
      <rect x="92" y="152" width="840" height="740" rx="18" fill="#0f241d" stroke="#10b981" stroke-width="4"/>
      <!-- Copper Trace Buses -->
      <path d="M445 375 H615 M445 390 H615 M445 405 H615 M410 490 V620 M425 490 V620 M565 620 V740 M580 620 V740" stroke="#f59e0b" stroke-width="2.5" opacity="0.65"/>

      <!-- Rear I/O Shield Cluster (Top Left) -->
      <rect x="118" y="182" width="88" height="260" rx="8" fill="#334155" stroke="#94a3b8" stroke-width="2.5"/>
      <rect x="130" y="200" width="64" height="32" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <rect x="130" y="244" width="64" height="32" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <rect x="130" y="288" width="64" height="36" rx="4" fill="#0f172a" stroke="#f59e0b" stroke-width="1.5"/>
      <rect x="130" y="338" width="64" height="80" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.5"/>
      <text x="162" y="465" fill="#cbd5e1" font-size="13" font-weight="bold" text-anchor="middle">REAR I/O</text>
      <text x="162" y="482" fill="#94a3b8" font-size="11" text-anchor="middle">USB · LAN · Audio</text>

      <!-- VRM Power Delivery & Heatsinks -->
      <rect x="230" y="188" width="42" height="220" rx="6" fill="#475569" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="285" y="182" width="235" height="44" rx="6" fill="#475569" stroke="#cbd5e1" stroke-width="2"/>
      <text x="402" y="209" fill="#f8fafc" font-size="13" font-weight="bold" text-anchor="middle">VRM HEATSINK &amp; PHASES</text>

      <!-- CPU Socket LGA + Retention Frame -->
      <rect x="300" y="255" width="205" height="205" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="4"/>
      <rect x="330" y="285" width="145" height="145" rx="8" fill="#0f172a" stroke="#7dd3fc" stroke-width="2.5"/>
      <rect x="358" y="313" width="89" height="89" rx="6" fill="#1e3a8a" stroke="#60a5fa" stroke-width="2"/>
      <text x="402" y="352" fill="#f8fafc" font-size="16" font-weight="bold" text-anchor="middle">CPU SOCKET</text>
      <text x="402" y="374" fill="#7dd3fc" font-size="12" text-anchor="middle">LGA / PGA Array</text>

      <!-- 4x DDR5 DIMM Memory Slots -->
      <g transform="translate(615, 225)">
        <rect x="0" y="0" width="22" height="275" rx="4" fill="#1e293b" stroke="#34d399" stroke-width="2.5"/>
        <rect x="32" y="0" width="22" height="275" rx="4" fill="#1e293b" stroke="#34d399" stroke-width="2.5"/>
        <rect x="64" y="0" width="22" height="275" rx="4" fill="#1e293b" stroke="#34d399" stroke-width="2.5"/>
        <rect x="96" y="0" width="22" height="275" rx="4" fill="#1e293b" stroke="#34d399" stroke-width="2.5"/>
        <text x="59" y="-14" fill="#6ee7b7" font-size="14" font-weight="bold" text-anchor="middle">4× DDR5 RAM SLOTS</text>
      </g>

      <!-- 24-Pin ATX Power Header & Front USB -->
      <rect x="815" y="230" width="52" height="185" rx="6" fill="#0f172a" stroke="#fbbf24" stroke-width="3"/>
      <text x="841" y="438" fill="#fde047" font-size="12" font-weight="bold" text-anchor="middle">24-Pin ATX</text>
      <text x="841" y="454" fill="#cbd5e1" font-size="11" text-anchor="middle">Power Input</text>

      <!-- M.2 NVMe SSD Slot -->
      <rect x="275" y="510" width="250" height="44" rx="6" fill="#1e293b" stroke="#a78bfa" stroke-width="2.5"/>
      <text x="400" y="537" fill="#ddd6fe" font-size="13" font-weight="bold" text-anchor="middle">M.2 NVMe PCIe SSD SLOT</text>

      <!-- PCIe x16 Expansion Slots (GPU + Expansion) -->
      <rect x="220" y="592" width="325" height="28" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
      <text x="382" y="611" fill="#7dd3fc" font-size="12" font-weight="bold" text-anchor="middle">PCIe 5.0 ×16 PRIMARY GPU SLOT</text>

      <rect x="220" y="655" width="325" height="26" rx="4" fill="#0f172a" stroke="#64748b" stroke-width="2.5"/>
      <text x="382" y="673" fill="#cbd5e1" font-size="12" font-weight="bold" text-anchor="middle">PCIe ×16 SECONDARY EXPANSION</text>

      <rect x="220" y="715" width="160" height="22" rx="4" fill="#0f172a" stroke="#64748b" stroke-width="2"/>
      <text x="300" y="730" fill="#94a3b8" font-size="11" text-anchor="middle">PCIe ×1 SLOT</text>

      <!-- CMOS Battery (CR2032) -->
      <circle cx="490" cy="725" r="30" fill="#cbd5e1" stroke="#94a3b8" stroke-width="3"/>
      <text x="490" y="722" fill="#0f172a" font-size="11" font-weight="bold" text-anchor="middle">CMOS</text>
      <text x="490" y="736" fill="#0f172a" font-size="10" text-anchor="middle">CR2032</text>

      <!-- PCH Chipset Heatsink -->
      <rect x="615" y="585" width="165" height="165" rx="14" fill="#1e293b" stroke="#fbbf24" stroke-width="3.5"/>
      <text x="697" y="660" fill="#fde047" font-size="16" font-weight="bold" text-anchor="middle">PCH CHIPSET</text>
      <text x="697" y="684" fill="#cbd5e1" font-size="12" text-anchor="middle">I/O &amp; Bus Hub</text>

      <!-- SATA Ports -->
      <rect x="815" y="595" width="52" height="145" rx="6" fill="#0f172a" stroke="#34d399" stroke-width="2.5"/>
      <text x="841" y="762" fill="#6ee7b7" font-size="12" font-weight="bold" text-anchor="middle">6× SATA</text>

      <!-- Front Panel Headers -->
      <rect x="135" y="810" width="740" height="48" rx="8" fill="#1e293b" stroke="#475569" stroke-width="2"/>
      <text x="505" y="839" fill="#cbd5e1" font-size="13" font-weight="bold" text-anchor="middle">Audio Codec · TPM Header · Fan PWM Headers · Front Panel Power/Reset Pins</text>
    `;
    return this.svgShell(w, h, spec.subject, 'ATX Motherboard Architecture: CPU Socket, VRM, DDR5 Channels, Chipset & PCIe Buses', body);
  }

  private static renderMechanicalEngineSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Cylinder Block Cutaway Outer Frame -->
      <rect x="272" y="210" width="480" height="440" rx="20" fill="#1e293b" stroke="#94a3b8" stroke-width="4"/>
      <!-- Water Cooling Jackets -->
      <rect x="296" y="280" width="54" height="295" rx="8" fill="#0369a1" opacity="0.7" stroke="#38bdf8" stroke-width="2"/>
      <rect x="674" y="280" width="54" height="295" rx="8" fill="#0369a1" opacity="0.7" stroke="#38bdf8" stroke-width="2"/>

      <!-- Cylinder Bore Interior -->
      <rect x="372" y="255" width="280" height="340" rx="6" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/>

      <!-- Intake Port (Left) & Exhaust Port (Right) -->
      <path d="M210 235 L395 235 L425 275" fill="none" stroke="#38bdf8" stroke-width="26" stroke-linecap="round"/>
      <path d="M600 275 L630 235 L814 235" fill="none" stroke="#f97316" stroke-width="26" stroke-linecap="round"/>
      <!-- Intake & Exhaust Valves -->
      <line x1="430" y1="165" x2="430" y2="290" stroke="#e2e8f0" stroke-width="8"/>
      <path d="M402 290 L458 290 L430 276 Z" fill="#38bdf8"/>
      <line x1="594" y1="165" x2="594" y2="290" stroke="#e2e8f0" stroke-width="8"/>
      <path d="M566 290 L622 290 L594 276 Z" fill="#fb923c"/>

      <!-- Spark Plug & Combustion Zone -->
      <rect x="498" y="150" width="28" height="118" rx="4" fill="#cbd5e1" stroke="#f8fafc" stroke-width="2"/>
      <polygon points="512,272 500,295 524,295" fill="#fde047"/>
      <ellipse cx="512" cy="332" rx="125" ry="44" fill="rgba(249,115,22,0.28)" stroke="#fb923c" stroke-width="2" stroke-dasharray="6,4"/>
      <text x="512" y="337" fill="#fed7aa" font-size="14" font-weight="bold" text-anchor="middle">COMBUSTION CHAMBER</text>

      <!-- Piston Crown & Rings -->
      <rect x="380" y="388" width="264" height="122" rx="10" fill="#475569" stroke="#e2e8f0" stroke-width="3.5"/>
      <line x1="380" y1="406" x2="644" y2="406" stroke="#fbbf24" stroke-width="4"/>
      <line x1="380" y1="422" x2="644" y2="422" stroke="#fbbf24" stroke-width="4"/>
      <circle cx="512" cy="462" r="20" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/>
      <text x="512" y="440" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">PISTON</text>

      <!-- Connecting Rod -->
      <path d="M494 468 L530 468 L552 720 L516 720 Z" fill="#64748b" stroke="#e2e8f0" stroke-width="3"/>

      <!-- Crankcase & Rotating Crankshaft Assembly -->
      <circle cx="512" cy="740" r="118" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/>
      <circle cx="512" cy="740" r="34" fill="#38bdf8" stroke="#e0f2fe" stroke-width="3"/>
      <circle cx="534" cy="712" r="20" fill="#fbbf24" stroke="#fef08a" stroke-width="2"/>
      <path d="M645 695 A140 140 0 0 1 645 790" fill="none" stroke="#34d399" stroke-width="4" marker-end="url(#arrowGreen)"/>

      <!-- Callout Labels -->
      <rect x="40" y="205" width="195" height="64" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="137" y="232" fill="#7dd3fc" font-size="14" font-weight="bold" text-anchor="middle">Intake Manifold &amp; Valve</text>
      <text x="137" y="253" fill="#cbd5e1" font-size="12" text-anchor="middle">Draws air-fuel mixture in</text>

      <rect x="789" y="205" width="195" height="64" rx="10" fill="#1e293b" stroke="#fb923c" stroke-width="2"/>
      <text x="886" y="232" fill="#fdba74" font-size="14" font-weight="bold" text-anchor="middle">Exhaust Valve &amp; Port</text>
      <text x="886" y="253" fill="#cbd5e1" font-size="12" text-anchor="middle">Expels burnt exhaust gases</text>

      <line x1="380" y1="440" x2="235" y2="440" stroke="#e2e8f0" stroke-width="2.5"/>
      <rect x="40" y="408" width="195" height="64" rx="10" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
      <text x="137" y="435" fill="#fde047" font-size="14" font-weight="bold" text-anchor="middle">Piston &amp; Sealing Rings</text>
      <text x="137" y="456" fill="#cbd5e1" font-size="12" text-anchor="middle">Compresses charge &amp; transfers force</text>

      <line x1="534" y1="600" x2="775" y2="575" stroke="#94a3b8" stroke-width="2.5"/>
      <rect x="775" y="542" width="205" height="64" rx="10" fill="#1e293b" stroke="#94a3b8" stroke-width="2"/>
      <text x="877" y="569" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">Connecting Rod</text>
      <text x="877" y="590" fill="#cbd5e1" font-size="12" text-anchor="middle">Links linear piston to crank throw</text>

      <line x1="628" y1="740" x2="775" y2="740" stroke="#34d399" stroke-width="2.5"/>
      <rect x="775" y="708" width="205" height="64" rx="10" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
      <text x="877" y="735" fill="#6ee7b7" font-size="14" font-weight="bold" text-anchor="middle">Crankshaft &amp; Torque</text>
      <text x="877" y="756" fill="#cbd5e1" font-size="12" text-anchor="middle">Converts stroke into rotary drive</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Four-Stroke Internal Combustion Engine Cross-Section Cutaway', body);
  }

  private static renderWaterCycleSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Sky Backdrop -->
      <rect x="64" y="148" width="896" height="720" rx="16" fill="#0f2942" stroke="#1e3a5f" stroke-width="2"/>
      <!-- Sun -->
      <circle cx="170" cy="240" r="52" fill="#f59e0b" stroke="#fde047" stroke-width="5"/>
      <text x="170" y="246" fill="#0f172a" font-size="14" font-weight="bold" text-anchor="middle">SOLAR HEAT</text>

      <!-- Clouds (Condensation) -->
      <g transform="translate(560, 235)">
        <circle cx="-65" cy="15" r="42" fill="#e2e8f0"/>
        <circle cx="-15" cy="-8" r="52" fill="#f8fafc"/>
        <circle cx="48" cy="10" r="46" fill="#e2e8f0"/>
        <rect x="-85" y="14" width="160" height="44" rx="22" fill="#e2e8f0"/>
        <text x="-5" y="18" fill="#0f172a" font-size="14" font-weight="bold" text-anchor="middle">CONDENSATION</text>
        <text x="-5" y="38" fill="#334155" font-size="12" text-anchor="middle">Vapor cools into droplets</text>
      </g>

      <!-- Mountain Range & Snowpack -->
      <polygon points="565,640 760,350 950,640" fill="#475569" stroke="#94a3b8" stroke-width="3"/>
      <polygon points="712,422 760,350 808,422 782,410 760,425 738,410" fill="#f8fafc"/>

      <!-- Green Land Terrain & Forest -->
      <path d="M405 640 L950 640 L950 755 L465 755 Q430 695 405 640 Z" fill="#065f46" stroke="#34d399" stroke-width="2"/>
      <!-- Trees (Transpiration) -->
      <polygon points="480,640 505,575 530,640" fill="#10b981"/>
      <polygon points="535,640 562,568 588,640" fill="#059669"/>

      <!-- Ocean Reservoir -->
      <path d="M64 640 L430 640 Q460 725 460 868 L64 868 Z" fill="#0369a1" stroke="#38bdf8" stroke-width="3"/>
      <text x="225" y="752" fill="#e0f2fe" font-size="18" font-weight="bold" text-anchor="middle">OCEAN RESERVOIR (~97%)</text>

      <!-- Subsurface Groundwater Aquifer -->
      <path d="M455 755 L950 755 L950 868 L455 868 Z" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
      <path d="M460 818 Q650 804 940 822" fill="none" stroke="#38bdf8" stroke-width="8" opacity="0.65"/>
      <text x="710" y="805" fill="#93c5fd" font-size="15" font-weight="bold" text-anchor="middle">GROUNDWATER AQUIFER &amp; PERCOLATION</text>

      <!-- Cycle Arrows -->
      <!-- Evaporation -->
      <path d="M220 620 C210 500, 240 410, 415 270" fill="none" stroke="#fde047" stroke-width="4" stroke-dasharray="10,6" marker-end="url(#arrowAmber)"/>
      <rect x="135" y="420" width="165" height="50" rx="8" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
      <text x="217" y="443" fill="#fde047" font-size="14" font-weight="bold" text-anchor="middle">EVAPORATION</text>
      <text x="217" y="460" fill="#cbd5e1" font-size="11" text-anchor="middle">Liquid → Water Vapor</text>

      <!-- Transpiration -->
      <path d="M535 555 C530 460, 520 390, 535 305" fill="none" stroke="#34d399" stroke-width="4" stroke-dasharray="8,5" marker-end="url(#arrowGreen)"/>
      <rect x="438" y="395" width="175" height="46" rx="8" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
      <text x="525" y="416" fill="#6ee7b7" font-size="13" font-weight="bold" text-anchor="middle">TRANSPIRATION</text>
      <text x="525" y="432" fill="#cbd5e1" font-size="11" text-anchor="middle">Plant Stomata Vapor</text>

      <!-- Precipitation -->
      <line x1="720" y1="275" x2="720" y2="415" stroke="#38bdf8" stroke-width="4" stroke-dasharray="8,6" marker-end="url(#arrowBlue)"/>
      <line x1="760" y1="275" x2="760" y2="345" stroke="#38bdf8" stroke-width="4" stroke-dasharray="8,6" marker-end="url(#arrowBlue)"/>
      <rect x="780" y="275" width="165" height="50" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="862" y="298" fill="#7dd3fc" font-size="14" font-weight="bold" text-anchor="middle">PRECIPITATION</text>
      <text x="862" y="315" fill="#cbd5e1" font-size="11" text-anchor="middle">Rain, Snow &amp; Sleet</text>

      <!-- Surface Runoff & Infiltration -->
      <path d="M685 485 Q605 590 435 645" fill="none" stroke="#38bdf8" stroke-width="6" marker-end="url(#arrowBlue)"/>
      <text x="615" y="622" fill="#e0f2fe" font-size="14" font-weight="bold" text-anchor="middle">SURFACE RUNOFF</text>
      <path d="M695 660 L695 775" stroke="#38bdf8" stroke-width="4" marker-end="url(#arrowBlue)"/>
      <text x="790" y="725" fill="#93c5fd" font-size="13" font-weight="bold" text-anchor="middle">INFILTRATION</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Hydrological Water Cycle: Evaporation, Condensation, Precipitation & Runoff', body);
  }

  private static renderSupplyDemandSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Consumer Surplus Triangle (Blue tint) -->
      <polygon points="180,220 535,515 180,515" fill="rgba(56,189,248,0.16)"/>
      <text x="295" y="425" fill="#7dd3fc" font-size="15" font-weight="bold" text-anchor="middle">Consumer Surplus</text>
      <!-- Producer Surplus Triangle (Green tint) -->
      <polygon points="180,810 535,515 180,515" fill="rgba(52,211,153,0.14)"/>
      <text x="295" y="615" fill="#6ee7b7" font-size="15" font-weight="bold" text-anchor="middle">Producer Surplus</text>

      <!-- Coordinate Axes -->
      <line x1="180" y1="835" x2="915" y2="835" stroke="#cbd5e1" stroke-width="4" marker-end="url(#arrowBlue)"/>
      <line x1="180" y1="835" x2="180" y2="175" stroke="#cbd5e1" stroke-width="4" marker-end="url(#arrowBlue)"/>
      <text x="165" y="190" fill="#f8fafc" font-size="18" font-weight="bold" text-anchor="end">Price (P)</text>
      <text x="890" y="875" fill="#f8fafc" font-size="18" font-weight="bold" text-anchor="end">Quantity (Q)</text>

      <!-- Price Ceiling / Surplus & Shortage reference lines -->
      <line x1="180" y1="340" x2="800" y2="340" stroke="#fbbf24" stroke-width="2" stroke-dasharray="6,6"/>
      <text x="168" y="346" fill="#fde047" font-size="14" text-anchor="end">P_high</text>
      <rect x="445" y="294" width="240" height="36" rx="8" fill="#1e293b" stroke="#fbbf24" stroke-width="1.5"/>
      <text x="565" y="317" fill="#fde047" font-size="13" font-weight="bold" text-anchor="middle">SURPLUS (Qs &gt; Qd)</text>

      <line x1="180" y1="690" x2="800" y2="690" stroke="#fb7185" stroke-width="2" stroke-dasharray="6,6"/>
      <text x="168" y="696" fill="#fda4af" font-size="14" text-anchor="end">P_low</text>
      <rect x="445" y="702" width="240" height="36" rx="8" fill="#1e293b" stroke="#fb7185" stroke-width="1.5"/>
      <text x="565" y="725" fill="#fda4af" font-size="13" font-weight="bold" text-anchor="middle">SHORTAGE (Qd &gt; Qs)</text>

      <!-- Supply Curve (S) upward sloping -->
      <line x1="180" y1="810" x2="875" y2="230" stroke="#34d399" stroke-width="6"/>
      <text x="845" y="218" fill="#6ee7b7" font-size="20" font-weight="bold" text-anchor="end">Supply (S)</text>

      <!-- Demand Curve (D) downward sloping -->
      <line x1="180" y1="220" x2="875" y2="800" stroke="#f87171" stroke-width="6"/>
      <text x="850" y="772" fill="#fca5a5" font-size="20" font-weight="bold" text-anchor="end">Demand (D)</text>

      <!-- Equilibrium Marker -->
      <line x1="180" y1="515" x2="535" y2="515" stroke="#10b981" stroke-width="3" stroke-dasharray="8,6"/>
      <line x1="535" y1="515" x2="535" y2="835" stroke="#10b981" stroke-width="3" stroke-dasharray="8,6"/>
      <circle cx="535" cy="515" r="11" fill="#10b981" stroke="#ecfdf5" stroke-width="3"/>
      <text x="168" y="522" fill="#6ee7b7" font-size="17" font-weight="bold" text-anchor="end">P*</text>
      <text x="535" y="868" fill="#6ee7b7" font-size="17" font-weight="bold" text-anchor="middle">Q*</text>

      <rect x="565" y="484" width="250" height="62" rx="10" fill="#0f172a" stroke="#10b981" stroke-width="2.5"/>
      <text x="690" y="511" fill="#6ee7b7" font-size="15" font-weight="bold" text-anchor="middle">Equilibrium (P*, Q*)</text>
      <text x="690" y="532" fill="#cbd5e1" font-size="12" text-anchor="middle">Market Clears: Q_supplied = Q_demanded</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Microeconomic Market Equilibrium, Consumer/Producer Surplus & Disequilibrium', body);
  }

  private static renderAccountingSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Fundamental Accounting Equation Balance Beam -->
      <rect x="92" y="160" width="840" height="225" rx="16" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
      <text x="512" y="194" fill="#7dd3fc" font-size="17" font-weight="bold" text-anchor="middle">THE FUNDAMENTAL ACCOUNTING EQUATION (MUST ALWAYS BALANCE)</text>

      <rect x="130" y="220" width="230" height="125" rx="12" fill="#1e3a8a" stroke="#60a5fa" stroke-width="3"/>
      <text x="245" y="264" fill="#ffffff" font-size="24" font-weight="bold" text-anchor="middle">ASSETS</text>
      ${renderSvgTextLines('Economic resources controlled (Cash, Inventory, Equipment)', 245, 294, { maxChars: 24, maxLines: 2, fontSize: 13 })}

      <text x="405" y="294" fill="#fde047" font-size="38" font-weight="bold" text-anchor="middle">=</text>

      <rect x="448" y="220" width="205" height="125" rx="12" fill="#7c2d12" stroke="#fb923c" stroke-width="3"/>
      <text x="550" y="264" fill="#ffffff" font-size="22" font-weight="bold" text-anchor="middle">LIABILITIES</text>
      ${renderSvgTextLines('External creditor obligations (Loans, Accounts Payable)', 550, 294, { maxChars: 22, maxLines: 2, fontSize: 13 })}

      <text x="682" y="294" fill="#fde047" font-size="34" font-weight="bold" text-anchor="middle">+</text>

      <rect x="712" y="220" width="188" height="125" rx="12" fill="#065f46" stroke="#34d399" stroke-width="3"/>
      <text x="806" y="264" fill="#ffffff" font-size="20" font-weight="bold" text-anchor="middle">EQUITY</text>
      ${renderSvgTextLines('Owners residual claim (Capital + Retained Earnings)', 806, 294, { maxChars: 20, maxLines: 2, fontSize: 13 })}

      <!-- Double-Entry T-Account Mechanism -->
      <rect x="92" y="420" width="405" height="275" rx="14" fill="#1e293b" stroke="#94a3b8" stroke-width="2"/>
      <text x="294" y="454" fill="#f8fafc" font-size="16" font-weight="bold" text-anchor="middle">DOUBLE-ENTRY T-ACCOUNT RULE</text>
      <line x1="130" y1="478" x2="458" y2="478" stroke="#cbd5e1" stroke-width="3"/>
      <line x1="294" y1="478" x2="294" y2="665" stroke="#cbd5e1" stroke-width="3"/>
      <text x="212" y="508" fill="#60a5fa" font-size="15" font-weight="bold" text-anchor="middle">DEBIT (Left)</text>
      <text x="376" y="508" fill="#34d399" font-size="15" font-weight="bold" text-anchor="middle">CREDIT (Right)</text>
      <text x="212" y="544" fill="#cbd5e1" font-size="13" text-anchor="middle">↑ Increases Assets</text>
      <text x="212" y="574" fill="#cbd5e1" font-size="13" text-anchor="middle">↑ Increases Expenses</text>
      <text x="212" y="604" fill="#94a3b8" font-size="12" text-anchor="middle">↓ Decreases Liab / Equity</text>
      <text x="376" y="544" fill="#cbd5e1" font-size="13" text-anchor="middle">↑ Increases Liabilities</text>
      <text x="376" y="574" fill="#cbd5e1" font-size="13" text-anchor="middle">↑ Increases Equity &amp; Rev</text>
      <text x="376" y="604" fill="#94a3b8" font-size="12" text-anchor="middle">↓ Decreases Assets</text>
      <text x="294" y="682" fill="#fde047" font-size="13" font-weight="bold" text-anchor="middle">Σ Debits = Σ Credits for every journal entry</text>

      <!-- Financial Statement Linkage -->
      <rect x="527" y="420" width="405" height="275" rx="14" fill="#1e293b" stroke="#94a3b8" stroke-width="2"/>
      <text x="729" y="454" fill="#f8fafc" font-size="16" font-weight="bold" text-anchor="middle">CORE FINANCIAL STATEMENTS</text>
      <rect x="557" y="476" width="345" height="58" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <text x="729" y="500" fill="#7dd3fc" font-size="14" font-weight="bold" text-anchor="middle">1. Balance Sheet (Point in Time)</text>
      <text x="729" y="520" fill="#cbd5e1" font-size="12" text-anchor="middle">Reports Assets, Liabilities &amp; Owner Equity</text>

      <rect x="557" y="548" width="345" height="58" rx="8" fill="#0f172a" stroke="#34d399" stroke-width="2"/>
      <text x="729" y="572" fill="#6ee7b7" font-size="14" font-weight="bold" text-anchor="middle">2. Income Statement (Period Flow)</text>
      <text x="729" y="592" fill="#cbd5e1" font-size="12" text-anchor="middle">Net Income = Revenues − Expenses (flows to Equity)</text>

      <rect x="557" y="620" width="345" height="58" rx="8" fill="#0f172a" stroke="#fbbf24" stroke-width="2"/>
      <text x="729" y="644" fill="#fde047" font-size="14" font-weight="bold" text-anchor="middle">3. Cash Flow Statement</text>
      <text x="729" y="664" fill="#cbd5e1" font-size="12" text-anchor="middle">Operating, Investing &amp; Financing Cash Movements</text>

      <!-- Accrual Principle Callout -->
      <rect x="92" y="728" width="840" height="148" rx="14" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="512" y="762" fill="#e2e8f0" font-size="16" font-weight="bold" text-anchor="middle">KEY PRINCIPLE: ACCRUAL BASIS &amp; MATCHING CONCEPT</text>
      ${renderSvgTextLines('Revenues are recognized when earned and expenses matched to the period they help generate—preserving exact balance between resources (Assets) and claims (Liabilities + Equity).', 512, 800, { maxChars: 74, maxLines: 3, lineHeight: 24, fontSize: 15 })}
    `;
    return this.svgShell(w, h, spec.subject, 'Accounting Equation, Double-Entry T-Accounts & Financial Statement Linkage', body);
  }

  private static renderFrenchRevolutionSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Top Panel: Pre-1789 Three Estates Social Structure -->
      <rect x="74" y="148" width="876" height="260" rx="14" fill="#0f172a" stroke="#475569" stroke-width="2"/>
      <text x="512" y="180" fill="#fde047" font-size="16" font-weight="bold" text-anchor="middle">STRUCTURAL CAUSE: ANCIEN RÉGIME THREE ESTATES SYSTEM (PRE-1789)</text>

      <polygon points="335,205 225,382 445,382" fill="#1e293b" stroke="#fbbf24" stroke-width="2.5"/>
      <line x1="292" y1="274" x2="378" y2="274" stroke="#94a3b8" stroke-width="2"/>
      <line x1="258" y1="328" x2="412" y2="328" stroke="#94a3b8" stroke-width="2"/>
      <text x="335" y="256" fill="#fde047" font-size="12" font-weight="bold" text-anchor="middle">1st: Clergy</text>
      <text x="335" y="308" fill="#38bdf8" font-size="12" font-weight="bold" text-anchor="middle">2nd: Nobility</text>
      <text x="335" y="362" fill="#f87171" font-size="13" font-weight="bold" text-anchor="middle">3rd Estate (~98%)</text>

      <rect x="495" y="205" width="420" height="52" rx="8" fill="#1e293b" stroke="#fbbf24" stroke-width="1.5"/>
      <text x="705" y="227" fill="#fde047" font-size="13" font-weight="bold" text-anchor="middle">1st &amp; 2nd Estates (~2% Population)</text>
      <text x="705" y="246" fill="#cbd5e1" font-size="12" text-anchor="middle">Tax exemptions, feudal privileges &amp; state offices</text>

      <rect x="495" y="268" width="420" height="52" rx="8" fill="#1e293b" stroke="#f87171" stroke-width="1.5"/>
      <text x="705" y="290" fill="#fca5a5" font-size="13" font-weight="bold" text-anchor="middle">3rd Estate: Bourgeoisie, Artisans &amp; Peasants</text>
      <text x="705" y="309" fill="#cbd5e1" font-size="12" text-anchor="middle">Bore heavy taxation amid 1780s debt &amp; famine crisis</text>

      <rect x="495" y="331" width="420" height="52" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
      <text x="705" y="353" fill="#7dd3fc" font-size="13" font-weight="bold" text-anchor="middle">Enlightenment Catalyst</text>
      <text x="705" y="372" fill="#cbd5e1" font-size="12" text-anchor="middle">Rousseau, Montesquieu &amp; popular sovereignty ideals</text>

      <!-- Horizontal Timeline Axis -->
      <line x1="95" y1="530" x2="929" y2="530" stroke="#38bdf8" stroke-width="6"/>

      <!-- 4 Major Historical Turning Points -->
      <circle cx="170" cy="530" r="18" fill="#38bdf8" stroke="#f8fafc" stroke-width="3"/>
      <text x="170" y="490" fill="#7dd3fc" font-size="15" font-weight="bold" text-anchor="middle">MAY–JUL 1789</text>
      <rect x="74" y="570" width="194" height="255" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="171" y="602" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">Bastille &amp; Assembly</text>
      ${renderSvgTextLines('Third Estate forms the National Assembly; Parisians storm the Bastille fortress (July 14), ending royal absolutism.', 171, 636, { maxChars: 21, maxLines: 6, lineHeight: 22, fontSize: 13 })}

      <circle cx="400" cy="530" r="18" fill="#10b981" stroke="#f8fafc" stroke-width="3"/>
      <text x="400" y="490" fill="#6ee7b7" font-size="15" font-weight="bold" text-anchor="middle">AUG 1789–1791</text>
      <rect x="302" y="570" width="194" height="255" rx="12" fill="#1e293b" stroke="#10b981" stroke-width="2"/>
      <text x="399" y="602" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">Rights of Man</text>
      ${renderSvgTextLines('Feudalism abolished; Declaration of the Rights of Man establishes legal equality and constitutional monarchy.', 399, 636, { maxChars: 21, maxLines: 6, lineHeight: 22, fontSize: 13 })}

      <circle cx="628" cy="530" r="18" fill="#ef4444" stroke="#f8fafc" stroke-width="3"/>
      <text x="628" y="490" fill="#fca5a5" font-size="15" font-weight="bold" text-anchor="middle">1792–1794</text>
      <rect x="530" y="570" width="194" height="255" rx="12" fill="#1e293b" stroke="#ef4444" stroke-width="2"/>
      <text x="627" y="602" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">Republic &amp; Terror</text>
      ${renderSvgTextLines('Monarchy abolished; execution of Louis XVI; Jacobin Reign of Terror under Robespierre defends the Republic.', 627, 636, { maxChars: 21, maxLines: 6, lineHeight: 22, fontSize: 13 })}

      <circle cx="854" cy="530" r="18" fill="#fbbf24" stroke="#f8fafc" stroke-width="3"/>
      <text x="854" y="490" fill="#fde047" font-size="15" font-weight="bold" text-anchor="middle">1795–1799</text>
      <rect x="756" y="570" width="194" height="255" rx="12" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
      <text x="853" y="602" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">Directory &amp; Legacy</text>
      ${renderSvgTextLines('Thermidorian reaction brings the Directory; Napoleon seizes power in 1799, spreading legal reform across Europe.', 853, 636, { maxChars: 21, maxLines: 6, lineHeight: 22, fontSize: 13 })}

      <text x="512" y="888" fill="#94a3b8" font-size="14" text-anchor="middle">Legacy: Popular sovereignty, secular civil law (Napoleonic Code), and collapse of feudal monarchy</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Three Estates Social Hierarchy & Chronological Phases (1789–1799)', body);
  }

  private static renderLiteraryCharacterSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Connecting Radial Lines -->
      <line x1="512" y1="505" x2="235" y2="275" stroke="#38bdf8" stroke-width="3" stroke-dasharray="6,5"/>
      <line x1="512" y1="505" x2="789" y2="275" stroke="#f87171" stroke-width="3" stroke-dasharray="6,5"/>
      <line x1="512" y1="505" x2="235" y2="735" stroke="#10b981" stroke-width="3" stroke-dasharray="6,5"/>
      <line x1="512" y1="505" x2="789" y2="735" stroke="#fbbf24" stroke-width="3" stroke-dasharray="6,5"/>

      <!-- Central Character Core Node -->
      <circle cx="512" cy="505" r="124" fill="#1e1b4b" stroke="#ec4899" stroke-width="5"/>
      <text x="512" y="485" fill="#fdf2f8" font-size="20" font-weight="bold" text-anchor="middle">LITERARY</text>
      <text x="512" y="512" fill="#fdf2f8" font-size="20" font-weight="bold" text-anchor="middle">CHARACTER</text>
      <text x="512" y="542" fill="#f9a8d4" font-size="13" text-anchor="middle">Agency, Values &amp; Arc</text>

      <!-- Top-Left: Motivation & Desires -->
      <rect x="64" y="185" width="305" height="150" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="3"/>
      <text x="216" y="218" fill="#7dd3fc" font-size="16" font-weight="bold" text-anchor="middle">1. MOTIVATION &amp; FLAW</text>
      ${renderSvgTextLines('Driving desires, moral goals, fears, and tragic flaw (hamartia) that propel every decision.', 216, 250, { maxChars: 31, maxLines: 3, lineHeight: 22, fontSize: 14 })}

      <!-- Top-Right: Internal & External Conflict -->
      <rect x="655" y="185" width="305" height="150" rx="14" fill="#1e293b" stroke="#f87171" stroke-width="3"/>
      <text x="807" y="218" fill="#fca5a5" font-size="16" font-weight="bold" text-anchor="middle">2. CONFLICT &amp; STAKES</text>
      ${renderSvgTextLines('Internal psychological dilemmas versus external struggles against society, nature, or antagonist.', 807, 250, { maxChars: 31, maxLines: 3, lineHeight: 22, fontSize: 14 })}

      <!-- Bottom-Left: Indirect Characterization (STEAL) -->
      <rect x="64" y="660" width="305" height="150" rx="14" fill="#1e293b" stroke="#10b981" stroke-width="3"/>
      <text x="216" y="693" fill="#6ee7b7" font-size="16" font-weight="bold" text-anchor="middle">3. CHARACTERIZATION (STEAL)</text>
      ${renderSvgTextLines('Revealed through Speech, Thoughts, Effect on others, Actions, and Physical Appearance.', 216, 725, { maxChars: 31, maxLines: 3, lineHeight: 22, fontSize: 14 })}

      <!-- Bottom-Right: Relationships & Character Arc -->
      <rect x="655" y="660" width="305" height="150" rx="14" fill="#1e293b" stroke="#fbbf24" stroke-width="3"/>
      <text x="807" y="693" fill="#fde047" font-size="16" font-weight="bold" text-anchor="middle">4. DYNAMIC ARC &amp; FOILS</text>
      ${renderSvgTextLines('Contrasted by foil characters; evolves (dynamic) or stays constant (static) to embody theme.', 807, 725, { maxChars: 31, maxLines: 3, lineHeight: 22, fontSize: 14 })}

      <text x="512" y="885" fill="#94a3b8" font-size="15" text-anchor="middle">Static vs. Dynamic · Flat vs. Round · Protagonist, Antagonist &amp; Foil Roles</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Literary Characterization Framework: Motivation, Conflict, STEAL & Dynamic Arc', body);
  }

  private static renderLiteraryArcSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <g transform="translate(92, 560)">
        <path d="M 40 165 L 220 110 L 420 -220 L 620 95 L 800 165" stroke="#ec4899" stroke-width="6" fill="none"/>
        <circle cx="420" cy="-220" r="18" fill="#f43f5e" stroke="#fdf2f8" stroke-width="3"/>
        <text x="420" y="-265" fill="#f9a8d4" font-size="22" font-weight="bold" text-anchor="middle">CLIMAX (TURNING POINT)</text>

        <rect x="-20" y="185" width="175" height="72" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
        <text x="67" y="216" fill="#f8fafc" font-size="15" font-weight="bold" text-anchor="middle">Exposition</text>
        <text x="67" y="240" fill="#cbd5e1" font-size="12" text-anchor="middle">Setting &amp; Protagonist</text>

        <rect x="135" y="10" width="185" height="72" rx="10" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
        <text x="227" y="41" fill="#fde047" font-size="15" font-weight="bold" text-anchor="middle">Rising Action</text>
        <text x="227" y="65" fill="#cbd5e1" font-size="12" text-anchor="middle">Escalating Conflict</text>

        <rect x="520" y="10" width="185" height="72" rx="10" fill="#1e293b" stroke="#10b981" stroke-width="2"/>
        <text x="612" y="41" fill="#6ee7b7" font-size="15" font-weight="bold" text-anchor="middle">Falling Action</text>
        <text x="612" y="65" fill="#cbd5e1" font-size="12" text-anchor="middle">Consequences Unfold</text>

        <rect x="685" y="185" width="175" height="72" rx="10" fill="#1e293b" stroke="#a78bfa" stroke-width="2"/>
        <text x="772" y="216" fill="#ddd6fe" font-size="15" font-weight="bold" text-anchor="middle">Resolution</text>
        <text x="772" y="240" fill="#cbd5e1" font-size="12" text-anchor="middle">Thematic Closure</text>
      </g>
    `;
    return this.svgShell(w, h, spec.subject, 'Narrative Structure & Dramatic Arc (Freytag Pyramid)', body);
  }

  private static renderMathFunctionSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <!-- Coordinate Grid & Axes -->
      <line x1="120" y1="530" x2="904" y2="530" stroke="#94a3b8" stroke-width="3.5" marker-end="url(#arrowBlue)"/>
      <line x1="512" y1="860" x2="512" y2="175" stroke="#94a3b8" stroke-width="3.5" marker-end="url(#arrowBlue)"/>
      <text x="895" y="562" fill="#f8fafc" font-size="18" font-weight="bold" text-anchor="end">X (Input Domain)</text>
      <text x="532" y="196" fill="#f8fafc" font-size="18" font-weight="bold">Y = f(x)</text>

      <!-- Area Under Curve Shading -->
      <path d="M360 530 L360 390 Q512 245 664 390 L664 530 Z" fill="rgba(56,189,248,0.16)"/>
      <!-- Parabolic Curve -->
      <path d="M220 790 Q512 90 804 790" fill="none" stroke="#38bdf8" stroke-width="6"/>
      <!-- Tangent Line at Inflection / Slope -->
      <line x1="255" y1="540" x2="520" y2="230" stroke="#fbbf24" stroke-width="4" stroke-dasharray="10,6"/>

      <!-- Vertex & Roots -->
      <circle cx="512" cy="440" r="10" fill="#10b981" stroke="#ecfdf5" stroke-width="2.5"/>
      <circle cx="305" cy="530" r="8" fill="#f87171"/>
      <circle cx="719" cy="530" r="8" fill="#f87171"/>

      <rect x="605" y="210" width="295" height="72" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="752" y="240" fill="#7dd3fc" font-size="15" font-weight="bold" text-anchor="middle">Vertex / Local Extrema</text>
      <text x="752" y="264" fill="#cbd5e1" font-size="13" text-anchor="middle">Derivative f'(x) = 0 at Peak</text>

      <rect x="92" y="235" width="265" height="72" rx="10" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
      <text x="224" y="265" fill="#fde047" font-size="15" font-weight="bold" text-anchor="middle">Tangent Rate of Change</text>
      <text x="224" y="289" fill="#cbd5e1" font-size="13" text-anchor="middle">Slope = lim Δy/Δx = dy/dx</text>

      <rect x="595" y="750" width="285" height="68" rx="10" fill="#1e293b" stroke="#f87171" stroke-width="2"/>
      <text x="737" y="780" fill="#fca5a5" font-size="15" font-weight="bold" text-anchor="middle">Roots &amp; Integral Area</text>
      <text x="737" y="803" fill="#cbd5e1" font-size="13" text-anchor="middle">f(x) = 0 Intercepts · ∫ f(x) dx</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Cartesian Function Behavior, Tangent Slope, Extrema & Area Integration', body);
  }

  private static renderMolecularSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <g transform="translate(512, 515)">
        <!-- Electron Cloud Halo -->
        <circle cx="0" cy="0" r="245" fill="rgba(56,189,248,0.06)" stroke="#38bdf8" stroke-width="2" stroke-dasharray="8,8"/>
        <!-- Covalent Bonds -->
        <line x1="0" y1="0" x2="0" y2="-195" stroke="#94a3b8" stroke-width="12"/>
        <line x1="-10" y1="-25" x2="-10" y2="-175" stroke="#cbd5e1" stroke-width="4"/>
        <line x1="10" y1="-25" x2="10" y2="-175" stroke="#cbd5e1" stroke-width="4"/>
        <line x1="0" y1="0" x2="-170" y2="125" stroke="#94a3b8" stroke-width="12"/>
        <line x1="0" y1="0" x2="170" y2="125" stroke="#94a3b8" stroke-width="12"/>

        <!-- Central Atom -->
        <circle cx="0" cy="0" r="64" fill="#2563eb" stroke="#93c5fd" stroke-width="4"/>
        <text x="0" y="10" fill="#ffffff" font-size="30" font-weight="bold" text-anchor="middle">C</text>

        <!-- Oxygen Atom -->
        <circle cx="0" cy="-195" r="52" fill="#dc2626" stroke="#fca5a5" stroke-width="4"/>
        <text x="0" y="-186" fill="#ffffff" font-size="26" font-weight="bold" text-anchor="middle">O</text>

        <!-- Hydrogen Atoms -->
        <circle cx="-170" cy="125" r="42" fill="#e2e8f0" stroke="#94a3b8" stroke-width="3"/>
        <text x="-170" y="135" fill="#0f172a" font-size="24" font-weight="bold" text-anchor="middle">H</text>

        <circle cx="170" cy="125" r="42" fill="#e2e8f0" stroke="#94a3b8" stroke-width="3"/>
        <text x="170" y="135" fill="#0f172a" font-size="24" font-weight="bold" text-anchor="middle">H</text>

        <!-- Bond Angle Arc -->
        <path d="M-75 55 A92 92 0 0 0 75 55" fill="none" stroke="#fbbf24" stroke-width="3"/>
        <text x="0" y="128" fill="#fde047" font-size="16" font-weight="bold" text-anchor="middle">120° Trigonal Planar</text>
      </g>
      <rect x="112" y="832" width="800" height="58" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="512" y="867" fill="#cbd5e1" font-size="15" font-weight="bold" text-anchor="middle">Shared Valence Electron Pairs · Sigma (σ) &amp; Pi (π) Covalent Bond Geometry</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Molecular Bonding Architecture, Electron Cloud Density & Bond Angles', body);
  }

  private static renderHistoricalSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <line x1="95" y1="455" x2="929" y2="455" stroke="#38bdf8" stroke-width="7"/>
      <circle cx="175" cy="455" r="22" fill="#38bdf8" stroke="#f8fafc" stroke-width="3"/>
      <circle cx="512" cy="455" r="24" fill="#fbbf24" stroke="#f8fafc" stroke-width="3"/>
      <circle cx="849" cy="455" r="22" fill="#10b981" stroke="#f8fafc" stroke-width="3"/>

      <rect x="64" y="510" width="260" height="270" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5"/>
      <text x="194" y="548" fill="#7dd3fc" font-size="16" font-weight="bold" text-anchor="middle">1. PRECURSOR CAUSES</text>
      ${renderSvgTextLines(spec.requiredLabels[0] || 'Structural economic, political, and social tensions preceding transformation.', 194, 592, { maxChars: 26, maxLines: 5, lineHeight: 24, fontSize: 14 })}

      <rect x="382" y="510" width="260" height="270" rx="14" fill="#1e293b" stroke="#fbbf24" stroke-width="2.5"/>
      <text x="512" y="548" fill="#fde047" font-size="16" font-weight="bold" text-anchor="middle">2. PIVOTAL TRANSITION</text>
      ${renderSvgTextLines(spec.requiredLabels[1] || 'Decisive watershed event restructuring authority, law, and society.', 512, 592, { maxChars: 26, maxLines: 5, lineHeight: 24, fontSize: 14 })}

      <rect x="700" y="510" width="260" height="270" rx="14" fill="#1e293b" stroke="#10b981" stroke-width="2.5"/>
      <text x="830" y="548" fill="#6ee7b7" font-size="16" font-weight="bold" text-anchor="middle">3. LONG-TERM LEGACY</text>
      ${renderSvgTextLines(spec.requiredLabels[3] || 'Enduring institutional, cultural, and geopolitical consequences.', 830, 592, { maxChars: 26, maxLines: 5, lineHeight: 24, fontSize: 14 })}
    `;
    return this.svgShell(w, h, spec.subject, 'Historical Causality Sequence & Milestone Evolution', body);
  }

  private static renderArchitecturalSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <g transform="translate(512, 570)">
        <path d="M-310 -80 L 0 -330 L 310 -80 Z" stroke="#38bdf8" stroke-width="6" fill="rgba(56,189,248,0.12)"/>
        <rect x="-310" y="-80" width="620" height="44" fill="#1e293b" stroke="#94a3b8" stroke-width="3"/>
        <rect x="-250" y="-36" width="38" height="240" fill="#334155" stroke="#cbd5e1" stroke-width="2.5"/>
        <rect x="-100" y="-36" width="38" height="240" fill="#334155" stroke="#cbd5e1" stroke-width="2.5"/>
        <rect x="62" y="-36" width="38" height="240" fill="#334155" stroke="#cbd5e1" stroke-width="2.5"/>
        <rect x="212" y="-36" width="38" height="240" fill="#334155" stroke="#cbd5e1" stroke-width="2.5"/>
        <rect x="-350" y="204" width="700" height="36" rx="4" fill="#475569" stroke="#cbd5e1" stroke-width="3"/>
        <text x="0" y="-175" fill="#7dd3fc" font-size="15" font-weight="bold" text-anchor="middle">Triangular Pediment (Compressive Roof Load)</text>
        <text x="0" y="-53" fill="#fde047" font-size="14" font-weight="bold" text-anchor="middle">Entablature &amp; Architrave Beam</text>
        <text x="0" y="227" fill="#f8fafc" font-size="14" font-weight="bold" text-anchor="middle">Stylobate Load-Bearing Foundation</text>
      </g>
    `;
    return this.svgShell(w, h, spec.subject, 'Structural Elevation, Column Load Distribution & Equilibrium', body);
  }

  private static renderLegalGovernanceSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <rect x="92" y="210" width="250" height="220" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="3"/>
      <text x="217" y="255" fill="#7dd3fc" font-size="19" font-weight="bold" text-anchor="middle">LEGISLATIVE</text>
      ${renderSvgTextLines('Enacts statutes, budgets, and statutory oversight over agencies.', 217, 300, { maxChars: 24, maxLines: 3, lineHeight: 24, fontSize: 14 })}

      <rect x="387" y="175" width="250" height="220" rx="14" fill="#1e293b" stroke="#10b981" stroke-width="3"/>
      <text x="512" y="220" fill="#6ee7b7" font-size="19" font-weight="bold" text-anchor="middle">EXECUTIVE</text>
      ${renderSvgTextLines('Enforces statutes, administers public policy, and commands execution.', 512, 265, { maxChars: 24, maxLines: 3, lineHeight: 24, fontSize: 14 })}

      <rect x="682" y="210" width="250" height="220" rx="14" fill="#1e293b" stroke="#fbbf24" stroke-width="3"/>
      <text x="807" y="255" fill="#fde047" font-size="19" font-weight="bold" text-anchor="middle">JUDICIAL</text>
      ${renderSvgTextLines('Interprets constitutional bounds and resolves legal disputes.', 807, 300, { maxChars: 24, maxLines: 3, lineHeight: 24, fontSize: 14 })}

      <path d="M342 300 L387 285 M637 285 L682 300 M217 430 Q512 575 807 430" fill="none" stroke="#94a3b8" stroke-width="3" marker-end="url(#arrowBlue)"/>
      <rect x="192" y="595" width="640" height="190" rx="14" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
      <text x="512" y="640" fill="#f8fafc" font-size="18" font-weight="bold" text-anchor="middle">CONSTITUTIONAL CHECKS &amp; BALANCES</text>
      ${renderSvgTextLines('Legislative veto override · Executive appointment & veto · Judicial review striking unconstitutional statutes.', 512, 682, { maxChars: 58, maxLines: 3, lineHeight: 26, fontSize: 15 })}
    `;
    return this.svgShell(w, h, spec.subject, 'Separation of Powers, Statutory Authority & Constitutional Checks', body);
  }

  private static renderGeographicalSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <g transform="translate(92, 265)">
        <rect x="0" y="0" width="840" height="115" rx="8" fill="#78350f" stroke="#fbbf24" stroke-width="2"/>
        <text x="420" y="50" fill="#fde68a" font-size="19" font-weight="bold" text-anchor="middle">UPPER SEDIMENTARY DEPOSITION STRATA</text>
        <text x="420" y="80" fill="#fef3c7" font-size="14" text-anchor="middle">Younger stratified limestone &amp; sandstone deposits (Law of Superposition)</text>

        <rect x="0" y="135" width="840" height="145" rx="8" fill="#334155" stroke="#94a3b8" stroke-width="2"/>
        <text x="420" y="195" fill="#93c5fd" font-size="19" font-weight="bold" text-anchor="middle">METAMORPHIC CRUSTAL &amp; FAULT ZONE</text>
        <text x="420" y="226" fill="#e2e8f0" font-size="14" text-anchor="middle">Lithospheric compression, folding, and mineral recrystallization</text>

        <rect x="0" y="300" width="840" height="185" rx="8" fill="#7f1d1d" stroke="#f87171" stroke-width="2"/>
        <text x="420" y="378" fill="#fca5a5" font-size="19" font-weight="bold" text-anchor="middle">SUBDUCTION ZONE &amp; ASTHENOSPHERIC MANTLE</text>
        <text x="420" y="410" fill="#fecaca" font-size="14" text-anchor="middle">Thermal mantle convection &amp; partial flux melting feeding volcanism</text>
      </g>
    `;
    return this.svgShell(w, h, spec.subject, 'Stratigraphic Succession, Crustal Tectonics & Earth Structure', body);
  }

  private static renderAgriculturalSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <g transform="translate(512, 515)">
        <circle cx="0" cy="0" r="245" fill="none" stroke="#10b981" stroke-width="7" stroke-dasharray="14,8"/>
        <rect x="-95" y="-295" width="190" height="78" rx="12" fill="#065f46" stroke="#34d399" stroke-width="2.5"/>
        <text x="0" y="-260" fill="#ffffff" font-size="16" font-weight="bold" text-anchor="middle">1. Legumes</text>
        <text x="0" y="-238" fill="#a7f3d0" font-size="12" text-anchor="middle">Nitrogen Fixation</text>

        <rect x="145" y="-39" width="190" height="78" rx="12" fill="#065f46" stroke="#34d399" stroke-width="2.5"/>
        <text x="240" y="-4" fill="#ffffff" font-size="16" font-weight="bold" text-anchor="middle">2. Brassicas / Leaf</text>
        <text x="240" y="18" fill="#a7f3d0" font-size="12" text-anchor="middle">High Nitrogen Demand</text>

        <rect x="-95" y="217" width="190" height="78" rx="12" fill="#065f46" stroke="#34d399" stroke-width="2.5"/>
        <text x="0" y="252" fill="#ffffff" font-size="16" font-weight="bold" text-anchor="middle">3. Fruiting / Cereal</text>
        <text x="0" y="274" fill="#a7f3d0" font-size="12" text-anchor="middle">Potassium &amp; Phosphorus</text>

        <rect x="-335" y="-39" width="190" height="78" rx="12" fill="#065f46" stroke="#34d399" stroke-width="2.5"/>
        <text x="-240" y="-4" fill="#ffffff" font-size="16" font-weight="bold" text-anchor="middle">4. Root &amp; Cover</text>
        <text x="-240" y="18" fill="#a7f3d0" font-size="12" text-anchor="middle">Soil Aeration &amp; Recovery</text>

        <text x="0" y="-5" fill="#f8fafc" font-size="18" font-weight="bold" text-anchor="middle">4-Year Nutrient</text>
        <text x="0" y="20" fill="#6ee7b7" font-size="15" text-anchor="middle">&amp; Pest Break Cycle</text>
      </g>
    `;
    return this.svgShell(w, h, spec.subject, 'Agronomic Soil Fertility & Crop Rotation Dynamics', body);
  }

  private static renderDecisionFlowchartSvg(spec: VisualSpecification, w: number, h: number): string {
    const body = `
      <rect x="332" y="175" width="360" height="74" rx="37" fill="#1e3a8a" stroke="#38bdf8" stroke-width="3"/>
      <text x="512" y="218" fill="#f8fafc" font-size="17" font-weight="bold" text-anchor="middle">1. START / INPUT STATE</text>
      <line x1="512" y1="249" x2="512" y2="310" stroke="#38bdf8" stroke-width="3" marker-end="url(#arrowBlue)"/>

      <polygon points="512,315 695,415 512,515 329,415" fill="#1e293b" stroke="#fbbf24" stroke-width="3"/>
      <text x="512" y="410" fill="#fde047" font-size="16" font-weight="bold" text-anchor="middle">DECISION CONDITION</text>
      <text x="512" y="434" fill="#cbd5e1" font-size="13" text-anchor="middle">Criteria Evaluates True / False</text>

      <path d="M329 415 L215 415 L215 585" fill="none" stroke="#10b981" stroke-width="3" marker-end="url(#arrowGreen)"/>
      <text x="255" y="400" fill="#6ee7b7" font-size="14" font-weight="bold">YES / TRUE</text>

      <path d="M695 415 L809 415 L809 585" fill="none" stroke="#f87171" stroke-width="3" marker-end="url(#arrowRed)"/>
      <text x="769" y="400" fill="#fca5a5" font-size="14" font-weight="bold" text-anchor="end">NO / FALSE</text>

      <rect x="85" y="592" width="260" height="110" rx="12" fill="#065f46" stroke="#34d399" stroke-width="2.5"/>
      <text x="215" y="635" fill="#f8fafc" font-size="16" font-weight="bold" text-anchor="middle">PRIMARY BRANCH</text>
      <text x="215" y="665" fill="#d1fae5" font-size="13" text-anchor="middle">Executes verified target path</text>

      <rect x="679" y="592" width="260" height="110" rx="12" fill="#7f1d1d" stroke="#f87171" stroke-width="2.5"/>
      <text x="809" y="635" fill="#f8fafc" font-size="16" font-weight="bold" text-anchor="middle">ALTERNATIVE BRANCH</text>
      <text x="809" y="665" fill="#fecaca" font-size="13" text-anchor="middle">Corrective / fallback route</text>

      <path d="M215 702 L215 775 L512 775 L512 800 M809 702 L809 775 L512 775" fill="none" stroke="#94a3b8" stroke-width="3"/>
      <rect x="332" y="805" width="360" height="72" rx="36" fill="#0f172a" stroke="#10b981" stroke-width="3"/>
      <text x="512" y="847" fill="#6ee7b7" font-size="17" font-weight="bold" text-anchor="middle">VERIFIED TERMINAL OUTCOME</text>
    `;
    return this.svgShell(w, h, spec.subject, 'Structured Decision Logic & Conditional Pathway Schematic', body);
  }

  /**
   * Replaces generic concentric circles with a meaningful 4-zone conceptual architecture
   * driven by the specification's requiredLabels and spatialRelationships.
   */
  private static renderStructuredConceptSchematicSvg(spec: VisualSpecification, w: number, h: number): string {
    const labels = spec.requiredLabels.length >= 4
      ? spec.requiredLabels
      : [
          'Core Academic Concept',
          'Key Structural Components',
          'Governing Mechanism',
          'Applied Real-World Context',
        ];
    const body = `
      <line x1="512" y1="510" x2="265" y2="300" stroke="#38bdf8" stroke-width="3" stroke-dasharray="6,5"/>
      <line x1="512" y1="510" x2="759" y2="300" stroke="#10b981" stroke-width="3" stroke-dasharray="6,5"/>
      <line x1="512" y1="510" x2="265" y2="715" stroke="#fbbf24" stroke-width="3" stroke-dasharray="6,5"/>
      <line x1="512" y1="510" x2="759" y2="715" stroke="#a78bfa" stroke-width="3" stroke-dasharray="6,5"/>

      <rect x="352" y="438" width="320" height="144" rx="16" fill="#1e3a8a" stroke="#60a5fa" stroke-width="4"/>
      <text x="512" y="476" fill="#93c5fd" font-size="13" font-weight="bold" text-anchor="middle">${escapeXml(spec.discipline.replace(/_/g, ' ').toUpperCase())}</text>
      ${renderSvgTextLines(spec.subject, 512, 512, { maxChars: 24, maxLines: 2, lineHeight: 24, fontSize: 19, fontWeight: 'bold', fill: '#ffffff' })}

      <rect x="74" y="195" width="330" height="155" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5"/>
      <text x="239" y="232" fill="#7dd3fc" font-size="14" font-weight="bold" text-anchor="middle">01. FOUNDATION</text>
      ${renderSvgTextLines(labels[0], 239, 272, { maxChars: 28, maxLines: 3, lineHeight: 24, fontSize: 15 })}

      <rect x="620" y="195" width="330" height="155" rx="14" fill="#1e293b" stroke="#10b981" stroke-width="2.5"/>
      <text x="785" y="232" fill="#6ee7b7" font-size="14" font-weight="bold" text-anchor="middle">02. STRUCTURE</text>
      ${renderSvgTextLines(labels[1], 785, 272, { maxChars: 28, maxLines: 3, lineHeight: 24, fontSize: 15 })}

      <rect x="74" y="655" width="330" height="155" rx="14" fill="#1e293b" stroke="#fbbf24" stroke-width="2.5"/>
      <text x="239" y="692" fill="#fde047" font-size="14" font-weight="bold" text-anchor="middle">03. MECHANISM</text>
      ${renderSvgTextLines(labels[2], 239, 732, { maxChars: 28, maxLines: 3, lineHeight: 24, fontSize: 15 })}

      <rect x="620" y="655" width="330" height="155" rx="14" fill="#1e293b" stroke="#a78bfa" stroke-width="2.5"/>
      <text x="785" y="692" fill="#ddd6fe" font-size="14" font-weight="bold" text-anchor="middle">04. SYNTHESIS</text>
      ${renderSvgTextLines(labels[3], 785, 732, { maxChars: 28, maxLines: 3, lineHeight: 24, fontSize: 15 })}
    `;
    return this.svgShell(w, h, spec.subject, 'Structured Conceptual Relationships & Core Domain Architecture', body);
  }
}

function curatedPlateToRenderedOutput(
  plate: CuratedEducationalVisual,
  spec: VisualSpecification
): RenderedVisualOutput {
  return {
    visualType: spec.visualType,
    methodUsed: 'retrieval',
    title: plate.conceptTitle,
    caption: plate.caption,
    imageUrl: plate.imageUrl,
    exactResolution: plate.exactResolution || '1376x768',
    attribution: plate.attribution,
    license: plate.license,
    modality: 'photography',
    labelDetails: plate.verifiedLabels,
    specification: {
      ...spec,
      recommendedMethod: 'retrieval',
      requiredLabels: plate.verifiedLabels.map((l) => l.label),
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 3. Hybrid Visual Generation & Rendering Engine
 * Prioritizes verified realistic educational plates (/public/edu-visuals/*.jpg) when matched,
 * ONNX neural generation when weights & hardware permit, and high-detail 1024x1024 structured SVG illustrations.
 */
export class HybridVisualEngine {
  /**
   * Produces up to 2-3 complementary, non-duplicate educational visuals synchronously
   * (e.g., realistic curated anatomical plate + dynamic mechanism/cycle schematic when warranted).
   */
  public static generateVisualBundleSync(
    content: string,
    subjectContext?: string,
    maxVisuals = 2
  ): RenderedVisualOutput[] {
    const spec = UniversalVisualPlanner.planVisual(content, subjectContext);
    if (!spec.needsVisual || spec.visualType === 'none') {
      return [];
    }

    const outputs: RenderedVisualOutput[] = [];
    const matchedPlates = findCuratedPlatesForPrompt(content, subjectContext);
    const primaryPlate = matchedPlates[0];

    // Determine whether the primary visual should be the realistic curated plate vs a specialized process/chart SVG
    const preferProcessSvgFirst =
      spec.visualSubType === 'cardiac_cycle_phases' ||
      spec.visualSubType === 'supply_demand_equilibrium' ||
      spec.visualSubType === 'accounting_equation' ||
      spec.visualSubType === 'computer_motherboard' ||
      spec.visualSubType === 'mechanical_engine' ||
      spec.visualSubType === 'water_cycle' ||
      spec.visualSubType === 'french_revolution' ||
      spec.visualSubType === 'literary_character';

    const buildSvgOutput = (customSpec: VisualSpecification, customTitle?: string): RenderedVisualOutput => {
      const svgContent = StructuredEducationalRenderer.renderSvg(customSpec);
      const svgBase64 = Buffer.from(svgContent).toString('base64');
      return {
        visualType: customSpec.visualType,
        methodUsed: 'structured_svg_render',
        title: customTitle || customSpec.subject,
        caption: `${customSpec.educationalObjective} (${customSpec.visualType.replace(/_/g, ' ')}, 1024×1024 vector schematic).`,
        svgContent,
        imageUrl: `data:image/svg+xml;base64,${svgBase64}`,
        exactResolution: '1024x1024',
        attribution: 'Brainstine Educational Visual Engine',
        license: 'Native Algorithmic Vector Asset',
        modality: 'diagram',
        labelDetails: customSpec.requiredLabels.map((l) => ({ label: l })),
        specification: customSpec,
        generatedAt: new Date().toISOString(),
      };
    };

    if (preferProcessSvgFirst) {
      outputs.push(buildSvgOutput(spec));
      if (primaryPlate && outputs.length < maxVisuals) {
        outputs.push(curatedPlateToRenderedOutput(primaryPlate, spec));
      }
    } else {
      if (primaryPlate) {
        outputs.push(curatedPlateToRenderedOutput(primaryPlate, spec));
      } else {
        outputs.push(buildSvgOutput(spec));
      }

      // Add a complementary process/phase visual for multi-part concepts when helpful
      if (outputs.length < maxVisuals) {
        if (spec.visualSubType === 'photosynthesis_process' && primaryPlate) {
          outputs.push(
            buildSvgOutput(
              {
                ...spec,
                subject: 'Photosynthesis: Light Reactions & Calvin Cycle',
                visualSubType: 'photosynthesis_process',
                visualType: 'process_flowchart',
                requiredLabels: [
                  'Light-Dependent Thylakoid Photolysis',
                  'ATP & NADPH Energy Transfer',
                  'Calvin Cycle RuBisCO Carbon Fixation',
                  'Glucose (C₆H₁₂O₆) Synthesis',
                ],
              },
              'Photosynthesis Metabolic Pathway (Light Reactions -> Calvin Cycle)'
            )
          );
        } else if (
          spec.visualSubType === 'human_heart_anatomy' &&
          /\b(cardiac cycle|systol\w*|diastol\w*|pump|heartbeat|blood pressure|circulation)\b/i.test(content)
        ) {
          outputs.push(
            buildSvgOutput(
              {
                ...spec,
                subject: 'Cardiac Cycle & Blood Pressure Mechanics',
                visualSubType: 'cardiac_cycle_phases',
                visualType: 'process_flowchart',
                requiredLabels: [
                  'Atrial Systole',
                  'Isovolumetric Contraction (S1)',
                  'Ventricular Systolic Ejection',
                  'Diastolic Passive Filling (S2)',
                ],
              },
              'Cardiac Cycle Phase Timing & Valve Mechanics'
            )
          );
        }
      }

      // Append additional distinct curated plates when query spans multiple visual subjects (e.g., cell organelles vs chloroplast)
      for (const extraPlate of matchedPlates.slice(1)) {
        if (outputs.length >= maxVisuals) break;
        if (outputs.some((o) => o.imageUrl === extraPlate.imageUrl)) continue;
        outputs.push(curatedPlateToRenderedOutput(extraPlate, spec));
      }
    }

    return outputs.slice(0, maxVisuals);
  }

  public static generateStructuredVisualSync(content: string, subjectContext?: string): RenderedVisualOutput {
    const spec = UniversalVisualPlanner.planVisual(content, subjectContext);

    if (!spec.needsVisual || spec.visualType === 'none') {
      return {
        visualType: 'none',
        methodUsed: 'fallback',
        title: spec.subject,
        caption: 'No visual required for this conversational message.',
        specification: spec,
        generatedAt: new Date().toISOString(),
      };
    }

    const bundle = this.generateVisualBundleSync(content, subjectContext, 1);
    if (bundle.length > 0) {
      return bundle[0];
    }

    const svgContent = StructuredEducationalRenderer.renderSvg(spec);
    const svgBase64 = Buffer.from(svgContent).toString('base64');
    return {
      visualType: spec.visualType,
      methodUsed: 'structured_svg_render',
      title: spec.subject,
      caption: `Structured academic illustration representing ${spec.subject} (${spec.visualType.replace(/_/g, ' ')})`,
      svgContent,
      imageUrl: `data:image/svg+xml;base64,${svgBase64}`,
      exactResolution: '1024x1024',
      attribution: 'Brainstine Educational Visual Engine',
      license: 'Native Algorithmic Vector Asset',
      modality: 'diagram',
      specification: spec,
      generatedAt: new Date().toISOString(),
    };
  }

  public static async generateVisual(content: string, subjectContext?: string): Promise<RenderedVisualOutput> {
    const spec = UniversalVisualPlanner.planVisual(content, subjectContext);

    if (!spec.needsVisual || spec.visualType === 'none') {
      return {
        visualType: 'none',
        methodUsed: 'fallback',
        title: spec.subject,
        caption: 'No visual required for this conversational message.',
        specification: spec,
        generatedAt: new Date().toISOString(),
      };
    }

    // 1. Curated high-resolution realistic educational plates take priority for authentic anatomy/science photography
    const bundle = this.generateVisualBundleSync(content, subjectContext, 1);
    if (bundle[0]?.methodUsed === 'retrieval') {
      return bundle[0];
    }

    // 2. Try local ONNX neural image generation if weights & hardware permit
    try {
      const aiOutcome = await executeUniversalAiImageGeneration(content, { seed: 42 });
      if (aiOutcome.status === 'EXECUTED_SUCCESS' && aiOutcome.filePath) {
        return {
          visualType: spec.visualType,
          methodUsed: 'ai_generation',
          title: spec.subject,
          caption: `AI-generated educational illustration for ${spec.subject} (${aiOutcome.exactResolution})`,
          imageUrl: aiOutcome.filePath,
          exactResolution: aiOutcome.exactResolution,
          modality: 'photography',
          specification: spec,
          generatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // Fall through cleanly to domain-tailored 1024x1024 structured educational vector renderer
    }

    // 3. Domain-tailored 1024x1024 structured SVG schematic
    return this.generateStructuredVisualSync(content, subjectContext);
  }
}

export function getUniversalVisualStatus() {
  const plateDir = path.join(process.cwd(), 'public', 'edu-visuals');
  const availablePlates = fs.existsSync(plateDir)
    ? fs.readdirSync(plateDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).length
    : 0;

  return {
    universalVisualEngineActive: true,
    supportedDisciplines: [
      'medicine_anatomy',
      'biology_chemistry_physics',
      'mathematics_statistics',
      'engineering',
      'computer_science',
      'history_humanities',
      'geography_environmental',
      'economics_business',
      'law_political_science',
      'architecture_design',
      'agriculture',
      'literature_arts',
    ],
    curatedPlatesAvailable: availablePlates,
    targetResolution: '1024x1024',
    renderingModes: ['retrieval', 'structured_svg_render', 'ai_generation', 'fallback'],
  };
}
