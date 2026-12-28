'use strict';

function getRuneshapeCrop(game, display, width, height) {
  if (!game || !display || !(game.w > 0) || !(game.h > 0) || !(display.width > 0) || !(display.height > 0) || !(width > 0) || !(height > 0)) return null;
  if (game.x < display.x || game.y < display.y || game.x + game.w > display.x + display.width || game.y + game.h > display.y + display.height) return null;
  // The results column is anchored to the left-hand game panel and scales with its height.
  const left = Math.round((game.x - display.x + game.h * 0.235) * width / display.width);
  const top = Math.round((game.y - display.y + game.h * 0.13) * height / display.height);
  const right = Math.min(width, Math.round((game.x - display.x + Math.min(game.w, game.h * 0.51)) * width / display.width));
  const bottom = Math.min(height, Math.round((game.y - display.y + game.h * 0.65) * height / display.height));
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function resolveRuneshapeCrop(game, display, width, height) {
  const located = display && getRuneshapeCrop(game, display, width, height);
  if (located) return { crop: located, estimated: false };
  if (game && display) throw new Error('The game window is not fully on the captured display. Move it onto one display and try again.');
  const bounds = { x: 0, y: 0, width, height };
  const crop = getRuneshapeCrop({ x: 0, y: 0, w: width, h: height }, bounds, width, height);
  if (!crop) throw new Error('Could not determine the Runeshape capture area.');
  return { crop, estimated: true };
}

async function recognizeRuneshape(worker, input, upperInput) {
  const read = async (image) => {
    const result = await worker.recognize(image, {}, { text: true, blocks: true });
    const count = extractOcrLines(result.data).filter((line) => parseQuantityLine(line.text)).length;
    return { result, input: image, count };
  };
  let best = await read(input);
  if (best.count < 2 && upperInput) {
    const upper = await read(upperInput);
    if (upper.count > best.count) best = upper;
  }
  if (best.count < 2) {
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const sparse = await read(input);
      if (sparse.count > best.count) best = sparse;
    } finally {
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
    }
  }
  return best;
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function parseQuantityLine(line) {
  const text = String(line || '').trim();
  const match = text.match(/(?:^|\s)(\d{1,4})\s*[x×]\s*(.+?)\s*$/i);
  if (!match) {
    const special = text.match(/\brare\s+unique\s+item\b/i);
    if (special) return { count: null, name: special[0] };
    const skill = text.match(/\b(?:skill(?:\s+level\s+\d+)?|support)(?:\s*:\s*|\s+)[a-z][\w ':-]*/i);
    return skill ? { count: null, name: skill[0].trim() } : null;
  }
  const count = Number(match[1]);
  const name = match[2].trim();
  return count > 0 && name ? { count, name } : null;
}

function extractOcrLines(data) {
  const fragments = [];
  for (const block of (data && data.blocks) || []) {
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        if (!line.text || !line.bbox) continue;
        const words = (line.words || []).filter((word) => word.text && word.bbox);
        if (words.length) {
          for (const word of words) {
            fragments.push({
              text: word.text,
              confidence: word.confidence,
              bbox: { x0: word.bbox.x0, x1: word.bbox.x1, y0: line.bbox.y0, y1: line.bbox.y1 },
            });
          }
        } else {
          fragments.push(line);
        }
      }
    }
  }
  if (!fragments.length) {
    return String(data && data.text || '').split(/\r?\n/).map((text) => ({ text, confidence: data && data.confidence }));
  }

  fragments.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows = [];
  for (const line of fragments) {
    const center = (line.bbox.y0 + line.bbox.y1) / 2;
    const height = line.bbox.y1 - line.bbox.y0;
    const row = rows.find((candidate) => Math.abs(candidate.center - center) <= Math.min(height, candidate.height) * 0.4);
    if (row) row.fragments.push(line);
    else rows.push({ center, height, fragments: [line] });
  }
  return rows.sort((a, b) => a.center - b.center).flatMap((row) => {
    row.fragments.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const segments = [];
    for (const fragment of row.fragments) {
      let segment = segments[segments.length - 1];
      if (!segment || fragment.bbox.x0 - segment.right > row.height * 2) {
        segment = { right: fragment.bbox.x1, fragments: [] };
        segments.push(segment);
      }
      segment.fragments.push(fragment);
      segment.right = Math.max(segment.right, fragment.bbox.x1);
    }
    return segments.map((segment) => {
      const confidences = segment.fragments.map((fragment) => fragment.confidence).filter((value) => typeof value === 'number');
      return {
        text: segment.fragments.map((fragment) => fragment.text.trim()).join(' '),
        confidence: confidences.length ? Math.min(...confidences) : null,
      };
    });
  });
}

function editDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, (_value, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
      );
      diagonal = above;
    }
  }
  return previous[right.length];
}

function prepareCatalog(catalog) {
  return (Array.isArray(catalog) ? catalog : [])
    .filter((item) => item && item.text)
    .map((item) => ({ item, normalized: normalizeName(item.text) }))
    .filter((candidate) => candidate.normalized);
}

function findPreparedCatalogItem(name, candidates) {
  const normalized = normalizeName(name);
  if (!normalized) return null;
  const exact = candidates.find((candidate) => candidate.normalized === normalized);
  if (exact) return { item: exact.item, matchType: 'exact', matchConfidence: 1 };
  if (normalized.length < 8) return null;

  const maxDistance = Math.max(1, Math.floor(normalized.length * 0.08));
  let best = null;
  let ambiguous = false;
  for (const candidate of candidates) {
    if (Math.abs(candidate.normalized.length - normalized.length) > maxDistance) continue;
    const distance = editDistance(normalized, candidate.normalized);
    if (distance > maxDistance) continue;
    if (!best || distance < best.distance) {
      best = { ...candidate, distance };
      ambiguous = false;
    } else if (distance === best.distance) {
      ambiguous = true;
    }
  }
  if (best && !ambiguous) {
    return {
      item: best.item,
      matchType: 'fuzzy',
      matchConfidence: 1 - best.distance / Math.max(normalized.length, best.normalized.length),
    };
  }
  if (ambiguous) return null;

  const prefixes = candidates.filter((candidate) =>
    candidate.normalized.length >= 8 && candidate.normalized.includes(' ') &&
    normalized.startsWith(`${candidate.normalized} `)
  );
  if (!prefixes.length) return null;
  const longest = Math.max(...prefixes.map((candidate) => candidate.normalized.length));
  const matches = prefixes.filter((candidate) => candidate.normalized.length === longest);
  if (matches.some((candidate) => candidate.item.apiId !== matches[0].item.apiId)) return null;
  const prefix = matches[0];
  const nextWord = normalized.slice(prefix.normalized.length + 1).split(' ')[0];
  const couldBeLongerItem = candidates.some((candidate) => {
    if (!candidate.normalized.startsWith(`${prefix.normalized} `)) return false;
    const continuation = candidate.normalized.slice(prefix.normalized.length + 1).split(' ')[0];
    return nextWord === continuation || (nextWord.length >= 4 && continuation.length >= 4 && editDistance(nextWord, continuation) <= 1);
  });
  if (couldBeLongerItem) return null;
  return { item: prefix.item, matchType: 'fuzzy', matchConfidence: null };
}

function findCatalogItem(name, catalog) {
  return findPreparedCatalogItem(name, prepareCatalog(catalog));
}

function matchOutputLines(lines, catalog) {
  const availableItems = prepareCatalog(catalog);
  return (Array.isArray(lines) ? lines : [])
    .map((line) => {
      const text = typeof line === 'string' ? line : line && line.text;
      let parsed = parseQuantityLine(text);
      const normalized = normalizeName(text);
      const exactItems = normalized.includes(' ') ? availableItems.filter((candidate) => candidate.normalized === normalized) : [];
      const uniqueExact = exactItems.length && exactItems.every((candidate) => candidate.item.apiId === exactItems[0].item.apiId)
        ? { item: exactItems[0].item, matchType: 'exact', matchConfidence: 1 }
        : null;
      if (!parsed && uniqueExact) parsed = { count: null, name: String(text).trim() };
      if (!parsed) return null;
      const match = parsed.count == null ? uniqueExact : findPreparedCatalogItem(parsed.name, availableItems);
      return {
        count: parsed.count,
        recognizedName: parsed.name,
        ocrConfidence: line && typeof line.confidence === 'number' ? line.confidence : null,
        item: match ? match.item : null,
        matchType: match ? match.matchType : null,
        matchConfidence: match ? match.matchConfidence : null,
      };
    })
    .filter(Boolean);
}

function priceOutputLines(lines, catalog) {
  return matchOutputLines(lines, catalog).map((line) => {
    const item = line.item;
    const price = item && typeof item.price === 'number' && item.price > 0 ? item.price : null;
    return {
      count: line.count,
      name: item ? item.text : line.recognizedName,
      recognizedName: line.recognizedName,
      apiId: item ? item.apiId : null,
      category: item ? item.category : null,
      price,
      valueEx: price == null || line.count == null ? null : price * line.count,
      ocrConfidence: line.ocrConfidence,
      matchType: line.matchType,
      matchConfidence: line.matchConfidence,
    };
  });
}

module.exports = { extractOcrLines, findCatalogItem, getRuneshapeCrop, matchOutputLines, normalizeName, parseQuantityLine, priceOutputLines, recognizeRuneshape, resolveRuneshapeCrop };
