/*
 * Small offline QR code generator for card links (Rato Panda Digitals).
 * QR Code Model 2, byte mode (UTF-8), error correction level M, versions 1-40.
 * Usage: RatoQR.encode(text) -> { size, get(x, y) }
 *        RatoQR.toCanvas(canvas, text, { scale, margin, dark, light })
 */
(function (root) {
  'use strict';

  // Error correction level M: codewords per block and number of blocks, by version (index 0 unused).
  var ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  var NUM_BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
  var FORMAT_ECL_M = 0; // two format bits for level M

  function bit(x, i) { return ((x >>> i) & 1) !== 0; }

  // Modules left for data after the function patterns, for a version.
  function rawDataModules(ver) {
    var n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var align = Math.floor(ver / 7) + 2;
      n -= (25 * align - 10) * align - 55;
      if (ver >= 7) n -= 36;
    }
    return n;
  }
  function dataCodewords(ver) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];
  }

  // ----- Reed-Solomon over GF(2^8) with polynomial 0x11D
  function gfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
  function rsDivisor(degree) {
    var res = [];
    for (var i = 0; i < degree - 1; i++) res.push(0);
    res.push(1);
    var r = 1;
    for (var k = 0; k < degree; k++) {
      for (var j = 0; j < res.length; j++) {
        res[j] = gfMul(res[j], r);
        if (j + 1 < res.length) res[j] ^= res[j + 1];
      }
      r = gfMul(r, 0x02);
    }
    return res;
  }
  function rsRemainder(data, divisor) {
    var res = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ res.shift();
      res.push(0);
      divisor.forEach(function (coef, i) { res[i] ^= gfMul(coef, factor); });
    });
    return res;
  }

  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
    return Array.from(Buffer.from(text, 'utf8'));
  }

  // ----- Build the data codewords (with padding), then add error correction and interleave.
  function codewords(bytes, ver) {
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4);                                   // byte mode
    put(bytes.length, ver <= 9 ? 8 : 16);        // character count
    bytes.forEach(function (b) { put(b, 8); });
    var cap = dataCodewords(ver) * 8;
    put(0, Math.min(4, cap - bits.length));      // terminator
    put(0, (8 - bits.length % 8) % 8);           // up to a whole byte
    for (var pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);

    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var v = 0;
      for (var j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      data.push(v);
    }

    var numBlocks = NUM_BLOCKS[ver], eccLen = ECC_PER_BLOCK[ver];
    var raw = Math.floor(rawDataModules(ver) / 8);
    var numShort = numBlocks - raw % numBlocks;
    var shortLen = Math.floor(raw / numBlocks);
    var divisor = rsDivisor(eccLen);
    var blocks = [], k = 0;
    for (var b = 0; b < numBlocks; b++) {
      var dlen = shortLen - eccLen + (b < numShort ? 0 : 1);
      var dat = data.slice(k, k + dlen);
      k += dlen;
      blocks.push({ dat: dat, ecc: rsRemainder(dat, divisor) });
    }
    var out = [];
    for (var d = 0; d <= shortLen - eccLen; d++) {
      blocks.forEach(function (blk) { if (d < blk.dat.length) out.push(blk.dat[d]); });
    }
    for (var e = 0; e < eccLen; e++) blocks.forEach(function (blk) { out.push(blk.ecc[e]); });
    return out;
  }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    var num = Math.floor(ver / 7) + 2;
    var step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (num * 2 - 2)) * 2;
    var res = [6];
    for (var pos = ver * 4 + 10; res.length < num; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  var MASKS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return (x * y) % 2 + (x * y) % 3 === 0; },
    function (x, y) { return ((x * y) % 2 + (x * y) % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + (x * y) % 3) % 2 === 0; }
  ];

  function build(ver, cw, mask) {
    var size = ver * 4 + 17;
    var mod = [], fn = [];
    for (var r = 0; r < size; r++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, dark) { mod[y][x] = dark; fn[y][x] = true; }

    // Timing patterns
    for (var i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
    // Finder patterns with separators
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var x = c[0] + dx, y = c[1] + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        setF(x, y, dist !== 2 && dist !== 4);
      }
    });
    // Alignment patterns
    var ap = alignmentPositions(ver), last = ap.length - 1;
    ap.forEach(function (ay, a) {
      ap.forEach(function (ax, b) {
        if ((a === 0 && b === 0) || (a === 0 && b === last) || (a === last && b === 0)) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
          setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      });
    });
    // Format bits (both copies) and the fixed dark module
    var fdata = (FORMAT_ECL_M << 3) | mask, rem = fdata;
    for (var f = 0; f < 10; f++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var fbits = ((fdata << 10) | rem) ^ 0x5412;
    for (var a1 = 0; a1 <= 5; a1++) setF(8, a1, bit(fbits, a1));
    setF(8, 7, bit(fbits, 6));
    setF(8, 8, bit(fbits, 7));
    setF(7, 8, bit(fbits, 8));
    for (var a2 = 9; a2 < 15; a2++) setF(14 - a2, 8, bit(fbits, a2));
    for (var a3 = 0; a3 < 8; a3++) setF(size - 1 - a3, 8, bit(fbits, a3));
    for (var a4 = 8; a4 < 15; a4++) setF(8, size - 15 + a4, bit(fbits, a4));
    setF(8, size - 8, true);
    // Version information (version 7 and up)
    if (ver >= 7) {
      var vr = ver;
      for (var v = 0; v < 12; v++) vr = (vr << 1) ^ ((vr >>> 11) * 0x1f25);
      var vbits = (ver << 12) | vr;
      for (var q = 0; q < 18; q++) {
        var dark = bit(vbits, q), p1 = size - 11 + q % 3, p2 = Math.floor(q / 3);
        setF(p1, p2, dark); setF(p2, p1, dark);
      }
    }
    // Data in the zigzag order, with the mask applied
    var n = 0, total = cw.length * 8, test = MASKS[mask];
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var up = ((right + 1) & 2) === 0;
          var y = up ? size - 1 - vert : vert;
          if (fn[y][x]) continue;
          var darkBit = n < total ? bit(cw[n >>> 3], 7 - (n & 7)) : false;
          n++;
          mod[y][x] = darkBit !== test(x, y);
        }
      }
    }
    return { size: size, mod: mod };
  }

  // Standard penalty score, used to choose the clearest mask.
  function penalty(m) {
    var size = m.size, g = m.mod, score = 0, dark = 0;
    function lineScore(get) {
      var s = 0;
      for (var a = 0; a < size; a++) {
        var run = 1;
        for (var b = 1; b <= size; b++) {
          if (b < size && get(a, b) === get(a, b - 1)) { run++; continue; }
          if (run >= 5) s += 3 + (run - 5);
          run = 1;
        }
        for (var c = 0; c + 10 < size; c++) {
          var p = [];
          for (var t = 0; t < 11; t++) p.push(get(a, c + t) ? 1 : 0);
          var str = p.join('');
          if (str === '10111010000' || str === '00001011101') s += 40;
        }
      }
      return s;
    }
    score += lineScore(function (r, c) { return g[r][c]; });
    score += lineScore(function (c, r) { return g[r][c]; });
    for (var y = 0; y < size - 1; y++) for (var x = 0; x < size - 1; x++) {
      var col = g[y][x];
      if (col === g[y][x + 1] && col === g[y + 1][x] && col === g[y + 1][x + 1]) score += 3;
    }
    for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) if (g[yy][xx]) dark++;
    score += 10 * Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5);
    return score;
  }

  function encode(text, opts) {
    opts = opts || {};
    var bytes = utf8(String(text));
    var ver = 1;
    for (; ver <= 40; ver++) {
      var need = 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8;
      if (need <= dataCodewords(ver) * 8) break;
    }
    if (ver > 40) throw new Error('Text is too long for a QR code');
    var cw = codewords(bytes, ver);
    var best = null;
    var masks = typeof opts.mask === 'number' ? [opts.mask] : [0, 1, 2, 3, 4, 5, 6, 7];
    masks.forEach(function (mk) {
      var m = build(ver, cw, mk);
      var s = masks.length > 1 ? penalty(m) : 0;
      if (!best || s < best.s) best = { m: m, s: s };
    });
    var g = best.m.mod;
    return { version: ver, size: best.m.size, get: function (x, y) { return g[y][x]; } };
  }

  function toCanvas(canvas, text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var margin = opts.margin == null ? 4 : opts.margin;
    var scale = opts.scale || 8;
    var full = (qr.size + margin * 2) * scale;
    canvas.width = full; canvas.height = full;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = opts.light || '#ffffff';
    ctx.fillRect(0, 0, full, full);
    ctx.fillStyle = opts.dark || '#000000';
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.get(x, y)) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
    }
    return qr;
  }

  var api = { encode: encode, toCanvas: toCanvas };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RatoQR = api;
})(typeof window !== 'undefined' ? window : this);
