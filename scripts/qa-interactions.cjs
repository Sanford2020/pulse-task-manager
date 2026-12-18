const { _electron: electron } = require('playwright');
const { spawn } = require('child_process');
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
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ping = spawn('ping.exe', ['-n', '120', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' });
  const pid = ping.pid;
  await sleep(400);
  const app = await electron.launch({ args: [root], cwd: root, executablePath: require('electron'), env: { ...process.env, PULSE_MAXIMIZE: '0' } });
  const page = await app.firstWindow();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForSelector('.app', { timeout: 20000 });
  await page.waitForTimeout(5500);
  check('app boots', true);

  // Navigate to processes via Ctrl+3
  await page.keyboard.press('Control+3');
  await page.waitForTimeout(1500);
  check('Ctrl+3 opens processes', (await page.locator('.view-head h1').innerText()).includes('进程管理'));
  const selBox = await page.locator('.proc-row.is-selected').boundingBox();
  const scrollBox = await page.locator('.proc-scroll').boundingBox();
  check('auto-selected process scrolled into view', !!selBox && !!scrollBox && selBox.y >= scrollBox.y - 2 && selBox.y + selBox.height <= scrollBox.y + scrollBox.height + 2, JSON.stringify(selBox) + ' vs ' + JSON.stringify(scrollBox));
  await page.screenshot({ path: path.join(shots, '20-processes-autoselect.png') });

  // Search for ping PID
  const search = page.locator('.proc-head-actions input');
  await search.fill(String(pid));
  await page.waitForTimeout(700);
  const rowCount = await page.locator('.proc-row').count();
  check('search by PID returns ping only', rowCount === 1 && (await page.locator('.proc-row .proc-name').innerText()).toUpperCase().includes('PING'), `rows=${rowCount} name=${rowCount ? await page.locator('.proc-row .proc-name').innerText() : ''}`);
  await page.locator('.proc-row').first().click();
  await page.waitForTimeout(900);
  check('clicking row opens drawer', (await page.locator('.proc-drawer h2').innerText()).toUpperCase().includes('PING'));
  const pathText = await page.locator('.proc-drawer .drawer-path').first().innerText();
  check('detail command line/path loaded', pathText.toUpperCase().includes('PING.EXE'), pathText);
  await page.screenshot({ path: path.join(shots, '21-process-detail.png') });

  // Suspend / resume
  await page.locator('.proc-drawer .drawer-action', { hasText: '挂起进程' }).click();
  await page.waitForTimeout(1500);
  check('suspend marks process', (await page.locator('.proc-row .proc-flag').innerText().catch(() => '')).includes('已挂起'));
  await page.locator('.proc-drawer .drawer-action', { hasText: '恢复进程' }).click();
  await page.waitForTimeout(1500);
  const flagsAfterResume = await page.locator('.proc-row .proc-flag').count();
  check('resume clears suspended flag', flagsAfterResume === 0, `flags=${flagsAfterResume}`);

  // Efficiency mode
  await page.locator('.proc-drawer .drawer-action', { hasText: '效率模式' }).click();
  await page.waitForTimeout(1500);
  const flagTexts = await page.locator('.proc-row .proc-flag').allInnerTexts();
  check('efficiency mode marks process', flagTexts.some(t => t.includes('效率')), flagTexts.join(','));
  await page.locator('.proc-drawer .drawer-action', { hasText: '关闭效率模式' }).click();
  await page.waitForTimeout(1500);
  check('efficiency mode toggles off', (await page.locator('.proc-row .proc-flag').count()) === 0);

  // Priority
  const select = page.locator('#priority-select');
  await select.selectOption('high');
  await page.waitForTimeout(1700);
  check('priority set to high', (await select.inputValue()) === 'high', await select.inputValue());
  await select.selectOption('normal');
  await page.waitForTimeout(1700);
  check('priority restored to normal', (await select.inputValue()) === 'normal');

  // Kill: cancel then confirm
  await page.locator('.proc-drawer .drawer-action.action-danger', { hasText: '结束任务' }).click();
  await page.waitForSelector('.modal-card');
  check('kill confirmation appears', (await page.locator('.modal-card h3').innerText()).includes('结束任务'));
  await page.screenshot({ path: path.join(shots, '22-kill-confirm.png') });
  await page.locator('.modal-footer .btn-ghost').click();
  await page.waitForTimeout(400);
  check('cancel keeps modal closed and process alive', (await page.locator('.modal-card').count()) === 0 && ping.exitCode === null);
  await page.locator('.proc-drawer .drawer-action.action-danger', { hasText: '结束任务' }).click();
  await page.waitForSelector('.modal-card');
  await page.locator('.modal-footer .btn-danger').click();
  await page.waitForTimeout(2000);
  let aliveAfterKill = true;
  try { process.kill(pid, 0); } catch { aliveAfterKill = false; }
  check('confirmed kill terminates process', !aliveAfterKill);
  check('toast confirms kill', (await page.locator('.toast').last().innerText().catch(() => '')).includes('已结束'));
  check('drawer closes after process exits', (await page.locator('.proc-drawer').count()) === 0);

  // Clear search + filter chips
  await page.locator('.proc-head-actions .search-clear').click();
  await page.waitForTimeout(500);
  await page.locator('.filter-chip', { hasText: '后台进程' }).click();
  await page.waitForTimeout(600);
  check('background filter shows group header', (await page.locator('.proc-group-row').first().innerText()).includes('后台进程'));
  await page.locator('.filter-chip', { hasText: '高占用' }).click();
  await page.waitForTimeout(600);
  check('heavy filter renders flat group', (await page.locator('.proc-group-row').first().innerText()).includes('高占用'));
  await page.locator('.proc-thead .th-sort', { hasText: '内存' }).click();
  await page.waitForTimeout(600);
  check('sort by memory toggles', (await page.locator('.proc-thead .th-sort.is-sorted').innerText()).includes('内存'));
  await page.screenshot({ path: path.join(shots, '23-processes-heavy.png') });
  await page.locator('.filter-chip', { hasText: '全部' }).click();

  // Context menu
  await page.locator('.proc-row').first().click({ button: 'right' });
  await page.waitForTimeout(400);
  check('context menu opens on right click', (await page.locator('.context-menu').count()) === 1 && (await page.locator('.context-menu').innerText()).includes('结束任务'));
  await page.screenshot({ path: path.join(shots, '24-context-menu.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Escape closes context menu', (await page.locator('.context-menu').count()) === 0);

  // Command palette search + jump to process
  await page.keyboard.press('Control+K');
  await page.waitForSelector('.palette');
  await page.locator('.palette-input-row input').fill('msedge');
  await page.waitForTimeout(500);
  const paletteText = await page.locator('.palette').innerText();
  check('palette finds msedge processes', paletteText.includes('msedge') && paletteText.includes('进程'));
  await page.screenshot({ path: path.join(shots, '25-palette-processes.png') });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  const drawerTitle = await page.locator('.proc-drawer h2').innerText().catch(() => '');
  check('palette opens selected process drawer', drawerTitle.toLowerCase().includes('msedge'), drawerTitle);

  // Settings always-on-top toggle
  await page.keyboard.press('Control+8');
  await page.waitForTimeout(900);
  const stateBefore = await page.evaluate(() => window.pulse.windowGetState());
  const pinToggle = page.locator('.settings-card .toggle').first();
  await pinToggle.click();
  await page.waitForTimeout(1000);
  const stateOn = await page.evaluate(() => window.pulse.windowGetState());
  if (stateOn.alwaysOnTop !== true) {
    console.log('DEBUG pin: aria=', await pinToggle.getAttribute('aria-checked'), 'toasts=', await page.locator('.toast').allInnerTexts(), 'main=', JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => ({ top: w.isAlwaysOnTop(), focused: w.isFocused() })))));
  }
  check('always-on-top toggles on', stateBefore.alwaysOnTop === false && stateOn.alwaysOnTop === true, JSON.stringify(stateOn));
  await page.locator('.settings-card .toggle').first().click();
  await page.waitForTimeout(1000);
  const stateOff = await page.evaluate(() => window.pulse.windowGetState());
  check('always-on-top toggles off', stateOff.alwaysOnTop === false);

  // Services confirm cancel
  await page.keyboard.press('Control+6');
  await page.waitForTimeout(1600);
  const stopBtn = page.locator('.service-drawer .drawer-action', { hasText: '停止' });
  if (await stopBtn.isEnabled()) {
    await stopBtn.click();
    await page.waitForSelector('.modal-card');
    check('service stop confirmation appears', (await page.locator('.modal-card').innerText()).includes('停止 Windows 服务'));
    await page.locator('.modal-footer .btn-ghost').click();
    await page.waitForTimeout(300);
    check('service stop cancel works', (await page.locator('.modal-card').count()) === 0);
  } else {
    check('service stop button available', false, 'button disabled');
  }

  check('no renderer errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  const failed = results.filter(r => !r.ok);
  console.log(`SUMMARY: ${results.length - failed.length}/${results.length} passed`);
  try { ping.kill(); } catch {}
  await app.close();
  process.exit(failed.length ? 1 : 0);
})().catch(err => {
  console.error('QA INTERACTION ERROR', err);
  process.exit(1);
});
