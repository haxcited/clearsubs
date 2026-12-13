const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const ext = path.join(root, 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
assert.equal(manifest.manifest_version, 3);
assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'scripting'].sort());
assert.ok(!manifest.host_permissions && !manifest.content_scripts && !manifest.background);
assert.ok(!manifest.externally_connectable && !manifest.web_accessible_resources);
assert.ok(fs.existsSync(path.join(ext, manifest.action.default_popup)));
for (const file of fs.readdirSync(ext).filter(f => f.endsWith('.js'))) {
  cp.execFileSync(process.execPath, ['--check', path.join(ext, file)], { stdio: 'inherit' });
  const source = fs.readFileSync(path.join(ext, file), 'utf8');
  assert.ok(!/\b(?:fetch|XMLHttpRequest|WebSocket|eval)\s*\(/.test(source), `${file}: unexpected networking or dynamic code`);
}
const html = fs.readFileSync(path.join(ext, manifest.action.default_popup), 'utf8');
assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(html), 'No inline JavaScript');
for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  if (!/^(https?:|data:)/.test(match[1])) assert.ok(fs.existsSync(path.join(ext, match[1])), match[1]);
}
console.log('Manifest, minimal permissions, packaged resources and JavaScript syntax checked.');
