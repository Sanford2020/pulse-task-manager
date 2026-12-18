const { _electron: electron } = require('playwright');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const shots = path.join(root, 'screenshots', 'qa');
fs.mkdirSync(shots, { recursive: true });
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const APPROVED_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
const VALUE_NAME = 'PulseUiSelfTest';
const results = [];
function check(name, ok, extra = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
}
function regDelete(key, value) {
  try { execFileSync('reg.exe', ['delete', key, '/v', value, '/f'], { stdio: 'ignore' }); } catch {}
}

(async () => {
  regDelete(RUN_KEY, VALUE_NAME);
  regDelete(APPROVED_KEY, VALUE_NAME);
  execFileSync('reg.exe', ['add', RUN_KEY, '/v', VALUE_NAME, '/t', 'REG_SZ', '/d', 'notepad.exe', '/f'], { stdio: 'ignore' });
  let app;
  try {
    app = await electron.launch({ args: [root], cwd: root, executablePath: require('electron'), env: { ...process.env, PULSE_MAXIMIZE: '0' } });
    const page = await app.firstWindow();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.waitForSelector('.app', { timeout: 20000 });
    await page.waitForTimeout(1200);
    await page.keyboard.press('Control+5');
    await page.waitForTimeout(1600);
    check('startup view opens', (await page.locator('.view-head h1').innerText()).includes('启动应用'));
    const allText = await page.locator('.startup-toolbar').innerText();
    check('startup counts look sane', /全部\s+\d+/.test(allText), allText.replace(/\n/g, ' '));
    const search = page.locator('.startup-toolbar input');
    await search.fill('PulseUiSelfTest');
    await page.waitForTimeout(500);
    const rows = page.locator('.startup-row');
    check('synthetic startup item appears', (await rows.count()) === 1, `rows=${await rows.count()}`);
    const toggle = rows.first().locator('.toggle');
    check('item starts enabled', (await toggle.getAttribute('aria-checked')) === 'true');
    await toggle.click();
    await page.waitForTimeout(1200);
    check('toggle disables startup item', (await toggle.getAttribute('aria-checked')) === 'false', 'toast=' + (await page.locator('.toast').last().innerText().catch(() => '')));
    await page.screenshot({ path: path.join(shots, '26-startup-toggle.png') });
    await toggle.click();
    await page.waitForTimeout(1200);
    check('toggle re-enables startup item', (await toggle.getAttribute('aria-checked')) === 'true');

    // Copy system summary on Settings
    await page.keyboard.press('Control+8');
    await page.waitForTimeout(900);
    await page.locator('.settings-button-row .btn-ghost').click();
    await page.waitForTimeout(500);
    const clip = await app.evaluate(({ clipboard }) => clipboard.readText());
    check('copy system summary to clipboard', clip.includes('Pulse 系统摘要') && clip.includes('处理器'), clip.slice(0, 60).replace(/\n/g, ' | '));
    check('no renderer errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (err) {
    console.error('QA STARTUP ERROR', err);
    check('test run completed', false, err.message);
  } finally {
    regDelete(RUN_KEY, VALUE_NAME);
    regDelete(APPROVED_KEY, VALUE_NAME);
    try { await app?.close(); } catch {}
  }
  const failed = results.filter(r => !r.ok);
  console.log(`SUMMARY: ${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
