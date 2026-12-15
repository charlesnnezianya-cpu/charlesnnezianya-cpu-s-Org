import type {
  DataChartBarItem,
  DiagramNode,
  EducationalDiagramSpec,
  InfographicPillar,
  StructuredSummary,
  SummaryVisualAid,
  SummaryVisualTargetSection,
  SummaryVisualType,
  SummaryVisualVerifiedLabel,
  TimelineMilestone,
} from '../types/brainstine';
import { stripSummarySourceAndPageRefs } from './summarySanitizer.ts';

export interface CuratedEducationalVisual {
  id: string;
  matchPatterns: RegExp[];
  allowedSubjects: string[];
  requiredAnchorPattern: RegExp;
  disqualifyingSubjects?: string[];
  discipline: string;
  conceptTitle: string;
  visualType: SummaryVisualType;
  modality: 'photography' | 'diagram';
  resolution: '4K' | '2K' | '1K' | 'HD' | 'Standard' | 'Vector';
  exactResolution: string;
  license: string;
  attribution: string;
  imageUrl: string;
  caption: string;
  targetSection: SummaryVisualTargetSection;
  aspectRatio: '16:9' | '4:3';
  verifiedLabels: SummaryVisualVerifiedLabel[];
  diagramSpec?: EducationalDiagramSpec;
}

/**
 * Curated repository of high-resolution, locally served educational illustrations
 * and photography plates across natural sciences, medicine, astronomy, earth
 * sciences, physics, chemistry, history, and classical architecture.
 * Served statically from /public/edu-visuals so every plate loads reliably offline
 * or online without external CDN rate-limits or Node ESM bundler conflicts.
 */
export const CURATED_EDUCATIONAL_VISUALS: CuratedEducationalVisual[] = [
  // -------------------------------------------------------------
  // CELLULAR & MOLECULAR BIOLOGY
  // -------------------------------------------------------------
  {
    id: 'bio-eukaryotic-cell-ultrastructure',
    matchPatterns: [
      /\b(eukaryot\w*|human cell|animal cell|cell structure|structure of (?:a |an |the )?cell|parts of (?:a |an |the )?cell|organelle|cytoplasm|cell nucleus|endoplasmic reticulum|golgi|lysosome|plasma membrane)\b/i,
    ],
    allowedSubjects: ['Biology', 'Medicine & Anatomy', 'General Studies'],
    requiredAnchorPattern: /\b(eukaryot\w*|human cell|animal cell|cell structure|structure of (?:a |an |the )?cell|parts of (?:a |an |the )?cell|organelle|cytoplasm|endoplasmic reticulum|golgi apparatus|lysosome|cell membrane|plasma membrane)\b/i,
    discipline: 'Cellular Biology',
    conceptTitle: 'Eukaryotic Cell Ultrastructure & Compartmentalization',
    visualType: 'illustration',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/bio-eukaryotic-cell.jpg',
    caption:
      'Cross-sectional view of the eukaryotic cell illustrating membrane-bound organelles that partition genetic control, protein synthesis, sorting, and energy conversion.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Nucleus & Nucleolus', detail: 'Houses genomic chromatin and coordinates ribosomal RNA assembly' },
      { label: 'Mitochondria', detail: 'Double-membrane organelles generating adenosine triphosphate (ATP)' },
      { label: 'Rough Endoplasmic Reticulum', detail: 'Ribosome-studded cisternae synthesizing secretory and membrane proteins' },
      { label: 'Golgi Apparatus', detail: 'Stacked cisternae modifying, sorting, and packaging macromolecules' },
      { label: 'Plasma Membrane', detail: 'Phospholipid bilayer governing selective transmembrane transport' },
    ],
  },
  {
    id: 'bio-mitochondria-cristae',
    matchPatterns: [
      /\b(mitochondri\w*|cellular respiration|atp synthase|chemiosmosis|electron transport chain|oxidative phosphorylation|proton gradient|cristae|krebs cycle|citric acid cycle)\b/i,
    ],
    allowedSubjects: ['Biology', 'Chemistry', 'Medicine & Anatomy', 'General Studies'],
    requiredAnchorPattern: /\b(mitochondri\w*|atp synthase|oxidative phosphorylation|cristae|krebs cycle)\b/i,
    discipline: 'Cellular Biology & Bioenergetics',
    conceptTitle: 'Mitochondrial Cristae & ATP Synthesis Architecture',
    visualType: 'diagram',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/bio-mitochondria.jpg',
    caption:
      'The inner mitochondrial membrane folds extensively into cristae to maximize surface area for oxidative phosphorylation complexes and ATP synthase rotors.',
    targetSection: 'processes',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Outer Membrane', detail: 'Contains porin channels permeable to ions and small metabolites' },
      { label: 'Intermembrane Space', detail: 'Compartment where protons (H⁺) accumulate during electron transport' },
      { label: 'Inner Membrane & Cristae', detail: 'Location of electron transport complexes I–IV and F₀F₁ ATP synthase' },
      { label: 'Mitochondrial Matrix', detail: 'Interior compartment housing Krebs cycle enzymes and circular mtDNA' },
    ],
  },
  {
    id: 'bio-chloroplast-photosynthesis',
    matchPatterns: [
      /\b(chloroplast|photosynthe\w*|thylakoid|chlorophyll|calvin cycle|stroma|light-dependent|grana|rubisco|photolysis)\b/i,
    ],
    allowedSubjects: ['Biology', 'Chemistry', 'General Studies'],
    requiredAnchorPattern: /\b(chloroplast|photosynthe\w*|thylakoid|chlorophyll|calvin cycle|rubisco)\b/i,
    discipline: 'Plant Biology & Biochemistry',
    conceptTitle: 'Chloroplast Microarchitecture & Photosynthetic Membranes',
    visualType: 'diagram',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/bio-chloroplast.jpg',
    caption:
      'Chloroplast cutaway revealing stacked thylakoid grana where chlorophyll captures light energy, surrounded by the stroma where the Calvin cycle fixes carbon.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Double Envelope Membrane', detail: 'Selectively permeable outer and inner membranes regulating transport' },
      { label: 'Thylakoid Grana', detail: 'Stacked disc membranes housing Photosystems I & II and ATP synthase' },
      { label: 'Stroma', detail: 'Alkaline fluid matrix containing RuBisCO and Calvin cycle enzymes' },
      { label: 'Stromal Lamellae', detail: 'Membrane bridges interconnecting grana stacks across the organelle' },
    ],
  },
  {
    id: 'bio-dna-double-helix',
    matchPatterns: [
      /\b(dna\b|deoxyribonucleic|double helix|nucleotide|base pair|adenine|thymine|guanine|cytosine|phosphodiester)\b/i,
    ],
    allowedSubjects: ['Biology', 'Chemistry', 'Medicine & Anatomy', 'General Studies'],
    requiredAnchorPattern: /\b(dna|deoxyribonucleic|double helix|nucleotide|base pair)\b/i,
    discipline: 'Molecular Genetics',
    conceptTitle: 'DNA Double Helix & Complementary Base-Pairing',
    visualType: 'illustration',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/bio-dna-helix.jpg',
    caption:
      'Antiparallel 5′-to-3′ sugar-phosphate backbones stabilized by complementary Watson-Crick hydrogen bonds (Adenine–Thymine and Guanine–Cytosine).',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Sugar-Phosphate Backbone', detail: 'Alternating deoxyribose sugars and phosphate groups linked by phosphodiester bonds' },
      { label: 'Major & Minor Grooves', detail: 'Asymmetric helical grooves recognized by regulatory DNA-binding proteins' },
      { label: 'A=T Base Pair', detail: 'Purine-pyrimidine pair joined by 2 hydrogen bonds' },
      { label: 'G≡C Base Pair', detail: 'Purine-pyrimidine pair joined by 3 hydrogen bonds conferring higher stability' },
    ],
  },

  // -------------------------------------------------------------
  // HUMAN ANATOMY & PHYSIOLOGY
  // -------------------------------------------------------------
  {
    id: 'med-heart-circulation',
    matchPatterns: [
      /\b(human heart|heart anatomy|cardiac|cardiovascular|pulmonary circulation|systemic circulation|atrium|ventricle|aorta|heart chamber|systol\w*|diastol\w*|myocard\w*|tricuspid|mitral)\b/i,
    ],
    allowedSubjects: ['Medicine & Anatomy', 'Biology'],
    requiredAnchorPattern: /\b(human heart|heart anatomy|cardiac|cardiovascular|atrium|ventricle|aorta|myocard\w*|pulmonary artery|vena cava)\b/i,
    discipline: 'Cardiovascular Physiology',
    conceptTitle: 'Four-Chambered Heart & Systemic/Pulmonary Circulation',
    visualType: 'illustration',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/med-cardiac-heart.jpg',
    caption:
      'Cross-sectional anatomy of the four cardiac chambers demonstrating deoxygenated venous flow through the right heart to the lungs and oxygenated arterial outflow via the aorta.',
    targetSection: 'overview',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Superior & Inferior Vena Cava', detail: 'Major veins returning deoxygenated systemic blood to the right atrium' },
      { label: 'Right Atrium & Ventricle', detail: 'Pump venous blood through the pulmonary trunk toward alveolar capillaries' },
      { label: 'Left Ventricle', detail: 'Thick muscular chamber generating systemic systolic ejection pressure' },
      { label: 'Ascending Aorta', detail: 'Primary elastic artery distributing oxygenated blood throughout the body' },
    ],
  },
  {
    id: 'med-brain-lobes-neuroscience',
    matchPatterns: [
      /\b(cerebral cortex|frontal lobe|parietal lobe|occipital lobe|temporal lobe|nervous system|cerebellum|hippocampus|synapse|neuron)\b/i,
    ],
    allowedSubjects: ['Medicine & Anatomy', 'Biology', 'Psychology'],
    requiredAnchorPattern: /\b(cerebr\w*|frontal lobe|parietal lobe|occipital lobe|temporal lobe|cerebellum|hippocampus|neuron)\b/i,
    discipline: 'Neuroscience & Neuroanatomy',
    conceptTitle: 'Human Cerebral Cortex Functional Lobe Specialization',
    visualType: 'illustration',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/med-cerebral-lobes.jpg',
    caption:
      'Lateral cerebral hemisphere highlighting regional cortical specialization for executive planning, somatosensory integration, auditory memory, visual decoding, and motor coordination.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Frontal Lobe', detail: 'Governs executive function, working memory, speech production, and voluntary motor control' },
      { label: 'Parietal Lobe', detail: 'Integrates somatosensory touch, spatial awareness, and proprioception' },
      { label: 'Occipital Lobe', detail: 'Processes retinotopic visual signals in the primary visual cortex' },
      { label: 'Temporal Lobe', detail: 'Coordinates auditory perception, language comprehension, and episodic memory' },
      { label: 'Cerebellum & Brainstem', detail: 'Regulates posture, fine motor coordination, and vital autonomic reflexes' },
    ],
  },
  {
    id: 'med-nephron-kidney-filtration',
    matchPatterns: [
      /\b(nephron|glomerul\w*|kidney|renal|bowman|henle|urine|ultrafiltration|reabsorption|collecting duct)\b/i,
    ],
    allowedSubjects: ['Medicine & Anatomy', 'Biology'],
    requiredAnchorPattern: /\b(nephron|glomerul\w*|kidney|renal|bowman|henle)\b/i,
    discipline: 'Renal Physiology',
    conceptTitle: 'The Nephron: Glomerular Filtration & Tubule Reabsorption',
    visualType: 'diagram',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/med-renal-nephron.jpg',
    caption:
      'Functional filtration unit of the kidney illustrating capillary plasma ultrafiltration in Bowman’s capsule and countercurrent solute concentration along the Loop of Henle.',
    targetSection: 'processes',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Glomerulus & Bowman’s Capsule', detail: 'High-pressure capillary bed generating protein-free plasma filtrate' },
      { label: 'Proximal Convoluted Tubule', detail: 'Reabsorbs glucose, amino acids, bicarbonate, and ~65% of filtered water' },
      { label: 'Loop of Henle', detail: 'Creates the medullary osmotic gradient through countercurrent multiplication' },
      { label: 'Distal Tubule & Collecting Duct', detail: 'Fine-tunes pH, electrolyte balance, and water reabsorption under hormonal control' },
    ],
  },

  // -------------------------------------------------------------
  // CHEMISTRY & PHYSICS
  // -------------------------------------------------------------
  {
    id: 'chem-molecular-orbitals',
    matchPatterns: [
      /\b(molecular orbital|covalent bond|hybridization|sp3|valence electron|electron cloud|tetrahedral|chemical bond|lewis structure|stoichiometr\w*|enthalpy|arrhenius acid)\b/i,
    ],
    allowedSubjects: ['Chemistry', 'Physics'],
    requiredAnchorPattern: /\b(orbital|covalent|hybridization|sp3|stoichiometr\w*|enthalpy|chemical bond|molecule)\b/i,
    discipline: 'Chemistry & Molecular Structure',
    conceptTitle: 'Molecular Orbitals & Covalent Electron Density Geometry',
    visualType: 'illustration',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/chem-molecular-orbitals.jpg',
    caption:
      'Three-dimensional orbital probability clouds around a tetrahedral molecular geometry showing directional sigma bonding overlap and electron density contours.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Central Hybridized Atom', detail: 'Tetrahedral 109.5° bond angles formed by hybridized atomic orbitals' },
      { label: 'Sigma (σ) Bond Density', detail: 'Symmetric head-on orbital overlap concentrated along the internuclear axis' },
      { label: 'Outer Electron Density Contour', detail: 'Boundary surface enclosing regions of high electron probability' },
      { label: 'Peripheral Substituent Ligands', detail: 'Terminal atoms stabilized through shared valence electron pairs' },
    ],
  },
  {
    id: 'phys-optics-waves',
    matchPatterns: [
      /\b(optics|prism|refraction|dispersion|electromagnetic spectrum|wavelength|diffraction|snell|photon|laser)\b/i,
    ],
    allowedSubjects: ['Physics', 'Chemistry'],
    requiredAnchorPattern: /\b(optics|prism|refraction|wavelength|diffraction|snell|electromagnetic)\b/i,
    discipline: 'Physics: Optics & Wave Mechanics',
    conceptTitle: 'Optical Prism Dispersion & Electromagnetic Wave Spectrum',
    visualType: 'spatial_scene',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/phys-optics-waves.jpg',
    caption:
      'Collimated white light refracting through an equilateral glass prism, separating wavelengths by refractive index into a continuous optical spectrum.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Incident White Beam', detail: 'Polychromatic wave train containing all visible optical frequencies' },
      { label: 'Equilateral Dispersive Prism', detail: 'Refracts shorter wavelengths (violet) more strongly than longer wavelengths (red)' },
      { label: 'Continuous Visible Spectrum', detail: 'Angular separation ordered monotonically by wavelength (λ)' },
      { label: 'Calibrated Wave Intensity Profile', detail: 'Visualizes oscillatory frequency variation across spectral bands' },
    ],
  },

  // -------------------------------------------------------------
  // ASTRONOMY & ASTROPHYSICS
  // -------------------------------------------------------------
  {
    id: 'astro-carina-nebula-jwst',
    matchPatterns: [
      /\b(nebula|star formation|protostar|jwst|james webb|astronomy|galaxy|supernova|interstellar)\b/i,
    ],
    allowedSubjects: ['Physics', 'General Studies'],
    requiredAnchorPattern: /\b(nebula|protostar|jwst|astronomy|galaxy|supernova|interstellar)\b/i,
    discipline: 'Astrophysics & Observational Astronomy',
    conceptTitle: 'Star-Forming Molecular Pillars & Ionized Nebula Cliffs',
    visualType: 'spatial_scene',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/astro-carina-nebula.jpg',
    caption:
      'Infrared astronomical view of dense molecular dust cliffs being sculpted by ultraviolet radiation and stellar winds from newborn massive stars.',
    targetSection: 'overview',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Ionized Gas Ridge', detail: 'Boundary layer where energetic ultraviolet photons erode dense dust clouds' },
      { label: 'Embedded Protostars', detail: 'Collapsing stellar cores visible in infrared wavelengths inside dust pillars' },
      { label: 'Molecular Dust Filaments', detail: 'Cold hydrogen and silicate reservoirs supplying raw material for new stars' },
      { label: 'Background Star Field', detail: 'Distant stars and galaxies revealed through optically thin infrared windows' },
    ],
  },
  {
    id: 'astro-saturn-rings-cassini',
    matchPatterns: [
      /\b(saturn|planetary rings|cassini division|solar system|kepler\w* law|orbital resonance)\b/i,
    ],
    allowedSubjects: ['Physics', 'General Studies'],
    requiredAnchorPattern: /\b(saturn|planetary rings|cassini|solar system|kepler)\b/i,
    discipline: 'Planetary Science',
    conceptTitle: 'Saturnian Ring Architecture & Gravitational Resonances',
    visualType: 'spatial_scene',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/astro-saturn-rings.jpg',
    caption:
      'Planetary view showing razor-thin water-ice ring bands separated by gravitational resonance gaps and illuminated across the planet’s seasonal equinox shadow.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Cassini Division', detail: '4,800 km orbital gap cleared by 2:1 gravitational resonance with the moon Mimas' },
      { label: 'A & B Ring Bands', detail: 'Dense water-ice particle rings confined by shepherd moons' },
      { label: 'Atmospheric Zonal Bands', detail: 'Ammonia-ice jet streams shaped by rapid planetary rotation' },
      { label: 'Planetary Umbra Shadow', detail: 'Shadow cone cast cleanly across the ring plane' },
    ],
  },

  // -------------------------------------------------------------
  // EARTH SCIENCES & GEOLOGY
  // -------------------------------------------------------------
  {
    id: 'geo-plate-tectonics-subduction',
    matchPatterns: [
      /\b(plate tectonics|subduction|lithosphere|asthenosphere|tectonic plate|continental drift|deep ocean trench|volcanic arc|magma)\b/i,
    ],
    allowedSubjects: ['Geology & Earth Science', 'Physics', 'General Studies'],
    requiredAnchorPattern: /\b(plate tectonics|subduction|lithosphere|asthenosphere|continental drift|volcanic arc)\b/i,
    discipline: 'Geology & Geophysics',
    conceptTitle: 'Tectonic Subduction Zone & Magma Generation Dynamics',
    visualType: 'diagram',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/geo-subduction-zone.jpg',
    caption:
      'Dense oceanic lithosphere plunging beneath buoyant continental crust at a convergent boundary, releasing volatiles that trigger mantle flux melting and arc volcanism.',
    targetSection: 'processes',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Deep Ocean Trench', detail: 'Bathymetric trough formed where the oceanic plate flexes downward' },
      { label: 'Subducting Oceanic Slab', detail: 'Dense basaltic lithosphere carrying hydrated sediments into the mantle' },
      { label: 'Flux Melting Zone', detail: 'Dehydration volatiles lower asthenospheric peridotite melting temperature' },
      { label: 'Continental Volcanic Arc', detail: 'Composite volcanoes aligned parallel to the convergent plate boundary' },
    ],
  },
  {
    id: 'geo-rock-strata-grand-canyon',
    matchPatterns: [
      /\b(strata|stratigraph\w*|sedimentary|rock layer|fossil|geologic time|unconformity|grand canyon|superposition|limestone)\b/i,
    ],
    allowedSubjects: ['Geology & Earth Science', 'History & Governance', 'General Studies'],
    requiredAnchorPattern: /\b(stratigraph\w*|sedimentary|rock layer|geologic time|grand canyon|unconformity)\b/i,
    discipline: 'Historical Geology & Stratigraphy',
    conceptTitle: 'Sedimentary Stratigraphic Succession & Canyon Incision',
    visualType: 'spatial_scene',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/geo-canyon-strata.jpg',
    caption:
      'Panoramic exposure of horizontally layered sedimentary rock strata carved by river incision, demonstrating Steno’s law of superposition across geologic time.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Upper Limestone Caprock', detail: 'Resistant marine carbonate cliffs deposited in shallow continental seas' },
      { label: 'Red Sandstone Slope Beds', detail: 'Iron-oxidized terrestrial and coastal strata forming stepped slopes' },
      { label: 'Horizontal Bedding Planes', detail: 'Distinct depositional surfaces marking shifts in ancient environment' },
      { label: 'Incised River Gorge', detail: 'V-shaped fluvial erosion exposing progressively older rock beds with depth' },
    ],
  },

  // -------------------------------------------------------------
  // HISTORY, ARCHAEOLOGY & ARCHITECTURE
  // -------------------------------------------------------------
  {
    id: 'hist-rosetta-stone-epigraphy',
    matchPatterns: [
      /\b(rosetta stone|hieroglyph|egypt\w*|demotic|epigraphy|archaeology|ptolemaic|champollion|stele)\b/i,
    ],
    allowedSubjects: ['History & Governance', 'Literature & Humanities', 'General Studies'],
    requiredAnchorPattern: /\b(rosetta stone|hieroglyph|demotic|epigraphy|champollion|stele)\b/i,
    discipline: 'Ancient History & Archaeology',
    conceptTitle: 'The Rosetta Stone Trilingual Inscription (196 BCE)',
    visualType: 'spatial_scene',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1200x896',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/hist-rosetta-stone.jpg',
    caption:
      'Granodiorite stele inscribed with an identical decree across three scripts—Egyptian hieroglyphic, Demotic, and Ancient Greek—enabling modern decipherment of hieroglyphs.',
    targetSection: 'concepts',
    aspectRatio: '4:3',
    verifiedLabels: [
      { label: 'Top Register: Hieroglyphic Script', detail: 'Formal sacred script used for monumental temple and priestly decrees' },
      { label: 'Middle Register: Demotic Script', detail: 'Cursive Egyptian script used in everyday administrative records' },
      { label: 'Bottom Register: Ancient Greek', detail: 'Official language of the Ptolemaic administration providing the translation key' },
      { label: 'Royal Cartouches', detail: 'Oval enclosures preserving phonetic royal names for cross-script matching' },
    ],
  },
  {
    id: 'hist-parthenon-classical-orders',
    matchPatterns: [
      /\b(parthenon|acropolis|doric|ionic|corinthian|classical architecture|entablature|colonnade|stylobate|pericles)\b/i,
    ],
    allowedSubjects: ['History & Governance', 'Literature & Humanities', 'General Studies'],
    requiredAnchorPattern: /\b(parthenon|acropolis|doric|entablature|stylobate|classical architecture)\b/i,
    discipline: 'Classical Antiquity & Architectural History',
    conceptTitle: 'The Athenian Parthenon: Doric Peripteral Architecture',
    visualType: 'spatial_scene',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/hist-parthenon-athens.jpg',
    caption:
      '5th-century BCE Doric marble temple displaying classical optical refinements including column entasis, triglyph-metope frieze geometry, and curved stylobate masonry.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Fluted Doric Columns', detail: 'Columns with subtle entasis taper correcting the optical illusion of concavity' },
      { label: 'Triglyphs and Metopes', detail: 'Alternating Doric frieze panels carved above the horizontal architrave' },
      { label: 'Triangular Pediment', detail: 'Sloped gable roof framing monumental sculptural narratives' },
      { label: 'Curved Stylobate Platform', detail: 'Gently arched marble foundation countering visual sagging' },
    ],
  },
  {
    id: 'art-florence-duomo-brunelleschi',
    matchPatterns: [
      /\b(brunelleschi|florence duomo|cathedral dome|herringbone masonry|octagonal dome|renaissance architecture)\b/i,
    ],
    allowedSubjects: ['History & Governance', 'Literature & Humanities', 'Engineering & Applied Systems', 'General Studies'],
    requiredAnchorPattern: /\b(brunelleschi|duomo|herringbone|octagonal dome|cathedral)\b/i,
    discipline: 'Renaissance Art & Architectural Engineering',
    conceptTitle: 'Brunelleschi’s Double-Shell Masonry Dome Engineering',
    visualType: 'illustration',
    modality: 'photography',
    resolution: '1K',
    exactResolution: '1376x768',
    license: 'Open Academic Curriculum Asset',
    attribution: 'Brainstine Visual Learning Studio',
    imageUrl: '/edu-visuals/art-florence-duomo.jpg',
    caption:
      'Self-supporting octagonal double-shell dome constructed without wooden centering using interlocking herringbone brick courses and circumferential tension chains.',
    targetSection: 'concepts',
    aspectRatio: '16:9',
    verifiedLabels: [
      { label: 'Outer Octagonal Shell', detail: 'Lightweight protective shell shielding the vault from weathering' },
      { label: 'Inner Load-Bearing Vault', detail: 'Thick structural masonry core supporting the primary compressive forces' },
      { label: 'Herringbone Brick Courses', detail: 'Vertical locking bricks preventing inward ring slip during construction' },
      { label: 'Apex Marble Lantern', detail: 'Heavy crowning structure locking the eight structural ribs into equilibrium' },
    ],
  },
];

function cleanDiagramText(value: string, maxLen?: number): string {
  const cleaned = stripSummarySourceAndPageRefs(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!maxLen || cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const boundary = lastSpace > Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.trimEnd()}…`;
}

const VISUAL_STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'among', 'because', 'before',
  'being', 'below', 'between', 'both', 'could', 'during', 'each', 'every',
  'first', 'found', 'from', 'have', 'into', 'large', 'major', 'many', 'more',
  'most', 'often', 'other', 'over', 'same', 'several', 'should', 'since',
  'some', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these',
  'they', 'this', 'those', 'through', 'under', 'used', 'using', 'very',
  'what', 'when', 'where', 'which', 'while', 'with', 'within', 'without',
  'concept', 'concepts', 'principle', 'system', 'process', 'overview', 'study',
]);

function tokenizeVisualKeywords(text: string): Set<string> {
  const tokens = (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !VISUAL_STOP_WORDS.has(w));
  return new Set(tokens);
}

function keywordOverlapRatio(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared++;
  }
  return shared / Math.min(a.size, b.size);
}

interface ScoredDiagramCandidate {
  spec: EducationalDiagramSpec;
  targetSection: SummaryVisualTargetSection;
  targetIndex: number;
  visualType: SummaryVisualType;
  necessityReason: string;
  visualScore: number;
  keywords: Set<string>;
}

const MONTH_INDEX_MAP: Record<string, number> = {
  january: 0.01, jan: 0.01,
  february: 0.02, feb: 0.02,
  march: 0.03, mar: 0.03,
  april: 0.04, apr: 0.04,
  may: 0.05,
  june: 0.06, jun: 0.06,
  july: 0.07, jul: 0.07,
  august: 0.08, aug: 0.08,
  september: 0.09, sep: 0.09, sept: 0.09,
  october: 0.1, oct: 0.1,
  november: 0.11, nov: 0.11,
  december: 0.12, dec: 0.12,
};

export interface ExtractedDateMarker {
  dateLabel: string;
  sortKey: number;
}

export function extractChronologicalMarker(sentence: string): ExtractedDateMarker | null {
  const clean = sentence.trim();
  if (!clean) return null;

  // 1. Named Month + Optional Day + Year (e.g. "July 14, 1789", "May 1789")
  const monthYearMatch = clean.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})\b/i
  );
  if (monthYearMatch) {
    const monthName = monthYearMatch[1].toLowerCase().replace('.', '');
    const dayNum = monthYearMatch[2] ? Math.min(31, Number(monthYearMatch[2])) : 1;
    const yearNum = Number(monthYearMatch[3]);
    if (yearNum >= 100 && yearNum <= 2100) {
      const monthOffset = MONTH_INDEX_MAP[monthName] ?? 0;
      return {
        dateLabel: monthYearMatch[0].replace(/\s+/g, ' ').trim(),
        sortKey: yearNum + monthOffset + dayNum * 0.0003,
      };
    }
  }

  // 2. Explicit BCE / BC / CE / AD year (e.g. "196 BCE", "490 BC")
  const eraYearMatch = clean.match(/\b(\d{1,4})\s*(?:[-–]\s*\d{1,4}\s*)?(BCE|BC|CE|AD)\b/i);
  if (eraYearMatch) {
    const rawYear = Number(eraYearMatch[1]);
    const era = eraYearMatch[2].toUpperCase();
    const isBce = era === 'BCE' || era === 'BC';
    return {
      dateLabel: eraYearMatch[0].trim(),
      sortKey: isBce ? -rawYear : rawYear,
    };
  }

  // 3. Ordinal Century (e.g. "5th century BCE", "18th century")
  const centuryMatch = clean.match(/\b(\d{1,2})(?:st|nd|rd|th)[-\s]+century(?:\s+(BCE|BC|CE))?\b/i);
  if (centuryMatch) {
    const centuryNum = Number(centuryMatch[1]);
    const isBce = Boolean(centuryMatch[2] && /BCE|BC/i.test(centuryMatch[2]));
    const approxYear = isBce ? -(centuryNum * 100 - 50) : (centuryNum - 1) * 100 + 50;
    return {
      dateLabel: centuryMatch[0].trim(),
      sortKey: approxYear,
    };
  }

  const hasBinaryContext =
    /\b(?:binary|base-?2|bits?|bytes?|nibble|two'?s\s+complement|octal|hexadecimal|base-?10|truth\s+table|convert(?:ing|ed)?\s+(?:between\s+)?binary)\b/i.test(
      clean
    );

  // 4. Year range (e.g. "1914–1918", "1789-1799")
  const rangeMatch = clean.match(/\b(1\d{3}|20\d{2})\s*[-–]\s*(1\d{3}|20\d{2})\b/);
  if (rangeMatch) {
    const bothBinary = /^[01]{4}$/.test(rangeMatch[1]) && /^[01]{4}$/.test(rangeMatch[2]);
    if (!bothBinary && !hasBinaryContext) {
      return {
        dateLabel: `${rangeMatch[1]}–${rangeMatch[2]}`,
        sortKey: Number(rangeMatch[1]),
      };
    }
  }

  // 5. Decades (e.g. "1920s", "1960s")
  const decadeMatch = clean.match(/\b(1[4-9]\d0s|20[0-2]0s)\b/);
  if (decadeMatch) {
    return {
      dateLabel: decadeMatch[1],
      sortKey: Number(decadeMatch[1].slice(0, 4)),
    };
  }

  // 6. Historical calendar year (1100–2040), ensuring not binary bitstrings, $, %, comma, or quantity nouns
  const yearRegex = /(?:^|[\s(])(?:in|by|from|since|until|during|circa|c\.|on|around|after|before)?\s*(1[1-9]\d{2}|20[0-4]\d)(?=$|[\s.,;:)!?])/gi;
  let ym: RegExpExecArray | null;
  while ((ym = yearRegex.exec(clean)) !== null) {
    const idx = ym.index;
    const prefixWindow = clean.slice(Math.max(0, idx - 12), idx + 6);
    const afterWindow = clean.slice(idx + ym[0].length, idx + ym[0].length + 22);
    const matchedDigits = ym[1];
    if (/[$€£%]/.test(prefixWindow)) continue;
    if (/^[01]{4}$/.test(matchedDigits)) {
      const hasExplicitHistoricalCue = /\b(?:year|century|dynasty|war|treaty|empire|reign|revolution)\b/i.test(
        `${prefixWindow} ${afterWindow}`
      );
      if (hasBinaryContext || !hasExplicitHistoricalCue) continue;
    } else if (hasBinaryContext) {
      continue;
    }
    if (/^\s*(delegates|people|troops|soldiers|dollars|usd|km|kg|mg|kcal|atp|words|pages|items|units|years|months|days|bits|bytes)\b/i.test(afterWindow)) {
      continue;
    }
    const yr = Number(matchedDigits);
    return {
      dateLabel: String(yr),
      sortKey: yr,
    };
  }

  return null;
}

function deriveMilestoneTitle(sentence: string, dateLabel: string): string {
  const withoutStepPrefix = sentence
    .replace(/^(?:step|stage|phase)\s*\d+\s*[:.)-]\s*/i, '')
    .trim();
  const colonSplit = withoutStepPrefix.split(/[:—–]/);
  if (colonSplit.length > 1 && colonSplit[0].trim().length >= 6 && colonSplit[0].trim().length <= 48) {
    return cleanDiagramText(colonSplit[0], 38);
  }
  const withoutDate = withoutStepPrefix
    .replace(new RegExp(`\\b(?:in|on|by|from|during|circa)?\\s*${dateLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[,:\\s-]*`, 'i'), '')
    .replace(/^(?:the\s+)?/i, '')
    .trim();
  const words = (withoutDate || withoutStepPrefix).split(/\s+/).filter(Boolean);
  const titleWords = words.slice(0, 6).join(' ').replace(/[,;:.]+$/, '');
  const capitalized = titleWords.charAt(0).toUpperCase() + titleWords.slice(1);
  return cleanDiagramText(capitalized || dateLabel, 38);
}

function buildTimelineCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const title = cleanDiagramText(summary.title || 'Study Topic');

  interface TaggedSentence {
    text: string;
    section: SummaryVisualTargetSection;
    index: number;
    category?: string;
  }

  const pushTagged = (
    rawText: string,
    section: SummaryVisualTargetSection,
    index: number,
    category?: string
  ) => {
    for (const part of rawText.split(/(?<=[.!?])\s+/)) {
      if (part.trim().length >= 18) {
        tagged.push({ text: part, section, index, category });
      }
    }
  };

  const tagged: TaggedSentence[] = [];
  if (summary.topicOverview) {
    pushTagged(summary.topicOverview, 'overview', 0);
  }
  (summary.processesAndMechanisms || []).forEach((proc, pIdx) => {
    proc.steps.forEach((step) => {
      pushTagged(step, 'processes', pIdx, proc.heading);
    });
  });
  (summary.mainConcepts || []).forEach((concept, cIdx) => {
    concept.sourcePoints.forEach((pt) => {
      pushTagged(pt, 'concepts', cIdx, concept.heading);
    });
    (concept.subsections || []).forEach((sub) => {
      sub.points.forEach((sp) => {
        pushTagged(sp, 'concepts', cIdx, sub.heading);
      });
    });
  });
  (summary.characteristicsAndExplanations || []).forEach((grp) => {
    grp.points.forEach((pt) => {
      pushTagged(pt, 'overview', 0, grp.topic);
    });
  });
  (summary.importantDefinitions || []).forEach((def) => {
    pushTagged(`${def.term}: ${def.definition}`, 'overview', 0);
  });
  (summary.formulasOrFrameworks || []).forEach((f) => {
    pushTagged(`${f.name}: ${f.expressionOrStructure} ${f.usage}`, 'overview', 0);
  });
  (summary.importantFacts || []).forEach((fact) => {
    pushTagged(fact, 'overview', 0);
  });
  (summary.relevantExamples || []).forEach((ex) => {
    pushTagged(`${ex.title}: ${ex.example}`, 'overview', 0);
  });
  (summary.keyTakeaways || []).forEach((tk) => {
    pushTagged(tk, 'overview', 0);
  });

  const milestones: Array<TimelineMilestone & { section: SummaryVisualTargetSection; index: number }> = [];
  const seenKeys = new Set<string>();

  for (const entry of tagged) {
    const cleaned = cleanDiagramText(entry.text);
    if (cleaned.length < 18) continue;
    const marker = extractChronologicalMarker(cleaned);
    if (!marker) continue;

    // Avoid turning quantitative trend stats ("inflation rose to 8.3% in 2022") into historical timelines
    const looksPurelyStatistical = /\b\d+(?:\.\d+)?\s*%/.test(cleaned) && /\b(rate|inflation|gdp|ratio|yield|share|margin|growth)\b/i.test(cleaned);
    if (looksPurelyStatistical) continue;

    const milestoneTitle = deriveMilestoneTitle(cleaned, marker.dateLabel);
    const dedupeKey = `${marker.dateLabel.toLowerCase()}::${milestoneTitle.toLowerCase().slice(0, 20)}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    milestones.push({
      id: `tl-${milestones.length + 1}`,
      dateLabel: marker.dateLabel,
      sortKey: marker.sortKey,
      title: milestoneTitle,
      detail: cleaned,
      category: entry.category ? cleanDiagramText(entry.category, 30) : undefined,
      section: entry.section,
      index: entry.index,
    });
  }

  if (milestones.length < 3) return [];

  // Ensure distinct chronological spread (at least 2 distinct sort keys)
  const uniqueSortKeys = new Set(milestones.map((m) => Math.round(m.sortKey * 100)));
  if (uniqueSortKeys.size < 2) return [];

  milestones.sort((a, b) => a.sortKey - b.sortKey);
  const selected = milestones.slice(0, 6).map((m, idx, arr) => ({
    id: `tl-${idx + 1}`,
    dateLabel: m.dateLabel,
    sortKey: m.sortKey,
    title: m.title,
    detail: m.detail,
    category: m.category,
    tone: (idx === 0
      ? 'primary'
      : idx === arr.length - 1
        ? 'success'
        : 'accent') as DiagramNode['tone'],
  }));

  // Place timeline alongside whichever section contributed the plurality of milestones
  const slotVotes = new Map<string, { section: SummaryVisualTargetSection; index: number; count: number }>();
  milestones.slice(0, 6).forEach((m) => {
    const key = `${m.section}:${m.index}`;
    const prev = slotVotes.get(key);
    slotVotes.set(key, {
      section: m.section,
      index: m.index,
      count: (prev?.count || 0) + 1,
    });
  });
  let bestSlot = { section: 'overview' as SummaryVisualTargetSection, index: 0, count: 0 };
  for (const vote of slotVotes.values()) {
    if (vote.count > bestSlot.count) {
      bestSlot = vote;
    }
  }
  if (bestSlot.section === 'overview' && !summary.topicOverview && (summary.mainConcepts?.length ?? 0) > 0) {
    bestSlot = { section: 'concepts', index: 0, count: 1 };
  }

  const timelineTitle = `Chronological Timeline: ${cleanDiagramText(title, 48)}`;
  const spec: EducationalDiagramSpec = {
    id: `diag-timeline-${selected.length}`,
    type: 'timeline',
    title: timelineTitle,
    subject: discipline,
    caption:
      'Chronological sequence of dated events and developmental milestones synthesized from your study material. Select any milestone to review full context.',
    nodes: selected.map((ev) => ({
      id: ev.id,
      label: `${ev.dateLabel} — ${ev.title}`,
      sublabel: ev.category,
      detail: ev.detail,
      tone: ev.tone,
    })),
    timelineEvents: selected,
  };

  return [
    {
      spec,
      targetSection: bestSlot.section,
      targetIndex: bestSlot.index,
      visualType: 'timeline',
      necessityReason: `Organizes ${selected.length} chronological milestones clearly across time`,
      visualScore: 93 + Math.min(4, selected.length - 3),
      keywords: tokenizeVisualKeywords(`${timelineTitle} ${selected.map((s) => `${s.title} ${s.detail}`).join(' ')}`),
    },
  ];
}

interface ParsedMetric {
  label: string;
  value: number;
  formattedValue: string;
  unitGroup: string;
  unitDisplay: string;
  detail: string;
  hasYearTag?: string;
}

const METRIC_UNIT_SPECS: Array<{
  unitGroup: string;
  unitDisplay: string;
  pattern: RegExp;
  normalizeScale?: (rawNum: number, unitText: string) => { value: number; formatted: string; display: string };
}> = [
  {
    unitGroup: 'percent',
    unitDisplay: '%',
    pattern: /(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?)\s*)?(?:%|percent\b)/i,
  },
  {
    unitGroup: 'atp',
    unitDisplay: 'ATP',
    pattern: /(\d+(?:\.\d+)?)\s*(?:to|[-–])\s*(\d+(?:\.\d+)?)\s*ATP\b|(\d+(?:\.\d+)?)\s*ATP\b/i,
  },
  {
    unitGroup: 'currency',
    unitDisplay: '$',
    pattern: /\$\s*(\d+(?:\.\d+)?)\s*(billion|million|thousand|trillion|B|M|K)?\b/i,
    normalizeScale: (rawNum, unitText) => {
      const suffix = (unitText || '').trim();
      if (/^trillion$/i.test(suffix)) return { value: rawNum * 1e6, formatted: `$${rawNum}T`, display: '$' };
      if (/^(billion|B)$/i.test(suffix)) return { value: rawNum * 1e3, formatted: `$${rawNum}B`, display: '$ Millions' };
      if (/^(million|M)$/i.test(suffix)) return { value: rawNum, formatted: `$${rawNum}M`, display: '$ Millions' };
      if (/^(thousand|K)$/i.test(suffix)) return { value: rawNum / 1000, formatted: `$${rawNum}K`, display: '$ Millions' };
      return { value: rawNum, formatted: `$${rawNum}`, display: '$' };
    },
  },
  {
    unitGroup: 'pressure',
    unitDisplay: 'mmHg',
    pattern: /(\d+(?:\.\d+)?)\s*mmHg\b/i,
  },
  {
    unitGroup: 'energy',
    unitDisplay: 'kcal/kJ',
    pattern: /(\d+(?:\.\d+)?)\s*(kcal|kJ)\b/i,
  },
  {
    unitGroup: 'concentration',
    unitDisplay: 'mg/dL',
    pattern: /(\d+(?:\.\d+)?)\s*(mg\/dL|mmol\/L)\b/i,
  },
  {
    unitGroup: 'mass',
    unitDisplay: 'g',
    pattern: /(\d+(?:\.\d+)?)\s*(kg|mg|g)\b(?!\/)/i,
    normalizeScale: (rawNum, unitText) => {
      const u = unitText.toLowerCase();
      if (u === 'kg') return { value: rawNum * 1000, formatted: `${rawNum} kg`, display: 'g' };
      if (u === 'mg') return { value: rawNum / 1000, formatted: `${rawNum} mg`, display: 'g' };
      return { value: rawNum, formatted: `${rawNum} g`, display: 'g' };
    },
  },
];

function extractMetricsFromSentence(sentence: string): ParsedMetric[] {
  const clean = cleanDiagramText(sentence);
  // Split multi-datum clauses cleanly on semicolons, year-to-year transitions, "whereas", "while", or transition phrases
  const clauses = clean
    .replace(/\b(19\d{2}|20[0-4]\d)\s+(?:to|and)\s+(?=\d)/gi, '$1; ')
    .split(/;\s*|,\s*(?:whereas|while|compared to|followed by|and)\s+|\s+(?:whereas|while)\s+|\s+before\s+[\w\s-]{0,80}?\s+to\s+(?=\d)/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 4);

  const clausesToScan = clauses.length >= 2 ? clauses : [clean];
  const results: ParsedMetric[] = [];

  for (const clause of clausesToScan) {
    for (const spec of METRIC_UNIT_SPECS) {
      const match = clause.match(spec.pattern);
      if (!match) continue;

      let value = 0;
      let formattedValue = '';
      let unitDisplay = spec.unitDisplay;

      if (spec.unitGroup === 'atp') {
        if (match[1] && match[2]) {
          const low = Number(match[1]);
          const high = Number(match[2]);
          value = Math.round(((low + high) / 2) * 10) / 10;
          formattedValue = `${low}–${high} ATP`;
        } else {
          value = Number(match[3]);
          formattedValue = `${value} ATP`;
        }
      } else if (spec.unitGroup === 'percent') {
        if (match[1] && match[2]) {
          const low = Number(match[1]);
          const high = Number(match[2]);
          value = Math.round(((low + high) / 2) * 10) / 10;
          formattedValue = `${low}–${high}%`;
        } else {
          value = Number(match[1]);
          formattedValue = `${value}%`;
        }
      } else if (spec.normalizeScale) {
        const scaled = spec.normalizeScale(Number(match[1]), match[2] || '');
        value = scaled.value;
        formattedValue = scaled.formatted;
        unitDisplay = scaled.display;
      } else {
        value = Number(match[1]);
        formattedValue = `${value} ${match[2] || spec.unitDisplay}`;
        unitDisplay = match[2] || spec.unitDisplay;
      }

      if (!Number.isFinite(value) || value <= 0) continue;

      const yearMatch = clause.match(/\b(19\d{2}|20[0-4]\d)\b/);
      const leftFull = clause.slice(0, match.index ?? 0).trim();
      const leftAfterComma = (leftFull.split(',').pop() || leftFull).trim();
      const rawSubject = leftAfterComma
        .replace(/^(?:and|or|but|while|whereas|that|in|from|to|at|by|about|approximately|roughly|nearly|only)\s+/i, '')
        .replace(/\b(?:yields?|produces?|generates?|accounts?\s+for|reabsorbs?|represents?|accelerates?|accelerated\s+sharply|moderated(?:\s+\w+)?|rose\s+to|fell\s+to|dropped\s+to|reached|averaged|is|are|was|were|from|at|of|by|to)\s*$/i, '')
        .replace(/\b(?:from|to|at|of|by)\s*$/i, '')
        .trim();

      const labelWords = rawSubject.split(/\s+/).filter(Boolean);
      let label =
        yearMatch
          ? labelWords.length > 0 && labelWords.length <= 2
            ? `${cleanDiagramText(labelWords.join(' '), 18)} (${yearMatch[1]})`
            : yearMatch[1]
          : labelWords.length > 0
            ? cleanDiagramText(labelWords.slice(-3).join(' '), 26)
            : cleanDiagramText(clause.replace(match[0], ''), 26);

      label = label.replace(/^[-–:,\s]+|[-–:,\s]+$/g, '');
      if (label.length < 2) continue;

      results.push({
        label,
        value,
        formattedValue,
        unitGroup: spec.unitGroup,
        unitDisplay,
        detail: clean,
        hasYearTag: yearMatch?.[1],
      });
      break; // one primary unit per clause
    }
  }

  return results;
}

function buildDataChartCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const candidates: ScoredDiagramCandidate[] = [];

  interface SectionBlock {
    heading: string;
    sentences: string[];
    section: SummaryVisualTargetSection;
    index: number;
  }

  const blocks: SectionBlock[] = [];
  (summary.mainConcepts || []).forEach((c, idx) => {
    blocks.push({
      heading: c.heading,
      sentences: [
        ...c.sourcePoints,
        ...(c.subsections || []).flatMap((s) => s.points),
        ...(c.examples || []),
      ],
      section: 'concepts',
      index: idx,
    });
  });
  (summary.processesAndMechanisms || []).forEach((p, idx) => {
    blocks.push({
      heading: p.heading,
      sentences: p.steps,
      section: 'processes',
      index: idx,
    });
  });
  if ((summary.importantFacts?.length ?? 0) >= 2) {
    blocks.push({
      heading: `${cleanDiagramText(summary.title || 'Topic', 36)} Metrics`,
      sentences: summary.importantFacts || [],
      section: 'facts',
      index: 0,
    });
  }

  for (const block of blocks) {
    const bySeries = new Map<string, ParsedMetric[]>();
    for (const rawBlock of block.sentences) {
      for (const s of rawBlock.split(/(?<=[.!?])\s+/)) {
        if (s.trim().length < 8) continue;
        const extracted = extractMetricsFromSentence(s);
        for (const m of extracted) {
          const seriesKey = `${m.unitGroup}:${m.hasYearTag ? 'series' : 'cat'}`;
          const list = bySeries.get(seriesKey) || [];
          if (!list.some((existing) => existing.label.toLowerCase() === m.label.toLowerCase())) {
            list.push(m);
            bySeries.set(seriesKey, list);
          }
        }
      }
    }

    for (const [, metrics] of bySeries.entries()) {
      if (metrics.length < 2) continue;

      const uniqueVals = new Set(metrics.map((m) => m.value));
      if (uniqueVals.size < 2 && metrics.length < 3) continue;

      const sliced = metrics.slice(0, 6);
      const isCurrencyMixedRaw =
        sliced[0].unitGroup === 'currency' &&
        sliced.some((m) => /\$[\d.]+$/.test(m.formattedValue)) &&
        sliced.some((m) => /[BMK]$/.test(m.formattedValue));
      if (isCurrencyMixedRaw) continue;

      const sumPercent =
        sliced[0].unitGroup === 'percent'
          ? sliced.reduce((acc, m) => acc + m.value, 0)
          : 0;
      const yearTaggedCount = sliced.filter((m) => Boolean(m.hasYearTag)).length;

      const chartKind: 'bar' | 'trend' | 'proportion' =
        yearTaggedCount >= 2
          ? 'trend'
          : sliced[0].unitGroup === 'percent' && sumPercent >= 78 && sumPercent <= 105 && sliced.length >= 2
            ? 'proportion'
            : 'bar';

      if (chartKind === 'trend') {
        sliced.sort((a, b) => Number(a.hasYearTag || 0) - Number(b.hasYearTag || 0));
      }

      const unitLabel = sliced[0].unitDisplay;
      const tonePalette: DiagramNode['tone'][] = ['primary', 'accent', 'success', 'warning', 'neutral'];
      const items: DataChartBarItem[] = sliced.map((m, idx) => ({
        id: `bar-${idx + 1}`,
        label: m.label,
        value: m.value,
        formattedValue: m.formattedValue,
        detail: m.detail,
        tone: tonePalette[idx % tonePalette.length],
      }));

      const chartTitle = `${cleanDiagramText(block.heading, 42)} (${
        chartKind === 'trend'
          ? 'Quantitative Trend'
          : chartKind === 'proportion'
            ? 'Proportional Breakdown'
            : 'Quantitative Comparison'
      })`;

      const spec: EducationalDiagramSpec = {
        id: `diag-chart-${block.section}-${block.index}-${sliced[0].unitGroup}`,
        type: 'data_chart',
        title: chartTitle,
        subject: discipline,
        caption: `Measured ${unitLabel} figures extracted directly from your study material. Select any bar or point to read the source context.`,
        nodes: items.map((it) => ({
          id: it.id,
          label: `${it.label}: ${it.formattedValue}`,
          sublabel: unitLabel,
          detail: it.detail,
          tone: it.tone,
        })),
        chartSpec: {
          chartKind,
          unit: unitLabel,
          yAxisLabel: unitLabel,
          items,
        },
      };

      candidates.push({
        spec,
        targetSection: block.section,
        targetIndex: block.index,
        visualType: 'chart',
        necessityReason: `Visualizes ${items.length} quantitative ${unitLabel} measurements for immediate comparison`,
        visualScore: 91 + Math.min(5, items.length),
        keywords: tokenizeVisualKeywords(`${chartTitle} ${items.map((i) => `${i.label} ${i.detail}`).join(' ')}`),
      });
    }
  }

  return candidates;
}

function buildCandlestickCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const title = cleanDiagramText(summary.title || 'Study Topic');
  const fullSummaryCorpus = [
    summary.title || '',
    summary.subjectArea || '',
    summary.topicOverview || '',
    ...(summary.mainConcepts || []).map((c) => `${c.heading} ${c.sourcePoints.join(' ')}`),
    ...(summary.importantDefinitions || []).map((d) => `${d.term} ${d.definition}`),
    ...(summary.keyTerminology || []),
  ].join(' ');

  const isForexOrChartDoc =
    /financial markets|forex/i.test(summary.subjectArea || '') ||
    /\b(candlestick|candlesticks|ohlc|doji|engulfing|pin bar|support and resistance|price action|forex|trendline|moving average|breakout|pip)\b/i.test(
      fullSummaryCorpus
    );

  if (
    !isForexOrChartDoc ||
    !/\b(candlestick|ohlc|doji|engulfing|pin bar|support|resistance|bullish|bearish|trendline|price action|open|high|low|close|wick|shadow)\b/i.test(
      fullSummaryCorpus
    )
  ) {
    return [];
  }

  const mentionsSupport = /\bsupport\b/i.test(fullSummaryCorpus);
  const mentionsResistance = /\bresistance\b/i.test(fullSummaryCorpus);
  const mentionsDoji = /\bdoji\b/i.test(fullSummaryCorpus);
  const mentionsEngulfing = /\bengulfing\b/i.test(fullSummaryCorpus);

  const nodes: DiagramNode[] = [
    {
      id: 'candle-bull',
      label: 'Bullish Candle',
      sublabel: 'Close > Open',
      detail: 'Price closed higher than it opened; lower and upper wicks trace the session low and high.',
      tone: 'success',
    },
    {
      id: 'candle-bear',
      label: 'Bearish Candle',
      sublabel: 'Close < Open',
      detail: 'Selling pressure pushed the closing price below the opening level within the timeframe.',
      tone: 'warning',
    },
    {
      id: mentionsDoji ? 'candle-doji' : 'candle-wicks',
      label: mentionsDoji ? 'Doji Indecision' : 'Wicks / Shadows',
      sublabel: mentionsDoji ? 'Open ≈ Close' : 'High & Low Extremes',
      detail: mentionsDoji
        ? 'Small or flat real body where open and close are nearly equal, signaling market indecision.'
        : 'Thin vertical lines above and below the body showing rejected high and low price extremes.',
      tone: 'accent',
    },
  ];

  if (mentionsSupport || mentionsResistance) {
    nodes.push({
      id: 'sr-zones',
      label:
        mentionsSupport && mentionsResistance
          ? 'Support & Resistance'
          : mentionsSupport
            ? 'Support Zone'
            : 'Resistance Zone',
      sublabel: mentionsEngulfing ? 'Reversal & Breakout Levels' : 'Key Price Barriers',
      detail:
        'Horizontal price zones where buying demand (support) or selling supply (resistance) repeatedly halts price movement.',
      tone: 'accent',
    });
  }

  const spec: EducationalDiagramSpec = {
    id: 'diag-forex-candlestick',
    type: 'candlestick_chart',
    title: `Market Structure & Candlestick Schematic: ${cleanDiagramText(title, 42)}`,
    subject: discipline,
    caption:
      'OHLC candlestick anatomy illustrating bullish vs. bearish sessions, upper/lower wicks, and structural price zones referenced in your study material.',
    nodes,
    candlestickSpec: {
      candles: [
        { label: 'C1', open: 1.0815, high: 1.0842, low: 1.0802, close: 1.0836, note: 'Bullish push from demand zone' },
        { label: 'C2', open: 1.0836, high: 1.0868, low: 1.0828, close: 1.0861, note: 'Continuation candle with upper wick test' },
        {
          label: mentionsDoji ? 'Doji' : 'C3',
          open: 1.0861,
          high: 1.088,
          low: 1.0846,
          close: 1.0862,
          note: mentionsDoji ? 'Doji indecision candle near resistance' : 'Rejection candle near ceiling',
        },
        { label: 'C4', open: 1.086, high: 1.0866, low: 1.0822, close: 1.0828, note: 'Bearish retracement toward support' },
        { label: 'C5', open: 1.0828, high: 1.0874, low: 1.082, close: 1.0869, note: 'Bullish engulfing / bounce continuation' },
      ],
      ...(mentionsSupport ? { supportLevel: 1.0815, supportLabel: 'Support' } : {}),
      ...(mentionsResistance ? { resistanceLevel: 1.0876, resistanceLabel: 'Resistance' } : {}),
      timeframeLabel: 'Price (Illustrative OHLC Structure)',
      trendNote: mentionsEngulfing ? 'Includes Bullish Rejection / Engulfing Example' : 'OHLC Body & Wick Anatomy',
    },
  };

  return [
    {
      spec,
      targetSection: summary.mainConcepts?.length ? 'concepts' : 'overview',
      targetIndex: 0,
      visualType: 'diagram',
      necessityReason: 'Illustrates OHLC candlestick bodies, wicks, and structural price levels',
      visualScore: 96,
      keywords: tokenizeVisualKeywords(`${spec.title} ${fullSummaryCorpus.slice(0, 400)}`),
    },
  ];
}

function buildProcessFlowCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const title = cleanDiagramText(summary.title || 'Study Topic');
  const processes = summary.processesAndMechanisms || [];
  const candidates: ScoredDiagramCandidate[] = [];

  processes.forEach((proc, procIdx) => {
    const steps = proc.steps.slice(0, 6);
    if (steps.length < 2) return;

    const procText = `${proc.heading} ${steps.join(' ')}`;
    const isCyclic = /\b(cycle|cyclic|feedback|loop|homeostas\w*|regenerat\w*|returns to|krebs|calvin|citric acid|carbon cycle|water cycle|nitrogen cycle|circular flow)\b/i.test(
      procText
    );
    const isBranching =
      !isCyclic &&
      /\b(either|alternatively|otherwise|branches? into|diverges?|two pathways|depending on|whereas if)\b/i.test(
        procText
      );
    const flowMode: 'linear' | 'cycle' | 'branching' = isCyclic
      ? 'cycle'
      : isBranching
        ? 'branching'
        : 'linear';

    const nodes: DiagramNode[] = steps.map((stepText, idx) => {
      const cleanedStep = cleanDiagramText(stepText);
      const withoutPrefix = cleanedStep.replace(/^(?:step|stage|phase)\s*\d+\s*[:.)-]\s*/i, '');
      const parts = withoutPrefix.split(/[:—–]/);
      let label = cleanDiagramText(parts[0], 34);
      let sub = parts.length > 1 ? cleanDiagramText(parts.slice(1).join(' '), 54) : undefined;
      if (label.length > 30 && parts.length === 1) {
        const words = withoutPrefix.split(/\s+/);
        label = cleanDiagramText(words.slice(0, 4).join(' '), 30);
        sub = cleanDiagramText(words.slice(4).join(' '), 50);
      }
      return {
        id: `step-${idx + 1}`,
        label: label || `Step ${idx + 1}`,
        sublabel: sub,
        detail: cleanedStep,
        tone: (idx === 0
          ? 'primary'
          : idx === steps.length - 1
            ? 'success'
            : 'neutral') as DiagramNode['tone'],
      };
    });

    const edges = nodes.slice(0, -1).map((n, i) => ({
      from: n.id,
      to: nodes[i + 1].id,
    }));
    if (flowMode === 'cycle' && nodes.length >= 3) {
      edges.push({
        from: nodes[nodes.length - 1].id,
        to: nodes[0].id,
        label: 'Cycle repeats',
      } as { from: string; to: string; label?: string });
    }

    const spec: EducationalDiagramSpec = {
      id: `diag-proc-${procIdx}-${nodes.length}`,
      type: 'process_flow',
      flowMode,
      title: cleanDiagramText(
        proc.heading || (flowMode === 'cycle' ? `Feedback & Cycle Flow: ${title}` : `Process Flowchart: ${title}`)
      ),
      subject: discipline,
      caption:
        flowMode === 'cycle'
          ? 'Cyclical feedback/pathway loop synthesized from the material. Use step controls or click any stage to trace transitions.'
          : flowMode === 'branching'
            ? 'Decision and pathway sequence synthesized from the study material. Click any node to inspect detailed conditions.'
            : 'Step-by-step procedural mechanism derived from the study material. Step through or tap any stage for full notes.',
      nodes,
      edges,
    };

    candidates.push({
      spec,
      targetSection: 'processes',
      targetIndex: procIdx,
      visualType: 'process_sequence',
      necessityReason:
        flowMode === 'cycle'
          ? `Clarifies ${nodes.length}-stage cyclic feedback pathway`
          : `Breaks down a ${nodes.length}-step sequential mechanism visually`,
      visualScore: 89 + Math.min(5, steps.length - 2),
      keywords: tokenizeVisualKeywords(`${spec.title} ${steps.join(' ')}`),
    });
  });

  return candidates;
}

function buildConceptMapCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const candidates: ScoredDiagramCandidate[] = [];

  (summary.classificationsAndTypes || []).forEach((cls, clsIdx) => {
    const types = cls.types.slice(0, 6);
    if (types.length < 2) return;

    const rootNode: DiagramNode = {
      id: 'node-root',
      label: cleanDiagramText(cls.topic, 32),
      sublabel: `${types.length} Categories`,
      detail: cleanDiagramText(cls.overviewStatement),
      tone: 'primary',
    };

    const childNodes: DiagramNode[] = types.map((t, idx) => ({
      id: `type-${idx + 1}`,
      label: cleanDiagramText(t.name, 30),
      sublabel: cleanDiagramText(t.explanation, 54),
      detail: cleanDiagramText(
        t.characteristics && t.characteristics.length > 0
          ? `${t.explanation} Key traits: ${t.characteristics.slice(0, 2).join('; ')}`
          : t.explanation
      ),
      tone: 'accent',
    }));

    const spec: EducationalDiagramSpec = {
      id: `diag-cls-${clsIdx}-${types.length}`,
      type: 'concept_map',
      title: `Taxonomy & Concept Map: ${cleanDiagramText(cls.topic)}`,
      subject: discipline,
      caption: 'Hierarchical concept map linking core classifications, defining attributes, and relationships.',
      nodes: [rootNode, ...childNodes],
      edges: childNodes.map((c) => ({ from: rootNode.id, to: c.id })),
    };

    candidates.push({
      spec,
      targetSection: 'classifications',
      targetIndex: clsIdx,
      visualType: 'concept_map',
      necessityReason: `Maps ${types.length} related categories under ${cleanDiagramText(cls.topic, 36)}`,
      visualScore: 84 + Math.min(6, types.length),
      keywords: tokenizeVisualKeywords(`${cls.topic} ${types.map((t) => `${t.name} ${t.explanation}`).join(' ')}`),
    });
  });

  // Also check structured multi-branch concepts across Humanities/Law/Social Sciences (e.g. subsections >= 3)
  (summary.mainConcepts || []).forEach((concept, cIdx) => {
    if (!concept.subsections || concept.subsections.length < 3) return;
    const subs = concept.subsections.slice(0, 5);
    const rootNode: DiagramNode = {
      id: `sub-root-${cIdx}`,
      label: cleanDiagramText(concept.heading, 32),
      sublabel: `${subs.length} Branches`,
      detail: cleanDiagramText(concept.sourcePoints[0] || concept.heading),
      tone: 'primary',
    };
    const childNodes: DiagramNode[] = subs.map((s, idx) => ({
      id: `sub-child-${idx + 1}`,
      label: cleanDiagramText(s.heading, 30),
      sublabel: cleanDiagramText(s.points[0] || 'Core aspect', 52),
      detail: cleanDiagramText(s.points.slice(0, 2).join(' ')),
      tone: 'accent',
    }));

    const spec: EducationalDiagramSpec = {
      id: `diag-branch-${cIdx}-${subs.length}`,
      type: 'concept_map',
      title: `Concept Structure: ${cleanDiagramText(concept.heading, 44)}`,
      subject: discipline,
      caption: 'Structural concept map connecting key branches and sub-principles within this topic.',
      nodes: [rootNode, ...childNodes],
      edges: childNodes.map((c) => ({ from: rootNode.id, to: c.id })),
    };

    candidates.push({
      spec,
      targetSection: 'concepts',
      targetIndex: cIdx,
      visualType: 'concept_map',
      necessityReason: `Connects ${subs.length} interrelated subtopics under ${cleanDiagramText(concept.heading, 34)}`,
      visualScore: 83 + Math.min(4, subs.length),
      keywords: tokenizeVisualKeywords(`${concept.heading} ${subs.map((s) => `${s.heading} ${s.points.join(' ')}`).join(' ')}`),
    });
  });

  return candidates;
}

function splitContrastiveSides(text: string, labelA: string, labelB: string): {
  sideA: string;
  sideB: string;
} {
  const clean = cleanDiagramText(text);
  const contrastMatch = clean.match(
    /^(.{18,}?)(?:,\s*|\s+)(?:whereas|while|by contrast|in contrast|unlike|on the other hand|however)\s+(.{18,})$/i
  );
  if (contrastMatch) {
    return {
      sideA: cleanDiagramText(contrastMatch[1], 160),
      sideB: cleanDiagramText(contrastMatch[2], 160),
    };
  }
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length >= 12);
  if (sentences.length >= 2) {
    const aSentences = sentences.filter((s) => s.toLowerCase().includes(labelA.toLowerCase().split(' ')[0]));
    const bSentences = sentences.filter((s) => s.toLowerCase().includes(labelB.toLowerCase().split(' ')[0]));
    return {
      sideA: cleanDiagramText(aSentences[0] || sentences[0], 160),
      sideB: cleanDiagramText(bSentences[0] || sentences[1], 160),
    };
  }
  return {
    sideA: cleanDiagramText(clean, 160),
    sideB: `Distinguished from ${labelA} by scope, mechanism, or conditions described in notes`,
  };
}

function buildComparisonMatrixCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const existingTables = summary.comparisonTables || [];
  const candidates: ScoredDiagramCandidate[] = [];

  (summary.importantDistinctions || []).forEach((dist, dIdx) => {
    const cleanPair = cleanDiagramText(dist.pairTitle);
    const parts = cleanPair.split(/\b(?:vs\.?|versus|and|contrasted with)\b/i).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) return;

    const colA = cleanDiagramText(parts[0], 32);
    const colB = cleanDiagramText(parts[1], 32);

    // Avoid duplicating an existing ComparisonTable comparing the exact same pair
    const pairAlreadyTabulated = existingTables.some((tbl) => {
      const headerBlob = `${tbl.title} ${tbl.headers.join(' ')}`.toLowerCase();
      return headerBlob.includes(colA.toLowerCase().slice(0, 12)) &&
        headerBlob.includes(colB.toLowerCase().slice(0, 12));
    });
    if (pairAlreadyTabulated) return;

    const { sideA, sideB } = splitContrastiveSides(dist.comparison, colA, colB);
    const spec: EducationalDiagramSpec = {
      id: `diag-dist-${dIdx}-${colA.length}`,
      type: 'comparison_matrix',
      title: `Comparative Matrix: ${cleanPair}`,
      subject: discipline,
      caption: 'Side-by-side comparison clarifying the core distinction highlighted in your study material.',
      columns: ['Dimension', colA, colB],
      rows: [
        {
          label: 'Distinguishing Role & Behavior',
          cells: [sideA, sideB],
        },
      ],
      nodes: [
        { id: 'cmp-a', label: colA, detail: sideA, tone: 'primary' },
        { id: 'cmp-b', label: colB, detail: sideB, tone: 'accent' },
      ],
    };

    candidates.push({
      spec,
      targetSection: 'distinctions',
      targetIndex: dIdx,
      visualType: 'comparative_visual',
      necessityReason: `Contrasts ${colA} against ${colB} in a structured side-by-side matrix`,
      visualScore: 79,
      keywords: tokenizeVisualKeywords(`${cleanPair} ${dist.comparison}`),
    });
  });

  return candidates;
}

function buildScientificSystemCandidates(
  summary: Partial<StructuredSummary>
): ScoredDiagramCandidate[] {
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const candidates: ScoredDiagramCandidate[] = [];

  (summary.formulasOrFrameworks || []).forEach((f, fIdx) => {
    const variables = f.variables || [];
    if (variables.length < 2) return;

    const formulaNode: DiagramNode = {
      id: 'f-core',
      label: cleanDiagramText(f.name, 30),
      sublabel: cleanDiagramText(f.expressionOrStructure, 40),
      detail: cleanDiagramText(f.usage || `Governing relationship: ${f.expressionOrStructure}`),
      tone: 'primary',
      x: 50,
      y: 34,
    };

    const slicedVars = variables.slice(0, 4);
    const varNodes: DiagramNode[] = slicedVars.map((v, idx) => {
      const xSpread = slicedVars.length === 1 ? 50 : 18 + (idx / (slicedVars.length - 1)) * 64;
      return {
        id: `var-${idx}`,
        label: cleanDiagramText(v.symbol, 20),
        sublabel: cleanDiagramText(v.meaning, 42),
        detail: `${cleanDiagramText(v.symbol)}: ${cleanDiagramText(v.meaning)}`,
        tone: 'accent',
        x: Math.round(xSpread),
        y: 74,
      };
    });

    const nodes = [formulaNode, ...varNodes];
    const edges = varNodes.map((v) => ({
      from: v.id,
      to: formulaNode.id,
      label: 'governs',
    }));

    const spec: EducationalDiagramSpec = {
      id: `diag-math-${fIdx}-${slicedVars.length}`,
      type: 'scientific_system',
      title: `System & Variable Model: ${cleanDiagramText(f.name)}`,
      subject: discipline,
      caption: `Structural relationship among variables in ${cleanDiagramText(f.expressionOrStructure)}.`,
      nodes,
      edges,
    };

    candidates.push({
      spec,
      targetSection: 'formulas',
      targetIndex: fIdx,
      visualType: 'diagram',
      necessityReason: `Maps the ${slicedVars.length} interacting variables inside ${cleanDiagramText(f.name, 32)}`,
      visualScore: 86 + Math.min(4, slicedVars.length),
      keywords: tokenizeVisualKeywords(`${f.name} ${f.expressionOrStructure} ${slicedVars.map((v) => v.meaning).join(' ')}`),
    });
  });

  return candidates;
}

function derivePillarTitle(text: string, fallbackIndex: number): { title: string; summary: string; tag?: string } {
  const clean = cleanDiagramText(text);
  const yearOrPct = clean.match(/\b((?:1[4-9]\d{2}|20[0-4]\d)(?:\s*(?:BCE|CE))?|\d+(?:\.\d+)?%|\$[\d.,]+(?:\s*(?:billion|million|B|M))?)\b/i);
  const colonSplit = clean.split(/[:—–]/);
  if (colonSplit.length > 1 && colonSplit[0].trim().length >= 5 && colonSplit[0].trim().length <= 42) {
    return {
      title: cleanDiagramText(colonSplit[0], 38),
      summary: cleanDiagramText(colonSplit.slice(1).join(' '), 115),
      tag: yearOrPct?.[1],
    };
  }
  const words = clean.split(/\s+/).filter(Boolean);
  const titleWords = words.slice(0, 4).join(' ').replace(/[,;:.]+$/, '');
  return {
    title: cleanDiagramText(titleWords || `Pillar ${fallbackIndex + 1}`, 34),
    summary: cleanDiagramText(clean, 115),
    tag: yearOrPct?.[1],
  };
}

function buildInfographicCandidates(
  summary: Partial<StructuredSummary>,
  hasStrongDomainVisuals: boolean
): ScoredDiagramCandidate[] {
  // Only offer a structural Topic Synthesis overview when the material lacks stronger
  // domain visuals (charts, timelines, candlestick charts, scientific systems, comparisons).
  // Per-concept decorative box infographics are omitted so learners see high-value diagrams.
  if (hasStrongDomainVisuals) {
    return [];
  }
  const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
  const title = cleanDiagramText(summary.title || 'Study Topic');
  const candidates: ScoredDiagramCandidate[] = [];
  const concepts = summary.mainConcepts || [];

  // Overview Infographic only when >= 3 distinct substantive concepts exist
  if (concepts.length >= 3) {
    const toneCycle: DiagramNode['tone'][] = ['primary', 'accent', 'success', 'warning'];
    const pillars: InfographicPillar[] = concepts.slice(0, 5).map((c, idx) => {
      const firstPt = cleanDiagramText(c.sourcePoints[0] || c.aiClarification || c.heading);
      const tagMatch = firstPt.match(/\b((?:1[4-9]\d{2}|20[0-4]\d)(?:\s*(?:BCE|CE))?|\d+(?:\.\d+)?%|\$[\d.,]+(?:\s*(?:billion|million|B|M))?)\b/i);
      return {
        id: `pillar-ov-${idx + 1}`,
        title: cleanDiagramText(c.heading, 38),
        summary: cleanDiagramText(firstPt, 110),
        ...(tagMatch ? { metricOrTag: tagMatch[1] } : {}),
        detail: cleanDiagramText(c.sourcePoints.slice(0, 2).join(' ') || c.heading),
        tone: toneCycle[idx % toneCycle.length],
      };
    });

    const spec: EducationalDiagramSpec = {
      id: `diag-infographic-overview-${pillars.length}`,
      type: 'infographic',
      title: `Topic Synthesis Overview: ${cleanDiagramText(title, 44)}`,
      subject: discipline,
      caption: 'Visual synthesis connecting the major themes, key facts, and takeaway of this study guide.',
      nodes: pillars.map((p) => ({
        id: p.id,
        label: p.title,
        sublabel: p.metricOrTag || p.summary.slice(0, 36),
        detail: p.detail,
        tone: p.tone,
      })),
      infographicSpec: {
        centralTheme: title,
        themeDetail: cleanDiagramText(summary.topicOverview || '', 170),
        disciplineLabel: discipline,
        pillars,
        synthesisTakeaway: summary.keyTakeaways?.[0]
          ? cleanDiagramText(summary.keyTakeaways[0], 140)
          : undefined,
      },
    };

    candidates.push({
      spec,
      targetSection: 'overview',
      targetIndex: 0,
      visualType: 'infographic',
      necessityReason: `Synthesizes ${pillars.length} core themes into a structured study map`,
      visualScore: 68,
      keywords: tokenizeVisualKeywords(`${title} ${pillars.map((p) => `${p.title} ${p.detail}`).join(' ')}`),
    });
  }

  return candidates;
}

function collectProgrammaticCandidates(
  summary: Partial<StructuredSummary>,
  conceptHeading?: string
): ScoredDiagramCandidate[] {
  const domainCandidates: ScoredDiagramCandidate[] = [
    ...buildCandlestickCandidates(summary),
    ...buildTimelineCandidates(summary),
    ...buildDataChartCandidates(summary),
    ...buildProcessFlowCandidates(summary),
    ...buildConceptMapCandidates(summary),
    ...buildComparisonMatrixCandidates(summary),
    ...buildScientificSystemCandidates(summary),
  ];
  const hasStrongDomainVisuals = domainCandidates.some(
    (c) =>
      c.visualScore >= 72 &&
      (c.spec.type === 'candlestick_chart' ||
        c.spec.type === 'timeline' ||
        c.spec.type === 'data_chart' ||
        c.spec.type === 'process_flow' ||
        c.spec.type === 'comparison_matrix' ||
        c.spec.type === 'scientific_system')
  );
  const allCandidates: ScoredDiagramCandidate[] = [
    ...domainCandidates,
    ...buildInfographicCandidates(summary, hasStrongDomainVisuals),
  ];

  // Fallback concept map if 2 concepts exist and no richer visual matched
  if (allCandidates.length === 0 && summary.mainConcepts && summary.mainConcepts.length >= 2) {
    const discipline = cleanDiagramText(summary.subjectArea || 'Academic Studies');
    const title = cleanDiagramText(summary.title || 'Study Topic');
    const concepts = summary.mainConcepts.slice(0, 4);
    const totalWords = concepts.reduce((sum, c) => sum + c.sourcePoints.join(' ').split(/\s+/).length, 0);
    if (totalWords >= 22) {
      const rootNode: DiagramNode = {
        id: 'root-concept',
        label: cleanDiagramText(title, 32),
        sublabel: `${discipline} Overview`,
        detail: cleanDiagramText(summary.topicOverview || title, 180),
        tone: 'primary',
      };
      const childNodes: DiagramNode[] = concepts.map((c, idx) => ({
        id: `concept-${idx + 1}`,
        label: cleanDiagramText(c.heading, 30),
        sublabel: cleanDiagramText(c.sourcePoints[0] || 'Key Principle', 50),
        detail: cleanDiagramText(c.sourcePoints.slice(0, 2).join(' ') || c.heading),
        tone: 'neutral',
      }));
      const spec: EducationalDiagramSpec = {
        id: `diag-concept-${concepts.length}`,
        type: 'concept_map',
        title: `Conceptual Architecture: ${title}`,
        subject: discipline,
        caption: 'Core structural concepts synthesized from the study material.',
        nodes: [rootNode, ...childNodes],
        edges: childNodes.map((c) => ({ from: rootNode.id, to: c.id })),
      };
      allCandidates.push({
        spec,
        targetSection: 'overview',
        targetIndex: 0,
        visualType: 'concept_map',
        necessityReason: 'Connects main study concepts around the central topic',
        visualScore: 72,
        keywords: tokenizeVisualKeywords(`${title} ${concepts.map((c) => c.heading).join(' ')}`),
      });
    }
  }

  if (conceptHeading && conceptHeading.trim()) {
    const targetWords = tokenizeVisualKeywords(conceptHeading);
    return allCandidates
      .map((cand) => ({
        ...cand,
        visualScore:
          cand.visualScore + Math.round(keywordOverlapRatio(targetWords, cand.keywords) * 20),
      }))
      .sort((a, b) => b.visualScore - a.visualScore);
  }

  return allCandidates.sort((a, b) => b.visualScore - a.visualScore);
}

/**
 * Programmatically generates the single highest-value interactive diagram specification
 * strictly matching the subject matter and structure of the extracted summary.
 */
export function generateProgrammaticDiagramSpec(
  summary: Partial<StructuredSummary>,
  conceptHeading?: string
): EducationalDiagramSpec | null {
  const candidates = collectProgrammaticCandidates(summary, conceptHeading);
  return candidates[0]?.spec ?? null;
}

/**
 * Counts how strongly a curated visual matches a section or overall summary text.
 */
function scoreVisualMatch(text: string, patterns: RegExp[]): number {
  if (!text.trim()) return 0;
  let score = 0;
  for (const pattern of patterns) {
    const globalFlags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    const matches = text.match(new RegExp(pattern.source, globalFlags));
    if (matches) {
      score += matches.length;
    }
  }
  return score;
}

/**
 * Extracts all prose corpus from a summary for visual relevance validation.
 */
function buildSummaryVisualCorpus(summary: Partial<StructuredSummary>): {
  titleAndSubject: string;
  bodyText: string;
} {
  const titleAndSubject = `${summary.title || ''} ${summary.subjectArea || ''}`;
  const bodyText = [
    summary.topicOverview || '',
    ...(summary.mainConcepts || []).map((c) => `${c.heading} ${c.sourcePoints.join(' ')}`),
    ...(summary.processesAndMechanisms || []).map((p) => `${p.heading} ${p.steps.join(' ')}`),
    ...(summary.classificationsAndTypes || []).map(
      (cls) => `${cls.topic} ${cls.types.map((t) => `${t.name} ${t.explanation}`).join(' ')}`
    ),
    ...(summary.importantDefinitions || []).map((d) => `${d.term} ${d.definition}`),
    ...(summary.keyTerminology || []),
  ].join(' ');
  return { titleAndSubject, bodyText };
}

function isSubjectCompatibleWithCuratedVisual(
  visual: CuratedEducationalVisual,
  detectedSubjectArea: string,
  fullText: string
): boolean {
  const normalizedSubject = (detectedSubjectArea || '').trim();
  const isGenericSubject =
    !normalizedSubject || normalizedSubject.toLowerCase() === 'general studies';

  // Hard ban: Finance/Trading/Economics/CS/Law/Math docs NEVER display anatomical heart/brain/kidney plates
  const isNonBiologicalFinanceOrTechDoc =
    /\b(forex|financial|trading|economics|accounting|finance|computer science|mathematics|law|legal|literature|philosophy|psychology|sociology)\b/i.test(
      normalizedSubject
    ) ||
    /\b(forex|candlestick|ohlc|currency pair|exchange rate|pip|pips|stop loss|take profit|price action|bollinger|macd|rsi)\b/i.test(
      fullText
    );

  // Exception: Psychology legitimately discusses cerebral cortex/neuroscience when explicitly anchored
  const isPsychNeuro =
    /psychology/i.test(normalizedSubject) && visual.allowedSubjects.includes('Psychology');

  if (
    isNonBiologicalFinanceOrTechDoc &&
    !isPsychNeuro &&
    !visual.allowedSubjects.some((s) =>
      /\b(finance|forex|economics|computer|math|law|engineering|literature|history)\b/i.test(s)
    )
  ) {
    return false;
  }

  if (!isGenericSubject) {
    const subjLower = normalizedSubject.toLowerCase();
    const subjectSynonyms: Array<{ canonical: string; pattern: RegExp }> = [
      { canonical: 'Medicine & Anatomy', pattern: /\b(medicine|medical|anatomy|cardiology|cardiovascular|physiology|neurology|neuroscience|renal|nephrology|pathology|health|clinical)\b/i },
      { canonical: 'Biology', pattern: /\b(biology|biological|cell biology|botany|zoology|genetics|microbiology|biochemistry|plant|ecology|life science)\b/i },
      { canonical: 'Chemistry', pattern: /\b(chemistry|chemical|organic|inorganic|biochemistry|molecular)\b/i },
      { canonical: 'Physics', pattern: /\b(physics|optics|astrophysics|astronomy|cosmology|quantum|mechanics|planetary)\b/i },
      { canonical: 'Geology & Earth Science', pattern: /\b(geology|earth science|geography|geophysics|environmental|stratigraphy|tectonics)\b/i },
      { canonical: 'History & Governance', pattern: /\b(history|ancient|archaeology|classical|civilization|governance|humanities)\b/i },
      { canonical: 'Literature & Humanities', pattern: /\b(literature|arts|architecture|renaissance|humanities)\b/i },
      { canonical: 'Psychology', pattern: /\b(psychology|cognitive|neuroscience)\b/i },
    ];

    const matchedCanonicals = subjectSynonyms
      .filter((entry) => entry.pattern.test(subjLower))
      .map((entry) => entry.canonical.toLowerCase());

    const exactOrFamilyAllowed = visual.allowedSubjects.some((allowed) => {
      const aLower = allowed.toLowerCase();
      return (
        aLower === subjLower ||
        subjLower.includes(aLower) ||
        aLower.includes(subjLower) ||
        matchedCanonicals.includes(aLower)
      );
    });
    if (!exactOrFamilyAllowed) {
      return false;
    }
  }

  return visual.requiredAnchorPattern.test(fullText);
}

/**
 * Validates whether any curated OR persisted visual aid is genuinely relevant to the
 * given summary. Prevents stale/cross-subject images (e.g., heart anatomy in a Forex PDF)
 * from ever rendering even when loading previously saved summaries.
 */
export function isVisualAidRelevantToSummary(
  visualAid: SummaryVisualAid,
  summary: Partial<StructuredSummary>
): boolean {
  if (!visualAid) return false;
  // Programmatic algorithmic diagrams are derived directly from the document itself,
  // except validate that candlestick diagrams belong to chart/trading content.
  if (visualAid.modality === 'diagram' || visualAid.diagramSpec) {
    if (visualAid.diagramSpec?.type === 'candlestick_chart') {
      const { titleAndSubject, bodyText } = buildSummaryVisualCorpus(summary);
      return /\b(candlestick|ohlc|doji|engulfing|forex|support|resistance|price action|trendline|trading)\b/i.test(
        `${titleAndSubject} ${bodyText}`
      );
    }
    return true;
  }

  const matchedCurated = CURATED_EDUCATIONAL_VISUALS.find(
    (c) =>
      visualAid.id.includes(c.id) ||
      (visualAid.imageDataUrl && c.imageUrl === visualAid.imageDataUrl)
  );
  if (!matchedCurated) {
    return true;
  }

  const { titleAndSubject, bodyText } = buildSummaryVisualCorpus(summary);
  const fullText = `${titleAndSubject} ${bodyText}`;
  if (!isSubjectCompatibleWithCuratedVisual(matchedCurated, summary.subjectArea || '', fullText)) {
    return false;
  }

  const titleScore = scoreVisualMatch(titleAndSubject, matchedCurated.matchPatterns) * 2;
  const bodyScore = scoreVisualMatch(bodyText, matchedCurated.matchPatterns);
  return titleScore + bodyScore >= 3 || (titleScore > 0 && bodyScore > 0);
}

/**
 * Resolves the best matching section & index inside the summary so every visual aid
 * sits right alongside the exact section that explains it.
 */
function resolveTargetPlacement(
  item: CuratedEducationalVisual,
  summary: Partial<StructuredSummary>
): { targetSection: SummaryVisualTargetSection; targetIndex: number } {
  const concepts = summary.mainConcepts || [];
  const processes = summary.processesAndMechanisms || [];

  if (item.targetSection === 'processes' && processes.length > 0) {
    let bestProcIdx = 0;
    let bestProcScore = 0;
    processes.forEach((proc, idx) => {
      const score = scoreVisualMatch(`${proc.heading} ${proc.steps.join(' ')}`, item.matchPatterns);
      if (score > bestProcScore) {
        bestProcScore = score;
        bestProcIdx = idx;
      }
    });
    return { targetSection: 'processes', targetIndex: bestProcIdx };
  }

  if (concepts.length > 0) {
    let bestConceptIdx = 0;
    let bestConceptScore = 0;
    concepts.forEach((concept, idx) => {
      const score = scoreVisualMatch(
        `${concept.heading} ${concept.sourcePoints.join(' ')}`,
        item.matchPatterns
      );
      if (score > bestConceptScore) {
        bestConceptScore = score;
        bestConceptIdx = idx;
      }
    });
    if (bestConceptScore > 0 || item.targetSection !== 'overview') {
      return { targetSection: 'concepts', targetIndex: bestConceptIdx };
    }
  }

  if (summary.topicOverview) {
    return { targetSection: 'overview', targetIndex: 0 };
  }

  return { targetSection: 'concepts', targetIndex: 0 };
}

/**
 * Intelligent Concept Visual Evaluator
 * Evaluates the entire structured summary across all academic disciplines,
 * selects the optimal visual formats (curated plates, timelines, quantitative charts,
 * flowcharts/cycles, concept maps, comparative matrices, variable models, infographics),
 * avoids decorative/repetitive bloat on trivial content, and places each visual next to
 * the exact section explaining it.
 */
export function evaluateVisualLearningNeeds(
  summary: Partial<StructuredSummary>
): {
  visualAids: SummaryVisualAid[];
  visualDiagrams: EducationalDiagramSpec[];
} {
  const visualAids: SummaryVisualAid[] = [];
  const visualDiagrams: EducationalDiagramSpec[] = [];

  const { titleAndSubject, bodyText } = buildSummaryVisualCorpus(summary);
  const fullCorpus = `${titleAndSubject} ${bodyText}`;
  const detectedSubject = summary.subjectArea || '';
  const substantiveWordCount = bodyText.trim().split(/\s+/).filter(Boolean).length;

  const minThreshold =
    !detectedSubject || detectedSubject.toLowerCase() === 'general studies' ? 3 : 2;

  // Track occupied (section, index) slots and semantic keyword sets to guarantee zero duplication
  const occupiedSlots = new Set<string>();
  const acceptedKeywordSets: Set<string>[] = [];

  // 1. Score curated educational visuals strictly within compatible academic disciplines
  const scoredMatches = CURATED_EDUCATIONAL_VISUALS.filter((item) =>
    isSubjectCompatibleWithCuratedVisual(item, detectedSubject, fullCorpus)
  )
    .map((item) => {
      const titleScore = scoreVisualMatch(titleAndSubject, item.matchPatterns) * 2;
      const bodyScore = scoreVisualMatch(bodyText, item.matchPatterns);
      return { item, titleScore, bodyScore, score: titleScore + bodyScore };
    })
    .filter(
      (entry) =>
        entry.score >= Math.max(3, minThreshold) ||
        (entry.titleScore > 0 && entry.bodyScore > 0)
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  for (const { item, score } of scoredMatches) {
    const placement = resolveTargetPlacement(item, summary);
    const slotKey = `${placement.targetSection}:${placement.targetIndex}`;
    if (occupiedSlots.has(slotKey)) continue;
    occupiedSlots.add(slotKey);
    acceptedKeywordSets.push(
      tokenizeVisualKeywords(
        `${item.conceptTitle} ${item.caption} ${item.verifiedLabels.map((l) => l.label).join(' ')}`
      )
    );

    visualAids.push({
      id: `visual-${item.id}-${placement.targetSection}-${placement.targetIndex}`,
      targetSection: placement.targetSection,
      targetIndex: placement.targetIndex,
      conceptTitle: item.conceptTitle,
      subjectDiscipline: item.discipline,
      visualType: item.visualType,
      necessityReason: `Relevant educational visual clarifying ${item.conceptTitle}`,
      visualScore: Math.min(99, 85 + Math.min(14, score * 2)),
      caption: item.caption,
      generationPrompt: item.conceptTitle,
      verifiedLabels: item.verifiedLabels,
      aspectRatio: item.aspectRatio,
      imageDataUrl: item.imageUrl,
      resolution: item.resolution,
      modelUsed: 'Brainstine Verified Educational Media Engine',
      generatedAt: new Date().toISOString(),
      license: item.license,
      attribution: item.attribution,
      exactResolution: item.exactResolution,
      modality: 'photography',
      diagramSpec: item.diagramSpec,
    });
  }

  // 2. Collect multi-format programmatic diagram candidates across all concepts/sections
  const allProgrammatic = collectProgrammaticCandidates(summary);

  // Brief/minimal restraint: avoid forcing decorative visuals onto single-sentence sparse notes
  if (
    substantiveWordCount < 35 &&
    visualAids.length === 0 &&
    !allProgrammatic.some((c) =>
      c.spec.type === 'timeline' || c.spec.type === 'data_chart' || c.spec.type === 'candlestick_chart'
    )
  ) {
    return { visualAids, visualDiagrams };
  }

  // Visual budget proportional to summary richness so study notes feel curated, never cluttered
  const maxTotalVisuals =
    summary.summaryLevel === 'comprehensive'
      ? 4
      : summary.summaryLevel === 'detailed'
        ? 3
        : 2;

  const usedDiagramTypes = new Set<string>();

  for (const cand of allProgrammatic) {
    if (visualAids.length >= maxTotalVisuals) break;

    const slotKey = `${cand.targetSection}:${cand.targetIndex}`;
    if (occupiedSlots.has(slotKey)) {
      // Allow re-homing an important non-infographic diagram (like candlestick or chart) to overview if primary slot held a photo
      if (cand.spec.type === 'infographic') continue;
    }

    // Prevent repetitive visuals covering the exact same keywords (>55% overlap),
    // except allow a specialized chart/timeline/process flow alongside a static photo if it adds distinct structure
    const overlapsExisting = acceptedKeywordSets.some((kw) => {
      const overlap = keywordOverlapRatio(cand.keywords, kw);
      if (cand.spec.type === 'infographic') return overlap > 0.35;
      if (cand.spec.type === 'process_flow' || cand.spec.type === 'data_chart' || cand.spec.type === 'timeline') {
        return overlap > 0.72;
      }
      return overlap > 0.55;
    });
    if (overlapsExisting && visualAids.some((v) => v.modality === 'diagram')) {
      continue;
    }

    // Keep visual formats diverse rather than repeating the same infographic/concept_map card twice
    if (
      (cand.spec.type === 'infographic' || cand.spec.type === 'comparison_matrix') &&
      usedDiagramTypes.has(cand.spec.type)
    ) {
      continue;
    }

    const finalSection: SummaryVisualTargetSection =
      occupiedSlots.has(slotKey) && !occupiedSlots.has('overview:0') && summary.topicOverview
        ? 'overview'
        : cand.targetSection;
    const finalIndex = finalSection === cand.targetSection ? cand.targetIndex : 0;
    const finalSlotKey = `${finalSection}:${finalIndex}`;
    if (occupiedSlots.has(finalSlotKey)) continue;

    occupiedSlots.add(finalSlotKey);
    acceptedKeywordSets.push(cand.keywords);
    usedDiagramTypes.add(cand.spec.type);
    visualDiagrams.push(cand.spec);

    visualAids.push({
      id: `diagram-aid-${cand.spec.id || 'visual'}-${finalSection}-${finalIndex}-${visualAids.length}`,
      targetSection: finalSection,
      targetIndex: finalIndex,
      conceptTitle: cand.spec.title,
      subjectDiscipline: cand.spec.subject || detectedSubject || 'Academic Studies',
      visualType: cand.visualType,
      necessityReason: cand.necessityReason,
      visualScore: cand.visualScore,
      caption: cand.spec.caption || 'Document concept schematic',
      generationPrompt: cand.spec.title,
      verifiedLabels: (cand.spec.nodes || []).map((n) => ({
        label: n.label,
        detail: n.detail || n.sublabel,
      })),
      aspectRatio: '16:9',
      imageDataUrl: '',
      resolution: 'Vector',
      exactResolution: 'Interactive Vector Schematic',
      modelUsed: 'Brainstine Intelligent Visual Learning Engine',
      generatedAt: new Date().toISOString(),
      license: 'Native Algorithmic Vector Asset',
      attribution: 'Brainstine Visual Learning Engine',
      modality: 'diagram',
      diagramSpec: cand.spec,
    });
  }

  return { visualAids, visualDiagrams };
}


