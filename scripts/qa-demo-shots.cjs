/**
 * Launches Pulse in demo mode (--demo), verifies every view renders without errors,
 * and regenerates the curated README screenshots using synthetic data (no personal info).
 */
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const shots = path.join(root, 'screenshots');
fs.mkdirSync(shots, { recursive: true });

(async () => {
  const app = await electron.launch({
    args: [root, '--demo'],
    cwd: root,
    executablePath: require('electron'),
    env: { ...process.env, PULSE_MAXIMIZE: '0', PULSE_DEMO: '1' }
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
      console.log('[console error]', msg.text().slice(0, 300));
    }
  });
  page.on('pageerror', err => {
    errors.push(err.message);
    console.log('[pageerror]', err.message);
  });
  await page.waitForSelector('.app', { timeout: 20000 });
  console.log('demo app ready');
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(shots, '01-overview.png') });
  console.log('saved 01-overview.png');

  const go = async (key, waitMs = 1100) => {
    await page.keyboard.press(`Control+${key}`);
    await page.waitForTimeout(waitMs);
  };

  await go(2, 1400);
  await page.screenshot({ path: path.join(shots, '02-performance-cpu.png') });
  await page.locator('.perf-nav-item', { hasText: '内存' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shots, '03-performance-memory.png') });
  await page.locator('.perf-nav-item', { hasText: 'GPU' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shots, '04-performance-gpu.png') });
  await page.locator('.perf-nav-item', { hasText: '磁盘' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shots, '05-performance-disk.png') });
  await page.locator('.perf-nav-item', { hasText: '网络' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shots, '06-performance-network.png') });

  await go(3, 1700);
  await page.screenshot({ path: path.join(shots, '07-processes.png') });
  const heading = await page.locator('.view-head h1').innerText();
  const selectedTitle = await page.locator('.proc-drawer h2').innerText().catch(() => '');
  console.log('processes view:', heading, '/ selected:', selectedTitle);

  await go(4, 2300);
  await page.screenshot({ path: path.join(shots, '08-network.png') });
  await go(5, 1700);
  await page.screenshot({ path: path.join(shots, '09-startup.png') });
  await go(6, 1800);
  await page.screenshot({ path: path.join(shots, '10-services.png') });
  await go(7, 1100);
  await page.screenshot({ path: path.join(shots, '11-system.png') });
  await go(8, 1000);
  await page.screenshot({ path: path.join(shots, '12-settings.png') });

  await page.keyboard.press('Control+K');
  await page.waitForSelector('.palette');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, '13-palette.png') });
  await page.keyboard.press('Escape');

  // Sanity check demo interactions
  await go(3, 1200);
  await page.locator('.filter-chip', { hasText: '后台进程' }).click();
  await page.waitForTimeout(500);
  console.log('background filter header:', (await page.locator('.proc-group-row').first().innerText()).replace(/\n/g, ' '));
  await page.locator('.filter-chip', { hasText: '全部' }).click();
  await page.locator('.proc-head-actions input').fill('nova');
  await page.waitForTimeout(500);
  console.log('search nova rows:', await page.locator('.proc-row').count());
  await page.locator('.proc-head-actions .search-clear').click();

  console.log('console errors:', errors.length);
  await app.close();
  process.exit(errors.length ? 1 : 0);
})().catch(err => {
  console.error('DEMO QA ERROR', err);
  process.exit(1);
});
