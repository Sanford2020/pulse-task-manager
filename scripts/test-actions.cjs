const { spawn, execFileSync } = require('child_process');
const readline = require('readline');
const path = require('path');
const exe = path.join(__dirname, '..', 'agent', 'bin', 'Release', 'net8.0-windows', 'PulseAgent.exe');
const child = spawn(exe, ['--watch'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
const rl = readline.createInterface({ input: child.stdout });
let seq = 1;
const pending = new Map();
let lastSnap = null;
const snaps = [];
child.stderr.on('data', d => { const t = d.toString(); if (!t.includes('PROC-DEBUG')) process.stderr.write('[agent] ' + t); });
function cmd(action, payload) {
  return new Promise((resolve) => {
    const id = String(seq++);
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ id, action, payload }) + '\n');
  });
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function waitForSnapshots(n = 2) {
  const target = snaps.length + n;
  return new Promise((resolve) => {
    const timer = setInterval(() => { if (snaps.length >= target) { clearInterval(timer); resolve(); } }, 60);
  });
}
rl.on('line', (line) => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  if (msg.type === 'snapshot') { lastSnap = msg.data; snaps.push(msg.data); }
  if (msg.type === 'response') { const r = pending.get(msg.id); pending.delete(msg.id); if (r) r(msg); }
});
async function findProc(pid) {
  for (let i = 0; i < 4; i++) {
    if (lastSnap && lastSnap.processes.some(p => p.pid === pid)) return lastSnap.processes.find(p => p.pid === pid);
    await sleep(300);
  }
  return null;
}
(async () => {
  try {
    while (!lastSnap || snaps.length < 2) await sleep(100);
    console.log('READY snap series cpu=', lastSnap.series.cpu.length);
    const note = spawn('ping.exe', ['-n', '60', '127.0.0.1'], { detached: true, stdio: 'ignore', windowsHide: true });
    const pid = note.pid;
    note.unref();
    let p = await findProc(pid);
    console.log('PING found:', !!p, p && { pid: p.pid, name: p.name, cpu: p.cpu, mem: p.mem, user: p.user, title: p.title, status: p.status });
    let r = await cmd('detail', { pid });
    console.log('DETAIL:', r.ok, r.ok ? { path: r.result.path, cmd: r.result.commandLine, desc: r.result.description, company: r.result.company } : r.error);
    r = await cmd('suspend', { pid }); console.log('SUSPEND:', r.ok ? r.result.message : r.error);
    await waitForSnapshots(2); p = await findProc(pid); console.log('  now status=', p && p.status, 'suspended=', p && p.suspended);
    r = await cmd('suspend', { pid, resume: true }); console.log('RESUME:', r.ok ? r.result.message : r.error);
    await waitForSnapshots(2); p = await findProc(pid); console.log('  now status=', p && p.status);
    r = await cmd('priority', { pid, priority: 'high' }); console.log('PRIORITY high:', r.ok ? r.result.message : r.error);
    await waitForSnapshots(2); p = await findProc(pid); console.log('  now priority=', p && p.priority, p && p.basePriority);
    r = await cmd('priority', { pid, priority: 'normal' }); console.log('PRIORITY normal:', r.ok ? r.result.message : r.error);
    r = await cmd('efficiency', { pid, enabled: true }); console.log('ECO on:', r.ok ? r.result.message : r.error);
    await waitForSnapshots(2); p = await findProc(pid); console.log('  now eco=', p && p.eco);
    if (r.ok) { const r2 = await cmd('efficiency', { pid, enabled: false }); console.log('ECO off:', r2.ok ? r2.result.message : r2.error); }
    // Service error path (non-admin should refuse; not changing anything)
    r = await cmd('service-action', { name: 'Spooler', op: 'stop' }); console.log('SERVICE stop (expected refusal if non-admin):', r.ok, r.ok ? r.result.message : r.error);

    // Startup toggle round-trip using a synthetic HKCU Run value, always cleaned up.
    execFileSync('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'PulseSelfTest', '/t', 'REG_SZ', '/d', 'notepad.exe', '/f'], { stdio: 'ignore' });
    try {
      r = await cmd('startup-list', {});
      let item = r.ok && r.result.find(x => x.valueName === 'PulseSelfTest');
      console.log('STARTUP added item:', !!item, item && { id: item.id, enabled: item.enabled, canToggle: item.canToggle, name: item.name });
      if (item) {
        r = await cmd('startup-toggle', { id: item.id });
        let it2 = r.ok && r.result.find(x => x.valueName === 'PulseSelfTest');
        console.log('STARTUP toggle off:', r.ok ? it2 && it2.enabled : r.error);
        r = await cmd('startup-toggle', { id: item.id });
        let it3 = r.ok && r.result.find(x => x.valueName === 'PulseSelfTest');
        console.log('STARTUP toggle on:', r.ok ? it3 && it3.enabled : r.error);
      }
    } finally {
      try { execFileSync('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'PulseSelfTest', '/f'], { stdio: 'ignore' }); } catch { }
      try { execFileSync('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', '/v', 'PulseSelfTest', '/f'], { stdio: 'ignore' }); } catch { }
    }

    r = await cmd('kill', { pid, tree: true }); console.log('KILL:', r.ok ? r.result.message : r.error);
    await waitForSnapshots(2); p = await findProc(pid); console.log('  still exists:', !!p);
    r = await cmd('kill', { pid: 4, tree: false }); console.log('KILL system (expected refusal):', r.ok, r.ok ? r.result : r.error);
    r = await cmd('priority', { pid, priority: 'high' }); console.log('PRIORITY on exited (expected error):', r.ok, r.ok ? r.result : r.error);
    console.log('ACTIONS TEST COMPLETE');
  } catch (e) {
    console.error('TEST ERROR', e);
  } finally {
    child.kill();
    process.exit(0);
  }
})();
setTimeout(() => { console.log('TIMEOUT'); child.kill(); process.exit(1); }, 45000);
