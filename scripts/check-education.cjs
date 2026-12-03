const assert = require('node:assert/strict');
const path = require('node:path');
const { buildSync } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const { outputFiles } = buildSync({
  stdin: {
    contents: 'export { Experience } from "./src/components/Experience"; export { About } from "./src/components/About";',
    resolveDir: path.resolve(__dirname, '..'),
    loader: 'tsx',
  },
  alias: { '@': path.resolve(__dirname, '../src') },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  jsx: 'automatic',
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputFiles[0].text)(require, loaded, loaded.exports);
const render = (component) => renderToStaticMarkup(React.createElement(component));
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const experience = render(loaded.exports.Experience);
const education = experience.slice(experience.indexOf('id="education"'));
const cards = [...education.matchAll(/<article\b[^>]*>(.*?)<\/article>/gs)].map((match) => text(match[1]));
assert.equal(cards.length, 2, 'Education must render two semantic school entries');
for (const fact of ['New York University', 'B.S. in Information Systems and Technology', 'Expected May 2028', 'GPA 4.00/4.00']) {
  assert.ok(cards[0].includes(fact), `NYU missing: ${fact}`);
}
assert.deepEqual(cards[0].match(/\b20\d{2}\b/g), ['2028'], 'NYU must not invent a starting date');
for (const fact of ['University at Albany, SUNY', 'Cybersecurity Studies', '2024–2026', 'GPA 3.87/4.00']) {
  assert.ok(cards[1].includes(fact), `Albany missing: ${fact}`);
}
assert.doesNotMatch(cards[1], /degree|B\.S\.|bachelor|master/i, 'Albany studies must not claim a degree');
assert.match(education, /src="\/assets\/logos\/albany.png"[^>]*alt="University at Albany, SUNY logo"/, 'Albany education card must show school logo');
assert.match(render(loaded.exports.About), /src="\/assets\/logos\/albany.png"/, 'Experience & education row must include Albany logo');
const employment = text(experience.slice(0, experience.indexOf('id="education"')));
for (const detail of [
  'Commercial Driver', 'AutoZone', 'Aug 2025 — Jun 2026',
  'Supported commercial customers, including dealerships and local businesses, while coordinating orders, deliveries, and issue resolution.',
  'Delivered 20–30 commercial orders per shift and verified or processed 100+ product orders weekly.',
  'Resolved inventory and order discrepancies with a 5–7 person team to minimize delays.',
  'Remote Customer Service Representative', 'U-Haul', 'Mar 2022 — Aug 2022',
  'Supported 40–60+ customers daily by phone, diagnosing account and service issues and clearly explaining resolutions.',
  'Documented requests in internal CRM systems, escalated complex cases, and completed 40+ hours of remote support training.',
]) assert.ok(employment.includes(detail), `Employment changed: ${detail}`);
const about = text(render(loaded.exports.About));
assert.ok(about.includes('Active Directory (lab)'), 'Skill badge must qualify lab experience');
assert.ok(about.includes('lab experience with Active Directory'), 'Narrative must explicitly qualify lab experience');
assert.equal((about.match(/Active Directory/g) || []).length, 2, 'All Active Directory mentions must be covered');
console.log('Education, employment preservation, and Active Directory lab checks passed.');
