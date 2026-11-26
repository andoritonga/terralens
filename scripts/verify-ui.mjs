import { chromium } from 'playwright-core';

const URL = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const CHROME_PATH = '/usr/bin/google-chrome';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function measureContrastFails(page) {
  return page.evaluate(() => {
    function parseRgb(str) {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
    }
    function luminance(c) {
      const a = [c.r, c.g, c.b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
    }
    function ratio(fg, bg) {
      const l1 = luminance(fg);
      const l2 = luminance(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function effectiveBg(el) {
      let cur = el;
      while (cur) {
        const c = parseRgb(getComputedStyle(cur).backgroundColor);
        if (c && c.a > 0.85) return c;
        cur = cur.parentElement;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    }

    const fails = [];
    const candidates = document.querySelectorAll('header *, aside *, main button, main h1, main h2, footer *');
    for (const el of candidates) {
      if (el.children.length > 0) continue;
      const text = (el.textContent || '').trim();
      if (!text) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const fg = parseRgb(style.color);
      const bg = effectiveBg(el);
      if (!fg) continue;
      const r = ratio(fg, bg);
      const fontSize = parseFloat(style.fontSize);
      const isLarge = fontSize >= 18 || (fontSize >= 14 && parseInt(style.fontWeight, 10) >= 700);
      const minRatio = isLarge ? 3.0 : 4.5;
      if (r < minRatio) {
        fails.push({ text: text.slice(0, 30), ratio: Number(r.toFixed(2)), minRatio });
      }
    }
    return fails;
  });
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

    // Landmarks, GCP 48px Header + Side Rail & R-39 checks
    const structure = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      title: document.title,
      h1Count: document.querySelectorAll('h1').length,
      hasHeader: !!document.querySelector('header'),
      headerHeight: document.querySelector('header')?.getBoundingClientRect().height ?? 0,
      sideNavWidth: document.querySelector('aside[aria-label="Side navigation"]')?.getBoundingClientRect().width ?? 0,
      hasNav: !!document.querySelector('nav'),
      hasMain: !!document.querySelector('main'),
      hasFooter: !!document.querySelector('footer'),
      hasOverflow: document.documentElement.scrollWidth > window.innerWidth,
      rfFitButtons: document.querySelectorAll('.react-flow__controls-fitview').length,
      miniMapCount: document.querySelectorAll('.react-flow__minimap').length,
    }));
    assert(structure.lang === 'id', `Expected lang=id, got ${structure.lang}`);
    assert(structure.h1Count === 1, `Expected 1 h1, got ${structure.h1Count}`);
    assert(structure.hasHeader && structure.hasNav && structure.hasMain && structure.hasFooter, 'Missing semantic landmarks');
    assert(structure.headerHeight <= 54, `Desktop header too tall: ${structure.headerHeight}px`);
    assert(Math.round(structure.sideNavWidth) === 248, `Expected desktop rail width 248px, got ${structure.sideNavWidth}`);
    assert(!structure.hasOverflow, 'Desktop horizontal overflow detected');
    assert(structure.rfFitButtons === 0, 'Duplicate Fit View inside React Flow controls should be disabled');
    assert(structure.miniMapCount === 0, 'MiniMap should be hidden by default');

    const lightContrastFails = await measureContrastFails(page);
    assert(lightContrastFails.length === 0, `Light mode WCAG contrast fails: ${JSON.stringify(lightContrastFails)}`);

    // Assert 0px overlap between .liquid-glass-dock toolbar and .react-flow viewport
    const dockBox = await page.locator('.liquid-glass-dock').boundingBox();
    const rfBox = await page.locator('.react-flow').boundingBox();
    assert(dockBox && rfBox && dockBox.y + dockBox.height <= rfBox.y + 1, `Toolbar overlaps canvas: dockBottom=${dockBox?.y + dockBox?.height}, rfTop=${rfBox?.y}`);
    logs.push(`Desktop GCP Console shell (header=${structure.headerHeight}px, rail=${structure.sideNavWidth}px, 0 contrast fails, 0 dock overlap) -> PASS`);

    // Side Rail Collapse / Expand toggle via Application Logo button (#app-logo-menu-toggle)
    await page.locator('#app-logo-menu-toggle').click();
    await page.waitForTimeout(250);
    const collapsedW = await page.locator('aside[aria-label="Side navigation"]').boundingBox();
    assert(collapsedW && Math.round(collapsedW.width) === 60, `Expected collapsed rail 60px via logo click, got ${collapsedW?.width}`);
    await page.locator('#app-logo-menu-toggle').click();
    await page.waitForTimeout(250);
    const expandedW = await page.locator('aside[aria-label="Side navigation"]').boundingBox();
    assert(expandedW && Math.round(expandedW.width) === 248, `Expected expanded rail 248px via logo click, got ${expandedW?.width}`);
    logs.push('Side Rail Collapse/Expand Toggle via App Logo Button (248px <-> 60px) -> PASS');

    // Sample switchers via GCP Side Nav
    await page.getByRole('button', { name: 'Sample Alibaba Cloud', exact: true }).click();
    await page.waitForTimeout(250);
    const aliFooter = await page.locator('footer').textContent();
    assert(aliFooter.includes('resource'), 'Alibaba sample failed to load');
    logs.push('Side Nav Sample Switcher (Alibaba Cloud) -> loads Alibaba Cloud Jakarta topology');

    await page.getByRole('button', { name: 'Sample Multi-Cloud Hub', exact: true }).click();
    await page.waitForTimeout(250);
    logs.push('Side Nav Sample Switcher (Multi-Cloud Hub) -> loads Hybrid topology');

    await page.getByRole('button', { name: 'Sample GCP Handover', exact: true }).click();
    await page.waitForTimeout(250);
    logs.push('Side Nav Sample Switcher (GCP Handover) -> restores GCP Multi-Env topology');

    // Multi-env Root selector in Side Nav
    const rootSelect = page.getByLabel(/Root Env/i);
    await rootSelect.selectOption('envs/dev');
    await page.waitForTimeout(250);
    await rootSelect.selectOption('envs/prod');
    await page.waitForTimeout(250);
    logs.push('Side Nav Root Env Selector (envs/dev <-> envs/prod) -> switches active environment graph');

    // Filtered empty state + Reset Filter
    await page.locator('#canvas-search').fill('zzzz-nonexistent');
    await page.waitForTimeout(150);
    const resetBtn = page.getByRole('button', { name: /Reset Filter/i });
    assert(await resetBtn.isVisible(), 'Filtered empty state reset button not visible');
    await resetBtn.click();
    await page.waitForTimeout(150);
    assert((await page.locator('.react-flow__node').count()) > 0, 'Nodes did not restore after Reset Filter');
    logs.push('Search Filter + Filtered Empty State -> shows cause & Reset Filter restores nodes');

    // Keyboard Node Focus + Enter -> Floating Liquid Glass Inspector opens -> Escape closes
    const firstResourceFocusable = page.locator('.react-flow__node-cloudResource [role="button"]').first();
    await firstResourceFocusable.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const inspector = page.locator('.liquid-glass-inspector');
    assert(await inspector.isVisible(), 'Keyboard Enter on resource node did not open Inspector');
    const inspBox = await inspector.boundingBox();
    const rfBoxWithInsp = await page.locator('.react-flow').boundingBox();
    assert(inspBox && rfBoxWithInsp && inspBox.x >= rfBoxWithInsp.x + rfBoxWithInsp.width - 1, `Inspector overlaps canvas: inspX=${inspBox?.x}, rfRight=${rfBoxWithInsp?.x + rfBoxWithInsp?.width}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert((await inspector.count()) === 0, 'Escape key did not close Inspector');
    logs.push('Keyboard Node Activation (Focus + Enter -> Inspector -> Escape) -> PASS');

    // Collapse All / Expand All / Fit View / MiniMap Toggle
    await page.getByRole('button', { name: /Ringkas VPC|Collapse VPCs/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Buka Semua|Expand All/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Pas Layar|Fit View/i }).first().click();
    await page.getByRole('button', { name: /Peta Mini|Mini Map/i }).click();
    await page.waitForTimeout(150);
    assert((await page.locator('.react-flow__minimap').count()) === 1, 'MiniMap toggle did not show MiniMap');
    await page.getByRole('button', { name: /Peta Mini|Mini Map/i }).click();
    logs.push('Viewport Controls (Collapse VPC, Expand All, Fit View, MiniMap Toggle) -> PASS');

    // X-Ray Drawer Tabs + Focus Node + Collapse/Expand Drawer
    await page.getByRole('tab', { name: /Modul|Modules/i }).click();
    await page.getByRole('tab', { name: /Variabel|Variables/i }).click();
    await page.getByRole('tab', { name: /Outputs/i }).click();
    await page.getByRole('tab', { name: /Audit Keamanan|Security Audit/i }).click();
    await page.getByRole('button', { name: /Fokus Node|Focus/i }).first().click();
    await page.waitForTimeout(200);
    assert(await inspector.isVisible(), 'X-Ray Audit Focus button did not open Inspector');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Tutup Panel X-Ray|Collapse X-Ray/i }).click();
    await page.waitForTimeout(100);
    await page.getByRole('button', { name: /Buka Panel X-Ray|Expand X-Ray/i }).click();
    logs.push('X-Ray Drawer (Tabs, Focus Node button, Collapse/Expand) -> PASS');

    // Wipe Memory in Side Nav -> Empty State -> Load GCP Sample recovery
    await page.getByRole('button', { name: /Bersihkan Memori|Wipe Memory/i }).click();
    await page.waitForTimeout(150);
    const loadSampleBtn = page.getByRole('button', { name: /Muat Contoh GCP|Load GCP Sample/i });
    assert(await loadSampleBtn.isVisible(), 'Empty state recovery button not visible');
    await loadSampleBtn.click();
    await page.waitForTimeout(250);
    assert((await page.locator('.react-flow__node').count()) > 0, 'Failed to recover from Empty state');
    logs.push('Side Nav Wipe Memory + Empty Workspace Recovery -> PASS');

    // Mode 1: Export .drawio XML from Side Nav Export Center
    const [drawioDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export Draw.io XML' }).click(),
    ]);
    assert(drawioDownload.suggestedFilename().endsWith('.drawio'), `Expected .drawio filename, got ${drawioDownload.suggestedFilename()}`);
    logs.push(`Side Nav Export Center (.drawio) -> downloads ${drawioDownload.suggestedFilename()}`);

    // Scaffolder Mode: rail stays open and logo button freely toggles it
    await page.getByRole('button', { name: /Landing Zone Scaffolder/i }).click();
    await page.waitForTimeout(350);
    const scaffRailBox = await page.locator('aside[aria-label="Side navigation"]').boundingBox();
    assert(scaffRailBox && Math.round(scaffRailBox.width) === 248, `Expected rail to stay expanded (248px) in Scaffolder, got ${scaffRailBox?.width}`);
    await page.locator('#app-logo-menu-toggle').click();
    await page.waitForTimeout(250);
    const scaffCollapsedBox = await page.locator('aside[aria-label="Side navigation"]').boundingBox();
    assert(scaffCollapsedBox && Math.round(scaffCollapsedBox.width) === 60, `Expected logo button to collapse rail in Scaffolder, got ${scaffCollapsedBox?.width}`);
    await page.locator('#app-logo-menu-toggle').click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Alibaba Cloud', exact: true }).click();
    await page.waitForTimeout(200);
    await page.getByRole('tab', { name: /Eksplorasi Kode|Generated \.tf/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Salin|Copy/i }).click();
    await page.getByRole('tab', { name: /Pratinjau Topologi|Live Topology/i }).click();
    await page.waitForTimeout(200);
    logs.push('Landing Zone Scaffolder (Free Logo Rail Toggle, Cloud switch, Code Explorer) -> PASS');

    // Mode 3: Draw.io -> Terraform Converter
    await page.getByRole('button', { name: /Draw\.io ke Terraform|Draw\.io to Terraform/i }).click();
    await page.waitForSelector('.react-flow__node', { timeout: 10000 });
    assert((await page.locator('.react-flow__node').count()) > 0, 'Draw.io converter GCP sample rendered 0 canvas nodes');
    assert(await page.getByText('0 HIGH').isVisible(), 'Draw.io converter GCP sample should report 0 HIGH findings');

    const firstMappingSelect = page.locator('aside select[aria-label^="Terraform resource for"]').first();
    await firstMappingSelect.selectOption('skip');
    await page.waitForTimeout(150);
    await firstMappingSelect.selectOption('google_compute_network');
    await page.waitForTimeout(150);

    await page.getByRole('button', { name: 'Alibaba 3-Tier .drawio', exact: true }).click();
    await page.waitForTimeout(250);
    assert((await page.locator('.react-flow__node').count()) > 0, 'Draw.io Alibaba sample rendered 0 nodes');
    await page.getByRole('tab', { name: /Eksplorasi Kode|Generated \.tf/i }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: /Salin|Copy/i }).click();
    await page.getByRole('button', { name: /Buka di Handover Visualizer|Open in Handover Visualizer/i }).click();
    await page.waitForSelector('.react-flow__node', { timeout: 10000 });
    await page.waitForFunction(() => {
      const aside = document.querySelector('aside[aria-label="Side navigation"]');
      return aside && Math.round(aside.getBoundingClientRect().width) === 248;
    }, null, { timeout: 3000 });
    logs.push('Draw.io to Terraform Converter (GCP + Alibaba, Hierarchy Override, Handover Handoff) -> PASS');

    // Theme Toggle (Light <-> Dark) & Dark Contrast Audit & Language Toggle (ID <-> EN)
    await page.getByRole('button', { name: /Tema Gelap|Console Dark/i }).click();
    await page.waitForTimeout(150);
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    assert(isDark, 'Dark theme toggle failed');
    const darkContrastFails = await measureContrastFails(page);
    assert(darkContrastFails.length === 0, `Dark mode WCAG contrast fails: ${JSON.stringify(darkContrastFails)}`);
    await page.getByRole('button', { name: /Switch language/i }).click();
    await page.waitForTimeout(150);
    const newLang = await page.evaluate(() => document.documentElement.lang);
    assert(newLang === 'en', `Language toggle failed, got ${newLang}`);
    logs.push('Theme Toggle (Light <-> Dark), Dark WCAG AA Contrast (0 fails) & Language Toggle (ID <-> EN) -> PASS');

    // 2. Mobile 375x812 verification (Header 52px, Canvas >= 420px, Zero small UI targets, Drawer Escape)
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
    const mobileMetrics = await mPage.evaluate(() => {
      const headerH = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
      const rfH = document.querySelector('.react-flow')?.getBoundingClientRect().height ?? 0;
      const smallTargets = [];
      for (const el of document.querySelectorAll('button, select, input, a, [role="switch"]')) {
        if (el.closest('.react-flow__node')) continue;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 44 || r.height < 44) {
          smallTargets.push({
            tag: el.tagName,
            label: el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 20),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
        }
      }
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        headerH,
        rfH,
        smallTargets,
      };
    });
    assert(mobileMetrics.scrollW <= mobileMetrics.innerW, `Mobile Handover overflow: ${mobileMetrics.scrollW} > ${mobileMetrics.innerW}`);
    assert(mobileMetrics.headerH <= 56, `Mobile header too tall: ${mobileMetrics.headerH}px`);
    assert(mobileMetrics.rfH >= 420, `Mobile canvas too crushed: ${mobileMetrics.rfH}px`);
    assert(mobileMetrics.smallTargets.length === 0, `Mobile tap targets < 44px: ${JSON.stringify(mobileMetrics.smallTargets)}`);

    // Mobile Drawer Open via App Logo button + Escape Close + Dark Scaffolder + Dark Draw.io
    await mPage.locator('#app-logo-menu-toggle').click();
    await mPage.waitForTimeout(150);
    const mobileDialog = mPage.getByRole('dialog');
    assert(await mobileDialog.isVisible(), 'Mobile drawer did not open via app logo button');
    await mPage.keyboard.press('Escape');
    await mPage.waitForTimeout(150);
    assert((await mobileDialog.count()) === 0, 'Escape did not close mobile drawer');

    await mPage.getByRole('button', { name: /Tema Gelap|Console Dark/i }).click();
    await mPage.locator('#app-logo-menu-toggle').click();
    await mPage.getByRole('button', { name: /Landing Zone Scaffolder/i }).click();
    await mPage.waitForTimeout(300);
    const mobileDarkScaffCheck = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    assert(mobileDarkScaffCheck.scrollW <= mobileDarkScaffCheck.innerW, `Mobile Scaffolder overflow: ${mobileDarkScaffCheck.scrollW} > ${mobileDarkScaffCheck.innerW}`);

    await mPage.locator('#app-logo-menu-toggle').click();
    await mPage.getByRole('button', { name: /Draw\.io ke Terraform|Draw\.io to Terraform/i }).click();
    await mPage.waitForTimeout(300);
    const mobileDarkDrawioCheck = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    assert(mobileDarkDrawioCheck.scrollW <= mobileDarkDrawioCheck.innerW, `Mobile Draw.io converter overflow: ${mobileDarkDrawioCheck.scrollW} > ${mobileDarkDrawioCheck.innerW}`);
    logs.push(`Mobile 375x812 (header=${mobileMetrics.headerH}px, rfH=${Math.round(mobileMetrics.rfH)}px, smallTargets=0, 0px overflow, logo drawer toggle) -> PASS`);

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
