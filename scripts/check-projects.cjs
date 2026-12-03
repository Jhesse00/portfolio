const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '..');
const code = esbuild.buildSync({
  stdin: { contents: 'export { projects } from "./src/data/projects"; export { Projects } from "./src/components/Projects";', resolveDir: root, loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  packages: 'external', jsx: 'automatic', alias: { '@': path.join(root, 'src') },
}).outputFiles[0].text;
const compiled = { exports: {} };
new Function('require', 'module', 'exports', code)(require, compiled, compiled.exports);
const { projects, Projects } = compiled.exports;
assert.equal(projects.length, 4);
const aws = projects.find(p => p.title === 'AWS Cloud Threat Detection Lab');
assert.ok(aws, 'AWS investigation must replace unsupported help-desk project');
const endpoint = projects.find(p => p.githubLink?.endsWith('/endpoint-triage-pro'));
assert.ok(endpoint, 'Endpoint code must link directly to its repository');
assert.ok(aws.featured && endpoint.featured, 'AWS and endpoint must share top billing');
assert.deepEqual(projects.slice(0, 2), [aws, endpoint]);
for (const project of projects) {
  if (project.githubLink) assert.match(project.githubLink, /^https:\/\/github\.com\/Jhesse00\/[^/#]+$/);
}
for (const project of [aws, endpoint]) {
  assert.ok(project.previewImage && project.previewAlt, 'Evidence image needs descriptive alt text');
  assert.ok(fs.existsSync(path.join(root, 'public', project.previewImage)));
}
const html = renderToStaticMarkup(React.createElement(Projects));
assert.ok(html.includes('1,278') && html.includes('44') && html.includes('61.5%'));
assert.ok(html.includes(aws.previewImage) && html.includes(endpoint.previewImage));
assert.ok(html.includes('Case study'));
assert.doesNotMatch(html, /<figcaption|Open image for full.size|Repository screenshot:/, 'Project photos must have no visible captions');
assert.ok(!html.includes('md:col-span-2'), 'Featured projects must sit beside each other on desktop');
assert.ok(!html.includes('Help Desk Support &amp; Ticketing Lab'));
console.log('Project checks passed: direct links, paired features, evidence images, verified findings.');
