'use strict';

const assert = require('node:assert/strict');
const { extractOcrLines, getRuneshapeCrop, matchOutputLines, parseQuantityLine, priceOutputLines, recognizeRuneshape, resolveRuneshapeCrop } = require('../renderer/runeshape/ocr-matching');

const catalog = [
  { apiId: 'swift-alloy', text: 'Swift Alloy', price: 2.5, category: 'expedition' },
  { apiId: 'prismatic-alloy', text: 'Prismatic Alloy', price: 2, category: 'verisium' },
  { apiId: 'runic-alloy', text: 'Runic Alloy', price: 4, category: 'expedition' },
  { apiId: 'greater-orb-of-transmutation', text: 'Greater Orb of Transmutation', price: 0.465, category: 'currency' },
  { apiId: 'greater-orb-of-augmentation', text: 'Greater Orb of Augmentation', price: 0.25, category: 'currency' },
];

assert.deepEqual(parseQuantityLine('1x Swift Alloy'), { count: 1, name: 'Swift Alloy' });
assert.deepEqual(parseQuantityLine('1xSwift Alloy'), { count: 1, name: 'Swift Alloy' });
assert.deepEqual(parseQuantityLine('2 × Runic Alloy'), { count: 2, name: 'Runic Alloy' });
assert.deepEqual(parseQuantityLine('glyph 3x Greater Orb of Augmentation'), { count: 3, name: 'Greater Orb of Augmentation' });
assert.deepEqual(parseQuantityLine('Rare Unique Item'), { count: null, name: 'Rare Unique Item' });
assert.deepEqual(parseQuantityLine('Skill Level 20: Skyfall'), { count: null, name: 'Skill Level 20: Skyfall' });
assert.deepEqual(parseQuantityLine('Skill: Triskelion Cascade'), { count: null, name: 'Skill: Triskelion Cascade' });
assert.deepEqual(parseQuantityLine('Support: Healing Runes'), { count: null, name: 'Support: Healing Runes' });
assert.deepEqual(parseQuantityLine('ol Rare Unique Item |'), { count: null, name: 'Rare Unique Item' });
assert.deepEqual(parseQuantityLine('i © skill skyfall'), { count: null, name: 'skill skyfall' });
assert.equal(parseQuantityLine('Swift Alloy'), null);
assert.equal(parseQuantityLine('0x Runic Alloy'), null);
assert.deepEqual(getRuneshapeCrop({ x: 0, y: 0, w: 1365, h: 768 }, { x: 0, y: 0, width: 1365, height: 768 }, 1365, 768), { x: 180, y: 100, width: 212, height: 399 });
assert.deepEqual(getRuneshapeCrop({ x: 100, y: 50, w: 1000, h: 700 }, { x: 0, y: 0, width: 1365, height: 768 }, 1365, 768), { x: 265, y: 141, width: 192, height: 364 });
assert.deepEqual(getRuneshapeCrop({ x: 1920, y: 0, w: 1280, h: 720 }, { x: 1920, y: 0, width: 1280, height: 720 }, 1920, 1080), { x: 254, y: 140, width: 297, height: 562 });
assert.equal(getRuneshapeCrop({ x: -1, y: 0, w: 1000, h: 700 }, { x: 0, y: 0, width: 1365, height: 768 }, 1365, 768), null);
assert.equal(getRuneshapeCrop(null, null, 1365, 768), null);
assert.deepEqual(resolveRuneshapeCrop(null, null, 1365, 768), { crop: { x: 180, y: 100, width: 212, height: 399 }, estimated: true });
assert.deepEqual(resolveRuneshapeCrop({ x: 0, y: 0, w: 1365, h: 768 }, { x: 0, y: 0, width: 1365, height: 768 }, 1365, 768), { crop: { x: 180, y: 100, width: 212, height: 399 }, estimated: false });
assert.throws(() => resolveRuneshapeCrop({ x: -1, y: 0, w: 1000, h: 700 }, { x: 0, y: 0, width: 1365, height: 768 }, 1365, 768), /not fully on the captured display/);
assert.throws(() => resolveRuneshapeCrop(null, null, 0, 0), /Could not determine/);

const result = matchOutputLines([
  { text: '1x Swift Alloy', confidence: 96 },
  { text: '2x Runic Aloy', confidence: 87 },
  { text: '3x Unknown Item', confidence: 74 },
  { text: 'Runeshape Combinations', confidence: 99 },
], catalog);

assert.equal(result.length, 3);
assert.equal(result[0].item.apiId, 'swift-alloy');
assert.equal(result[0].matchType, 'exact');
assert.equal(result[0].ocrConfidence, 96);
assert.equal(result[1].item.apiId, 'runic-alloy');
assert.equal(result[1].matchType, 'fuzzy');
assert.equal(result[2].item, null);
assert.equal(result[2].recognizedName, 'Unknown Item');

const line = (text, x0, y0, x1, y1) => ({ text, bbox: { x0, y0, x1, y1 }, confidence: 90 });
const recognized = {
  blocks: [
    { paragraphs: [{ lines: [line('Greater Orb of Augmentation', 220, 210, 385, 223), line('3x', 185, 210, 201, 223)] }] },
    { paragraphs: [{ lines: [line('3x Greater Orb of Transmutation', 185, 176, 385, 189)] }] },
    { paragraphs: [{ lines: [line('Rare Unique Item', 273, 142, 384, 155), line('1x Swift Alloy', 275, 108, 384, 121)] }] },
  ],
};
const rows = priceOutputLines(extractOcrLines(recognized), catalog);
assert.deepEqual(rows.map((row) => row.name), [
  'Swift Alloy', 'Rare Unique Item', 'Greater Orb of Transmutation', 'Greater Orb of Augmentation',
]);
assert.deepEqual(rows.map((row) => row.count), [1, null, 3, 3]);
assert.deepEqual(rows.map((row) => row.valueEx), [2.5, null, 0.465 * 3, 0.75]);
assert.equal(priceOutputLines(['12x Runic Alloy'], catalog)[0].valueEx, 48);
const withoutQuantity = priceOutputLines(['Swift Alloy'], catalog)[0];
assert.equal(withoutQuantity.price, 2.5);
assert.equal(withoutQuantity.count, null);
assert.equal(withoutQuantity.valueEx, null);
assert.equal(priceOutputLines(['Unknown Item'], catalog).length, 0);
const skills = [
  'Skill Level 20: Skyfall', 'Skill Level 20: Triskelion Cascade',
  'Skill Level 20: Runic Reprieve', 'Skill Level 20: Leylines',
  'Skill Level 20: Animus Exchange', 'Support: Healing Runes',
  'Skill: Skyfall', 'Skill: Triskelion Cascade',
];
const skillBlocks = { blocks: [{ paragraphs: [{ lines: skills.map((text, index) => line(text, 185, 140 + index * 46, 382, 153 + index * 46)) }] }] };
const skillRows = priceOutputLines(extractOcrLines(skillBlocks), catalog);
assert.deepEqual(skillRows.map((row) => row.name), skills);
assert.ok(skillRows.every((row) => row.count === null && row.valueEx === null));

const actualItemLines = ['1x Prismatic Alloy', 'ol Rare Unique Item', '3x Greater Orb of Transmutation |', '3x Greater Orb of Augmentation'];
const actualItemRows = priceOutputLines(actualItemLines, catalog);
assert.deepEqual(actualItemRows.map((row) => row.name), ['Prismatic Alloy', 'Rare Unique Item', 'Greater Orb of Transmutation', 'Greater Orb of Augmentation']);
assert.deepEqual(actualItemRows.map((row) => row.valueEx), [2, null, 0.465 * 3, 0.75]);
const actualSkillLines = ['skill Level 20: Skyfall', ...skills.slice(1, 6), 'i © skill skyfall', skills[7]];
const actualSkillRows = priceOutputLines(actualSkillLines, catalog);
assert.equal(actualSkillRows.length, 8);
assert.equal(actualSkillRows[6].name, 'skill skyfall');
assert.ok(actualSkillRows.every((row) => row.count === null && row.valueEx === null));

const wordLine = (words, y) => ({
  text: words.map((word) => word[0]).join(' '),
  bbox: { x0: words[0][1], x1: words[words.length - 1][2], y0: y, y1: y + 13 },
  words: words.map(([text, x0, x1]) => line(text, x0, y, x1, y + 13)),
});
const noisy = { blocks: [{ paragraphs: [{ lines: [
  wordLine([['1x', 100, 112], ['Prismatic', 117, 171], ['Alloy', 176, 205], ['(FE', 270, 286], ['If', 291, 301]], 100),
  wordLine([['Rare', 125, 151], ['Unique', 156, 196], ['Item', 201, 229], ['noise', 310, 340]], 134),
  wordLine([['3x', 100, 112], ['Greater', 117, 159], ['Orb', 164, 183], ['of', 188, 198], ['Transmutation', 203, 281], ['[FF', 350, 370]], 168),
  wordLine([['3x', 100, 112], ['Greater', 117, 159], ['Orb', 164, 183], ['of', 188, 198], ['Augmentation', 203, 278], ['ft', 350, 360], ['PE', 365, 378]], 202),
] }] }] };
const cleanRows = priceOutputLines(extractOcrLines(noisy), catalog);
assert.deepEqual(cleanRows.map((row) => row.name), ['Prismatic Alloy', 'Rare Unique Item', 'Greater Orb of Transmutation', 'Greater Orb of Augmentation']);
assert.deepEqual(cleanRows.map((row) => row.valueEx), [2, null, 0.465 * 3, 0.75]);

const contaminated = priceOutputLines([
  '1x Prismatic Alloy (FE If I 8 SH',
  '3x Greater Orb of Transmutation [I Si LAATRUE RS OE Heh',
  '3x Greater Orb of Augmentation TEE ji SEE <i ELANTRA RA abe oh SCORER RL',
], catalog);
assert.deepEqual(contaminated.map((row) => row.apiId), ['prismatic-alloy', 'greater-orb-of-transmutation', 'greater-orb-of-augmentation']);
assert.deepEqual(contaminated.map((row) => row.valueEx), [2, 0.465 * 3, 0.75]);
assert.ok(contaminated.every((row) => row.matchType === 'fuzzy' && row.recognizedName !== row.name));
assert.equal(priceOutputLines(['3x Greater Orb of AugmentationExtra'], catalog)[0].price, null);
assert.equal(priceOutputLines(['3x Unknown Item extra text'], catalog)[0].price, null);
assert.equal(matchOutputLines(['2x Runic Aloy'], [...catalog, { apiId: 'runic-aley', text: 'Runic Aley', price: 5 }])[0].item, null);
const variants = [...catalog, { apiId: 'runic-alloy-shard', text: 'Runic Alloy Shard', price: 8 }];
assert.equal(priceOutputLines(['2x Runic Alloy Shard noise'], variants)[0].apiId, 'runic-alloy-shard');
assert.equal(priceOutputLines(['2x Runic Alloy Shard'], variants)[0].apiId, 'runic-alloy-shard');
assert.equal(priceOutputLines(['2x Runic Alloy Shrd noise'], variants)[0].price, null);
assert.equal(priceOutputLines(['2x Runic Alloy noise'], [...catalog, { apiId: 'other', text: 'Runic Alloy', price: 99 }])[0].price, null);

const unpriced = priceOutputLines(['3x Greater Orb of Augmentation'], []);
assert.equal(unpriced[0].name, 'Greater Orb of Augmentation');
assert.equal(unpriced[0].valueEx, null);
assert.deepEqual(extractOcrLines({ text: '1x Swift Alloy\n3x Greater Orb of Augmentation' }).map((row) => row.text), [
  '1x Swift Alloy', '3x Greater Orb of Augmentation',
]);

(async () => {
  const croppedInput = Buffer.from('cropped image');
  const calls = [];
  const worker = {
    async recognize(input) {
      calls.push(input);
      return { data: { text: calls.length === 1 ? '' : '3x Greater Orb of Augmentation' } };
    },
    async setParameters(params) { calls.push(params.tessedit_pageseg_mode); },
  };
  const recognized = await recognizeRuneshape(worker, croppedInput);
  assert.equal(recognized.result.data.text, '3x Greater Orb of Augmentation');
  assert.equal(recognized.input, croppedInput);
  assert.deepEqual(calls, [croppedInput, '11', croppedInput, '6']);
  const upperInput = Buffer.from('upper crop');
  const upperCalls = [];
  const upperWorker = {
    async recognize(input) {
      upperCalls.push(input);
      return { data: { text: input === croppedInput ? 'Rare Unique Item' : '1x Prismatic Alloy\nRare Unique Item\n3x Greater Orb of Transmutation\n3x Greater Orb of Augmentation' } };
    },
    async setParameters() { throw new Error('unexpected mode change'); },
  };
  const upperResult = await recognizeRuneshape(upperWorker, croppedInput, upperInput);
  assert.equal(upperResult.input, upperInput);
  assert.deepEqual(priceOutputLines(extractOcrLines(upperResult.result.data), catalog).map((row) => row.valueEx), [2, null, 0.465 * 3, 0.75]);
  assert.deepEqual(upperCalls, [croppedInput, upperInput]);
  const sparseModes = [];
  const preserveWorker = {
    async recognize(input) { return { data: { text: input === croppedInput && !sparseModes.length ? 'Rare Unique Item' : '' } }; },
    async setParameters(params) { sparseModes.push(params.tessedit_pageseg_mode); },
  };
  const preserved = await recognizeRuneshape(preserveWorker, croppedInput, upperInput);
  assert.equal(preserved.input, croppedInput);
  assert.equal(preserved.result.data.text, 'Rare Unique Item');
  assert.deepEqual(sparseModes, ['11', '6']);
  const modes = [];
  let attempts = 0;
  const failedWorker = {
    async recognize() {
      if (++attempts === 1) return { data: { text: '' } };
      throw new Error('OCR failure');
    },
    async setParameters(params) { modes.push(params.tessedit_pageseg_mode); },
  };
  await assert.rejects(recognizeRuneshape(failedWorker, croppedInput), /OCR failure/);
  assert.deepEqual(modes, ['11', '6']);
  console.log('Runeshape OCR matching tests passed.');
})().catch((err) => { console.error(err); process.exitCode = 1; });
