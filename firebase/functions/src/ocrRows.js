/**
 * Rebuilds the printed rows of a receipt from Vision's word positions.
 *
 * Vision's own `text` follows blocks, so a receipt's item names and prices
 * often come back as two separate columns. The parser needs "MILK 3.49" on
 * one line, so follow each row across the page instead. Paper curls, so the
 * rows at the top and bottom of one photo can tilt in opposite directions:
 * each row is followed at the tilt of the text around it.
 */
function textByRow(annotation) {
  const words = readWords(annotation);
  if (words.length === 0) return annotation?.text ?? '';

  straighten(words);
  const heights = words.map((w) => w.height).sort((a, b) => a - b);
  const lineHeight = heights[Math.floor(heights.length / 2)] || 1;
  for (const word of words) word.slope = slopeNear(word, words, lineHeight);

  // Go left to right, adding each word to the row that points at it best.
  const rows = [];
  for (const word of [...words].sort((a, b) => a.left - b.left)) {
    let best = null;
    let bestMiss = lineHeight * 0.5;
    for (const row of rows) {
      const last = row[row.length - 1];
      const gap = word.left - last.right;
      if (gap < -lineHeight * 0.5) continue; // overlaps, so it's another row
      const miss = Math.abs(word.leftY - (last.rightY + gap * ((last.slope + word.slope) / 2)));
      if (miss < bestMiss) {
        best = row;
        bestMiss = miss;
      }
    }
    if (best) best.push(word);
    else rows.push([word]);
  }

  // Compare rows at the left margin, where every tilt has the same effect.
  const margin = Math.min(...words.map((w) => w.left));
  const heightAtMargin = ([first]) => first.leftY - first.slope * (first.left - margin);
  rows.sort((a, b) => heightAtMargin(a) - heightAtMargin(b));

  return rows.map((row) => joinWords(row, lineHeight)).join('\n');
}

function readWords(annotation) {
  const words = [];
  for (const page of annotation?.pages ?? []) {
    for (const block of page.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const word of paragraph.words ?? []) {
          const corners = word.boundingBox?.vertices ?? [];
          const text = (word.symbols ?? []).map((s) => s.text).join('');
          if (corners.length !== 4 || !text) continue;
          words.push({ text, corners: corners.map((c) => ({ x: c.x ?? 0, y: c.y ?? 0 })) });
        }
      }
    }
  }
  return words;
}

/**
 * Turns the page so its text runs left to right. Corners start at the text's
 * own top left, so the top edges show its direction even in a sideways photo.
 */
function straighten(words) {
  let dx = 0;
  let dy = 0;
  for (const { corners } of words) {
    dx += corners[1].x - corners[0].x;
    dy += corners[1].y - corners[0].y;
  }
  const length = Math.hypot(dx, dy) || 1;
  const cos = dx / length;
  const sin = dy / length;

  for (const word of words) {
    const [topLeft, topRight, bottomRight, bottomLeft] = word.corners.map((c) => ({
      x: c.x * cos + c.y * sin,
      y: c.y * cos - c.x * sin,
    }));
    word.left = (topLeft.x + bottomLeft.x) / 2;
    word.right = (topRight.x + bottomRight.x) / 2;
    word.leftY = (topLeft.y + bottomLeft.y) / 2;
    word.rightY = (topRight.y + bottomRight.y) / 2;
    word.height = bottomLeft.y - topLeft.y;
  }
}

/** Average tilt of the text within a few lines. One short word is too noisy. */
function slopeNear(word, words, lineHeight) {
  let run = 0;
  let rise = 0;
  for (const other of words) {
    if (Math.abs(other.leftY - word.leftY) > lineHeight * 3) continue;
    run += other.right - other.left;
    rise += other.rightY - other.leftY;
  }
  return run > 0 ? rise / run : 0;
}

// Vision splits "3.49" or "$3.49" into several words, so only add a space
// where there is a visible gap.
function joinWords(words, lineHeight) {
  return words.reduce((line, word, i) => {
    if (i === 0) return word.text;
    const gap = word.left - words[i - 1].right;
    return line + (gap > lineHeight * 0.2 ? ' ' : '') + word.text;
  }, '');
}

module.exports = { textByRow };
