const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/components/TelemetryBar.tsx'), 'utf8');
assert.ok(!source.includes('resolvedOptions().timeZone'), 'IP timezone must not come from browser settings');
assert.ok(source.includes('IP timezone (estimated)'), 'Timezone label must identify IP estimate');
const navbar = fs.readFileSync(path.join(root, 'src/components/Navbar.tsx'), 'utf8');
assert.doesNotMatch(navbar, /Unavailable|Unknown|Checking…/, 'Header must hide unknown clock instead of displaying placeholders');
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
const { createWidgetHarness } = require('./check-telemetry.cjs');
async function run(lookup) {
  const widget = createWidgetHarness({ fetch: (url, options) => {
    if (url === '/ping.txt') return Promise.resolve(new Response('ok'));
    assert.equal(url, '/api/timezone');
    assert.equal(options.cache, 'no-store');
    return lookup(url, options);
  } });
  await widget.flush();
  return widget;
}
async function main() {
  const valid = await run(async () => new Response(JSON.stringify({ timezone: 'Asia/Tokyo' })));
  assert.match(valid.html(), /IP timezone \(estimated\).*Asia\/Tokyo/);
  valid.stop();
  for (const lookup of [
    async () => { throw new Error('network fixture'); },
    async () => new Response('{}', { status: 503 }),
    async () => new Response('not json'),
    async () => new Response(JSON.stringify({ timezone: null })),
    async () => new Response(JSON.stringify({ timezone: 'Invalid/Zone' })),
    async () => new Response(JSON.stringify({ timezone: 42 })),
    async () => new Response(JSON.stringify({ timezone: '' })),
    async () => new Response(JSON.stringify({ timezone: 'x'.repeat(100) })),
  ]) {
    const widget = await run(lookup);
    assert.doesNotMatch(widget.html(), /IP timezone|Unavailable|Unknown|Not reported/);
    widget.stop();
  }
  let lookups = 0;
  const refreshed = await run(async () => new Response(JSON.stringify({ timezone: ++lookups === 1 ? 'Asia/Tokyo' : null })));
  assert.match(refreshed.html(), /Asia\/Tokyo/);
  refreshed.advance(20000);
  assert.doesNotMatch(refreshed.html(), /IP timezone|Asia\/Tokyo/, 'refresh hides previous timezone until lookup resolves');
  await refreshed.flush();
  assert.doesNotMatch(refreshed.html(), /IP timezone|Asia\/Tokyo/, 'failed refresh clears previous timezone');
  refreshed.stop();
  let signal;
  const pending = await run((url, options) => { signal = options.signal; return new Promise(() => {}); });
  pending.advance(5500);
  await pending.flush();
  assert.equal(signal.aborted, true);
  assert.doesNotMatch(pending.html(), /IP timezone|Unavailable|Unknown/);
  assert.doesNotMatch(pending.html(), /disabled=""/, 'ignored abort must not leave widget stuck checking');
  pending.stop();
  let resolveLookup;
  const unmounted = await run(() => new Promise(resolve => { resolveLookup = resolve; }));
  unmounted.stop();
  const writes = unmounted.writes();
  resolveLookup(new Response(JSON.stringify({ timezone: 'Europe/London' })));
  await unmounted.flush();
  assert.equal(unmounted.writes(), writes, 'unmount guards timezone state');
  assert.equal(unmounted.timers(), 0);
  console.log('IP timezone: platform validation/cache/route, hidden invalid data, refresh clears history, bounded timeout and unmount passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
