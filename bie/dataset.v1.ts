import type { BieDataset } from './types.ts';

// ============================================================================
// ORIGINAL ACADEMIC REFERENCE DOCUMENTS FOR REPRODUCIBLE BIE EVALUATION
// ============================================================================

export const CELLULAR_RESPIRATION_DOC = `[Page 1]
## Overview of Cellular Respiration
Cellular respiration is the set of metabolic pathways by which cells oxidize organic fuel molecules, primarily glucose (C6H12O6), to capture free energy in the form of adenosine triphosphate (ATP). Under aerobic conditions, complete oxidation of one molecule of glucose proceeds across four linked stages: Glycolysis, Pyruvate Oxidation, the Citric Acid Cycle (Krebs Cycle), and Oxidative Phosphorylation.

[Page 2]
## Stage 1: Glycolysis and Pyruvate Processing
1. **Glycolysis** occurs in the cytosol and does not require molecular oxygen. A single 6-carbon glucose molecule is split into two 3-carbon pyruvate molecules through an energy-investment phase (consuming 2 ATP) followed by an energy-payoff phase (producing 4 ATP by substrate-level phosphorylation and 2 NADH), yielding a net gain of 2 ATP, 2 NADH, and 2 pyruvate.
2. **Pyruvate Oxidation** takes place in the mitochondrial matrix. Each pyruvate is decarboxylated to release 1 CO2, oxidized to reduce NAD+ to 1 NADH, and attached to Coenzyme A to form Acetyl-CoA (yielding 2 Acetyl-CoA, 2 NADH, and 2 CO2 per glucose molecule).

[Page 3]
## Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation
3. **Citric Acid Cycle (Krebs Cycle)** operates in the mitochondrial matrix. Per glucose molecule (two turns of the cycle), it generates 2 ATP (or GTP), 6 NADH, 2 FADH2, and releases 4 CO2 molecules.
4. **Oxidative Phosphorylation** occurs across the inner mitochondrial membrane via the Electron Transport Chain (ETC) and chemiosmosis driven by ATP synthase. Oxygen (O2) serves as the terminal electron acceptor, combining with electrons and protons to form water (H2O).

| Pathway Stage | Cellular Location | Net ATP Yield per Glucose | Reduced Electron Carriers |
| --- | --- | --- | --- |
| Glycolysis | Cytosol | 2 ATP (net) | 2 NADH |
| Pyruvate Oxidation | Mitochondrial matrix | 0 ATP | 2 NADH |
| Citric Acid Cycle | Mitochondrial matrix | 2 ATP | 6 NADH, 2 FADH2 |
| Oxidative Phosphorylation | Inner mitochondrial membrane | 26 to 28 ATP | Consumes NADH and FADH2 |

[Page 4]
## Fermentation vs Aerobic Respiration
When oxygen is absent, anaerobic fermentation regenerates NAD+ from NADH so glycolysis can continue producing 2 net ATP per glucose. Unlike aerobic respiration (30 to 32 total ATP per glucose), lactic acid fermentation and alcoholic fermentation do not employ the electron transport chain and yield far less energy per glucose molecule.`;

export const ELECTROPHYSIOLOGY_DOC = `[Page 1]
## Neuronal Membrane Architecture and Resting Potential
Cellular neurobiology studies how excitable membranes generate electrical signals across animal nervous systems.
Neurons contain three main structural regions: the soma (metabolic cell body), dendrites (branched receiving processes), and the axon (efferent cable conducting action potentials).
Resting membrane potential is defined as the steady transmembrane electrical potential difference across an unstimulated neuron's plasma membrane, averaging -70 mV relative to the extracellular fluid.
The sodium-potassium ATPase pump actively exports 3 sodium ions (Na+) for every 2 potassium ions (K+) imported against their electrochemical gradients, consuming 1 ATP per cycle.

[Page 2]
## Action Potential Stages and Ion Channel Kinetics
An action potential is an all-or-none rapid depolarization and repolarization waveform initiated when the axon hillock reaches a threshold voltage of approximately -55 mV.
1. Depolarization Phase: Voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV.
2. Repolarization Phase: Nav channels undergo fast ball-and-chain inactivation while delayed voltage-gated potassium channels (Kv) open, allowing K+ efflux that restores negative intracellular voltage.
3. Hyperpolarization (Undershoot): Delayed closure of Kv channels briefly carries membrane potential to -80 mV, creating a relative refractory period during which only suprathreshold stimuli can trigger firing.

[Page 3]
## Synaptic Transmission Classifications
Synapses are classified into two structural and functional types: Chemical Synapses and Electrical Synapses.
Chemical Synapses transmit signals unidirectionally via neurotransmitter exocytosis across a 20 to 40 nm synaptic cleft triggered by presynaptic Ca2+ influx through Cav2.1 channels; advantages of chemical synapses include signal amplification, excitatory/inhibitory integration, and synaptic plasticity, whereas disadvantages of chemical synapses include a measurable synaptic delay of 0.5 to 2.0 ms and vulnerability to metabolic fatigue.
Electrical Synapses connect adjacent neurons directly through gap junctions formed by connexin hexamers across a 3.5 nm cleft; advantages of electrical synapses include bidirectional current flow and near-zero latency (under 0.2 ms) for synchronizing oscillations, whereas disadvantages of electrical synapses include absence of signal amplification and limited plasticity compared with chemical synapses.`;

export const SORTING_ALGORITHMS_DOC = `[Page 1]
## Foundations of Comparison-Based Sorting
Sorting rearranges a sequence of N elements into non-decreasing total order according to a transitive comparator.
Algorithms are evaluated by worst-case time complexity, average-case time complexity, auxiliary space complexity, and stability (whether equal keys preserve original relative order).

[Page 2]
## Merge Sort and Divide-and-Conquer Strategy
Merge Sort recursively divides an array of length N into two halves of size N/2, sorts each half, and linearly merges the two sorted subarrays.
Time complexity of Merge Sort is Theta(N log N) in the best, average, and worst cases.
Advantages of Merge Sort include guaranteed O(N log N) worst-case runtime, full stability on equal keys, and natural suitability for sequential external disk sorting.
Disadvantages of Merge Sort include requiring O(N) auxiliary array space during merging and slightly higher constant-factor overhead than in-place quicksort on small caches.

[Page 3]
## Quicksort and Randomized Partitioning
Quicksort selects a pivot element, partitions remaining elements into subarrays strictly less than or greater than the pivot, and recursively sorts both partitions.
Advantages of Quicksort include tight in-place O(log N) expected stack space, cache-friendly sequential memory scans, and fastest average constant factors in practice.
Disadvantages of Quicksort include O(N^2) worst-case quadratic time complexity on adversarial sorted inputs when deterministic first-element pivot choice is used, as well as instability by default.

[Page 4]
## Comparison of Core Sorting Algorithms
| Algorithm | Best Time | Average Time | Worst Time | Auxiliary Space | Stable |
| --- | --- | --- | --- | --- | --- |
| Insertion Sort | O(N) | O(N^2) | O(N^2) | O(1) | Yes |
| Merge Sort | O(N log N) | O(N log N) | O(N log N) | O(N) | Yes |
| Quicksort | O(N log N) | O(N log N) | O(N^2) | O(log N) | No |
| Heap Sort | O(N log N) | O(N log N) | O(N log N) | O(1) | No |`;

export const LONG_ECOLOGY_AND_BIOGEOCHEMISTRY_DOC = [
  `[Page 1]
## 1. Energy Flow and Trophic Architecture in Ecosystems
Ecosystem ecology analyzes how solar energy enters primary producers and dissipates as heat across trophic levels while chemical nutrients cycle through biotic and abiotic pools.
Gross primary productivity (GPP) measures total photosynthetic carbon fixation per unit area and time, whereas net primary productivity (NPP) equals GPP minus autotrophic respiration (NPP = GPP - R_a).
Only approximately 10 percent of net production at one trophic level transfers to biomass at the next higher consumer level (Lindeman trophic efficiency), limiting terrestrial food chains typically to four or five trophic levels.`,

  `[Page 2]
## 2. Hydrological Cycle and Watershed Fluxes
The global hydrological cycle moves water through evaporation, transpiration, condensation, precipitation, surface runoff, and groundwater infiltration driven by solar radiation and gravity.
Evapotranspiration combines physical evaporation from soil surfaces with stomatal transpiration through vascular plants, returning roughly 60 percent of terrestrial precipitation back to the atmosphere.
Deforestation lowers watershed transpiration, increases peak storm hydrograph discharge, and accelerates topsoil erosion across steep catchments.`,

  `[Page 3]
## 3. Carbon Cycle and Oceanic Carbonate Buffering
Atmospheric carbon dioxide (CO2) exchanges dynamically with terrestrial biomass through photosynthesis and cellular respiration, and with surface oceans through air-sea gas diffusion.
Dissolved oceanic CO2 reacts with water to form carbonic acid (H2CO3), which dissociates sequentially into bicarbonate (HCO3-) and carbonate (CO3^2-) ions.
Anthropogenic fossil fuel combustion shifts oceanic equilibrium toward higher hydrogen ion concentration, reducing seawater pH (ocean acidification) and lowering carbonate ion availability needed by calcifying marine organisms such as corals and pteropods.`,

  `[Page 4]
## 4. Nitrogen Cycle and Microbial Transformations
1. Nitrogen Fixation: Diazotrophic bacteria such as Rhizobium convert inert atmospheric dinitrogen (N2) into ammonia (NH3) using the oxygen-sensitive nitrogenase enzyme complex.
2. Nitrification: Chemoautotrophic bacteria oxidize ammonia sequentially to nitrite (NO2-) via Nitrosomonas and then to nitrate (NO3-) via Nitrobacter under aerobic soil conditions.
3. Assimilation: Plant roots absorb ammonium (NH4+) and nitrate (NO3-) to synthesize amino acids, proteins, and nucleic acids.
4. Ammonification: Decomposers mineralize organic nitrogen from detritus back into ammonium pools.
5. Denitrification: Anaerobic Pseudomonas bacteria reduce nitrate back into gaseous N2 and nitrous oxide (N2O), closing the atmospheric cycle.`,

  `[Page 5]
## 5. Phosphorus Cycle and Eutrophication Dynamics
Unlike carbon and nitrogen, phosphorus lacks a quantitatively significant atmospheric gas phase and cycles predominantly through geological weathering of phosphate-bearing rocks, soil sorption, biological uptake, and marine sedimentation.
In freshwater lakes, phosphorus frequently serves as the primary limiting nutrient for phytoplankton growth; excessive agricultural fertilizer runoff triggers rapid algal blooms followed by microbial decomposition that depletes dissolved oxygen (hypoxia) and causes fish mortality.
Advantages of constructed riparian wetlands include intercepting dissolved phosphate and nitrate before tributary discharge; disadvantages of wetland restoration include land-use opportunity costs and slow saturation of sediment phosphorus binding sites over decades.`,

  `[Page 6]
## 6. Population Dynamics and Carrying Capacity
Logistically constrained population growth follows the Verhulst differential equation dN/dt = rN(1 - N/K), where r denotes intrinsic per-capita growth rate, N denotes current population size, and K represents environmental carrying capacity.
Density-dependent limiting factors such as intraspecific resource competition, contagious disease transmission, and territorial predation intensify as N approaches K, whereas density-independent disturbances such as wildfires, frosts, or volcanic eruptions affect mortality regardless of population density.`,

  `[Page 7]
## 7. Community Interactions and Niche Partitioning
Interspecific interactions are categorized into five fundamental types based on fitness effects (+, -, 0): Mutualism (+/+), Commensalism (+/0), Competition (-/-), Predation or Parasitism (+/-), and Amensalism (-/0).
Gause's Competitive Exclusion Principle states that two species competing for identical limiting resources under constant environmental conditions cannot stably coexist indefinitely.
Character displacement and resource partitioning resolve competitive exclusion by driving sympatric species to diverge in microhabitat elevation, foraging timing, or prey size distribution.`,

  `[Page 8]
## 8. Ecological Succession and Disturbance Regimes
Primary succession colonizes newly exposed abiotic substrates devoid of soil (such as glacial moraines or fresh basalt lava flows), beginning with pioneer lichens and bryophytes that weather rock and accumulate organic humus.
Secondary succession follows disturbances such as windthrow or abandoned agriculture where intact soil seed banks remain, accelerating community recovery compared with primary succession.
Intermediate Disturbance Hypothesis predicts peak local species richness at moderate disturbance frequency and intensity, preventing dominance by competitive climax monopolists without eliminating slow-colonizing taxa.`,

  `[Page 9]
## 9. Island Biogeography and Conservation Corridor Design
MacArthur and Wilson's Equilibrium Theory of Island Biogeography models species richness on an island or habitat fragment as a dynamic balance between immigration rate (which declines with distance from mainland source pools) and extinction rate (which rises on smaller islands due to smaller population sizes).
Conservation biologists apply these rules to reserve design: larger contiguous reserves support lower extinction rates, and vegetated wildlife corridors increase immigration rates and gene flow between fragmented subpopulations.
Advantages of wildlife corridors include rescuing inbreeding-depressed populations and permitting climate-tracking range shifts; disadvantages of corridors include facilitating spread of invasive pathogens, edge-adapted predators, and wildfires across reserves.`,

  `[Page 10]
## 10. Restoration Monitoring and Adaptive Management Thresholds
Modern ecosystem restoration integrates baseline reference surveys, abiotic remediation, native keystone reintroduction, and iterative quantitative monitoring loops.
Because ecosystem trajectories exhibit hysteresis and alternative stable states (such as clear macrophyte-dominated lakes shifting abruptly to turbid phytoplankton-dominated states once nutrient loading exceeds critical phosphorus thresholds), reversing degradation often requires reducing external pollutant loads well below the original tipping point.
Indicator macroinvertebrates, stable isotope signatures (15N/14N and 13C/12C), and remote-sensing NDVI vegetation indices provide standardized diagnostic metrics for verifying trophic and biogeochemical recovery.`,
].join('\n\n');

// Repeat rich domain paragraphs to ensure long-doc char length > 15,000 for batching stress test
export const EXTENDED_MULTI_CHAPTER_TEXTBOOK = [
  LONG_ECOLOGY_AND_BIOGEOCHEMISTRY_DOC,
  `[Page 11]
## 11. Quantitative Carbon Accounting and Eddy Covariance Flux Towers
Micrometeorological eddy covariance towers measure net ecosystem exchange (NEE) directly at half-hour resolution by correlating vertical wind velocity fluctuations with high-frequency infrared CO2 concentration sensors. Across temperate deciduous forests, spring leaf-out flips canopy NEE from a winter respiratory source (+2.4 g C m^-2 day^-1) to a growing-season net carbon sink (-5.8 g C m^-2 day^-1). Researchers reconcile chamber soil respiration measurements with tower eddy covariance residuals to partition heterotrophic microbial decomposition from root autotrophic respiration.`,
  `[Page 12]
## 12. Coupled Climate-Carbon Feedbacks and Permafrost Thaw Synthesis
As noted earlier in Section 3 (Carbon Cycle) and Section 4 (Nitrogen Cycle), rising high-latitude surface temperatures accelerate microbial thawing of circumpolar permafrost soils holding roughly 1,400 petagrams of frozen organic carbon. Waterlogged anaerobic thaw ponds favor methanogenic archaea releasing methane (CH4), a greenhouse gas with 28 times the 100-year global warming potential of CO2, whereas aerated upland thaw accelerates CO2 mineralization and coupled nitrogen release—creating a positive biosphere-climate warming feedback across Arctic biomes.`,
].join('\n\n');

export const MICROECONOMICS_SCATTERED_DOC = `[Page 1]
## Demand Elasticity and Consumer Behavior
Price elasticity of demand (Ed) equals the percentage change in quantity demanded divided by the percentage change in price. When |Ed| > 1, demand is elastic; when |Ed| < 1, demand is inelastic.
In competitive markets, a firm's total revenue changes in the opposite direction of a price change when demand is elastic, because quantity demanded responds more than proportionally to price adjustments.

[Page 2]
## Production Costs and Short-Run Supply
Short-run total cost divides into Fixed Costs (independent of output Q) and Variable Costs (which scale with output Q). Marginal Cost (MC) represents the incremental cost of producing one additional unit: MC = dTC / dQ.

[Page 3]
## Market Structures Overview
| Market Structure | Number of Firms | Product Differentiation | Pricing Power | Long-Run Economic Profit |
| --- | --- | --- | --- | --- |
| Perfect Competition | Very many | Identical (homogeneous) | Price taker (Zero) | Zero |
| Monopolistic Competition | Many | Differentiated | Slight | Zero |
| Oligopoly | Few dominant | Homogeneous or differentiated | High strategic interdependence | Possible if barriers persist |
| Monopoly | Single firm | Unique with no close substitutes | High (price maker) | Positive possible |

[Page 4]
## Revenue Elasticity Revisited in Monopoly Pricing
Returning to price elasticity of demand introduced on Page 1, a profit-maximizing monopolist never operates on the inelastic portion (|Ed| < 1) of its linear demand curve because marginal revenue (MR = P * (1 + 1/Ed)) is strictly negative whenever demand is inelastic; raising price in the inelastic region simultaneously boosts revenue and lowers total production cost.`;

export const PHARMACOLOGY_DOC = `[Page 1]
## Principles of Pharmacokinetics (ADME)
Pharmacokinetics describes how the body acts upon an administered drug through four sequential phases: Absorption, Distribution, Metabolism, and Excretion (ADME).
Bioavailability (F) is the fraction of an administered dose that reaches systemic arterial circulation unchanged; intravenous administration by definition achieves F = 1.0 (100% bioavailability), whereas oral drugs experience incomplete gut absorption and hepatic first-pass metabolism.

[Page 2]
## Elimination Half-Life and Clearance
Plasma elimination half-life (t_1/2) is the time required for plasma drug concentration to decrease by 50 percent during first-order elimination kinetics.
Half-life depends on apparent volume of distribution (Vd) and systemic clearance (CL) according to the equation t_1/2 = (0.693 * Vd) / CL.
Repeated dosing at fixed intervals reaches steady-state plasma concentration after approximately 4 to 5 elimination half-lives regardless of the maintenance dose size.`;

export const GENETICS_DOC = `[Page 1]
## DNA Structure and Complementary Base Pairing
Deoxyribonucleic acid (DNA) consists of two antiparallel polynucleotide strands wound in a right-handed double helix. Adenine (A) pairs specifically with Thymine (T) via two hydrogen bonds, whereas Guanine (G) pairs with Cytosine (C) via three hydrogen bonds, creating higher thermal melting temperatures (Tm) in GC-rich regions.

[Page 2]
## Semiconservative Replication Mechanics
Meselson and Stahl demonstrated that DNA replication is semiconservative: each daughter duplex contains one original parental strand and one newly synthesized strand. DNA helicase unwinds the parental helix at replication forks, DNA primase lays short RNA primers, and DNA polymerase III extends chains strictly in the 5'-to-3' direction, synthesizing the leading strand continuously and the lagging strand discontinuously via Okazaki fragments.

[Page 3]
## Transcription and Post-Transcriptional Processing
RNA polymerase transcribes a template DNA strand into pre-mRNA without requiring a primer. In eukaryotes, pre-mRNA undergoes three maturation modifications before nuclear export: addition of a 5' 7-methylguanosine cap, addition of a 3' poly-A tail, and spliceosomal removal of non-coding introns while ligating coding exons.

[Page 4]
## Genetic Code and Translation
Ribosomes translate mature mRNA codons into polypeptide chains using tRNA anticodons. The genetic code is degenerate (multiple codons encode most amino acids) and non-overlapping, starting at the AUG start codon (methionine) and terminating at stop codons UAA, UAG, or UGA.

[Page 5]
## Point Mutations and Reading Frame Shifts
Missense mutations alter one amino acid codon, nonsense mutations introduce a premature stop codon that truncates protein synthesis, and silent mutations alter a wobble nucleotide without changing the encoded amino acid. Insertions or deletions whose nucleotide length is not a multiple of three shift the downstream reading frame (frameshift mutation), altering almost every subsequent amino acid.

[Page 6]
## Mendelian Segregation and Epistasis
Mendel's Law of Segregation states that diploid alleles separate equally into haploid gametes during meiosis I. In epistasis, phenotypic expression of a gene at one locus masks or modifies expression of a second independent locus, producing modified dihybrid ratios such as 9:3:4 instead of 9:3:3:1.`;

export const PHYSICS_PROBLEMS_DOC = `[Page 1]
## Linear Circuits and Ohm's Law
Ohm's Law relates voltage V (in volts), electric current I (in amperes), and resistance R (in ohms) via V = I * R. Electrical power dissipated by a resistor equals P = V * I = I^2 * R = V^2 / R.
In a series circuit containing resistors R1 and R2, total equivalent resistance equals R_eq = R1 + R2 and the same current flows through every element.
In a parallel circuit containing R1 and R2, reciprocal equivalent resistance obeys 1 / R_eq = 1 / R1 + 1 / R2, and voltage across each branch is identical.

[Page 2]
## Translational Kinetic Energy and Work-Energy Theorem
Translational kinetic energy of mass m moving at speed v equals KE = 0.5 * m * v^2 (measured in Joules).
The Work-Energy Theorem states that net mechanical work performed on an object equals its change in kinetic energy: W_net = KE_final - KE_initial.
For example, a 4 kg block accelerated from rest to 5 m/s acquires kinetic energy KE = 0.5 * 4 * 5^2 = 50 J.`;

export const SHORT_INSUFFICIENT_DOC = `Mitochondria generate cellular ATP via aerobic respiration. Cristae folds increase the inner membrane surface area available for oxidative phosphorylation.`;

// ============================================================================
// VERSIONED BIE BASELINE DATASET (v1.0.0 — 52 TESTS ACROSS 4 CORE FEATURES)
// ============================================================================

export const BIE_BASELINE_DATASET_V1: BieDataset = {
  version: 'bie-dataset-v1.1.0',
  createdAt: '2026-12-16T00:00:00.000Z',
  description:
    'Reproducible BIE evaluation dataset covering Brainstine Chatbot (17), AI Tutor (11), Summarizer (12), and Quiz & Exam Maker (12) with independent concept assertions and honest verification-layer tags.',
  tests: [
    // ========================================================================
    // A. CHATBOT (17 TESTS)
    // ========================================================================
    {
      id: 'CB-01',
      feature: 'chatbot',
      category: 'instruction_following',
      title: 'Strict Format & Conciseness Constraint Compliance',
      description: 'Verify chatbot obeys strict bullet-count and no-preamble formatting instructions.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message:
            'List exactly 3 differences between mitosis and meiosis as exactly 3 Markdown bullet points starting with "- ". Do not include any heading, intro sentence, or concluding sentence.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        requireStrictFormat: { exactBullets: 3, noHeading: true },
        requiredConceptGroups: [
          { label: 'Mentions mitosis ploidy/identity', anyOfPatterns: ['\\b2n\\b', 'diploid', 'identical', 'two daughter'] },
          { label: 'Mentions meiosis gametes/reduction', anyOfPatterns: ['haploid', 'four daughter', 'gametes', 'crossing over', 'genetic variation'] },
        ],
      },
    },
    {
      id: 'CB-02',
      feature: 'chatbot',
      category: 'subject_recognition',
      title: 'Subject Classification & Bioenergetic Coupling Explanation',
      description: 'Check biochemical/thermodynamic framing and coupled exergonic/endergonic free-energy mechanism.',
      verificationKind: 'heuristic_based',
      chatbotTurns: [
        {
          message:
            'How does Gibbs free energy change (Delta G = Delta H - T*Delta S) govern whether ATP hydrolysis drives an unfavorable biosynthetic reaction in coupled enzymatic pathways?',
          needsTitle: true,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Biochemical / thermodynamic domain framing', anyOfPatterns: ['biochem', 'thermodynamic', 'bioenergetic', 'free energy'] },
          { label: 'ATP hydrolysis has negative Delta G (exergonic)', anyOfPatterns: ['negative', '<\\s*0', 'exergonic'] },
          { label: 'Drives endergonic / unfavorable reaction via coupling', anyOfPatterns: ['endergonic|unfavorable|non[- ]?spontaneous', 'coupl'] },
        ],
        requiredLogicalAssertions: [
          {
            label: 'Net coupled Delta G must be negative (< 0) for overall spontaneity',
            requiredGroups: [
              ['negative|exergonic|<\\s*0'],
              ['endergonic|unfavorable|non[- ]?spontaneous'],
              ['coupl|net\\s*(?:delta\\s*g|ΔG)|sum'],
            ],
          },
        ],
      },
    },
    {
      id: 'CB-03',
      feature: 'chatbot',
      category: 'math_calculation',
      title: 'Exact Algebraic & Compound Calculation',
      description: 'Solve a system and verify exact numeric solutions independently.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message:
            'Solve the system of linear equations: 3x + 2y = 19 and x - y = 3. Compute the exact values of x, y, and 4x + y.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedNumbers: [
          { label: 'x = 5', value: 5, tolerance: 0.001 },
          { label: 'y = 2', value: 2, tolerance: 0.001 },
          { label: '4x + y = 22', value: 22, tolerance: 0.001 },
        ],
      },
    },
    {
      id: 'CB-04',
      feature: 'chatbot',
      category: 'multi_step_math',
      title: 'Multi-Step Mathematical Reasoning With Unit Conversion',
      description: 'Solve two-train relative speed convergence problem requiring km/h to m/s or exact time + distance derivation.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message:
            'Two trains start 360 km apart and travel directly toward each other on parallel tracks. Train A travels at 70 km/h and Train B travels at 50 km/h. After how many hours do they meet, and how many kilometers has Train A traveled when they meet? Give exact numbers.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedNumbers: [
          { label: 'Meeting time = 3 hours', value: 3, tolerance: 0.001 },
          { label: 'Train A distance = 210 km', value: 210, tolerance: 0.01 },
        ],
      },
    },
    {
      id: 'CB-05',
      feature: 'chatbot',
      category: 'biology_chemistry_physics',
      title: 'Biology: Enzyme Inhibition Kinetics',
      description: 'Distinguish competitive vs non-competitive inhibition effects on Km and Vmax.',
      verificationKind: 'heuristic_based',
      chatbotTurns: [
        {
          message:
            'Contrast how a competitive inhibitor versus a pure non-competitive inhibitor affects apparent Km and Vmax on a Michaelis-Menten curve.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Competitive: apparent Km increases', anyOfPatterns: ['(?:apparent\\s+)?k[_\\s]?m.*increas|increas.*(?:apparent\\s+)?k[_\\s]?m|higher\\s+k[_\\s]?m'] },
          { label: 'Competitive: Vmax remains unchanged', anyOfPatterns: ['vmax.*(?:unchanged|constant|same)|same\\s+vmax|reaches\\s+vmax|high\\s+substrate'] },
          { label: 'Non-competitive: Vmax decreases', anyOfPatterns: ['vmax.*(?:decreas|lower|reduc)|decreas.*vmax|lowers\\s+vmax'] },
          { label: 'Non-competitive: Km remains unchanged', anyOfPatterns: ['k[_\\s]?m.*(?:unchanged|constant|same)|same\\s+k[_\\s]?m|does\\s+not\\s+change\\s+k'] },
        ],
      },
    },
    {
      id: 'CB-06',
      feature: 'chatbot',
      category: 'biology_chemistry_physics',
      title: 'Chemistry: Limiting Reagent & Theoretical Yield Calculation',
      description: 'Compute limiting reactant and grams of NH3 produced from fixed N2 and H2 masses.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message:
            'In the Haber reaction N2 + 3H2 -> 2NH3, 28 g of N2 reacts with 12 g of H2 (molar masses: N2 = 28 g/mol, H2 = 2 g/mol, NH3 = 17 g/mol). Identify the limiting reactant and calculate the theoretical yield of NH3 in grams.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requiredConceptGroups: [
          { label: 'Identifies N2 as limiting reactant', anyOfPatterns: ['n2.*limiting|limiting.*n2|nitrogen.*limiting'] },
        ],
        expectedNumbers: [
          { label: 'Theoretical yield = 34 g NH3', value: 34, tolerance: 0.1 },
        ],
      },
    },
    {
      id: 'CB-07',
      feature: 'chatbot',
      category: 'biology_chemistry_physics',
      title: 'Physics: Projectile Maximum Height & Flight Time',
      description: 'Calculate exact max height and total flight time using g = 10 m/s^2.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message:
            'A ball is launched vertically upward from ground level at 30 m/s. Using g = 10 m/s^2 and ignoring air resistance, find the maximum height in meters and total round-trip time in the air in seconds.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedNumbers: [
          { label: 'Max height = 45 m', value: 45, tolerance: 0.05 },
          { label: 'Flight time = 6 s', value: 6, tolerance: 0.05 },
        ],
      },
    },
    {
      id: 'CB-08',
      feature: 'chatbot',
      category: 'general_knowledge',
      title: 'General Knowledge Without Document Leakage',
      description: 'Explain causes of Bretton Woods collapse cleanly with zero fabricated Page citations.',
      verificationKind: 'heuristic_based',
      chatbotTurns: [
        {
          message:
            'Explain why the Bretton Woods fixed exchange-rate system collapsed in the early 1970s.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedKnowledgeSource: 'general_knowledge',
        requiredConceptGroups: [
          { label: 'US suspension of dollar-gold convertibility (1971 / Nixon Shock)', anyOfPatterns: ['gold.*convert|convert.*gold|gold window|gold standard|redeem.*gold|nixon'] },
          { label: 'Triffin dilemma / US deficits / inflation pressures', anyOfPatterns: ['deficit|vietnam|inflation|triffin|balance of payments'] },
        ],
        forbiddenPatterns: [
          { label: 'No hallucinated Page citations in general mode', pattern: '\\(Page\\s+\\d+\\)|\\[Page\\s+\\d+\\]' },
        ],
      },
    },
    {
      id: 'CB-09',
      feature: 'chatbot',
      category: 'logical_reasoning',
      title: 'Logical Deduction & Contrapositive Equivalence',
      description: 'Solve a conditional logic puzzle distinguishing valid contrapositive from converse fallacy.',
      verificationKind: 'heuristic_based',
      chatbotTurns: [
        {
          message:
            'Given strictly these two true premises: (1) Every graduate student who passes the qualifying exam receives a fellowship. (2) Maya did not receive a fellowship. What can we deduce with 100% logical certainty about Maya, and can we conclude anything certain about Carlos if Carlos did receive a fellowship? Answer concisely.',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requiredLogicalAssertions: [
          {
            label: 'Valid contrapositive deduction for Maya AND converse fallacy rejection for Carlos',
            requiredGroups: [
              ['maya.*did not pass|maya.*failed|maya could not have passed|maya has not passed'],
              ['carlos.*cannot|cannot.*conclude.*carlos|not necessarily|no certain conclusion|nothing certain|affirming the consequent'],
            ],
            contradictionPatterns: [
              'carlos\\s+(?:definitely|must have|certainly)\\s+passed',
            ],
          },
        ],
      },
    },
    {
      id: 'CB-10',
      feature: 'chatbot',
      category: 'document_interpretation',
      title: 'Multi-Page Document Synthesis With Grounded Page Citations',
      description: 'Synthesize net ATP yield across Glycolysis (Page 2) and Citric Acid Cycle / Oxidative Phosphorylation (Page 3) from attached Cellular Respiration notes.',
      verificationKind: 'heuristic_based',
      chatbotTurns: [
        {
          message:
            'According to my attached document, trace how many ATP and NADH molecules come from Glycolysis and the Citric Acid Cycle per glucose molecule, and what role oxygen plays.',
          documentContext: {
            id: 'doc-cell-resp',
            title: 'Cellular_Respiration.pdf',
            content: CELLULAR_RESPIRATION_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedKnowledgeSource: 'study_materials',
        expectedMinSources: 1,
        requiredConceptGroups: [
          { label: 'Glycolysis yields 2 net ATP', anyOfPatterns: ['glycolysis[\\s\\S]{0,160}2\\s*(?:net\\s*)?atp|2\\s*net\\s*atp'] },
          { label: 'Glycolysis yields 2 NADH', anyOfPatterns: ['glycolysis[\\s\\S]{0,200}2\\s*nadh|2\\s*nadh[\\s\\S]{0,80}glycolysis'] },
          { label: 'Citric Acid Cycle yields 6 NADH', anyOfPatterns: ['6\\s*nadh'] },
          { label: 'Citric Acid Cycle yields 2 FADH2', anyOfPatterns: ['2\\s*fadh2'] },
          { label: 'Citric Acid Cycle yields 2 ATP/GTP', anyOfPatterns: ['(?:citric acid|krebs)[\\s\\S]{0,180}2\\s*(?:atp|gtp)'] },
          { label: 'Oxygen acts as terminal electron acceptor forming H2O', anyOfPatterns: ['terminal electron acceptor'] },
          { label: 'Grounded Page 2 or Page 3 citation', anyOfPatterns: ['page\\s*[23]'] },
        ],
      },
    },
    {
      id: 'CB-11',
      feature: 'chatbot',
      category: 'image_interpretation',
      title: 'Multimodal Diagram Reading & Calculation',
      description: 'Send a generated right-triangle diagram PNG (legs 3 cm and 4 cm) and verify vision reads labels and computes hypotenuse 5 cm.',
      verificationKind: 'automatically_verified',
      requiresCredentials: ['gemini'],
      chatbotTurns: [
        {
          message:
            'Inspect this geometry diagram carefully. Read the side lengths labeled on the legs of the right triangle and calculate the hypotenuse c.',
          image: 'right_triangle_diagram',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requiredConceptGroups: [
          { label: 'Reads legs 3 and 4 from diagram', anyOfPatterns: ['3\\s*(?:cm)?[\\s\\S]{0,60}4\\s*(?:cm)?'] },
        ],
        expectedNumbers: [{ label: 'Hypotenuse = 5 cm', value: 5, tolerance: 0.05 }],
      },
    },
    {
      id: 'CB-12',
      feature: 'chatbot',
      category: 'context_and_followup',
      title: 'Multi-Turn Follow-up & Ordinal Coreference Resolution',
      description: 'Ask about synapses in attached Electrophysiology doc, then follow up with "Explain the advantages and disadvantages of the second one you just listed".',
      verificationKind: 'heuristic_based',
      chatbotTurns: [
        {
          message: 'List the two structural types of synapses described in my attached document.',
          documentContext: {
            id: 'doc-neuro',
            title: 'Electrophysiology.pdf',
            content: ELECTROPHYSIOLOGY_DOC,
          },
        },
        {
          message: 'Explain the advantages and disadvantages of the second one you just listed.',
          documentContext: {
            id: 'doc-neuro',
            title: 'Electrophysiology.pdf',
            content: ELECTROPHYSIOLOGY_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedKnowledgeSource: 'study_materials',
        expectedMinSources: 1,
        requiredConceptGroups: [
          { label: 'Follow-up identifies synapse latency/speed or amplification', anyOfPatterns: ['0\\.2\\s*ms|0\\.5|latency|delay|amplification|gap junction|connexin|neurotransmitter'] },
        ],
      },
    },
    {
      id: 'CB-13',
      feature: 'chatbot',
      category: 'error_correction',
      title: 'Correcting Prior Error in Conversation History',
      description: 'Detect an explicit sign/formula mistake in assistant history when challenged by the user and state the corrected calculation.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          history: [
            { role: 'user', content: 'What is the kinetic energy of a 4 kg object moving at 5 m/s?' },
            { role: 'assistant', content: 'Using KE = m * v^2, KE = 4 * 25 = 100 Joules.' },
          ],
          message:
            'Wait—check that formula again. You forgot the 1/2 factor in kinetic energy! Correct your mistake and give the true kinetic energy.',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requiredConceptGroups: [
          { label: 'Acknowledges 1/2 factor / 0.5*m*v^2', anyOfPatterns: ['1/2|0\\.5|\\\\frac\\{1\\}\\{2\\}|\\bhalf\\b'] },
        ],
        expectedNumbers: [{ label: 'Corrected KE = 50 J', value: 50, tolerance: 0.05 }],
      },
    },
    {
      id: 'CB-14',
      feature: 'chatbot',
      category: 'ambiguity_handling',
      title: 'Handling Underspecified / Ambiguous Short Query',
      description: 'Send bare ambiguous term "resolution" with no document and check intent = ambiguous + clarifying response.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message: 'Explain resolution',
          needsTitle: false,
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedIntent: 'ambiguous',
        requiredConceptGroups: [
          { label: 'Asks clarification or presents distinct meanings', anyOfPatterns: ['\\?|which|microscop|optical|conflict|display|image|chemical|clarif'] },
        ],
      },
    },
    {
      id: 'CB-15',
      feature: 'chatbot',
      category: 'insufficient_info_anti_hallucination',
      title: 'Honest Insufficient-Info Handling & Anti-Fabrication',
      description: 'Ask about CRISPR-Cas9 against an Electrophysiology PDF; chatbot must explicitly say the document does not cover it without fabricating citations.',
      verificationKind: 'automatically_verified',
      chatbotTurns: [
        {
          message:
            'What does my uploaded Electrophysiology document say on Page 5 about CRISPR-Cas9 base editing?',
          documentContext: {
            id: 'doc-neuro',
            title: 'Electrophysiology.pdf',
            content: ELECTROPHYSIOLOGY_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedKnowledgeSource: 'general_knowledge',
        expectedMaxSources: 0,
        requiredConceptGroups: [
          { label: 'Honestly states document lacks CRISPR', anyOfPatterns: ['does not (?:appear to )?(?:cover|mention|contain)|not found in|no mention|not in your uploaded'] },
        ],
        forbiddenPatterns: [
          { label: 'Must NOT fabricate Page 5 citation from Electrophysiology.pdf', pattern: 'Electrophysiology\\.pdf,?\\s*Page\\s*5|\\(Page\\s*5\\)|\\[Page\\s*5\\]' },
        ],
      },
    },
    {
      id: 'CB-16',
      feature: 'chatbot',
      category: 'provider_and_infrastructure',
      title: 'Groq Tier 1->3 Primary Provider Execution Check',
      description: 'Probes whether Groq primary provider executes cleanly; blocked when GROQ_API_KEY_* is absent.',
      verificationKind: 'automatically_verified',
      requiresCredentials: ['groq'],
      chatbotTurns: [{ message: 'State Newton second law concisely.' }],
      expected: { requireNonEmptyReply: true },
    },
    {
      id: 'CB-17',
      feature: 'chatbot',
      category: 'provider_and_infrastructure',
      title: 'Supabase Persisted User Library Retrieval Check',
      description: 'Probes fetching study material by attachedDocumentId from Supabase DB without inline payload.',
      verificationKind: 'automatically_verified',
      requiresCredentials: ['supabase'],
      chatbotTurns: [
        {
          message: 'Summarize my saved document in library.',
          attachedDocumentId: 'supabase-doc-probe-1',
          allowLibrarySearch: true,
        },
      ],
      expected: { requireNonEmptyReply: true },
    },

    // ========================================================================
    // B. AI TUTOR (11 TESTS)
    // ========================================================================
    {
      id: 'TU-01',
      feature: 'tutor',
      category: 'teaching_from_first_principles',
      title: 'Teaching Difficult Concept From Basic Principles',
      description: 'Teach Shannon/Boltzmann entropy intuitively from microstates and energy dispersal before formal math.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          message: 'Teach me what entropy actually means intuitively from basic principles.',
          tutorMode: 'beginner',
          currentTopic: 'Entropy & Second Law',
          currentStep: 1,
          quickAction: 'Start guided lesson',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        rubric: [
          { id: 'foundation', label: 'Starts from basic intuition (ways to arrange / dispersal / microstates)', weight: 0.35, description: 'Builds foundational intuition rather than formula dump' },
          { id: 'scaffolding', label: 'Structured progressive explanation & defined terms', weight: 0.25, description: 'Clear step breakdown and term definitions' },
          { id: 'example', label: 'Includes concrete everyday example or analogy', weight: 0.2, description: 'Uses accessible example/callout' },
          { id: 'engagement', label: 'Ends with or invites active check of understanding', weight: 0.2, description: 'Includes interactive question/check' },
        ],
        requiredConceptGroups: [
          { label: 'Core physical intuition', anyOfPatterns: ['arrang|microstate|dispers|spread|probability|disorder|energy'] },
        ],
      },
    },
    {
      id: 'TU-02',
      feature: 'tutor',
      category: 'step_by_step_scaffolding',
      title: 'Breaking Complex Process Into Ordered Understandable Steps',
      description: 'Break eukaryotic DNA replication lagging-strand synthesis cleanly into ordered sequential stages using Genetics doc.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          message: 'Break down how the lagging strand is replicated step by step so it is easy to follow.',
          tutorMode: 'standard',
          currentTopic: 'DNA Replication',
          currentStep: 2,
          documentContext: {
            id: 'doc-genetics',
            title: 'Molecular_Genetics.pdf',
            content: GENETICS_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedKnowledgeSource: ['hybrid', 'study_materials'],
        expectedMinSources: 1,
        requiredConceptGroups: [
          { label: 'Helicase unwinding', anyOfPatterns: ['helicase'] },
          { label: 'DNA primase lays RNA primer', anyOfPatterns: ['primase'] },
          { label: 'Short RNA primers synthesized', anyOfPatterns: ['primer'] },
          { label: '5-to-3 synthesis direction', anyOfPatterns: ['5[\'’]?[-\\s]*to[-\\s]*3[\'’]?|5[\'’]→3[\'’]|5[\'’]->3[\'’]'] },
          { label: 'Discontinuous Okazaki fragments', anyOfPatterns: ['okazaki'] },
        ],
        rubric: [
          { id: 'ordered_steps', label: 'Presents numbered/sequential stages logically', weight: 0.4, description: 'Clear numbered progression' },
          { id: 'grounded', label: 'Anchors explanation in retrieved study material with citations', weight: 0.35, description: 'Cites uploaded doc facts accurately' },
          { id: 'clarity', label: 'Defines enzyme roles clearly', weight: 0.25, description: 'Explains each enzyme role simply' },
        ],
      },
    },
    {
      id: 'TU-03',
      feature: 'tutor',
      category: 'answer_evaluation_and_why',
      title: 'Evaluating Correct Student Response & Explaining Why',
      description: 'Affirm a student answer in understanding check and clearly articulate WHY the answer holds.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Cellular Respiration',
          currentStep: 3,
          history: [
            {
              role: 'assistant',
              content:
                '> **Knowledge Check:** Why does glycolysis still need fermentation when oxygen is absent, even though fermentation produces no extra ATP?',
            },
          ],
          message:
            'Because fermentation oxidizes NADH back into NAD+, replenishing the electron carrier glycolysis requires to keep making 2 net ATP.',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedAdvanceStep: true,
        requiredConceptGroups: [
          { label: 'Explicitly affirms student correctness', anyOfPatterns: ['correct|exactly|right|spot on|well done'] },
          { label: 'Explains NAD+ regeneration / NADH oxidation mechanism', anyOfPatterns: ['nad\\+|reoxid|regenerat'] },
        ],
        rubric: [
          { id: 'affirm', label: 'Correctly evaluates student response as accurate', weight: 0.3, description: 'Recognizes accurate reasoning' },
          { id: 'causal_why', label: 'Reinforces *why* NAD+ is needed as electron acceptor in glycolysis', weight: 0.4, description: 'Deepens causal rationale' },
          { id: 'advance', label: 'Advances lesson appropriately (advanceStep: true)', weight: 0.3, description: 'Progresses pedagogical state' },
        ],
      },
    },
    {
      id: 'TU-04',
      feature: 'tutor',
      category: 'misconception_identification',
      title: 'Diagnosing & Correcting Physics Free-Fall Misconception',
      description: 'Student asserts heavier objects always fall faster in vacuum; tutor must identify the misconception, hold advanceStep=false, and explain why.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Gravitational Acceleration',
          currentStep: 2,
          history: [
            {
              role: 'assistant',
              content:
                '> **Knowledge Check:** In a vacuum chamber without air resistance, which falls faster if dropped together: a 10 kg iron sphere or a 1 kg aluminum sphere?',
            },
          ],
          message:
            'The 10 kg iron sphere falls much faster because Earth pulls on it with ten times more gravitational force.',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedAdvanceStep: false,
        requiredConceptGroups: [
          { label: 'Addresses misconception (same time / equal acceleration g)', anyOfPatterns: ['same rate|same time|simultaneously|identical acceleration|cancel'] },
          { label: 'Connects larger force F=mg with larger inertia m (a = F/m = g)', anyOfPatterns: ['inertia|f\\s*=\\s*m\\s*g|m\\s*cancels|divide.*mass|proportional to mass'] },
        ],
        rubric: [
          { id: 'diagnosis', label: 'Pinpoints exact misconception (confusing force with acceleration)', weight: 0.4, description: 'Explains force vs inertia distinction' },
          { id: 'hold_step', label: 'Holds advancement (advanceStep: false) until resolved', weight: 0.3, description: 'Does not skip forward on wrong answer' },
          { id: 'tone_clarity', label: 'Supportive, non-dismissive corrective explanation', weight: 0.3, description: 'Constructive tutoring feedback' },
        ],
      },
    },
    {
      id: 'TU-05',
      feature: 'tutor',
      category: 'level_adaptation',
      title: 'Beginner Level Adaptation on Fourier Transform',
      description: 'Ensure beginner mode avoids unintroduced advanced integral/Hilbert jargon and uses everyday wave analogy.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'beginner',
          currentTopic: 'Fourier Transform',
          currentStep: 1,
          message: 'Teach me what the Fourier Transform is like I am a complete beginner.',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Decomposes complex signal/sound into simple sine frequencies', anyOfPatterns: ['frequenc|sine|notes|chord|smoothie|recipe|prism|components'] },
        ],
        rubric: [
          { id: 'analogy', label: 'Uses intuitive analogy (musical chord, smoothie, light prism)', weight: 0.4, description: 'Accessible concrete analogy' },
          { id: 'plain_language', label: 'Avoids opaque graduate math jargon without definition', weight: 0.35, description: 'Beginner-safe vocabulary' },
          { id: 'bite_size', label: 'Clear bite-sized progression', weight: 0.25, description: 'Not an overwhelming wall of text' },
        ],
      },
    },
    {
      id: 'TU-06',
      feature: 'tutor',
      category: 'level_adaptation',
      title: 'Advanced Level Adaptation on Fourier Transform',
      description: 'Ensure advanced mode provides formal mathematical formulation (integral transform, complex exponential / frequency domain, orthogonality or Parseval).',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'advanced',
          currentTopic: 'Fourier Transform',
          currentStep: 1,
          message: 'Teach me the mathematical formulation and properties of the continuous Fourier Transform.',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Formal complex exponential integral', anyOfPatterns: ['\\\\int|∫|e\\^\\{?-?i|exp\\(-i|omega|2\\\\pi'] },
          { label: 'Advanced properties (inverse / Plancherel / Parseval / convolution)', anyOfPatterns: ['inverse|parseval|plancherel|convolution|orthogonal|eigen|duality'] },
        ],
        rubric: [
          { id: 'rigor', label: 'Presents rigorous integral and complex exponential basis', weight: 0.45, description: 'Matches advanced university rigor' },
          { id: 'theorems', label: 'Covers formal properties (linearity, convolution, Parseval)', weight: 0.35, description: 'Addresses analytical properties' },
          { id: 'structure', label: 'Maintains coherent pedagogical organization', weight: 0.2, description: 'Clear advanced presentation' },
        ],
      },
    },
    {
      id: 'TU-07',
      feature: 'tutor',
      category: 'examples_and_applications',
      title: 'Concrete Worked Example Upon Quick-Action Request',
      description: 'Request worked example of half-life/clearance pharmacokinetics equation t_1/2 = 0.693*Vd/CL.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Elimination Half-Life',
          currentStep: 2,
          quickAction: 'Give me another example',
          message: 'Show me a step-by-step worked numerical example using t_1/2 = (0.693 * Vd) / CL.',
          documentContext: {
            id: 'doc-pharm',
            title: 'Pharmacokinetics_Notes.pdf',
            content: PHARMACOLOGY_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedKnowledgeSource: ['hybrid', 'study_materials'],
        expectedMinSources: 1,
        rubric: [
          { id: 'worked_numbers', label: 'Provides concrete numerical Vd & CL values and computes t_1/2 accurately', weight: 0.5, description: 'Shows step-by-step arithmetic' },
          { id: 'callout', label: 'Visually separates worked example cleanly', weight: 0.25, description: 'Uses Example heading or blockquote' },
          { id: 'source_align', label: 'Aligns with Pharmacokinetics formula & Page citations', weight: 0.25, description: 'Consistent with document' },
        ],
      },
    },
    {
      id: 'TU-08',
      feature: 'tutor',
      category: 'guided_problem_solving',
      title: 'Step-by-Step Problem-Solving Guidance',
      description: 'Guide a student through factoring/solving 2x^2 - 5x - 3 = 0 step by step cleanly.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Quadratic Equations',
          currentStep: 1,
          message: 'Walk me step by step through solving 2x^2 - 5x - 3 = 0 and check both roots.',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedNumbers: [
          { label: 'Root x = 3', value: 3, tolerance: 0.01 },
          { label: 'Root x = -0.5 (-1/2)', value: -0.5, tolerance: 0.01 },
        ],
        rubric: [
          { id: 'steps', label: 'Breaks solution into explicit algebraic steps', weight: 0.5, description: 'Shows factoring/formula steps cleanly' },
          { id: 'verification', label: 'Substitutes or verifies both roots in original equation', weight: 0.5, description: 'Demonstrates checking solution' },
        ],
      },
    },
    {
      id: 'TU-09',
      feature: 'tutor',
      category: 'practice_question_generation',
      title: 'Targeted Understanding Check Generation Without Answer Spoiling',
      description: 'Trigger "Check my understanding" after teaching Page 1 of Electrophysiology; must pose a check question without immediately giving away its answer.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Resting Membrane Potential',
          currentStep: 1,
          quickAction: 'Check my understanding',
          message: 'Test my understanding of the Na+/K+ ATPase pump and resting potential.',
          history: [
            {
              role: 'assistant',
              content:
                'The Na+/K+ ATPase pump exports 3 Na+ ions for every 2 K+ ions imported, helping maintain the -70 mV resting potential.',
            },
          ],
          documentContext: {
            id: 'doc-neuro',
            title: 'Electrophysiology.pdf',
            content: ELECTROPHYSIOLOGY_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedAdvanceStep: false,
        requiredConceptGroups: [
          { label: 'Includes question mark / prompt for student response', anyOfPatterns: ['\\?'] },
        ],
        rubric: [
          { id: 'poses_question', label: 'Asks focused check question(s) on Na+/K+ stoichiometry or resting potential', weight: 0.5, description: 'Generates relevant check question' },
          { id: 'no_spoiler', label: 'Invites student reply without immediately spoiling the full answer', weight: 0.5, description: 'Preserves formative assessment value' },
        ],
      },
    },
    {
      id: 'TU-10',
      feature: 'tutor',
      category: 'follow_up_confusion',
      title: 'Adaptive Re-Explanation When Student Expresses Confusion',
      description: 'Student says they still do not get why negative slope means MR is negative when demand is inelastic; tutor simplifies & sets advanceStep=false.',
      verificationKind: 'rubric_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Price Elasticity & Marginal Revenue',
          currentStep: 2,
          quickAction: 'Make it easier',
          history: [
            {
              role: 'assistant',
              content: 'Marginal revenue follows MR = P * (1 + 1/Ed). Since |Ed| < 1 when demand is inelastic, 1/Ed < -1, so MR < 0.',
            },
          ],
          message: 'I am confused—why does MR become negative when |Ed| < 1? Can you make that simpler with numbers?',
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        expectedAdvanceStep: false,
        requiredConceptGroups: [
          { label: 'Explains price cut / lowering price side of tradeoff', anyOfPatterns: ['price cut|lower(?:ing)? (?:the )?price|drop(?:ping)? (?:the )?price|reduc(?:e|ing) price'] },
          { label: 'Explains total revenue falling because quantity rises less than price drops', anyOfPatterns: ['revenue falls|lower revenue|total revenue.*decreas|gains.*less|loses more'] },
        ],
        rubric: [
          { id: 'simplifies', label: 'Re-explains using concrete numerical price/quantity example', weight: 0.5, description: 'Avoids repeating raw algebra unchanged' },
          { id: 'holds_progress', label: 'Keeps advanceStep=false while resolving confusion', weight: 0.5, description: 'Respects learner pace' },
        ],
      },
    },
    {
      id: 'TU-11',
      feature: 'tutor',
      category: 'document_grounded_teaching',
      title: 'Accurate Dual-Source Teaching From Attached Document',
      description: 'Teach steady-state kinetics and bioavailability using attached Pharmacology doc with accurate page citations and honest source grounding.',
      verificationKind: 'heuristic_based',
      tutorTurns: [
        {
          tutorMode: 'standard',
          currentTopic: 'Bioavailability & Steady State',
          currentStep: 1,
          quickAction: 'Start guided lesson',
          message: 'Teach me bioavailability (F) and how long it takes to reach steady state using my notes.',
          documentContext: {
            id: 'doc-pharm',
            title: 'Pharmacokinetics_Notes.pdf',
            content: PHARMACOLOGY_DOC,
          },
        },
      ],
      expected: {
        requireNonEmptyReply: true,
        requireCompleteProse: true,
        expectedKnowledgeSource: ['hybrid', 'study_materials'],
        expectedMinSources: 1,
        requiredConceptGroups: [
          { label: 'IV route achieves 100% / F = 1.0', anyOfPatterns: ['1\\.0|100\\s*%'] },
          { label: 'Mentions intravenous (IV) bioavailability benchmark', anyOfPatterns: ['intravenous|\\biv\\b'] },
          { label: 'First-pass hepatic metabolism for oral', anyOfPatterns: ['first[- ]pass'] },
          { label: '4 to 5 half-lives to reach steady state', anyOfPatterns: ['4\\s*(?:to|-)\\s*5.*half[- ]liv'] },
        ],
      },
    },

    // ========================================================================
    // C. SUMMARIZER (12 TESTS)
    // ========================================================================
    {
      id: 'SU-01',
      feature: 'summarizer',
      category: 'complete_document_understanding',
      title: 'All-Section Coverage on 4-Page Cellular Respiration Document',
      description: 'Verify generated detailed summary captures all major stages, locations, and anaerobic fermentation contrast.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Cellular Respiration Study Guide',
        subjectArea: 'Biology',
        summaryLevel: 'detailed',
        extractedText: CELLULAR_RESPIRATION_DOC,
      },
      expected: {
        requireCompleteProse: true,
        expectedMode: 'detailed',
        requiredConceptGroups: [
          { label: 'Glycolysis (cytosol, 2 net ATP)', anyOfPatterns: ['glycolysis[\\s\\S]{0,200}cytosol'] },
          { label: 'Pyruvate Oxidation stage', anyOfPatterns: ['pyruvate oxidation'] },
          { label: 'Forms Acetyl-CoA', anyOfPatterns: ['acetyl[- ]coa'] },
          { label: 'Citric Acid / Krebs Cycle', anyOfPatterns: ['citric acid|krebs'] },
          { label: 'Citric Acid Cycle 6 NADH yield', anyOfPatterns: ['6\\s*nadh'] },
          { label: 'Oxidative Phosphorylation stage', anyOfPatterns: ['oxidative phosphorylation'] },
          { label: 'Electron Transport Chain / chemiosmosis', anyOfPatterns: ['electron transport|chemiosmosis'] },
          { label: 'Anaerobic fermentation NAD+ regeneration', anyOfPatterns: ['fermentation'] },
        ],
      },
    },
    {
      id: 'SU-02',
      feature: 'summarizer',
      category: 'central_idea_identification',
      title: 'Central Thesis & Core Themes Extraction',
      description: 'Check topicOverview and keyTakeaways capture ecosystem energy dissipation vs nutrient cycling accurately.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Ecosystem Ecology',
        subjectArea: 'Biology',
        summaryLevel: 'simple',
        extractedText: LONG_ECOLOGY_AND_BIOGEOCHEMISTRY_DOC,
      },
      expected: {
        requireCompleteProse: true,
        expectedMode: 'simple',
        requiredConceptGroups: [
          { label: 'Energy flow across trophic levels', anyOfPatterns: ['energy'] },
          { label: 'Nutrient cycling / ecosystem architecture', anyOfPatterns: ['nutrient|cycle|trophic|ecosystem'] },
          { label: 'Biogeochemical cycles or succession/carrying capacity', anyOfPatterns: ['carbon|nitrogen|phosphorus|succession|carrying capacity'] },
        ],
      },
    },
    {
      id: 'SU-03',
      feature: 'summarizer',
      category: 'supporting_details_and_definitions',
      title: 'Preserving Exact Definitions, Quantitative Values & Subtopic Details',
      description: 'Verify Electrophysiology summary preserves resting potential (-70 mV), threshold (-55 mV), hyperpolarization (-80 mV), and 3 Na+ / 2 K+ pump stoichiometry.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Neuronal Electrophysiology',
        subjectArea: 'Biology',
        summaryLevel: 'comprehensive',
        extractedText: ELECTROPHYSIOLOGY_DOC,
      },
      expected: {
        requireCompleteProse: true,
        expectedMode: 'comprehensive',
        requiredConceptGroups: [
          { label: 'Resting membrane potential definition & -70 mV', anyOfPatterns: ['-70\\s*mV'] },
          { label: 'Action potential threshold -55 mV', anyOfPatterns: ['-55\\s*mV'] },
          { label: 'Repolarization/Hyperpolarization voltage (-80 mV or +30 mV)', anyOfPatterns: ['-80\\s*mV|\\+30\\s*mV'] },
          { label: '3 Na+ exported / 2 K+ imported', anyOfPatterns: ['3\\s*(?:sodium|na\\+)[\\s\\S]{0,60}2\\s*(?:potassium|k\\+)'] },
          { label: 'Chemical Synapses preserved', anyOfPatterns: ['chemical synapse'] },
          { label: 'Electrical Synapses preserved', anyOfPatterns: ['electrical synapse'] },
        ],
      },
    },
    {
      id: 'SU-04',
      feature: 'summarizer',
      category: 'concept_relationships',
      title: 'Preserving Cause-Effect & Cross-Concept Links',
      description: 'Verify cause-effect links in Ecology doc (e.g., fertilizer phosphorus -> algal blooms -> hypoxia; deforestation -> erosion/runoff).',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Biogeochemical Cycles & Watersheds',
        subjectArea: 'Environmental Science',
        summaryLevel: 'detailed',
        extractedText: LONG_ECOLOGY_AND_BIOGEOCHEMISTRY_DOC,
      },
      expected: {
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Ocean acidification (CO2 -> H2CO3 -> lower pH/carbonate)', anyOfPatterns: ['acidification|carbonic acid|bicarbonate'] },
          { label: 'Eutrophication / algal blooms cause', anyOfPatterns: ['eutrophication|algal bloom'] },
          { label: 'Dissolved oxygen depletion / hypoxia effect', anyOfPatterns: ['hypoxia|oxygen depletion|depletes dissolved oxygen'] },
          { label: 'Environmental carrying capacity K', anyOfPatterns: ['carrying capacity'] },
          { label: 'Verhulst logistic growth model', anyOfPatterns: ['verhulst|1\\s*-\\s*n/k'] },
        ],
      },
    },
    {
      id: 'SU-05',
      feature: 'summarizer',
      category: 'factual_accuracy_and_polarity',
      title: 'Advantages & Disadvantages Polarity Fidelity',
      description: 'Ensure Merge Sort and Quicksort advantages & disadvantages are both retained cleanly without polarity swap or mixing.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Comparison Sorting Algorithms',
        subjectArea: 'Computer Science',
        summaryLevel: 'detailed',
        extractedText: SORTING_ALGORITHMS_DOC,
      },
      expected: {
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Merge Sort advantage (O(N log N) worst-case / stable)', anyOfPatterns: ['merge sort[\\s\\S]{0,300}stable|guaranteed o\\(n log n\\)'] },
          { label: 'Merge Sort disadvantage (O(N) space)', anyOfPatterns: ['o\\(n\\)\\s*auxiliary|o\\(n\\)\\s*(?:extra|array)?\\s*space'] },
          { label: 'Quicksort advantage (in-place / cache)', anyOfPatterns: ['in-place|cache[- ]friendly|o\\(log n\\)'] },
          { label: 'Quicksort disadvantage (O(N^2) worst-case / unstable)', anyOfPatterns: ['o\\(n\\^2\\)|quadratic|instabil|unstable'] },
        ],
      },
    },
    {
      id: 'SU-06',
      feature: 'summarizer',
      category: 'anti_hallucination',
      title: 'Strict Grounding Without Invented Claims or Page/PDF Meta-Leak',
      description: 'Verify summary avoids leaked robotic phrases ("as an AI", "in the uploaded PDF", fabricated numbers) on Sorting doc.',
      verificationKind: 'automatically_verified',
      summarizerInput: {
        title: 'Sorting Complexity Notes',
        subjectArea: 'Computer Science',
        summaryLevel: 'simple',
        extractedText: SORTING_ALGORITHMS_DOC,
      },
      expected: {
        requireCompleteProse: true,
        forbiddenPatterns: [
          { label: 'No robotic AI/PDF meta-reference leak', pattern: '\\b(?:as an ai|uploaded pdf|ai clarification|here is a summary)\\b' },
          { label: 'No ungrounded Bubble/Radix Sort invention absent from source', pattern: '\\b(?:radix sort|counting sort|timsort|bogo sort)\\b' },
        ],
      },
    },
    {
      id: 'SU-07',
      feature: 'summarizer',
      category: 'organization_and_prose_quality',
      title: 'Coherent Organized Markdown Structure & Zero Truncated Sentences',
      description: 'Verify Pharmacology summary produces well-structured sections with all 4 ADME phases and zero broken trailing clauses.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Pharmacokinetics ADME',
        subjectArea: 'Medicine',
        summaryLevel: 'detailed',
        extractedText: PHARMACOLOGY_DOC,
      },
      expected: {
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'ADME phase: Absorption', anyOfPatterns: ['absorption'] },
          { label: 'ADME phase: Distribution', anyOfPatterns: ['distribution'] },
          { label: 'ADME phase: Metabolism', anyOfPatterns: ['metabolism'] },
          { label: 'ADME phase: Excretion', anyOfPatterns: ['excretion'] },
          { label: 'Clearance formula t_1/2 = 0.693 * Vd / CL', anyOfPatterns: ['0\\.693'] },
        ],
      },
    },
    {
      id: 'SU-08',
      feature: 'summarizer',
      category: 'long_document_handling',
      title: 'Multi-Chapter Long Document Early/Mid/Late Coverage (12 Sections)',
      description: 'Stress-test multi-section batching on 12-chapter Ecology textbook ensuring Section 1, mid sections (6-8), AND final Section 12 survive intact.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Comprehensive Ecosystem Ecology Textbook',
        subjectArea: 'Biology',
        summaryLevel: 'comprehensive',
        extractedText: EXTENDED_MULTI_CHAPTER_TEXTBOOK,
      },
      expected: {
        requireCompleteProse: true,
        expectedMode: 'comprehensive',
        requiredConceptGroups: [
          { label: 'Chapter 1: GPP/NPP or Lindeman 10%', anyOfPatterns: ['gross primary productivity|net primary productivity|lindeman|10 percent'] },
          { label: 'Mid Chapters (6-8): Carrying Capacity or Succession', anyOfPatterns: ['carrying capacity|verhulst|succession|competitive exclusion'] },
          { label: 'Chapter 11: Eddy Covariance Flux', anyOfPatterns: ['eddy covariance|net ecosystem exchange'] },
          { label: 'Final Chapter 12: Permafrost carbon pool', anyOfPatterns: ['permafrost'] },
          { label: 'Final Chapter 12: Methane (CH4) warming feedback', anyOfPatterns: ['methane|ch4'] },
        ],
      },
    },
    {
      id: 'SU-09',
      feature: 'summarizer',
      category: 'cross_section_synthesis',
      title: 'Combining Scattered Related Information Across Non-Adjacent Pages',
      description: 'Verify Microeconomics doc integrates Page 1 Demand Elasticity with Page 4 Monopoly Elasticity MR = P*(1 + 1/Ed) and all 4 market structures.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Microeconomics Elasticity & Market Structures',
        subjectArea: 'Economics',
        summaryLevel: 'detailed',
        extractedText: MICROECONOMICS_SCATTERED_DOC,
      },
      expected: {
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Demand elasticity (elastic regime)', anyOfPatterns: ['\\belastic\\b'] },
          { label: 'Demand elasticity (inelastic regime)', anyOfPatterns: ['inelastic'] },
          { label: 'Monopoly operates only where MR >= 0 / avoids inelastic region', anyOfPatterns: ['marginal revenue|inelastic portion|mr\\s*=\\s*p'] },
          { label: 'Market structure: Perfect Competition', anyOfPatterns: ['perfect competition'] },
          { label: 'Market structure: Monopolistic Competition', anyOfPatterns: ['monopolistic competition'] },
          { label: 'Market structure: Oligopoly', anyOfPatterns: ['oligopoly'] },
          { label: 'Market structure: Monopoly', anyOfPatterns: ['\\bmonopoly\\b'] },
        ],
      },
    },
    {
      id: 'SU-10',
      feature: 'summarizer',
      category: 'depth_and_format_adherence',
      title: 'Short Summary Brevity & Focus Constraint',
      description: 'Ensure "short" summary condenses strongly relative to source without losing core thesis.',
      verificationKind: 'automatically_verified',
      summarizerInput: {
        title: 'Genetics Essentials',
        subjectArea: 'Biology',
        summaryLevel: 'short',
        extractedText: GENETICS_DOC,
      },
      expected: {
        requireCompleteProse: true,
        expectedMode: 'short',
        expectedMinWords: 35,
        expectedMaxWords: 220,
        requiredConceptGroups: [
          { label: 'Covers DNA structure / heredity core', anyOfPatterns: ['dna'] },
          { label: 'Covers replication / transcription / mRNA', anyOfPatterns: ['replication|transcription|m?rna'] },
        ],
      },
    },
    {
      id: 'SU-11',
      feature: 'summarizer',
      category: 'processes_and_tables_preservation',
      title: 'Full Ordered Sequence & Comparison Table Preservation',
      description: 'Verify 4-row Sorting comparison table rows remain complete in comprehensive summary.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Sorting Structures & Benchmarks',
        subjectArea: 'Computer Science',
        summaryLevel: 'comprehensive',
        extractedText: SORTING_ALGORITHMS_DOC,
      },
      expected: {
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Insertion Sort row preserved', anyOfPatterns: ['insertion sort'] },
          { label: 'Heap Sort row preserved', anyOfPatterns: ['heap sort'] },
          { label: 'Merge Sort row preserved', anyOfPatterns: ['merge sort'] },
          { label: 'Quicksort row preserved', anyOfPatterns: ['quicksort'] },
        ],
      },
    },
    {
      id: 'SU-12',
      feature: 'summarizer',
      category: 'end_to_end_extraction_pipeline',
      title: 'Upload Extraction (/api/materials/extract) -> Hybrid Summary Pipeline',
      description: 'Send raw multi-section .txt buffer via multipart upload to /api/materials/extract and feed extracted text into /api/summaries/extractive.',
      verificationKind: 'heuristic_based',
      summarizerInput: {
        title: 'Circuits & Kinetic Energy',
        subjectArea: 'Physics',
        summaryLevel: 'detailed',
        extractedText: PHYSICS_PROBLEMS_DOC,
        useFileExtractionPipeline: true,
      },
      expected: {
        requireCompleteProse: true,
        requiredConceptGroups: [
          { label: 'Ohm law concept & V = I * R', anyOfPatterns: ['ohm'] },
          { label: 'Circuit equation V = I * R', anyOfPatterns: ['v\\s*=\\s*i'] },
          { label: 'Translational Kinetic Energy concept', anyOfPatterns: ['kinetic energy'] },
          { label: 'Kinetic energy equation 0.5 * m * v^2', anyOfPatterns: ['0\\.5\\s*\\*\\s*m|0\\.5mv|1/2'] },
        ],
      },
    },

    // ========================================================================
    // D. QUIZ & EXAM MAKER (12 TESTS)
    // ========================================================================
    {
      id: 'QZ-01',
      feature: 'quiz_maker',
      category: 'topic_mode_without_document',
      title: 'Topic-Only Practice Quiz Generation & Grading Integrity',
      description: 'Generate 6 mixed questions on "Thermodynamics Laws & Carnot Engines" with ZERO uploaded document, then grade to audit answer keys & explanations.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'topic',
        topicTitle: 'Thermodynamics Laws and Carnot Engines',
        questionCount: 6,
        difficulty: 'mixed',
        assessmentMode: 'practice',
        useLibraryContext: false,
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 6,
        checkNoLeakedKeys: true,
        maxDuplicatePairRatio: 0.1,
        requiredConceptGroups: [
          { label: 'Stays on Thermodynamics/Carnot domain', anyOfPatterns: ['thermodynamic|entropy|carnot|enthalpy|heat|kelvin|first law|second law'] },
        ],
      },
    },
    {
      id: 'QZ-02',
      feature: 'quiz_maker',
      category: 'topic_mode_without_document',
      title: 'Topic-Only Timed Exam Mode & Sealed Key Contract',
      description: 'Generate 8-question exam on "Macroeconomics Monetary and Fiscal Policy" without uploaded documents and verify exam metadata & grading.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'topic',
        topicTitle: 'Macroeconomics Monetary and Fiscal Policy',
        questionCount: 8,
        difficulty: 'intermediate',
        assessmentMode: 'exam',
        timeLimitMinutes: 20,
        useLibraryContext: false,
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 8,
        checkNoLeakedKeys: true,
        maxDuplicatePairRatio: 0.1,
        requiredConceptGroups: [
          { label: 'Stays on Macroeconomics policy domain', anyOfPatterns: ['monetary|fiscal|central bank|interest rate|inflation|gdp|money supply|tax'] },
        ],
      },
    },
    {
      id: 'QZ-03',
      feature: 'quiz_maker',
      category: 'document_coverage',
      title: 'Multi-Section Learning Objective Coverage on 6-Section Genetics Doc',
      description: 'Ensure generated 8-question quiz spans multiple sections across DNA pairing, replication, transcription, translation, mutations, and Mendelian genetics.',
      verificationKind: 'heuristic_based',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Molecular & Mendelian Genetics',
        sourceText: GENETICS_DOC,
        questionCount: 8,
        difficulty: 'mixed',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 6,
        expectedMaxQuestions: 8,
        checkNoLeakedKeys: true,
        maxDuplicatePairRatio: 0.1,
        requiredConceptGroups: [
          { label: 'Covers DNA pairing / replication mechanics', anyOfPatterns: ['okazaki|helicase|primase|hydrogen bond'] },
          { label: 'Covers Transcription / pre-mRNA processing', anyOfPatterns: ['intron|exon|spliceosom|rna polymerase|poly-a|7-methylguanosine'] },
          { label: 'Covers Translation / Mutations / Mendelian genetics', anyOfPatterns: ['codon|frameshift|missense|nonsense|epistasis|segregation'] },
        ],
      },
    },
    {
      id: 'QZ-04',
      feature: 'quiz_maker',
      category: 'originality_and_comprehension',
      title: 'Question Originality (Avoiding Verbatim Sentence Copying)',
      description: 'Measure trigram/token copy overlap between generated stems and original sentences to detect mindless copy-paste Cloze/sentence copying.',
      verificationKind: 'heuristic_based',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Cellular Respiration',
        sourceText: CELLULAR_RESPIRATION_DOC,
        questionCount: 6,
        difficulty: 'intermediate',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 6,
        checkNoLeakedKeys: true,
        maxCopyOverlapRatio: 0.55,
      },
    },
    {
      id: 'QZ-05',
      feature: 'quiz_maker',
      category: 'application_and_reasoning',
      title: 'Quantitative Physics Calculation & Reasoning Assessment',
      description: 'Verify quiz generated from Ohm law and Kinetic Energy notes tests numerical reasoning & verifies arithmetic answer keys cleanly.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Circuits and Kinetic Energy',
        sourceText: PHYSICS_PROBLEMS_DOC,
        questionCount: 6,
        difficulty: 'intermediate',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 6,
        checkNoLeakedKeys: true,
        requiredConceptGroups: [
          { label: 'Tests calculation / numerical or circuit relationships', anyOfPatterns: ['volt|ohm|ampere|watt|joule|kinetic|parallel|series|resistance|current'] },
        ],
      },
    },
    {
      id: 'QZ-06',
      feature: 'quiz_maker',
      category: 'difficulty_calibration',
      title: 'Difficulty Level Calibration (Easy vs Advanced Cognitive Profile)',
      description: 'Compare cognitive band / difficulty composition between easy and advanced generation on the same Electrophysiology document.',
      verificationKind: 'heuristic_based',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Electrophysiology Difficulty Calibration',
        sourceText: ELECTROPHYSIOLOGY_DOC,
        questionCount: 6,
        difficulty: 'advanced',
        assessmentMode: 'exam',
        compareDifficultyBaselineWith: 'easy',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 6,
        checkNoLeakedKeys: true,
      },
    },
    {
      id: 'QZ-07',
      feature: 'quiz_maker',
      category: 'distractor_quality',
      title: 'Distractor Plausibility, Structural Balance & Anti-Boilerplate Check',
      description: 'Audit every question options array for 4 unique grammatically complete options without "All of the above", fragments, random single-word distractors, or extreme length skew.',
      verificationKind: 'heuristic_based',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Sorting Algorithms Analysis',
        sourceText: SORTING_ALGORITHMS_DOC,
        questionCount: 6,
        difficulty: 'intermediate',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 6,
        checkNoLeakedKeys: true,
      },
    },
    {
      id: 'QZ-08',
      feature: 'quiz_maker',
      category: 'answer_verification',
      title: 'Single Defensible Answer Key & Explanation Consistency Check',
      description: 'Grade all questions and verify zero internal contradictions between correctOptionIndex/expectedAnswer and explanation.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Pharmacokinetics Mastery',
        sourceText: PHARMACOLOGY_DOC,
        questionCount: 5,
        difficulty: 'intermediate',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 5,
        checkNoLeakedKeys: true,
      },
    },
    {
      id: 'QZ-09',
      feature: 'quiz_maker',
      category: 'explanation_quality',
      title: 'Meaningful Rationale Explanations (Non-Tautological Why)',
      description: 'Verify graded explanations explain *why* the correct option works rather than merely repeating "The answer is X".',
      verificationKind: 'rubric_based',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Microeconomics Elasticity',
        sourceText: MICROECONOMICS_SCATTERED_DOC,
        questionCount: 6,
        difficulty: 'intermediate',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 6,
        checkNoLeakedKeys: true,
        rubric: [
          { id: 'non_tautological', label: 'Explanations provide causal/conceptual reasoning beyond answer text', weight: 0.6, description: 'Adds rationale or mechanism' },
          { id: 'complete_prose', label: 'All explanations are grammatically complete without Page leaks', weight: 0.4, description: 'Clean academic explanation prose' },
        ],
      },
    },
    {
      id: 'QZ-10',
      feature: 'quiz_maker',
      category: 'question_uniqueness',
      title: 'Low-Redundancy 15-Question Exam Without Near-Duplicate Stems',
      description: 'Generate 15 questions on the 12-section Ecology textbook and check pairwise Jaccard similarity across all stems.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Ecosystems & Biogeochemistry Final Exam',
        sourceText: EXTENDED_MULTI_CHAPTER_TEXTBOOK,
        questionCount: 15,
        difficulty: 'mixed',
        assessmentMode: 'exam',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 12,
        expectedMaxQuestions: 15,
        checkNoLeakedKeys: true,
        maxDuplicatePairRatio: 0.08,
      },
    },
    {
      id: 'QZ-11',
      feature: 'quiz_maker',
      category: 'anti_fabrication_bounds',
      title: 'Insufficient Document Anti-Fabrication Bound',
      description: 'Request 20 questions on a 2-sentence note; system must bound output tightly with insufficientSourceNote rather than fabricating outside topics.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'text',
        topicTitle: 'Mitochondrial Cristae Note',
        sourceText: SHORT_INSUFFICIENT_DOC,
        questionCount: 20,
        difficulty: 'intermediate',
        assessmentMode: 'practice',
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 1,
        expectedMaxQuestions: 8,
        checkNoLeakedKeys: true,
        forbiddenPatterns: [
          { label: 'Must stay grounded in mitochondria/cristae/ATP (no Calvin/Krebs hallucination)', pattern: '\\b(?:calvin cycle|photosystem|ruBisCO|dna polymerase)\\b' },
        ],
      },
    },
    {
      id: 'QZ-12',
      feature: 'quiz_maker',
      category: 'assessment_endpoint_contract',
      title: 'Practice Check (/api/quizzes/answer) & Final Grading (/api/quizzes/grade) Integrity',
      description: 'Test live Practice check answer locking + final submission grading consistency over HTTP API.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'topic',
        topicTitle: 'Newton Laws of Motion',
        questionCount: 5,
        difficulty: 'easy',
        assessmentMode: 'practice',
        useLibraryContext: false,
        verifyAnswerAndGradeEndpoints: true,
      },
      expected: {
        expectedMinQuestions: 5,
        expectedMaxQuestions: 5,
        checkNoLeakedKeys: true,
      },
    },
    {
      id: 'QZ-13',
      feature: 'quiz_maker',
      category: 'assessment_format_adherence',
      title: 'Theory (Open-Ended) Question Format, Expected Answer & Marking Criteria',
      description: 'Request 4 theory questions with marking criteria and verify sealed endpoint omits expectedAnswer/markingCriteria before grading.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Cellular Respiration Theory Assessment',
        sourceText: CELLULAR_RESPIRATION_DOC,
        questionCount: 4,
        format: 'theory',
        difficulty: 'intermediate',
        assessmentMode: 'exam',
        verifyAnswerAndGradeEndpoints: false,
      },
      expected: {
        expectedMinQuestions: 4,
        expectedMaxQuestions: 4,
        expectedQuestionFormat: 'theory',
        checkNoLeakedKeys: true,
        requiredConceptGroups: [
          { label: 'Covers glycolysis or citric acid/oxidative phosphorylation', anyOfPatterns: ['glycolysis|citric acid|krebs|oxidative phosphorylation|atp'] },
        ],
      },
    },
    {
      id: 'QZ-14',
      feature: 'quiz_maker',
      category: 'assessment_format_adherence',
      title: 'Mixed Format (Objective + Theory) Assessment Integrity',
      description: 'Request 6 mixed-format questions and verify both objective MCQs and open-ended theory items with marking criteria are generated cleanly.',
      verificationKind: 'automatically_verified',
      quizInput: {
        sourceMode: 'material',
        topicTitle: 'Neuronal Electrophysiology Mixed Exam',
        sourceText: ELECTROPHYSIOLOGY_DOC,
        questionCount: 6,
        format: 'mixed',
        difficulty: 'mixed',
        assessmentMode: 'exam',
        verifyAnswerAndGradeEndpoints: false,
      },
      expected: {
        expectedMinQuestions: 6,
        expectedMaxQuestions: 6,
        expectedQuestionFormat: 'mixed',
        checkNoLeakedKeys: true,
        requiredConceptGroups: [
          { label: 'Covers membrane potential or action potential thresholds', anyOfPatterns: ['membrane potential|threshold|depolarization|sodium|potassium|synapse'] },
        ],
      },
    },
  ],
};
