// Textures drawn on a canvas at runtime, so the collection needs no image downloads.

import * as THREE from 'three';
import { hashString, rng } from '../lib/random';

const seeded = (s: string) => rng(hashString(s));

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, seed: string, count: number, colors: string[]) {
  const rand = seeded(seed);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.globalAlpha = 0.08 + rand() * 0.22;
    const s = 1 + rand() * 2.5;
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
  ctx.globalAlpha = 1;
}

/** The arched outline of a tablet face, in canvas pixels. */
function archPath(ctx: CanvasRenderingContext2D, w: number, h: number, inset: number) {
  const r = w / 2 - inset;
  ctx.beginPath();
  ctx.moveTo(inset, h - inset);
  ctx.lineTo(inset, w / 2);
  ctx.arc(w / 2, w / 2, r, Math.PI, 0, false);
  ctx.lineTo(w - inset, h - inset);
  ctx.closePath();
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * Colour and bump maps for one tablet face. `first` is true for the tablet with I–V.
 * The face is `aspect` (width / height) of the canvas.
 */
export function tabletFace(first: boolean, aspect: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const W = 512;
  const H = Math.round(W / aspect);
  const lines = NUMERALS.slice(first ? 0 : 5, first ? 5 : 10);
  const top = W * 0.42;
  const step = (H - top - W * 0.16) / (lines.length - 1);
  const font = `600 ${Math.round(W * 0.15)}px Georgia, "Times New Roman", "DejaVu Serif", serif`;

  // Colour: weathered limestone with engraved numerals.
  const [mc, m] = canvas(W, H);
  const grad = m.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#cbbfa9');
  grad.addColorStop(1, '#ad9f88');
  m.fillStyle = grad;
  m.fillRect(0, 0, W, H);
  speckle(m, W, H, first ? 'stone-a' : 'stone-b', 9000, ['#7d705d', '#e6dccb', '#94866f', '#5f5547']);
  const rand = seeded(first ? 'veins-a' : 'veins-b');
  m.strokeStyle = 'rgba(90, 78, 62, 0.18)';
  m.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) {
    m.beginPath();
    let x = rand() * W;
    let y = rand() * H;
    m.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (rand() - 0.5) * 60;
      y += rand() * 40;
      m.lineTo(x, y);
    }
    m.stroke();
  }
  // Engraved border and numerals: a lit lower edge, then the dark groove.
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.font = font;
  for (const [dx, colour, width] of [[2, 'rgba(240, 232, 216, 0.75)', 7], [0, '#5d5243', 6]] as const) {
    m.save();
    m.translate(dx, dx);
    m.strokeStyle = colour;
    m.lineWidth = width;
    archPath(m, W, H, W * 0.07);
    m.stroke();
    m.fillStyle = colour;
    lines.forEach((t, i) => m.fillText(t, W / 2, top + i * step));
    m.restore();
  }

  // Bump: white is the surface, dark is cut into the stone.
  const [bc, b] = canvas(W, H);
  b.fillStyle = '#d0d0d0';
  b.fillRect(0, 0, W, H);
  speckle(b, W, H, first ? 'bump-a' : 'bump-b', 12000, ['#ffffff', '#9a9a9a']);
  b.filter = 'blur(1.5px)';
  b.strokeStyle = '#202020';
  b.lineWidth = 7;
  archPath(b, W, H, W * 0.07);
  b.stroke();
  b.fillStyle = '#202020';
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  b.font = font;
  lines.forEach((t, i) => b.fillText(t, W / 2, top + i * step));

  const map = new THREE.CanvasTexture(mc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bc);
  bump.anisotropy = 8;
  return { map, bump };
}

/** A tileable-looking wood grain for the cabinet. */
export function woodGrain(): THREE.CanvasTexture {
  const W = 256;
  const H = 1024;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#6b4a31';
  ctx.fillRect(0, 0, W, H);
  const rand = seeded('wood');
  for (let i = 0; i < 70; i++) {
    const x = rand() * W;
    const wobble = 4 + rand() * 10;
    const freq = 0.004 + rand() * 0.01;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(40, 24, 12, 0.35)' : 'rgba(150, 105, 70, 0.25)';
    ctx.lineWidth = 0.6 + rand() * 2.2;
    ctx.beginPath();
    for (let y = 0; y <= H; y += 8) {
      const px = x + Math.sin(y * freq + i) * wobble;
      if (y === 0) ctx.moveTo(px, y);
      else ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  speckle(ctx, W, H, 'wood-speckle', 3000, ['#2a1a0e', '#8a6446']);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Soft dimples for "beaten work" metal. Use as a bump map; it tiles. */
export function hammered(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  const rand = seeded('hammered');
  for (let i = 0; i < 420; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 5 + rand() * 11;
    // Draw each dimple at every wrapped position so the texture tiles without seams.
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, 'rgba(40, 40, 40, 0.35)');
        g.addColorStop(0.7, 'rgba(110, 110, 110, 0.12)');
        g.addColorStop(1, 'rgba(128, 128, 128, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** A warm radial glow for sprites around flames. */
export function glow(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 226, 170, 1)');
  g.addColorStop(0.18, 'rgba(255, 190, 110, 0.55)');
  g.addColorStop(0.5, 'rgba(255, 150, 60, 0.14)');
  g.addColorStop(1, 'rgba(255, 140, 50, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Colour for a ram's horn, laid out with u along the horn (mouthpiece at 0, bell at 1)
 * and v around it: dark at the tip, pale at the bell, with grain and growth bands.
 */
export function hornTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 128;
  const [c, ctx] = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#24170e');
  g.addColorStop(0.15, '#46301c');
  g.addColorStop(0.4, '#7e5732');
  g.addColorStop(0.68, '#b0844f');
  g.addColorStop(0.9, '#d0aa74');
  g.addColorStop(1, '#ddbf8f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const rand = seeded('horn');
  // Growth bands across the horn.
  let x = 10;
  while (x < W) {
    const w = 2 + rand() * 6;
    ctx.fillStyle = `rgba(60, 38, 20, ${0.08 + rand() * 0.16})`;
    ctx.fillRect(x, 0, w, H);
    x += w + 6 + rand() * 18;
  }
  // Grain along the horn, drawn twice around so it wraps without a seam.
  for (let i = 0; i < 260; i++) {
    const y = rand() * H;
    const x0 = rand() * W;
    const len = 30 + rand() * 180;
    ctx.strokeStyle = rand() > 0.45 ? `rgba(50, 30, 15, ${0.1 + rand() * 0.25})` : `rgba(245, 230, 200, ${0.08 + rand() * 0.18})`;
    ctx.lineWidth = 0.6 + rand() * 1.6;
    for (const dy of [0, -H, H]) {
      ctx.beginPath();
      ctx.moveTo(x0, y + dy);
      ctx.bezierCurveTo(x0 + len * 0.3, y + dy + (rand() - 0.5) * 4, x0 + len * 0.7, y + dy + (rand() - 0.5) * 4, x0 + len, y + dy);
      ctx.stroke();
    }
  }
  speckle(ctx, W, H, 'horn-speckle', 1500, ['#3a2614', '#f0e0c0']);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Banded alabaster (Egyptian calcite): wavy honey, cream and milk-white layers.
 * Bands run around the jar (across u) and wrap without a seam.
 */
export function alabasterTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#e0c69c';
  ctx.fillRect(0, 0, W, H);
  const rand = seeded('alabaster');
  // A band follows a wave with a whole number of periods around the jar, so it meets itself.
  const band = (y0: number, width: number, color: string, alpha: number) => {
    const k1 = 1 + Math.floor(rand() * 2);
    const k2 = 2 + Math.floor(rand() * 3);
    const a1 = 3 + rand() * 12;
    const a2 = rand() * 5;
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    for (const dy of [0, -H, H]) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 4) {
        const y = y0 + dy + a1 * Math.sin((2 * Math.PI * k1 * x) / W + p1) + a2 * Math.sin((2 * Math.PI * k2 * x) / W + p2);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };
  const broad = ['#f6ead2', '#d4ae78', '#c39a62', '#faf2e2', '#e2c595', '#b98c52', '#ecdcbc'];
  for (let i = 0; i < 80; i++) band(rand() * H, 3 + rand() * 16, broad[Math.floor(rand() * broad.length)], 0.3 + rand() * 0.5);
  for (let i = 0; i < 140; i++) band(rand() * H, 0.6 + rand() * 1.2, rand() > 0.5 ? '#a9844f' : '#fffaf0', 0.12 + rand() * 0.25);
  ctx.globalAlpha = 1;
  speckle(ctx, W, H, 'alabaster-speckle', 900, ['#b8945e', '#fffaf2']);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Mottled parchment: a warm cream with soft stains and fibres. */
function parchmentBase(ctx: CanvasRenderingContext2D, W: number, H: number, seed: string) {
  ctx.fillStyle = '#e8d6b0';
  ctx.fillRect(0, 0, W, H);
  const rand = seeded(seed);
  for (let i = 0; i < 90; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 20 + rand() * Math.min(W, H) * 0.35;
    const dark = rand() > 0.45;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, dark ? `rgba(150, 110, 60, ${0.05 + rand() * 0.08})` : `rgba(255, 246, 225, ${0.06 + rand() * 0.1})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 500; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const len = 6 + rand() * 30;
    const a = rand() * Math.PI;
    ctx.strokeStyle = `rgba(120, 85, 45, ${0.04 + rand() * 0.08})`;
    ctx.lineWidth = 0.5 + rand();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  speckle(ctx, W, H, `${seed}-speckle`, Math.round((W * H) / 300), ['#8a6438', '#fff6e0']);
}

/** Plain parchment for the outside of the scroll's rolls. Wraps around (u) without a seam. */
export function parchmentTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  parchmentBase(ctx, 512, 512, 'roll');
  // The edges of the sheet, darker where hands have held it.
  for (const [y0, y1] of [[0, 40], [512, 472]]) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(110, 75, 40, 0.35)');
    g.addColorStop(1, 'rgba(110, 75, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.min(y0, y1), 512, 40);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * The open sheet of a scroll: columns of writing between margins, `aspect` = width / height.
 * The writing is drawn as calligraphic strokes, not real letters. `from` and `to` (0–1 across)
 * bound the written part, so the curl into each roll stays blank.
 */
export function scrollSheet(aspect: number, from: number, to: number): THREE.CanvasTexture {
  const W = 2048;
  const H = Math.round(W / aspect);
  const [c, ctx] = canvas(W, H);
  parchmentBase(ctx, W, H, 'sheet');
  const rand = seeded('writing');
  const COLUMNS = 3;
  const gap = 0.045 * W;
  const left = from * W;
  const width = (to - from) * W;
  const colW = (width - gap * (COLUMNS - 1)) / COLUMNS;
  const top = H * 0.1;
  const bottom = H * 0.9;
  const LINES = 26;
  const step = (bottom - top) / LINES;
  const ink = 'rgba(38, 24, 14, 0.88)';
  // A seam where two sheets of parchment were sewn together, in the first gap.
  const seam = left + colW + gap / 2;
  ctx.strokeStyle = 'rgba(110, 78, 45, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(seam, 0);
  ctx.lineTo(seam, H);
  ctx.stroke();
  for (let y = 6; y < H; y += 22) {
    ctx.strokeStyle = 'rgba(80, 55, 30, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(seam - 4, y);
    ctx.lineTo(seam + 4, y + 9);
    ctx.stroke();
  }
  for (let k = 0; k < COLUMNS; k++) {
    const x0 = left + k * (colW + gap);
    // Faint scored ruling, as scribes used.
    ctx.strokeStyle = 'rgba(120, 90, 55, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= LINES; i++) {
      ctx.beginPath();
      ctx.moveTo(x0, top + i * step);
      ctx.lineTo(x0 + colW, top + i * step);
      ctx.stroke();
    }
    for (let i = 0; i < LINES; i++) {
      const base = top + (i + 1) * step - step * 0.18;
      const h = step * 0.5;
      // Words written right to left, filling the line; the last word stretches to justify it.
      const words: number[] = [];
      let used = 0;
      while (used < colW) {
        const w = (2 + Math.floor(rand() * 5)) * h * 0.78;
        words.push(w);
        used += w + h * 0.7;
      }
      const scale = colW / (used - h * 0.7);
      let x = x0 + colW;
      ctx.fillStyle = ink;
      ctx.strokeStyle = ink;
      for (const w0 of words) {
        const w = w0 * scale;
        const letters = Math.max(2, Math.round(w / (h * 0.78)));
        const lw = w / letters;
        for (let l = 0; l < letters; l++) {
          const lx = x - (l + 1) * lw;
          // A heavy top stroke, then one or two thinner strokes below it.
          ctx.fillRect(lx + lw * 0.12, base - h, lw * 0.76, h * 0.2);
          ctx.lineWidth = Math.max(1.2, lw * 0.13);
          const s = rand();
          ctx.beginPath();
          if (s < 0.45) {
            ctx.moveTo(lx + lw * 0.8, base - h);
            ctx.lineTo(lx + lw * 0.78, base);
          } else if (s < 0.75) {
            ctx.moveTo(lx + lw * 0.25, base - h);
            ctx.lineTo(lx + lw * 0.3, base);
            ctx.moveTo(lx + lw * 0.8, base - h);
            ctx.lineTo(lx + lw * 0.8, base);
          } else {
            ctx.moveTo(lx + lw * 0.8, base - h);
            ctx.lineTo(lx + lw * 0.8, base);
            ctx.lineTo(lx + lw * 0.15, base);
          }
          ctx.stroke();
        }
        x -= w + h * 0.7 * scale;
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A pointed arch window, in canvas pixels: centre x, bottom y, width and height. */
function pointedArch(ctx: CanvasRenderingContext2D, cx: number, bottom: number, w: number, h: number) {
  const r = w; // equilateral arch: each side is an arc of radius w
  const spring = bottom - h + w * 0.87;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, bottom);
  ctx.lineTo(cx - w / 2, spring);
  ctx.arc(cx + w / 2, spring, r, Math.PI, Math.PI + Math.PI / 3, false);
  ctx.arc(cx - w / 2, spring, r, -Math.PI / 3, 0, false);
  ctx.lineTo(cx + w / 2, bottom);
  ctx.closePath();
  ctx.fill();
}

/**
 * Alpha map for a censer lid's openwork: white is metal, black is a hole. Laid out with u around
 * the lid and v from its lower edge (0) to its upper edge (1). `dome` has two rows of openings,
 * otherwise one row of tall windows for the little turret on top.
 */
export function censerPierce(dome: boolean): THREE.CanvasTexture {
  const W = 1024;
  const H = dome ? 512 : 256;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  const y = (v: number) => (1 - v) * H;
  if (dome) {
    const n = 12;
    for (let k = 0; k < n; k++) {
      const u = ((k + 0.5) / n) * W;
      pointedArch(ctx, u, y(0.12), W * 0.036, H * 0.46);
      // A small round hole between each pair of windows, and a quatrefoil above.
      const u2 = (k / n) * W;
      for (const dx of [0, W]) {
        ctx.beginPath();
        ctx.arc(u2 + dx, y(0.3), W * 0.009, 0, Math.PI * 2);
        ctx.fill();
        for (let q = 0; q < 4; q++) {
          const a = (q * Math.PI) / 2;
          ctx.beginPath();
          ctx.ellipse(u2 + dx + Math.cos(a) * W * 0.011, y(0.8) + Math.sin(a) * H * 0.035, W * 0.009, H * 0.03, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else {
    const n = 6;
    for (let k = 0; k < n; k++) pointedArch(ctx, ((k + 0.5) / n) * W, y(0.14), W * 0.075, H * 0.72);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** A soft, irregular puff of smoke, white with alpha. */
export function smokePuff(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S, S);
  const rand = seeded('smoke');
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * S * 0.16;
    const x = S / 2 + Math.cos(a) * d;
    const yy = S / 2 + Math.sin(a) * d;
    const r = S * (0.2 + rand() * 0.16);
    const g = ctx.createRadialGradient(x, yy, 0, x, yy, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.12)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Weathered wrought iron: dark metal with blooms of rust and small pits. Use as map and bump map; it tiles. */
export function ironTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#54504b';
  ctx.fillRect(0, 0, S, S);
  const rand = seeded('iron');
  const rusts = ['122, 72, 40', '98, 60, 36', '146, 92, 54', '70, 62, 56'];
  for (let i = 0; i < 160; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 3 + rand() * rand() * 30;
    const col = rusts[Math.floor(rand() * rusts.length)];
    const a = 0.1 + rand() * 0.32;
    // Drawn at every wrapped position so the texture tiles without seams.
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, `rgba(${col}, ${a})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  speckle(ctx, S, S, 'iron-pits', 2600, ['#24201d', '#3a3430', '#7a6d60', '#8a5634']);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Three-strand laid rope, for a TubeGeometry: U runs along the rope (one tile is one full twist of the
 * strands) and V runs around it. Use as map and bump map.
 */
export function ropeTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 96;
  const [c, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const rand = seeded('rope');
  const grain = Array.from({ length: 64 }, () => 0.82 + rand() * 0.3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Position across a strand, 0 to 1. Each strand winds once around the rope per tile.
      const s = (3 * (y / H + x / W)) % 1;
      const round = Math.pow(Math.sin(Math.PI * s), 0.55);
      // Fibres lie at a steeper angle than the strands.
      const fibre = grain[Math.floor(((x / W) * 2 - (y / H) * 3 + 8) * 21.3) % grain.length];
      const v = (0.28 + 0.78 * round) * fibre;
      const i = (y * W + x) * 4;
      img.data[i] = Math.min(255, 190 * v);
      img.data[i + 1] = Math.min(255, 160 * v);
      img.data[i + 2] = Math.min(255, 112 * v);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** A small brass plaque engraved ΕΛΠΙΣ, the Greek word for hope. Colour and bump maps, 4.8 : 1. */
export function plaqueTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const W = 768;
  const H = 160;
  const font = `600 ${Math.round(H * 0.56)}px Georgia, "Times New Roman", "DejaVu Serif", serif`;
  const word = 'Ε Λ Π Ι Σ';
  const rand = seeded('brass');

  const [mc, m] = canvas(W, H);
  const grad = m.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#d9b45e');
  grad.addColorStop(0.5, '#c39a45');
  grad.addColorStop(1, '#a98034');
  m.fillStyle = grad;
  m.fillRect(0, 0, W, H);
  // Brushed finish.
  for (let i = 0; i < 260; i++) {
    m.strokeStyle = rand() > 0.5 ? 'rgba(255, 236, 190, 0.08)' : 'rgba(90, 62, 20, 0.08)';
    m.lineWidth = 1;
    const y = rand() * H;
    m.beginPath();
    m.moveTo(0, y);
    m.lineTo(W, y + (rand() - 0.5) * 3);
    m.stroke();
  }
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.font = font;
  for (const [dx, colour] of [[2, 'rgba(255, 238, 196, 0.6)'], [0, '#4a3513']] as const) {
    m.save();
    m.translate(dx, dx);
    m.strokeStyle = colour;
    m.lineWidth = 4;
    m.strokeRect(14, 14, W - 28, H - 28);
    m.fillStyle = colour;
    m.fillText(word, W / 2, H / 2 + 4);
    m.restore();
  }

  const [bc, b] = canvas(W, H);
  b.fillStyle = '#c8c8c8';
  b.fillRect(0, 0, W, H);
  b.filter = 'blur(1px)';
  b.strokeStyle = '#303030';
  b.lineWidth = 4;
  b.strokeRect(14, 14, W - 28, H - 28);
  b.fillStyle = '#303030';
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  b.font = font;
  b.fillText(word, W / 2, H / 2 + 4);

  const map = new THREE.CanvasTexture(mc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bc);
  bump.anisotropy = 8;
  return { map, bump };
}

/**
 * Clay or stone for a turned surface: U runs around it and V up it, and both tile. `rings` fine
 * horizontal lines are the marks a potter's fingers leave on the wheel; `decorate` paints on top.
 * Use as map and bump map.
 */
export function clayTexture(
  seed: string,
  base: string,
  tones: string[],
  rings: number,
  decorate?: (ctx: CanvasRenderingContext2D, W: number, H: number) => void,
): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const rand = seeded(seed);
  // Soft mottling, drawn at every wrapped position so it tiles.
  for (let i = 0; i < 90; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 10 + rand() * 50;
    const col = tones[Math.floor(rand() * tones.length)];
    ctx.globalAlpha = 0.12 + rand() * 0.22;
    for (const dx of [-W, 0, W]) {
      for (const dy of [-H, 0, H]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  ctx.globalAlpha = 1;
  // Throwing rings: each wavers with a whole number of periods around, so it meets itself.
  for (let i = 0; i < rings; i++) {
    const y0 = rand() * H;
    const k = 1 + Math.floor(rand() * 3);
    const a = rand() * 2.5;
    const p = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.6 ? 'rgba(255, 235, 210, 0.08)' : 'rgba(40, 20, 8, 0.16)';
    ctx.lineWidth = 0.7 + rand() * 1.8;
    for (const dy of [-H, 0, H]) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = y0 + dy + a * Math.sin((2 * Math.PI * k * x) / W + p);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  speckle(ctx, W, H, `${seed}-grog`, 2600, tones);
  decorate?.(ctx, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}
