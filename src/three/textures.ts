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
