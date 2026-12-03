const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildSync } = require('esbuild');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/components/TelemetryBar.tsx'), 'utf8');
assert.ok(!source.includes('resolvedOptions().timeZone'), 'IP timezone must not come from browser settings');
assert.ok(source.includes('IP timezone (estimated)'), 'Timezone label must identify IP estimate');
const navbar = fs.readFileSync(path.join(root, 'src/components/Navbar.tsx'), 'utf8');
assert.ok(!navbar.includes('resolvedOptions().timeZone'), 'Header clock must use IP timezone too');
assert.ok(navbar.includes('/api/timezone'), 'Header must read same-origin IP timezone');
assert.ok(!navbar.includes('setTime(now.toLocaleTimeString());'), 'Clock failure must not fall back to browser timezone');
const handler = require('../api/timezone');
function request(headers = {}, method = 'GET') {
  const result = { headers: {}, statusCode: 200 };
  const response = {
    setHeader: (key, value) => { result.headers[key] = value; },
    status: code => { result.statusCode = code; return response; },
    json: body => { result.body = body; },
    end: () => {},
  };
  handler({ headers, method }, response);
  return result;
}
assert.deepEqual(request({ 'x-vercel-ip-timezone': 'Asia/Tokyo' }).body, { timezone: 'Asia/Tokyo' });
for (const value of [undefined, '', 'Not/A_Zone', ['Europe/London'], '<script>alert(1)</script>']) {
  assert.deepEqual(request({ 'x-vercel-ip-timezone': value }).body, { timezone: null });
}
assert.deepEqual(request({ 'x-forwarded-for': '8.8.8.8' }).body, { timezone: null }, 'Never infer from arbitrary IP headers');
assert.match(request().headers['Cache-Control'], /private.*no-store/);
assert.equal(request({}, 'POST').statusCode, 405);
const config = require('../vercel.json');
assert.ok(config.builds.some(build => build.src === 'api/timezone.js' && build.use === '@vercel/node'));
const routeIndex = config.routes.findIndex(route => route.src === '/api/timezone');
assert.ok(routeIndex >= 0, 'IP timezone route must exist');
assert.equal(config.routes[routeIndex].dest, '/api/timezone.js');
assert.ok(routeIndex < config.routes.findIndex(route => route.src === '/(.*)'));
const code = buildSync({ entryPoints: [path.join(root, 'src/components/TelemetryBar.tsx')], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic' }).outputFiles[0].text;
async function run(fetch) {
  const states = [], effects = [];
  let expire, cleared = false;
  const react = {
    useState(value) { const index = states.push(value) - 1; return [value, next => { states[index] = next; }]; },
    useEffect(effect) { effects.push(effect); },
  };
  const sandbox = {
    module: { exports: {} }, require: name => name === 'react' ? react : require(name),
    window: { location: { protocol: 'https:' } }, navigator: {}, Intl, AbortController,
    fetch, performance, setTimeout: callback => { expire = callback; return 1; }, clearTimeout: () => { cleared = true; },
  };
  vm.runInNewContext(code, sandbox);
  sandbox.module.exports.TelemetryBar();
  const stop = effects[1](); // IP lookup effect; connection probe remains separate.
  await new Promise(resolve => setImmediate(resolve));
  return { states, stop, expire, cleared: () => cleared };
}
async function main() {
  const valid = await run(async (url, options) => {
    assert.equal(url, '/api/timezone');
    assert.equal(options.cache, 'no-store');
    return new Response(JSON.stringify({ timezone: 'Asia/Tokyo' }));
  });
  assert.equal(valid.states[5], 'Asia/Tokyo');
  assert.equal(valid.cleared(), true);
  valid.stop();
  for (const fetch of [
    async () => { throw new Error('offline fixture'); },
    async () => new Response('{}', { status: 503 }),
    async () => new Response('not json'),
    async () => new Response(JSON.stringify({ timezone: null })),
    async () => new Response(JSON.stringify({ timezone: 'Invalid/Zone' })),
  ]) {
    const result = await run(fetch);
    assert.equal(result.states[5], 'Unavailable');
    result.stop();
  }
  let signal;
  const pending = await run((url, options) => {
    signal = options.signal;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  });
  pending.expire();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(signal.aborted, true);
  assert.equal(pending.states[5], 'Unavailable');
  let resolve;
  const unmounted = await run(() => new Promise(done => { resolve = done; }));
  unmounted.stop();
  resolve(new Response(JSON.stringify({ timezone: 'Europe/London' })));
  await new Promise(done => setImmediate(done));
  assert.equal(unmounted.states[5], 'Checking…', 'Unmount must prevent later state writes');
  console.log('IP timezone: platform header, validation, private caching, same-origin fetch, failure, timeout and unmount checks passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
