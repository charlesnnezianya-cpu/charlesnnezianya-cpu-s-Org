import assert from 'node:assert/strict';
import {
  UniversalVisualPlanner,
  StructuredEducationalRenderer,
  HybridVisualEngine,
  getUniversalVisualStatus,
} from './universalVisualEngine.ts';

async function runUniversalVisualEngineTests() {
  console.log('=== BRAINSTINE UNIVERSAL VISUAL LEARNING ENGINE TEST SUITE ===\n');

  // Test 1: Status & Capabilities
  const status = getUniversalVisualStatus();
  assert.equal(status.universalVisualEngineActive, true);
  assert.equal(status.targetResolution, '1024x1024');
  assert.ok(status.supportedDisciplines.length >= 10, 'Must support at least 10 academic disciplines');
  console.log(`Test 1 [Engine Status & Multi-Discipline Support]: PASS (${status.supportedDisciplines.length} disciplines supported)\n`);

  // Test 2: Universal Visual Planner Across Diverse Disciplines
  const testCases = [
    {
      discipline: 'medicine_anatomy',
      prompt: 'Explain the human heart chambers, ventricles, aorta, and blood circulation pathways.',
      subject: 'Cardiovascular System',
    },
    {
      discipline: 'computer_science',
      prompt: 'Describe the internal structure of a computer motherboard and processor core bus.',
      subject: 'Computer Hardware Architecture',
    },
    {
      discipline: 'engineering',
      prompt: 'Describe the mechanical piston cylinder and gear valve system.',
      subject: 'Mechanical Engineering',
    },
    {
      discipline: 'economics_business',
      prompt: 'Analyze market equilibrium where supply and demand curves intersect.',
      subject: 'Macroeconomic Supply & Demand',
    },
    {
      discipline: 'history_humanities',
      prompt: 'Discuss the historical impact of the industrial revolution and steam power.',
      subject: 'Industrial Revolution History',
    },
  ];

  for (const tc of testCases) {
    const spec = UniversalVisualPlanner.planVisual(tc.prompt, tc.subject);
    assert.equal(spec.subject, tc.subject);
    assert.equal(spec.discipline, tc.discipline);
    assert.equal(spec.needsVisual, true);
    assert.ok(spec.mainObjects.length > 0);
    console.log(`Test [Planner - ${tc.discipline}]: PASS -> Visual Type: ${spec.visualType}, Confidence: ${spec.confidence}`);
  }
  console.log('');

  // Test 3: Structured Educational SVG Renderer (1024x1024 target)
  const sampleSpec = UniversalVisualPlanner.planVisual('Explain the human heart.', 'Cardiovascular System');
  const svg = StructuredEducationalRenderer.renderSvg(sampleSpec);
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), 'Must generate valid SVG markup');
  assert.ok(svg.includes('viewBox="0 0 1024 1024"'), 'Must target 1024x1024 resolution');
  assert.ok(svg.includes(sampleSpec.subject.toUpperCase()), 'Must include subject title');
  console.log(`Test 3 [Structured Educational SVG Renderer (1024x1024)]: PASS (${svg.length.toLocaleString()} characters of SVG markup)\n`);

  // Test 4: Hybrid Visual Engine Generation Workflow (Curated Plate Priority + Fallback SVG)
  const hybridOutput = await HybridVisualEngine.generateVisual(
    'Explain the human heart chambers, ventricles, and aorta blood circulation.',
    'Cardiovascular System'
  );
  assert.equal(hybridOutput.specification.discipline, 'medicine_anatomy');
  assert.equal(hybridOutput.visualType, 'anatomical_illustration');
  assert.ok(hybridOutput.imageUrl && hybridOutput.imageUrl.includes('/edu-visuals/med-cardiac-heart.jpg'), 'Must serve curated heart plate');
  assert.equal(hybridOutput.methodUsed, 'retrieval');

  // Verify bespoke SVG rendering path directly (e.g. Computer Motherboard)
  const moboOutput = await HybridVisualEngine.generateVisual(
    'What are the parts of a computer motherboard?',
    'Computer Hardware'
  );
  assert.equal(moboOutput.specification.discipline, 'computer_science');
  assert.equal(moboOutput.specification.visualSubType, 'computer_motherboard');
  assert.equal(moboOutput.methodUsed, 'structured_svg_render');
  assert.ok(moboOutput.svgContent && moboOutput.svgContent.includes('viewBox="0 0 1024 1024"'));

  console.log(`Test 4 [Hybrid Visual Generation Workflow]: PASS`);
  console.log(`  -> Heart Method Used: ${hybridOutput.methodUsed} (${hybridOutput.imageUrl})`);
  console.log(`  -> Motherboard Method Used: ${moboOutput.methodUsed} (${moboOutput.visualType})\n`);

  // Test 5: Fallback behavior for conversational/non-visual queries
  const fallbackOutput = await HybridVisualEngine.generateVisual('Hello, can you help me study today?');
  assert.equal(fallbackOutput.specification.needsVisual, false);
  assert.equal(fallbackOutput.methodUsed, 'fallback');
  console.log(`Test 5 [Honest Fallback Behavior for Non-Visual Queries]: PASS\n`);

  console.log('=== ALL UNIVERSAL VISUAL LEARNING ENGINE TESTS PASSED SUCCESSFULLY! ===');
}

runUniversalVisualEngineTests().catch((err) => {
  console.error('[Universal Visual Engine Test] FAILED:', err);
  process.exit(1);
});
