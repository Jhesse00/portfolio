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

async function main() {
  const offline = await measure(async () => { throw new Error('isolated offline fixture'); });
  assert.equal(offline.status, 'unavailable', 'network failure must never invent a successful duration');
  assert.equal(offline.durationMs, undefined);
  const httpError = await measure(async () => new Response('ok', { status: 503 }));
  assert.equal(httpError.status, 'unavailable', 'HTTP error must not produce successful duration');
  assert.equal(httpError.durationMs, undefined);
  const wrongBody = await measure(async () => new Response('<!doctype html>fallback page'));
  assert.equal(wrongBody.status, 'unavailable', 'wrong body must not produce successful duration');
  assert.equal(wrongBody.durationMs, undefined);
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
  assert.equal(timedOut.status, 'unavailable');
  assert.equal(timedOut.durationMs, undefined);
  assert.equal(requestSignal.aborted, true);

  const bodyFailure = await measure(async () => ({ ok: true, text: async () => { throw new Error('body read failed'); } }));
  assert.equal(bodyFailure.status, 'unavailable');
  assert.equal(bodyFailure.durationMs, undefined);
  const cancelled = new AbortController();
  cancelled.abort();
  let fetched = false;
  const preAborted = await load(helper, { fetch: async () => { fetched = true; } }).measureConnection(cancelled.signal);
  assert.equal(preAborted.status, 'unavailable');
  assert.equal(fetched, false, 'unmounted request must not start');

  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { TelemetryBar } = load(path.join(root, 'src/components/TelemetryBar.tsx'));
  assert.doesNotMatch(require('node:fs').readFileSync(path.join(root, 'src/components/TelemetryBar.tsx'), 'utf8'), /Duration is HTTP request time|TLS version\/cipher are unavailable|Checks time out after/, 'Connection details must omit explanatory paragraph');
  const markup = renderToStaticMarkup(React.createElement(TelemetryBar));
  assert.match(markup, /Website connection/, 'widget must identify website connection, not system health');
  assert.doesNotMatch(markup, /Systems Nominal|Operational|TLS 1\.3|AES-256|HTTP\/2|System Telemetry/);
  assert.match(markup, /Checking/, 'initial state must not claim successful connection');
  // Exercise actual effect lifecycle without DOM or external network.
  const effects = [];
  const states = [];
  let stateWrites = 0;
  const hooks = {
    useState(initial) {
      const index = states.push(initial) - 1;
      return [initial, value => { stateWrites++; states[index] = value; }];
    },
    useEffect: effect => effects.push(effect),
  };
  let interval;
  let intervalCleared = false;
  let fetches = 0;
  let activeSignal;
  let resolveFetch;
  const lifecycle = load(path.join(root, 'src/components/TelemetryBar.tsx'), {
    require: name => name === 'react' ? hooks : require(name),
    setInterval: callback => { interval = callback; return 1; },
    clearInterval: () => { intervalCleared = true; },
    fetch: (url, options) => {
      fetches++;
      activeSignal = options.signal;
      return new Promise(resolve => { resolveFetch = resolve; });
    },
  });
  lifecycle.TelemetryBar();
  const stop = effects[2]();
  interval();
  assert.equal(fetches, 1, 'interval must not overlap pending request');
  stop();
  assert.equal(intervalCleared, true);
  assert.equal(activeSignal.aborted, true, 'unmount must abort request');
  const writesAtUnmount = stateWrites;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stateWrites, writesAtUnmount, 'unmount must prevent later state writes');
  interval();
  assert.equal(fetches, 1, 'stopped interval cannot start request');

  const stopRetry = effects[2]();
  assert.equal(fetches, 2, 'refresh effect must start fresh request');
  resolveFetch(new Response('ok'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(states[0].status, 'available', 'retry can recover');
  assert.equal(states[1], false);
  interval();
  assert.equal(fetches, 3);
  resolveFetch(new Response('offline', { status: 503 }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(states[0].status, 'unavailable');
  assert.equal(states[0].durationMs, undefined, 'failure clears previous success');
  stopRetry();
  console.log('telemetry: success/body timing, HTTP/wrong-body/network/timeout failures, abort, overlap, retry and honest initial UI passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
