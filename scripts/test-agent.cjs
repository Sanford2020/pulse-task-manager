const { spawn } = require('child_process');
const readline = require('readline');
const path = require('path');
const exe = path.join(__dirname, '..', 'agent', 'bin', 'Release', 'net8.0-windows', 'PulseAgent.exe');
const child = spawn(exe, ['--watch'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
let snaps = 0, last = Date.now(), pending = new Map(), seq = 1, testedCmds = false;
const rl = readline.createInterface({ input: child.stdout });
child.stderr.on('data', d => console.error('STDERR', d.toString()));
function cmd(action, payload) {
  return new Promise((resolve) => {
    const id = String(seq++);
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ id, action, payload }) + '\n');
  });
}
rl.on('line', async (line) => {
  const t = Date.now();
  let msg;
  try { msg = JSON.parse(line); } catch (e) { console.log('BAD JSON', line.slice(0, 200)); return; }
  if (msg.type === 'hello') {
    console.log('HELLO in', t - start, 'ms', JSON.stringify(msg.data, null, 1).slice(0, 1600));
    start = t;
  }
  if (msg.type === 'agent-error') console.log('AGENT ERROR', msg.error);
  if (msg.type === 'snapshot') {
    snaps++;
    const s = msg.data;
    console.log(`SNAP #${snaps} bytes=${line.length} dt=${t - last}ms cpu=${s.cpu.total}% cores=${s.cpu.perCore.length} freq=${s.cpu.freqMhz} mem=${(s.mem.used / 2 ** 30).toFixed(1)}/${(s.mem.total / 2 ** 30).toFixed(1)}GB(${s.mem.percent}%) gpu=${s.gpu.util}% ${s.gpu.name} vram=${(s.gpu.memUsed / 2 ** 20).toFixed(0)}/${(s.gpu.memTotal / 2 ** 20).toFixed(0)}MB temp=${s.gpu.temp} power=${s.gpu.power} disk=${s.disk.active}% r=${(s.disk.readBps / 1e6).toFixed(1)}MB/s w=${(s.disk.writeBps / 1e6).toFixed(1)}MB/s net=${(s.net.rxBps / 1e3).toFixed(0)}/${(s.net.txBps / 1e3).toFixed(0)}KB/s procs=${s.processes.length} threads=${s.cpu.threadCount} handles=${s.cpu.handleCount} battery=${JSON.stringify(s.battery)}`);
    console.log('  top:', s.processes.slice(0, 6).map(p => `${p.name}(${p.pid}) cpu=${p.cpu} mem=${(p.mem / 2 ** 20).toFixed(0)}MB gpu=${p.gpu} user=${p.user} title=${p.title.slice(0, 24)}`).join(' | '));
    console.log('  adapters:', s.net.adapters.slice(0, 4).map(a => `${a.name}:${a.description.slice(0, 24)} rx=${(a.rxBps / 1e3).toFixed(0)} v=${a.isVirtual}`).join(' | '));
    if (!s.gpu.memTotal) console.log('  GPU WARNING: memTotal 0');
    if (snaps === 3 && !testedCmds) {
      testedCmds = true;
      const topPaths = [...new Set(s.processes.map(p => p.path).filter(Boolean))].slice(0, 4);
      let r = await cmd('icons', { paths: topPaths });
      console.log('ICONS', Array.isArray(r.result) ? r.result.map(x => [path.basename(x.path), x.icon ? x.icon.length : null]) : r);
      let t0 = Date.now(); r = await cmd('startup-list', {});
      console.log('STARTUP', Date.now() - t0, 'ms', r.ok ? r.result.length : r.error, r.ok ? r.result.slice(0, 5).map(x => [x.name, x.enabled, x.source, x.command.slice(0, 50)]) : '');
      t0 = Date.now(); r = await cmd('services-list', {});
      console.log('SERVICES', Date.now() - t0, 'ms', r.ok ? r.result.length : r.error, r.ok ? r.result.slice(0, 3).map(x => [x.name, x.status, x.startType, x.pid, x.canStop]) : '');
      t0 = Date.now(); r = await cmd('connections-list', {});
      console.log('CONNS', Date.now() - t0, 'ms', r.ok ? r.result.length : r.error, r.ok ? r.result.slice(0, 5).map(x => `${x.protocol} ${x.localAddress}:${x.localPort} -> ${x.remoteAddress}:${x.remotePort} ${x.state} ${x.name}`) : '');
      const top = s.processes.find(p => p.pid > 100);
      t0 = Date.now(); r = await cmd('detail', { pid: top.pid });
      console.log('DETAIL', Date.now() - t0, 'ms', JSON.stringify(r.result).slice(0, 800));
      r = await cmd('static', {});
      console.log('STATIC gpus', r.result.gpus.map(g => [g.name, g.vramTotal, g.isVirtual]), 'primary', r.result.primaryGpu.name, r.result.primaryGpu.vramTotal, 'board', r.result.board);
      setTimeout(() => { child.kill(); process.exit(0); }, 2500);
    }
    last = t;
  }
  if (msg.type === 'response') { const res = pending.get(msg.id); pending.delete(msg.id); if (res) res(msg); }
});
let start = Date.now();
setTimeout(() => { console.log('TIMEOUT'); child.kill(); process.exit(1); }, 35000);
