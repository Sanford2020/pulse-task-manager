const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const shots = path.join(root, 'screenshots', 'qa');
fs.mkdirSync(shots, { recursive: true });

(async () => {
  const electronApp = await electron.launch({
    args: [root],
    cwd: root,
    executablePath: require('electron'),
    env: { ...process.env, PULSE_MAXIMIZE: '0' }
  });
  const page = await electronApp.firstWindow();
  const logs = [];
  page.on('console', msg => {
    const t = msg.type();
    if (t === 'error' || t === 'warning') {
      const text = `[${t}] ${msg.text()}`;
      if (!logs.includes(text)) logs.push(text);
      console.log(text);
    }
  });
  page.on('pageerror', err => console.log('[pageerror]', err.message));
  const started = Date.now();
  try {
    await page.waitForSelector('.app', { timeout: 20000 });
  } catch (e) {
    console.log('APP NOT READY in 20s. URL:', page.url());
    console.log('BODY TEXT:', (await page.locator('body').innerText()).slice(0, 800));
    await page.screenshot({ path: path.join(shots, '00-stuck.png') });
    await electronApp.close();
    process.exit(1);
  }
  console.log('APP READY in', Date.now() - started, 'ms');
  await page.waitForTimeout(11000);
  await page.screenshot({ path: path.join(shots, '01-overview.png') });
  console.log('saved overview');

  const navigate = async (label, file, waitMs = 1800) => {
    await page.locator('.sidebar .nav-item', { hasText: label }).first().click();
    await page.waitForTimeout(waitMs);
    await page.screenshot({ path: path.join(shots, file) });
    console.log('saved', file);
  };

  await navigate('性能监视', '02-performance-cpu.png', 1500);
  await page.locator('.perf-nav-item', { hasText: '内存' }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(shots, '03-performance-memory.png') });
  await page.locator('.perf-nav-item', { hasText: 'GPU' }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(shots, '04-performance-gpu.png') });
  await page.locator('.perf-nav-item', { hasText: '磁盘' }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(shots, '05-performance-disk.png') });
  await page.locator('.perf-nav-item', { hasText: '网络' }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(shots, '06-performance-network.png') });

  await navigate('进程管理', '07-processes.png', 2600);
  await navigate('网络连接', '08-network.png', 2600);
  await navigate('启动应用', '09-startup.png', 2600);
  await navigate('Windows 服务', '10-services.png', 2600);
  await navigate('系统信息', '11-system.png', 1800);
  await navigate('设置', '12-settings.png', 1400);

  // Command palette
  await page.keyboard.press('Control+K');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, '13-palette.png') });
  await page.keyboard.press('Escape');

  console.log('CONSOLE ISSUES:', logs.length);
  await electronApp.close();
})().catch(err => {
  console.error('QA ERROR', err);
  process.exit(1);
});
