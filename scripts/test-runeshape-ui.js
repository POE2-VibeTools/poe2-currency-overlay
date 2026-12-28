'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { priceOutputLines } = require('../renderer/runeshape/ocr-matching');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.textContent = '';
    this.className = '';
    this.listeners = {};
  }
  set innerHTML(_value) { this.children = []; }
  appendChild(child) { this.children.push(child); }
  append(...children) { this.children.push(...children); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
}

const root = new Element('main');
const callbacks = {};
let selected = 0;
const window = {
  t: (key, values) => key + (values ? ` ${JSON.stringify(values)}` : ''),
  showRuneshapeTab: () => { selected++; },
  api: {
    getConfig: async () => ({ runeshapeHotkey: 'F8' }),
    onRuneshapeCapturing: (callback) => { callbacks.capturing = callback; },
    onRuneshapeCaptured: (callback) => { callbacks.captured = callback; },
    runeshapeCaptureStart: () => {},
  },
};
const document = {
  getElementById: (id) => id === 'runeshape-root' ? root : null,
  createElement: (tag) => new Element(tag),
};
const script = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'runeshape', 'runeshape-tab.js'), 'utf8');
vm.runInNewContext(script, { window, document, Intl, Date, console });

function allNodes(node) {
  return [node, ...node.children.flatMap(allNodes)];
}

callbacks.capturing();
assert.equal(selected, 1);
assert.ok(allNodes(root).some((node) => node.textContent === 'runeshape.capturing'));
callbacks.captured({
  ok: true,
  league: 'Example',
  lines: priceOutputLines([
    '3x Greater Orb of Augmentation TEE ji SEE',
    'Rare Unique Item',
  ], [{ text: 'Greater Orb of Augmentation', apiId: 'greater-orb-of-augmentation', price: 0.25 }]),
  estimatedCrop: true,
  upperOnly: true,
  failedCategories: ['currency'],
  rawText: '3x Greater Orb of Augmentation',
  ocrImage: 'data:image/png;base64,dGVzdA==',
});
const nodes = allNodes(root);
assert.ok(nodes.some((node) => node.textContent === '3x'));
const matchedName = nodes.find((node) => node.textContent === 'Greater Orb of Augmentation');
assert.ok(matchedName);
assert.ok(matchedName.className.includes('rs-fuzzy'));
assert.ok(matchedName.title.includes('Greater Orb of Augmentation TEE ji SEE'));
assert.ok(nodes.some((node) => node.textContent === '0.25 Exalted'));
assert.ok(nodes.some((node) => node.textContent === '0.75 Exalted'));
assert.ok(nodes.some((node) => node.textContent === 'runeshape.column_unit_price'));
assert.ok(nodes.some((node) => node.textContent === 'runeshape.column_value'));
assert.ok(nodes.some((node) => node.textContent === 'runeshape.estimated_crop'));
assert.ok(nodes.some((node) => node.textContent === 'runeshape.upper_only'));
assert.ok(nodes.some((node) => node.textContent.startsWith('runeshape.partial_catalog')));
assert.ok(nodes.some((node) => node.tag === 'img' && node.src === 'data:image/png;base64,dGVzdA=='));
assert.ok(!nodes.some((node) => node.textContent.includes('runeshape.total_priced_value')));
assert.ok(!nodes.some((node) => node.textContent === 'runeshape.market_heading'));

callbacks.capturing();
assert.ok(!allNodes(root).some((node) => node.tag === 'img'));
window.RuneshapeTab.invalidate();
callbacks.captured({ ok: true, league: 'Old league', lines: [] });
assert.ok(allNodes(root).some((node) => node.textContent.includes('runeshape.league_changed')));
assert.ok(!allNodes(root).some((node) => node.textContent.includes('Old league')));

console.log('Runeshape UI tests passed.');
