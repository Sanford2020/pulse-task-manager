const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const shots = path.join(root, 'screenshots', 'qa');
fs.mkdirSync(shots, { recursive: true });
const results = [];
function check(name, ok, extra = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
}
(async () => {
  const app = await electron.launch({ args: [root], cwd: root, executablePath: require('electron'), env: { ...process.env, PULSE_MAXIMIZE: '0' } });
  const page = await app.firstWindow();
  await page.waitForSelector('.app', { timeout: 20000 });
  await page.waitForTimeout(6500);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1240, 780); w.center(); });
  await page.waitForTimeout(1500);
  const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth }));
  check('window resized to minimum', vp.w <= 1260 && vp.h <= 800, JSON.stringify(vp));
  check('no horizontal overflow on overview', vp.sw <= vp.w + 1, `${vp.sw} vs ${vp.w}`);
  await page.screenshot({ path: path.join(shots, '40-small-overview.png') });

  await page.keyboard.press('Control+3');
  await page.waitForTimeout(1800);
  const overflowProc = await page.evaluate(() => ({ w: innerWidth, sw: document.documentElement.scrollWidth }));
  check('no horizontal overflow on processes', overflowProc.sw <= overflowProc.w + 1, `${overflowProc.sw} vs ${overflowProc.w}`);
  const drawer = await page.locator('.proc-drawer').boundingBox();
  check('drawer visible at minimum width', !!drawer && drawer.x >= 0 && drawer.x + drawer.width <= vp.w + 2, JSON.stringify(drawer));
  await page.screenshot({ path: path.join(shots, '41-small-processes.png') });

  await page.keyboard.press('Control+4');
  await page.waitForTimeout(2400);
  const overflowNet = await page.evaluate(() => ({ w: innerWidth, sw: document.documentElement.scrollWidth }));
  check('no horizontal overflow on network', overflowNet.sw <= overflowNet.w + 1, `${overflowNet.sw} vs ${overflowNet.w}`);
  await page.screenshot({ path: path.join(shots, '42-small-network.png') });
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(shots, '43-small-performance.png') });
  const failed = results.filter(r => !r.ok);
  console.log(`SUMMARY: ${results.length - failed.length}/${results.length} passed`);
  await app.close();
  process.exit(failed.length ? 1 : 0);
})().catch(err => { console.error('SMALL QA ERROR', err); process.exit(1); });
