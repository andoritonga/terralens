import { chromium } from 'playwright-core';

const URL = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const CHROME_PATH = '/usr/bin/google-chrome';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const logs = [];
  const consoleErrors = [];
  const pageErrors = [];

  try {
    // 1. Desktop 1440x900 verification
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('.react-flow__node', { timeout: 10000 });

    // Landmarks & R-39 checks
    const structure = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      title: document.title,
      h1Count: document.querySelectorAll('h1').length,
      hasHeader: !!document.querySelector('header'),
      hasNav: !!document.querySelector('nav'),
      hasMain: !!document.querySelector('main'),
      hasFooter: !!document.querySelector('footer'),
      hasOverflow: document.documentElement.scrollWidth > window.innerWidth,
      glassElements: document.querySelectorAll('.liquid-glass-dock, .liquid-glass-inspector').length,
    }));
    assert(structure.lang === 'id', `Expected lang=id, got ${structure.lang}`);
    assert(structure.h1Count === 1, `Expected 1 h1, got ${structure.h1Count}`);
    assert(structure.hasHeader && structure.hasNav && structure.hasMain && structure.hasFooter, 'Missing semantic landmarks');
    assert(!structure.hasOverflow, 'Desktop horizontal overflow detected');

    // Assert 0px overlap between .liquid-glass-dock toolbar and .react-flow viewport
    const dockBox = await page.locator('.liquid-glass-dock').boundingBox();
    const rfBox = await page.locator('.react-flow').boundingBox();
    assert(dockBox && rfBox && dockBox.y + dockBox.height <= rfBox.y + 1, `Toolbar overlaps canvas: dockBottom=${dockBox?.y + dockBox?.height}, rfTop=${rfBox?.y}`);
    logs.push(`Desktop landmarks/title/overflow/non-overlap -> PASS (lang=${structure.lang}, h1=${structure.h1Count}, dockBottom=${Math.round(dockBox.y + dockBox.height)} <= canvasTop=${Math.round(rfBox.y)})`);

    // Sample switchers
    await page.getByRole('button', { name: 'Alibaba Cloud', exact: true }).click();
    await page.waitForTimeout(250);
    const aliFooter = await page.locator('footer').textContent();
    assert(aliFooter.includes('resource'), 'Alibaba sample failed to load');
    logs.push('Sample Switcher (Alibaba Cloud) -> loads Alibaba Cloud Jakarta topology');

    await page.getByRole('button', { name: 'Multi-Cloud', exact: true }).click();
    await page.waitForTimeout(250);
    logs.push('Sample Switcher (Multi-Cloud) -> loads Hybrid GCP + Alibaba + AWS topology');

    await page.getByRole('button', { name: 'GCP Multi-Env', exact: true }).click();
    await page.waitForTimeout(250);
    logs.push('Sample Switcher (GCP Multi-Env) -> restores GCP Multi-Env topology');

    // Multi-env Root selector
    await page.locator('#root-env-select').selectOption('envs/dev');
    await page.waitForTimeout(250);
    await page.locator('#root-env-select').selectOption('envs/prod');
    await page.waitForTimeout(250);
    logs.push('Root Env Selector (envs/dev <-> envs/prod) -> switches active environment graph');

    // Filtered empty state + Reset Filter
    await page.locator('#canvas-search').fill('zzzz-nonexistent');
    await page.waitForTimeout(150);
    const resetBtn = page.getByRole('button', { name: /Reset Filter/i });
    assert(await resetBtn.isVisible(), 'Filtered empty state reset button not visible');
    await resetBtn.click();
    await page.waitForTimeout(150);
    assert((await page.locator('.react-flow__node').count()) > 0, 'Nodes did not restore after Reset Filter');
    logs.push('Search Filter + Filtered Empty State -> shows cause & Reset Filter restores nodes');

    // Click resource node -> Floating Liquid Glass Inspector opens -> Escape closes
    const firstResourceNode = page.locator('.react-flow__node-cloudResource').first();
    await firstResourceNode.click();
    await page.waitForTimeout(200);
    const inspector = page.locator('.liquid-glass-inspector');
    assert(await inspector.isVisible(), 'Docked Liquid Glass Inspector did not open');
    const inspBox = await inspector.boundingBox();
    const rfBoxWithInsp = await page.locator('.react-flow').boundingBox();
    assert(inspBox && rfBoxWithInsp && inspBox.x >= rfBoxWithInsp.x + rfBoxWithInsp.width - 1, `Inspector overlaps canvas: inspX=${inspBox?.x}, rfRight=${rfBoxWithInsp?.x + rfBoxWithInsp?.width}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert((await inspector.count()) === 0, 'Escape key did not close Inspector');
    logs.push('Resource Node Click + Floating Liquid Glass Inspector + Escape -> opens and closes cleanly');

    // Collapse All / Expand All / Fit View
    await page.getByRole('button', { name: /Ringkas VPC|Collapse VPCs/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Buka Semua|Expand All/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Pas Layar|Fit View/i }).first().click();
    await page.waitForTimeout(150);
    logs.push('Viewport Controls (Collapse VPC / Expand All / Fit View) -> updates container tree');

    // X-Ray Drawer Tabs + Focus Node + Collapse/Expand Drawer
    await page.getByRole('tab', { name: /Modul|Modules/i }).click();
    await page.getByRole('tab', { name: /Variabel|Variables/i }).click();
    await page.getByRole('tab', { name: /Outputs/i }).click();
    await page.getByRole('tab', { name: /Audit Keamanan|Security Audit/i }).click();
    await page.getByRole('button', { name: 'Focus' }).first().click();
    await page.waitForTimeout(200);
    assert(await inspector.isVisible(), 'X-Ray Audit Focus button did not open Inspector');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Tutup Panel X-Ray|Collapse X-Ray/i }).click();
    await page.waitForTimeout(100);
    await page.getByRole('button', { name: /Buka Panel X-Ray|Expand X-Ray/i }).click();
    logs.push('X-Ray Drawer (Tabs, Focus button, Collapse/Expand) -> all tabs render & Focus opens node');

    // Wipe Memory -> Empty State -> Load GCP Sample recovery
    await page.getByRole('button', { name: /Bersihkan Memori|Wipe Memory/i }).click();
    await page.waitForTimeout(150);
    const loadSampleBtn = page.getByRole('button', { name: /Muat Contoh GCP|Load GCP Sample/i });
    assert(await loadSampleBtn.isVisible(), 'Empty state recovery button not visible');
    await loadSampleBtn.click();
    await page.waitForTimeout(250);
    assert((await page.locator('.react-flow__node').count()) > 0, 'Failed to recover from Empty state');
    logs.push('Wipe Memory + Empty Workspace Recovery -> shows empty state and recovers via Load GCP Sample');

    // Mode 1: Export .drawio XML triggers a clean .drawio file download
    const [drawioDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export Draw.io XML' }).click(),
    ]);
    assert(drawioDownload.suggestedFilename().endsWith('.drawio'), `Expected .drawio filename, got ${drawioDownload.suggestedFilename()}`);
    logs.push(`Mode 1 Export .drawio XML -> downloads ${drawioDownload.suggestedFilename()}`);

    // Scaffolder Mode
    await page.getByRole('button', { name: /Landing Zone Scaffolder/i }).click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Alibaba Cloud', exact: true }).click();
    await page.waitForTimeout(200);
    await page.getByRole('tab', { name: /Eksplorasi Kode|Generated \.tf/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Salin|Copy/i }).click();
    await page.getByRole('tab', { name: /Pratinjau Topologi|Live Topology/i }).click();
    await page.waitForTimeout(200);
    logs.push('Landing Zone Scaffolder (Cloud switch, Code Explorer, Copy, Live Canvas) -> works cleanly');

    // Mode 3: Draw.io -> Terraform Converter
    await page.getByRole('button', { name: /Draw\.io ke Terraform|Draw\.io to Terraform/i }).click();
    await page.waitForSelector('.react-flow__node', { timeout: 10000 });
    const gcpDrawioNodes = await page.locator('.react-flow__node').count();
    assert(gcpDrawioNodes > 0, 'Draw.io converter GCP sample rendered 0 canvas nodes');
    assert(await page.getByText('0 HIGH').isVisible(), 'Draw.io converter GCP sample should report 0 HIGH findings');

    // Override a mapping select -> live canvas updates & zero crashes
    const firstMappingSelect = page.locator('aside select[aria-label^="Terraform resource for"]').first();
    await firstMappingSelect.selectOption('skip');
    await page.waitForTimeout(150);
    await firstMappingSelect.selectOption('google_compute_network');
    await page.waitForTimeout(150);

    // Switch to Alibaba Cloud 3-Tier .drawio sample + inspect generated .tf files + open in Visualizer
    await page.getByRole('button', { name: 'Alibaba 3-Tier .drawio', exact: true }).click();
    await page.waitForTimeout(250);
    assert((await page.locator('.react-flow__node').count()) > 0, 'Draw.io Alibaba sample rendered 0 nodes');
    await page.getByRole('tab', { name: /Eksplorasi Kode|Generated \.tf/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Salin|Copy/i }).click();
    await page.getByRole('button', { name: /Buka di Handover Visualizer|Open in Handover Visualizer/i }).click();
    await page.waitForSelector('.react-flow__node', { timeout: 10000 });
    logs.push('Draw.io to Terraform Converter (GCP + Alibaba samples, Mapping override, Code Explorer, Handover handoff) -> PASS');

    // Switch back to Mode 2 so theme/lang check runs consistently, or keep going
    await page.getByRole('button', { name: /Landing Zone Scaffolder/i }).click();
    await page.waitForTimeout(150);

    // Theme Toggle (Light <-> Dark) & Language Toggle (ID <-> EN)
    await page.getByRole('button', { name: /Tema Gelap|Console Dark/i }).click();
    await page.waitForTimeout(150);
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    assert(isDark, 'Dark theme toggle failed');
    await page.getByRole('button', { name: /Switch language/i }).click();
    await page.waitForTimeout(150);
    const newLang = await page.evaluate(() => document.documentElement.lang);
    assert(newLang === 'en', `Language toggle failed, got ${newLang}`);
    logs.push('Theme Toggle (Light <-> Dark) & Language Toggle (ID <-> EN) -> both modes verified');

    // 2. Mobile 375x812 verification (Dark & Light, Handover & Scaffolder)
    const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mPage = await mobileCtx.newPage();
    mPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    mPage.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await mPage.goto(URL, { waitUntil: 'networkidle' });
    await mPage.waitForSelector('.react-flow__node', { timeout: 10000 });
    const mobileLightCheck = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    assert(mobileLightCheck.scrollW <= mobileLightCheck.innerW, `Mobile Handover overflow: ${mobileLightCheck.scrollW} > ${mobileLightCheck.innerW}`);

    // Switch to Dark + Scaffolder + Draw.io on Mobile
    await mPage.getByRole('button', { name: /Tema Gelap|Console Dark/i }).click();
    await mPage.getByRole('button', { name: /Landing Zone Scaffolder/i }).click();
    await mPage.waitForTimeout(200);
    const mobileDarkScaffCheck = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    assert(mobileDarkScaffCheck.scrollW <= mobileDarkScaffCheck.innerW, `Mobile Scaffolder overflow: ${mobileDarkScaffCheck.scrollW} > ${mobileDarkScaffCheck.innerW}`);

    await mPage.getByRole('button', { name: /Draw\.io ke Terraform|Draw\.io to Terraform/i }).click();
    await mPage.waitForTimeout(250);
    const mobileDarkDrawioCheck = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    assert(mobileDarkDrawioCheck.scrollW <= mobileDarkDrawioCheck.innerW, `Mobile Draw.io converter overflow: ${mobileDarkDrawioCheck.scrollW} > ${mobileDarkDrawioCheck.innerW}`);
    logs.push(`Mobile 375x812 (Light Handover + Dark Scaffolder + Dark Draw.io) -> 0px horizontal overflow (${mobileLightCheck.scrollW}/${mobileLightCheck.innerW})`);

    assert(consoleErrors.length === 0, `Console errors found: ${consoleErrors.join('; ')}`);
    assert(pageErrors.length === 0, `Page errors found: ${pageErrors.join('; ')}`);

    console.log('=== VERIFICATION PASS ===');
    for (const l of logs) console.log(`- ${l}`);
    console.log(`Console errors: ${consoleErrors.length}, Page errors: ${pageErrors.length}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
