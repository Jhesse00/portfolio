const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

const root = path.join(__dirname, '..');
const helper = path.join(root, 'src/lib/telemetry.ts');
function load(entryPoint, globals = {}) {
  const { outputFiles } = buildSync({
    entryPoints: [entryPoint], bundle: true, write: false, platform: 'node',
    format: 'cjs', packages: 'external', jsx: 'automatic',
  });
  const sandbox = {
    module: { exports: {} }, performance, AbortController, setTimeout, clearTimeout,
    require, ...globals,
  };
  vm.runInNewContext(outputFiles[0].text, sandbox);
  return sandbox.module.exports;
}

// Controlled fetch fixtures only; no external network or public fixture numbers.
function measure(fetch) {
  return load(helper, { fetch }).measureConnection(new AbortController().signal);
}


// Small hook runner: assertions inspect rendered output, never hook positions.
function createWidgetHarness({ fetch, connection = {}, protocol = 'https:' } = {}) {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const slots = [], effects = [], timers = new Map();
  let cursor = 0, nextTimer = 0, clock = 1700000000000, writes = 0, tree;
  const window = new EventTarget();
  window.location = { protocol };
  const document = new EventTarget();
  document.visibilityState = 'visible';
  const network = Object.assign(new EventTarget(), connection);
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { writes++; slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((dep, i) => !Object.is(dep, slots[index].deps[i]))) {
        effects.push(() => { slots[index]?.stop?.(); slots[index] = { deps, stop: effect() }; });
      }
    },
  };
  const makeTimer = (callback, delay, interval = false) => {
    const id = ++nextTimer; timers.set(id, { callback, due: clock + delay, delay, interval }); return id;
  };
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
  const passthrough = ({ children }) => React.createElement(React.Fragment, null, children);
  const widget = load(path.join(root, 'src/components/TelemetryBar.tsx'), {
    require: name => name === 'react' ? hooks : name === '@radix-ui/react-popover' ? { Root: passthrough, Trigger: passthrough, Portal: passthrough, Content: passthrough, Close: passthrough } : require(name),
    window, document, navigator: { connection: network }, Intl, Date: ClockDate,
    performance: { now: () => clock }, fetch,
    setTimeout: (fn, delay) => makeTimer(fn, delay), clearTimeout: id => timers.delete(id),
    setInterval: (fn, delay) => makeTimer(fn, delay, true), clearInterval: id => timers.delete(id),
  });
  const render = () => { cursor = 0; tree = widget.TelemetryBar(); while (effects.length) effects.shift()(); return tree; };
  render();
  return {
    render,
    html: () => renderToStaticMarkup(render()),
    flush: async () => { await new Promise(resolve => setImmediate(resolve)); render(); },
    emit: type => window.dispatchEvent(new Event(type)),
    suspend: ms => { clock += ms; },
    visibility: state => { document.visibilityState = state; document.dispatchEvent(new Event('visibilitychange')); },
    estimates: values => { for (const key of ['effectiveType', 'rtt', 'downlink']) delete network[key]; Object.assign(network, values); network.dispatchEvent(new Event('change')); },
    clickRefresh() {
      render();
      const visit = node => {
        if (!node || typeof node !== 'object') return;
        if (node.type === 'button' && node.props.onClick) { node.props.onClick(); return true; }
        return React.Children.toArray(node.props?.children).some(visit);
      };
      assert.ok(visit(tree), 'refresh button exists');
    },
    advance(ms) {
      clock += ms;
      // Throttled tab: invoke each due callback once, never catch up missed ticks.
      for (const [id, timer] of [...timers]) if (timer.due <= clock && timers.has(id)) {
        timers.delete(id);
        if (timer.interval) timers.set(id, { ...timer, due: clock + timer.delay });
        timer.callback();
      }
      render();
    },
    stop() { for (const slot of slots) slot?.stop?.(); },
    writes: () => writes,
    timers: () => timers.size,
  };
}
module.exports = { createWidgetHarness, load };

async function main() {
  const offline = await measure(async () => { throw new Error('isolated offline fixture'); });
  assert.equal(offline.status, 'network-error', 'fetch failure is not proof of offline status');
  assert.ok(Number.isFinite(offline.durationMs));
  assert.ok(Number.isFinite(offline.checkedAt));
  const httpError = await measure(async () => new Response('ok', { status: 503 }));
  assert.equal(httpError.status, 'http-error');
  assert.equal(httpError.httpStatus, 503);
  const wrongBody = await measure(async () => new Response('<!doctype html>fallback page'));
  assert.equal(wrongBody.status, 'unexpected-response');
  assert.equal(wrongBody.httpStatus, 200);
  let clock = 100;
  let bodyRead = false;
  const success = await load(helper, {
    performance: { now: () => clock },
    fetch: async (url, options) => {
      assert.equal(url, '/ping.txt');
      assert.equal(options.cache, 'no-store');
      assert.ok(options.signal instanceof AbortSignal);
      clock = 120;
      return { ok: true, text: async () => { bodyRead = true; clock = 180; return 'ok\r\n'; } };
    },
  }).measureConnection(new AbortController().signal);
  assert.equal(bodyRead, true);
  assert.equal(success.status, 'available');
  assert.equal(success.durationMs, 80, 'duration includes full response body');

  let expire;
  let requestSignal;
  const pending = load(helper, {
    setTimeout: callback => { expire = callback; return 1; }, clearTimeout() {},
    fetch: async (url, options) => {
      requestSignal = options.signal;
      return new Promise(() => {}); // Fixture intentionally ignores abort.
    },
  }).measureConnection(new AbortController().signal);
  await Promise.resolve();
  assert.equal(typeof expire, 'function', 'request must have a bounded timeout');
  expire();
  const timedOut = await Promise.race([pending, new Promise(resolve => setImmediate(() => resolve('still pending')))]);
  assert.notEqual(timedOut, 'still pending', 'timeout must settle even if fetch ignores abort');
  assert.equal(timedOut.status, 'timeout');
  assert.ok(Number.isFinite(timedOut.durationMs));
  assert.equal(requestSignal.aborted, true);

  const bodyFailure = await measure(async () => ({ ok: true, text: async () => { throw new Error('body read failed'); } }));
  assert.equal(bodyFailure.status, 'network-error');
  const cancelled = new AbortController();
  cancelled.abort();
  let fetched = false;
  const preAborted = await load(helper, { fetch: async () => { fetched = true; } }).measureConnection(cancelled.signal);
  assert.equal(preAborted.status, 'cancelled');
  assert.equal(fetched, false, 'unmounted request must not start');

  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { TelemetryBar } = load(path.join(root, 'src/components/TelemetryBar.tsx'));
  assert.doesNotMatch(require('node:fs').readFileSync(path.join(root, 'src/components/TelemetryBar.tsx'), 'utf8'), /Duration is HTTP request time|TLS version\/cipher are unavailable|Checks time out after/, 'Connection details must omit explanatory paragraph');
  const markup = renderToStaticMarkup(React.createElement(TelemetryBar));
  assert.match(markup, /Website connection/, 'widget must identify website connection, not system health');
  assert.doesNotMatch(markup, /Systems Nominal|Operational|TLS 1\.3|AES-256|HTTP\/2|System Telemetry/);
  assert.match(markup, /Checking/, 'initial state must not claim successful connection');
  const hidden = createWidgetHarness({
    protocol: 'file:', fetch: async url => url === '/ping.txt' ? new Response('ok') : new Response('{}'),
  });
  await hidden.flush();
  assert.doesNotMatch(hidden.html(), /Unknown|Unavailable|Not reported|URL scheme|IP timezone|Browser connection estimate/);
  hidden.estimates({ effectiveType: '4g', rtt: 50, downlink: 10 });
  assert.match(hidden.html(), /4g/);
  assert.match(hidden.html(), /50 ms/);
  assert.match(hidden.html(), /10 Mbps/);
  hidden.estimates({ effectiveType: 'wifi', rtt: 0, downlink: NaN });
  assert.doesNotMatch(hidden.html(), /Browser .*estimate|50 ms|10 Mbps/);
  hidden.stop();
  for (const [fetch, label, code] of [
    [async () => new Response('error', { status: 503 }), 'HTTP error', '503'],
    [async () => new Response('<html>'), 'Unexpected response', '200'],
    [async () => { throw new Error('fetch blocked'); }, 'Request failed', null],
  ]) {
    const failed = createWidgetHarness({ fetch: async url => url === '/ping.txt' ? fetch() : new Response('{}') });
    await failed.flush();
    assert.match(failed.html(), new RegExp(label));
    assert.doesNotMatch(failed.html(), /Unavailable|Offline|bg-emerald-400/);
    if (code) assert.match(failed.html(), new RegExp(`HTTP status<.*${code}`));
    assert.match(failed.html(), /Last check|Completed/);
    failed.stop();
  }
  let checks = 0, lookups = 0;
  const live = createWidgetHarness({ fetch: async url => {
    if (url === '/ping.txt') { checks++; return new Response('ok'); }
    lookups++; return new Response(JSON.stringify({ timezone: 'Asia/Tokyo' }));
  } });
  await live.flush();
  assert.match(live.html(), /Last: .*ms/);
  assert.match(live.html(), /Last check age/);
  assert.match(live.html(), /Asia\/Tokyo/);
  live.suspend(35000);
  assert.match(live.html(), /Stale/, 'wall-clock freshness survives delayed polling/age timers');
  assert.doesNotMatch(live.html(), /bg-emerald-400/);
  live.visibility('hidden');
  live.advance(60000);
  await live.flush();
  assert.equal(checks, 1, 'hidden tabs must not poll');
  assert.match(live.html(), /Stale/);
  assert.doesNotMatch(live.html(), /bg-emerald-400/);
  live.visibility('visible');
  await live.flush();
  assert.equal(checks, 2, 'visibility resume checks once without missed-interval burst');
  assert.equal(lookups, 2, 'resume refreshes IP timezone too');
  live.emit('online'); live.emit('offline'); live.emit('pageshow'); live.emit('focus');
  await live.flush();
  assert.equal(checks, 2, 'clustered events coalesce');
  live.advance(1000);
  await live.flush();
  assert.equal(checks, 3, 'coalesced network/resume event eventually checks');
  assert.equal(lookups, 3);
  live.advance(20000);
  await live.flush();
  assert.equal(checks, 4);
  assert.equal(lookups, 4, 'periodic checks refresh timezone');
  live.clickRefresh();
  live.advance(1000);
  await live.flush();
  assert.equal(checks, 5);
  assert.equal(lookups, 5, 'manual checks refresh timezone');
  live.stop();
  const stoppedChecks = checks, stoppedWrites = live.writes();
  live.emit('online'); live.emit('offline'); live.emit('focus'); live.emit('pageshow'); live.visibility('visible');
  live.estimates({ effectiveType: '4g' });
  live.advance(60000);
  await live.flush();
  assert.equal(checks, stoppedChecks, 'unmount removes all event listeners and polling');
  assert.equal(live.writes(), stoppedWrites, 'unmount prevents state writes');
  assert.equal(live.timers(), 0, 'unmount clears timers');

  let completeProbe;
  let interruptedChecks = 0;
  const interruptedWidget = createWidgetHarness({ fetch: async url => {
    if (url !== '/ping.txt') return new Response(JSON.stringify({ timezone: 'Asia/Tokyo' }));
    interruptedChecks++;
    return new Promise(resolve => { completeProbe = resolve; });
  } });
  interruptedWidget.visibility('hidden');
  completeProbe(new Response('ok'));
  await interruptedWidget.flush();
  assert.doesNotMatch(interruptedWidget.html(), /bg-emerald-400|IP timezone/, 'hidden completion must not restore live-looking values');
  interruptedWidget.visibility('visible');
  interruptedWidget.advance(1000);
  assert.equal(interruptedChecks, 2);
  interruptedWidget.emit('offline');
  completeProbe(new Response('ok'));
  await interruptedWidget.flush();
  assert.doesNotMatch(interruptedWidget.html(), /bg-emerald-400/, 'network event invalidates in-flight measurement');
  interruptedWidget.advance(1000);
  assert.equal(interruptedChecks, 3, 'event during request schedules exactly one follow-up');
  interruptedWidget.stop();

  const timedOutWidget = createWidgetHarness({ fetch: () => new Promise(() => {}) });
  timedOutWidget.advance(6000);
  await timedOutWidget.flush();
  assert.match(timedOutWidget.html(), /Request timed out/, 'throttled timers must still show measured timeout');
  assert.doesNotMatch(timedOutWidget.html(), /disabled=""|Unavailable|IP timezone/);
  timedOutWidget.stop();

  let signals = [], requests = 0;
  const pendingWidget = createWidgetHarness({ fetch: (url, options) => {
    requests++; signals.push(options.signal); return new Promise(() => {});
  } });
  pendingWidget.emit('online'); pendingWidget.emit('focus'); pendingWidget.clickRefresh();
  pendingWidget.advance(1000);
  assert.equal(requests, 2, 'probe and timezone run once, no overlapping refresh');
  pendingWidget.stop();
  assert.ok(signals.every(signal => signal.aborted), 'unmount aborts both requests');
  const stoppedPendingWrites = pendingWidget.writes();
  await pendingWidget.flush();
  assert.equal(pendingWidget.writes(), stoppedPendingWrites);
  console.log('telemetry: body-inclusive timing, distinct failures/status, timeout/abort, hidden fields/live estimates, stale age, visibility/network refresh, overlap/coalescing and unmount cleanup passed');
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
