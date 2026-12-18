import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {
  UniversalVisualPlanner,
  StructuredEducationalRenderer,
  HybridVisualEngine,
} from './universalVisualEngine.ts';
import { generateExtractiveSummary } from './summaryEngine.ts';
import { CURATED_EDUCATIONAL_VISUALS } from '../src/lib/visualLearningEngine.ts';
import {
  extractMessageVisualAids,
  saveMessageVisualsToCache,
  migrateCachedMessageVisuals,
  rehydrateMessagesWithCachedVisuals,
  toSummaryVisualAid,
} from '../src/lib/visualAidMapper.ts';
import { createApiApp } from './createApiApp.ts';

function decodeSvgDataUrl(dataUrl: string): string {
  const prefix = 'data:image/svg+xml;base64,';
  assert.ok(dataUrl.startsWith(prefix), 'Expected base64 SVG data URL');
  return Buffer.from(dataUrl.slice(prefix.length), 'base64').toString('utf8');
}

function assertValidEducationalSvg(svg: string, contextName: string) {
  assert.ok(svg.startsWith('<svg '), `${contextName}: SVG must start with <svg`);
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), `${contextName}: Missing xmlns`);
  assert.ok(svg.includes('viewBox="0 0 1024 1024"'), `${contextName}: Missing 1024x1024 viewBox`);
  assert.ok(svg.endsWith('</svg>'), `${contextName}: SVG must end with </svg>`);
  assert.ok(!svg.includes('NaN'), `${contextName}: SVG contains NaN coordinates`);
  assert.ok(!svg.includes('undefined'), `${contextName}: SVG contains undefined literal`);
  assert.ok(!/<script/i.test(svg), `${contextName}: SVG contains forbidden script tag`);
  // Check for unescaped ampersands outside XML comments (not &amp;, &lt;, &gt;, &quot;, &apos;, or &#...;)
  const withoutComments = svg.replace(/<!--[\s\S]*?-->/g, '');
  const unescapedAmp = withoutComments.match(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g);
  assert.equal(unescapedAmp, null, `${contextName}: Found unescaped XML ampersand(s): ${unescapedAmp}`);
}

async function runUniversalVisualIntegrationTests() {
  console.log('=== BRAINSTINE END-TO-END UNIVERSAL VISUAL INTEGRATION TEST SUITE ===\n');

  // 1. Verify all curated visual plates exist on disk and are valid JPEG files
  let verifiedPlates = 0;
  for (const plate of CURATED_EDUCATIONAL_VISUALS) {
    assert.ok(plate.imageUrl.startsWith('/edu-visuals/'), `Curated path invalid: ${plate.imageUrl}`);
    const absPath = path.join(process.cwd(), 'public', plate.imageUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing curated plate file: ${absPath}`);
    const buf = fs.readFileSync(absPath);
    assert.ok(buf.length > 5000, `Curated plate unexpectedly small: ${absPath}`);
    assert.equal(buf[0], 0xff, `Expected JPEG SOI byte 0 for ${plate.id}`);
    assert.equal(buf[1], 0xd8, `Expected JPEG SOI byte 1 for ${plate.id}`);
    verifiedPlates += 1;
  }
  console.log(`1. Curated Academic Asset Integrity Check: PASS (${verifiedPlates} plates verified on disk)`);

  // 2. Market-launch prompt classification & rendering verification across all required queries
  const marketPrompts = [
    {
      prompt: 'What is the human heart?',
      expectedDiscipline: 'medicine_anatomy',
      expectedSubType: 'human_heart_anatomy',
      expectedMethod: 'retrieval',
      forbidVisualType: 'process_flowchart',
      mustMatchUrl: '/edu-visuals/med-cardiac-heart.jpg',
    },
    {
      prompt: 'Explain photosynthesis.',
      expectedDiscipline: 'biology_chemistry_physics',
      expectedSubType: 'photosynthesis_process',
      expectedMethod: 'retrieval',
      forbidDiscipline: 'agriculture',
      mustMatchUrl: '/edu-visuals/bio-chloroplast.jpg',
    },
    {
      prompt: 'What is supply and demand?',
      expectedDiscipline: 'economics_business',
      expectedSubType: 'supply_demand_equilibrium',
      expectedMethod: 'structured_svg_render',
    },
    {
      prompt: 'Show the structure of a cell.',
      expectedDiscipline: 'biology_chemistry_physics',
      expectedSubType: 'eukaryotic_cell',
      expectedMethod: 'retrieval',
      mustMatchUrl: '/edu-visuals/bio-eukaryotic-cell.jpg',
    },
    {
      prompt: 'Explain the water cycle.',
      expectedDiscipline: 'geography_environmental',
      expectedSubType: 'water_cycle',
      expectedMethod: 'structured_svg_render',
    },
    {
      prompt: 'What are the parts of a computer motherboard?',
      expectedDiscipline: 'computer_science',
      expectedSubType: 'computer_motherboard',
      expectedMethod: 'structured_svg_render',
      forbidSubType: 'mechanical_engine',
    },
    {
      prompt: 'Explain the French Revolution.',
      expectedDiscipline: 'history_humanities',
      expectedSubType: 'french_revolution',
      expectedMethod: 'structured_svg_render',
    },
    {
      prompt: 'What is the accounting equation?',
      expectedDiscipline: 'economics_business',
      expectedSubType: 'accounting_equation',
      expectedMethod: 'structured_svg_render',
    },
    {
      prompt: 'Explain a mechanical engine.',
      expectedDiscipline: 'engineering',
      expectedSubType: 'mechanical_engine',
      expectedMethod: 'structured_svg_render',
    },
    {
      prompt: 'Explain the cardiac cycle.',
      expectedDiscipline: 'medicine_anatomy',
      expectedSubType: 'cardiac_cycle_phases',
      expectedMethod: 'structured_svg_render',
    },
    {
      prompt: 'Explain a literary character.',
      expectedDiscipline: 'literature_arts',
      expectedSubType: 'literary_character',
      expectedMethod: 'structured_svg_render',
    },
  ];

  for (const tc of marketPrompts) {
    const out = await HybridVisualEngine.generateVisual(tc.prompt);
    assert.equal(out.specification.needsVisual, true, `${tc.prompt} must trigger visual`);
    assert.equal(out.specification.discipline, tc.expectedDiscipline, `${tc.prompt} discipline mismatch`);
    assert.equal(out.specification.visualSubType, tc.expectedSubType, `${tc.prompt} subType mismatch`);
    assert.equal(out.methodUsed, tc.expectedMethod, `${tc.prompt} methodUsed mismatch`);
    if (tc.forbidVisualType) {
      assert.notEqual(out.visualType, tc.forbidVisualType, `${tc.prompt} must not be ${tc.forbidVisualType}`);
    }
    if (tc.forbidDiscipline) {
      assert.notEqual(out.specification.discipline, tc.forbidDiscipline, `${tc.prompt} must not route to ${tc.forbidDiscipline}`);
    }
    if (tc.forbidSubType) {
      assert.notEqual(out.specification.visualSubType, tc.forbidSubType, `${tc.prompt} must not render ${tc.forbidSubType}`);
    }
    if (tc.mustMatchUrl) {
      assert.equal(out.imageUrl, tc.mustMatchUrl, `${tc.prompt} must point to ${tc.mustMatchUrl}`);
    }
    if (out.methodUsed === 'structured_svg_render') {
      assert.ok(out.imageUrl, `${tc.prompt} missing SVG data URL`);
      const svg = decodeSvgDataUrl(out.imageUrl);
      assertValidEducationalSvg(svg, tc.prompt);
    }
    // Also verify SVG fallback renderer produces valid XML even on plate-backed specs
    const svgFallback = StructuredEducationalRenderer.renderSvg(out.specification);
    assertValidEducationalSvg(svgFallback, `${tc.prompt} [fallback SVG]`);
  }
  console.log(`2. Market-Launch Subject Classification & 1024x1024 SVG XML Integrity: PASS (${marketPrompts.length}/${marketPrompts.length} prompts verified)`);

  // 3. Conversational restraint check
  for (const greeting of ['Hi!', 'Thanks so much for your help!', 'Ok got it, thank you']) {
    const out = await HybridVisualEngine.generateVisual(greeting);
    assert.equal(out.specification.needsVisual, false, `Greeting "${greeting}" should not attach a visual`);
    assert.equal(out.methodUsed, 'fallback');
  }
  console.log('3. Conversational Restraint Check: PASS');

  // 4. Multi-visual complementary bundle generation
  const multiBundle = HybridVisualEngine.generateVisualBundleSync(
    'Compare eukaryotic cell organelles and chloroplast photosynthesis reactions in biology.',
    'Biology',
    3
  );
  assert.ok(multiBundle.length >= 2, `Expected >=2 complementary visuals, got ${multiBundle.length}`);
  const urls = multiBundle.map((v) => v.imageUrl);
  assert.equal(new Set(urls).size, urls.length, 'Multi-visual bundle must not contain duplicate URLs');
  console.log(`4. Complementary Multi-Visual Bundle Check: PASS (${multiBundle.length} distinct visuals returned)`);

  // 5. Summarizer multi-discipline pipeline integration check
  const econNotes = `
    Microeconomic Market Equilibrium and Price Elasticity.
    Supply and demand determine the equilibrium price and quantity in competitive markets.
    When market price exceeds equilibrium price, a surplus of goods emerges until downward pressure restores balance.
    When market price falls below equilibrium price, a shortage drives upward bidding toward market clearing equilibrium.
    Consumer surplus is measured below the demand curve and above the clearing price line.
    Producer surplus is bounded above the supply curve and below the equilibrium price line.
    Shifts in consumer income, input factor costs, technology, and expectations shift the respective curves.
  `.repeat(2);
  const econSummary = generateExtractiveSummary(
    'Microeconomic Market Equilibrium',
    'Economics',
    econNotes,
    'detailed'
  );
  assert.ok(econSummary.visualAids && econSummary.visualAids.length > 0, 'Economics summary must generate visualAids');
  const econSvg = econSummary.visualAids[0].imageDataUrl;
  assert.ok(econSvg && econSvg.startsWith('data:image/svg+xml;base64,'), 'Economics summary must attach 1024x1024 vector graph');
  assertValidEducationalSvg(decodeSvgDataUrl(econSvg), 'Economics Summary');

  const heartNotes = `
    Human Cardiovascular Anatomy and Cardiac Circulation.
    The human heart comprises four chambers: the right atrium, right ventricle, left atrium, and left ventricle.
    Deoxygenated venous blood enters the right atrium via the superior and inferior vena cava, passes through the tricuspid valve into the right ventricle, and flows into the pulmonary arteries toward the lungs.
    Oxygenated blood returns via the pulmonary veins to the left atrium, moves across the mitral valve into the muscular left ventricle, and is pumped through the aortic valve into the aorta to nourish systemic tissues.
  `.repeat(2);
  const heartSummary = generateExtractiveSummary(
    'Human Cardiovascular Anatomy',
    'Medicine & Anatomy',
    heartNotes,
    'detailed'
  );
  assert.ok(heartSummary.visualAids && heartSummary.visualAids.length > 0, 'Cardiology summary must generate visualAids');
  assert.ok(
    heartSummary.visualAids.some((v) => v.imageDataUrl === '/edu-visuals/med-cardiac-heart.jpg'),
    'Cardiology summary should include curated heart plate'
  );
  console.log('5. Summarizer Multi-Discipline Visual Attachment Check: PASS');

  // 6. Persistence & temp-ID -> DB-UUID migration simulation for Chat & Tutor
  const memStore = new Map<string, string>();
  (globalThis as unknown as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStore.set(k, v);
      },
    },
  };

  const CACHE_KEY = 'brainstine_test_visuals_v1';
  const tempId = 'ai-1734000-abcde';
  const dbUuid = '550e8400-e29b-41d4-a716-446655440000';
  const samplePayload = {
    visualAid: {
      visualType: 'anatomical_illustration' as const,
      methodUsed: 'retrieval' as const,
      title: 'Human Heart Anatomy',
      caption: 'Four-chambered cardiac circulation plate',
      imageUrl: '/edu-visuals/med-cardiac-heart.jpg',
      labels: ['Left Ventricle', 'Aorta'],
      modality: 'photography' as const,
      exactResolution: '1376x768',
    },
    visualAids: [
      {
        visualType: 'anatomical_illustration' as const,
        methodUsed: 'retrieval' as const,
        title: 'Human Heart Anatomy',
        caption: 'Four-chambered cardiac circulation plate',
        imageUrl: '/edu-visuals/med-cardiac-heart.jpg',
        labels: ['Left Ventricle', 'Aorta'],
        modality: 'photography' as const,
        exactResolution: '1376x768',
      },
    ],
  };

  const aids = extractMessageVisualAids(samplePayload);
  assert.equal(aids.length, 1);
  saveMessageVisualsToCache(CACHE_KEY, tempId, aids);
  const migrated = migrateCachedMessageVisuals(CACHE_KEY, tempId, dbUuid, aids);
  assert.equal(migrated.length, 1);
  const reloaded = rehydrateMessagesWithCachedVisuals(CACHE_KEY, [
    {
      id: dbUuid,
      session_id: 'session-1',
      user_id: 'user-1',
      role: 'assistant',
      content: 'The human heart pumps blood through four chambers.',
      image_path: null,
      image_mime: null,
      action_tag: null,
      created_at: new Date().toISOString(),
    },
  ]);
  assert.ok(reloaded[0].visualAid, 'Rehydrated message must retain visualAid after session reload');
  assert.equal(reloaded[0].visualAid?.imageUrl, '/edu-visuals/med-cardiac-heart.jpg');
  const summaryViewModel = toSummaryVisualAid(reloaded[0].visualAid!, 'ui-card-1');
  assert.equal(summaryViewModel.modality, 'photography');
  assert.equal(summaryViewModel.exactResolution, '1376x768');
  console.log('6. Visual Persistence, Temp-ID -> DB-UUID Migration & Reload Rehydration Check: PASS');

  // 7. Live HTTP Server Express Endpoint Verification (ephemeral port)
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    const statusRes = await fetch(`http://127.0.0.1:${port}/api/visuals/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      configured?: boolean;
      allowLocalImageGen?: boolean;
      hfTokenAvailable?: boolean;
    };
    assert.equal(typeof statusJson.configured, 'boolean');
    assert.equal(typeof statusJson.allowLocalImageGen, 'boolean');
    assert.equal(typeof statusJson.hfTokenAvailable, 'boolean');

    const auditRes = await fetch(`http://127.0.0.1:${port}/api/internal/image-engine/audit`);
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as {
      hardware?: { hostCpuCores?: number; hostTotalRamMb?: number };
      modelRegistry?: { architectureName?: string; artifacts?: unknown[] };
    };
    assert.ok(auditJson.hardware && typeof auditJson.hardware.hostCpuCores === 'number', 'Audit endpoint must report host hardware');
    assert.ok(auditJson.modelRegistry?.architectureName, 'Audit endpoint must report modelRegistry.architectureName');

    console.log(`7. Express API Visual Status & Engine Audit Endpoints Check (port ${port}): PASS`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }

  console.log('\n=== ALL UNIVERSAL VISUAL INTEGRATION CHECKS PASSED! ===');
}

runUniversalVisualIntegrationTests().catch((err) => {
  console.error('[Universal Visual Integration Test] FAILED:', err);
  process.exit(1);
});
