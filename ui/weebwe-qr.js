const EXP_TABLE = new Uint8Array(256);
const LOG_TABLE = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i += 1) {
  EXP_TABLE[i] = x;
  LOG_TABLE[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
EXP_TABLE[255] = EXP_TABLE[0];

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP_TABLE[(LOG_TABLE[a] + LOG_TABLE[b]) % 255];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP_TABLE[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array(ecLen).fill(0);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j += 1) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

const VERSIONS_M = [
  null,
  { ver: 1, total: 26, data: 16, ecPerBlock: 10, blocks: [16] },
  { ver: 2, total: 44, data: 28, ecPerBlock: 16, blocks: [28] },
  { ver: 3, total: 70, data: 44, ecPerBlock: 26, blocks: [44] },
  { ver: 4, total: 100, data: 64, ecPerBlock: 18, blocks: [32, 32] },
  { ver: 5, total: 134, data: 86, ecPerBlock: 24, blocks: [43, 43] },
  { ver: 6, total: 172, data: 108, ecPerBlock: 16, blocks: [27, 27, 27, 27] },
  { ver: 7, total: 196, data: 124, ecPerBlock: 18, blocks: [31, 31, 31, 31] },
  { ver: 8, total: 242, data: 154, ecPerBlock: 22, blocks: [38, 38, 39, 39] },
  { ver: 9, total: 292, data: 182, ecPerBlock: 22, blocks: [36, 36, 36, 37, 37] },
  { ver: 10, total: 346, data: 216, ecPerBlock: 26, blocks: [43, 43, 43, 43, 44] }
];

const ALIGN_POS = [
  null,
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50]
];

// 15-bit Format Info для ECC Level M (00) і масок 0..7
const FORMAT_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b,
  0x45f9, 0x40ce, 0x4f97, 0x4aa0
];

const VERSION_BITS = [
  null, null, null, null, null, null, null,
  0x07c94, 0x085bc, 0x09a99, 0x0a4d3
];

function maskBit(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function encodeCodewords(text) {
  const bytes = new TextEncoder().encode(String(text));
  const spec = VERSIONS_M.slice(1).find((v) => bytes.length + 2 <= v.data);
  if (!spec) throw new Error('qr_payload_too_long');

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.data * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) val = (val << 1) | bits[i + j];
    dataBytes.push(val);
  }

  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < spec.data) {
    dataBytes.push(pads[padIdx % 2]);
    padIdx += 1;
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const bLen of spec.blocks) {
    const slice = dataBytes.slice(offset, offset + bLen);
    offset += bLen;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
  }

  const finalBytes = [];
  const maxDataLen = Math.max(...spec.blocks);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalBytes.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const blk of ecBlocks) {
      if (i < blk.length) finalBytes.push(blk[i]);
    }
  }

  return { ver: spec.ver, codewords: finalBytes };
}

function createBaseMatrix(ver) {
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Int8Array(size).fill(0));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mod[r][c] = val ? 1 : 0;
      reserved[r][c] = 1;
    }
  };

  const placeFinder = (row, col) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const inBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(r, c, inOuter && (inBorder || inCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  const aligns = ALIGN_POS[ver];
  for (const r of aligns) {
    for (const c of aligns) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFixed(r + dr, c + dc, isDark);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i += 1) {
    if (!reserved[6][i]) setFixed(6, i, i % 2 === 0);
    if (!reserved[i][6]) setFixed(i, 6, i % 2 === 0);
  }

  setFixed(size - 8, 8, 1);

  for (let i = 0; i < 9; i += 1) {
    reserved[8][i] = 1;
    reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = 1;
    reserved[size - 1 - i][8] = 1;
  }

  if (ver >= 7 && VERSION_BITS[ver]) {
    const vBits = VERSION_BITS[ver];
    for (let i = 0; i < 18; i += 1) {
      const bit = (vBits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFixed(a, b, bit);
      setFixed(b, a, bit);
    }
  }

  return { size, mod, reserved };
}

function applyMaskAndFormat(baseMod, reserved, codewords, maskId) {
  const size = baseMod.length;
  const mod = baseMod.map((row) => Int8Array.from(row));

  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let dirUp = true;

  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let i = 0; i < size; i += 1) {
      const r = dirUp ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (reserved[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx += 1;
        }
        if (maskBit(maskId, r, c)) bit ^= 1;
        mod[r][c] = bit;
      }
    }
    dirUp = !dirUp;
  }

  const fmt = FORMAT_M[maskId];
  for (let i = 0; i < 15; i += 1) {
    const bit = (fmt >>> i) & 1;
    if (i < 6) mod[8][i] = bit;
    else if (i < 8) mod[8][i + 1] = bit;
    else mod[8][size - 15 + i] = bit;

    if (i < 8) mod[size - 1 - i][8] = bit;
    else if (i < 9) mod[15 - i][8] = bit;
    else mod[14 - i][8] = bit;
  }

  return mod;
}

function evaluatePenalty(mod) {
  const size = mod.length;
  let score = 0;
  let darkCount = 0;

  for (let r = 0; r < size; r += 1) {
    let runColor = mod[r][0];
    let runLen = 1;
    for (let c = 0; c < size; c += 1) {
      if (mod[r][c] === 1) darkCount += 1;
      if (c > 0) {
        if (mod[r][c] === runColor) {
          runLen += 1;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runColor = mod[r][c];
          runLen = 1;
        }
      }
      if (r < size - 1 && c < size - 1) {
        const v = mod[r][c];
        if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) {
          score += 3;
        }
      }
      if (c <= size - 11) {
        const p =
          mod[r][c] === 1 && mod[r][c + 1] === 0 && mod[r][c + 2] === 1 &&
          mod[r][c + 3] === 1 && mod[r][c + 4] === 1 && mod[r][c + 5] === 0 &&
          mod[r][c + 6] === 1;
        if (p) {
          const leftWhite = c >= 4 && !mod[r][c - 1] && !mod[r][c - 2] && !mod[r][c - 3] && !mod[r][c - 4];
          const rightWhite = !mod[r][c + 7] && !mod[r][c + 8] && !mod[r][c + 9] && !mod[r][c + 10];
          if (leftWhite || rightWhite) score += 40;
        }
      }
    }
  }

  for (let c = 0; c < size; c += 1) {
    let runColor = mod[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (mod[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = mod[r][c];
        runLen = 1;
      }
      if (r <= size - 11) {
        const p =
          mod[r][c] === 1 && mod[r + 1][c] === 0 && mod[r + 2][c] === 1 &&
          mod[r + 3][c] === 1 && mod[r + 4][c] === 1 && mod[r + 5][c] === 0 &&
          mod[r + 6][c] === 1;
        if (p) {
          const topWhite = r >= 4 && !mod[r - 1][c] && !mod[r - 2][c] && !mod[r - 3][c] && !mod[r - 4][c];
          const botWhite = !mod[r + 7][c] && !mod[r + 8][c] && !mod[r + 9][c] && !mod[r + 10][c];
          if (topWhite || botWhite) score += 40;
        }
      }
    }
  }

  const percent = (darkCount * 100) / (size * size);
  const prev5 = Math.floor(percent / 5) * 5;
  const next5 = prev5 + 5;
  score += Math.min(Math.abs(prev5 - 50) / 5, Math.abs(next5 - 50) / 5) * 10;

  return score;
}

function buildBestMatrix(ver, codewords) {
  const { mod, reserved } = createBaseMatrix(ver);
  let bestMatrix = null;
  let bestScore = Infinity;

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const candidate = applyMaskAndFormat(mod, reserved, codewords, maskId);
    const score = evaluatePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMatrix = candidate;
    }
  }
  return bestMatrix;
}

export function drawQrCanvas(canvas, payload) {
  if (!canvas || !payload) return;
  const { ver, codewords } = encodeCodewords(payload);
  const matrix = buildBestMatrix(ver, codewords);
  const count = matrix.length;
  const quiet = 4;
  const total = count + quiet * 2;
  const scale = 5;
  const realSize = scale * total;

  canvas.width = realSize;
  canvas.height = realSize;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, realSize, realSize);

  ctx.fillStyle = '#0F172A';
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (matrix[r][c] === 1) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
}
