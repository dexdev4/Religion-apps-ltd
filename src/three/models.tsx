// The collection's 3D pieces. Everything is built from code: no model files to download.

import { RoundedBox } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentType } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Tier } from '../lib/plan';
import { hashString, rng } from '../lib/random';
import {
  alabasterTexture, censerPierce, clayTexture, glow, hammered, hornTexture, ironTexture, parchmentTexture, plaqueTexture, ropeTexture, scrollSheet, smokePuff,
  tabletFace, woodGrain,
} from './textures';

/** Soft studio lighting from a generated room, so reflections work offline. */
export function StudioEnvironment({ intensity = 1 }: { intensity?: number }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = intensity;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
      room.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose());
        }
      });
    };
  }, [gl, scene, intensity]);
  return null;
}

const METALS: Record<Tier, { color: string; roughness: number }> = {
  bronze: { color: '#b4733f', roughness: 0.38 },
  silver: { color: '#d4d9df', roughness: 0.22 },
  gold: { color: '#e2b24a', roughness: 0.2 },
};

export function tierMaterial(tier: Tier | null): THREE.MeshStandardMaterial {
  if (!tier) return new THREE.MeshStandardMaterial({ color: '#4a443d', roughness: 0.85 });
  const m = METALS[tier];
  return new THREE.MeshStandardMaterial({ color: m.color, metalness: 1, roughness: m.roughness });
}

/** A stepped plinth whose finish shows the tier earned. Its top is at y = PLINTH_TOP. */
export const PLINTH_TOP = 0.22;

export function Plinth({ tier }: { tier: Tier | null }) {
  const metal = useMemo(() => tierMaterial(tier), [tier]);
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.6 }), []);
  useEffect(() => () => { metal.dispose(); stone.dispose(); }, [metal, stone]);
  return (
    <group>
      <RoundedBox args={[1.8, 0.12, 0.72]} radius={0.03} smoothness={3} position={[0, 0.06, 0]} material={stone} castShadow receiveShadow />
      <RoundedBox args={[1.62, 0.1, 0.6]} radius={0.025} smoothness={3} position={[0, 0.17, 0]} material={metal} castShadow receiveShadow />
    </group>
  );
}

// ---------- Tablets of the Law ----------

const TABLET_W = 0.62;
const TABLET_H = 0.95;
const TABLET_D = 0.085;

function tabletGeometry(): THREE.ExtrudeGeometry {
  const r = TABLET_W / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, TABLET_H - r);
  shape.absarc(0, TABLET_H - r, r, 0, Math.PI, false);
  shape.lineTo(-r, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: TABLET_D,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 40,
  });
  geo.translate(0, 0, -TABLET_D / 2);
  // Map the carved face onto the front only; the back gets a plain patch of stone.
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    if (nor.getZ(i) < -0.5) uv.setXY(i, 0.03, 0.03);
    else uv.setXY(i, (pos.getX(i) + r) / TABLET_W, pos.getY(i) / TABLET_H);
  }
  uv.needsUpdate = true;
  return geo;
}

function Tablet({ first }: { first: boolean }) {
  const { geometry, face, side } = useMemo(() => {
    const { map, bump } = tabletFace(first, TABLET_W / TABLET_H);
    return {
      geometry: tabletGeometry(),
      face: new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.88 }),
      side: new THREE.MeshStandardMaterial({ color: '#a89a83', roughness: 0.92 }),
    };
  }, [first]);
  useEffect(
    () => () => {
      geometry.dispose();
      face.map?.dispose();
      face.bumpMap?.dispose();
      face.dispose();
      side.dispose();
    },
    [geometry, face, side],
  );
  return <mesh geometry={geometry} material={[face, side]} castShadow receiveShadow />;
}

export function Tablets() {
  return (
    <group>
      <group position={[-0.34, 0, 0.02]} rotation={[-0.06, 0.16, 0.015]}>
        <Tablet first />
      </group>
      <group position={[0.34, 0, 0.02]} rotation={[-0.06, -0.16, -0.015]}>
        <Tablet first={false} />
      </group>
    </group>
  );
}

// ---------- The Golden Lampstand ----------
// Exodus 25:31-40: one piece of beaten gold, a central shaft with three branches on
// each side, cups "like almond blossoms" with a bud and a flower, and seven lamps.

/** Height of the seven lamps above the plinth. */
const LAMP_Y = 0.86;
/** Radii of the three pairs of arms, inner to outer. Each pair is one lower semicircle. */
const ARM_RADII = [0.13, 0.26, 0.39];
/** Almond-blossom knops on each arm, inner to outer. */
const ARM_KNOPS = [2, 3, 3];
const SHAFT_TOP_R = 0.019;
const ARM_R = 0.015;

const lathe = (pts: [number, number][], segments = 36) =>
  new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segments);

/** A lower semicircle centred on the shaft at lamp height: one pair of arms. */
class ArmCurve extends THREE.Curve<THREE.Vector3> {
  radius: number;
  constructor(radius: number) {
    super();
    this.radius = radius;
  }
  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = Math.PI + Math.PI * t;
    return target.set(this.radius * Math.cos(a), LAMP_Y + this.radius * Math.sin(a), 0);
  }
}

/** Where to place a knop and which way its blossom faces (towards the lamp at the arm's tip). */
interface Knop {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: number;
}

const UP = new THREE.Vector3(0, 1, 0);

function knopLayout(): Knop[] {
  const knops: Knop[] = [];
  const upright = new THREE.Quaternion();
  // On the shaft: one under each pair of arms (25:35), and one lower down.
  for (const r of ARM_RADII) knops.push({ position: new THREE.Vector3(0, LAMP_Y - r, 0), quaternion: upright, scale: 1.15 });
  knops.push({ position: new THREE.Vector3(0, 0.3, 0), quaternion: upright, scale: 1.15 });
  // Along each arm, spaced evenly between the shaft and the lamp.
  ARM_RADII.forEach((r, i) => {
    const n = ARM_KNOPS[i];
    for (let k = 1; k <= n; k++) {
      const f = k / (n + 1); // 0 at the shaft, 1 at the lamp
      for (const side of [-1, 1]) {
        const a = side < 0 ? 1.5 * Math.PI - f * (Math.PI / 2) : 1.5 * Math.PI + f * (Math.PI / 2);
        const position = new THREE.Vector3(r * Math.cos(a), LAMP_Y + r * Math.sin(a), 0);
        const towardLamp = new THREE.Vector3(side * -Math.sin(a), side * Math.cos(a), 0).normalize();
        knops.push({ position, quaternion: new THREE.Quaternion().setFromUnitVectors(UP, towardLamp), scale: 0.78 });
      }
    }
  });
  return knops;
}

/** The seven lamp positions, centre first. */
const LAMPS: number[] = [0, ...ARM_RADII.flatMap((r) => [-r, r])];

function flicker(t: number, i: number): number {
  return 1 + 0.09 * Math.sin(t * 11 + i * 1.9) + 0.05 * Math.sin(t * 27.3 + i * 3.3) + 0.03 * Math.sin(t * 4.1 + i);
}

export function Lampstand() {
  const parts = useMemo(() => {
    const bump = hammered();
    bump.repeat.set(3, 1);
    const gold = new THREE.MeshStandardMaterial({ color: '#e4b54e', metalness: 1, roughness: 0.27, bumpMap: bump, bumpScale: 0.8 });
    const base = lathe([
      [0.001, 0], [0.19, 0], [0.2, 0.008], [0.2, 0.022], [0.188, 0.03], [0.15, 0.034], [0.146, 0.044],
      [0.12, 0.05], [0.106, 0.06], [0.08, 0.072], [0.052, 0.092], [0.036, 0.118], [0.028, 0.142],
      [0.034, 0.15], [0.036, 0.157], [0.027, 0.165], [0.022, 0.17],
    ], 48);
    const shaft = new THREE.CylinderGeometry(SHAFT_TOP_R, SHAFT_TOP_R * 1.2, LAMP_Y - 0.165, 20);
    shaft.translate(0, (LAMP_Y + 0.165) / 2, 0);
    const arms = ARM_RADII.map((r) => new THREE.TubeGeometry(new ArmCurve(r), 72, ARM_R, 14, false));
    // An almond bud below a flaring flower, along +Y.
    const knop = lathe([
      [0.001, -0.034], [0.012, -0.031], [0.022, -0.022], [0.027, -0.008], [0.025, 0.004], [0.017, 0.012],
      [0.013, 0.017], [0.019, 0.024], [0.029, 0.031], [0.031, 0.035], [0.022, 0.036], [0.001, 0.034],
    ]);
    // A flower holding a small open lamp bowl.
    const lamp = lathe([
      [0.016, -0.03], [0.019, -0.01], [0.036, 0.004], [0.044, 0.011], [0.03, 0.016], [0.028, 0.022],
      [0.044, 0.03], [0.05, 0.043], [0.045, 0.046], [0.036, 0.037], [0.001, 0.034],
    ]);
    const oil = new THREE.CircleGeometry(0.034, 24);
    oil.rotateX(-Math.PI / 2);
    oil.translate(0, 0.036, 0);
    const oilMat = new THREE.MeshStandardMaterial({ color: '#3a2a10', roughness: 0.15, metalness: 0.2 });
    // A teardrop flame standing on y = 0.
    const flamePts: [number, number][] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      flamePts.push([Math.max(0.0005, 0.03 * Math.sqrt(Math.sin(Math.PI * t)) * Math.pow(1 - t, 0.6)), t * 0.085]);
    }
    const flame = lathe(flamePts, 20);
    const core = flame.clone().scale(0.5, 0.55, 0.5);
    const flameMat = new THREE.MeshBasicMaterial({
      color: '#ff9b3d', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({ color: '#fff3d0', toneMapped: false });
    const halo = new THREE.SpriteMaterial({
      map: glow(), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    return { bump, gold, base, shaft, arms, knop, lamp, oil, oilMat, flame, core, flameMat, coreMat, halo, knops: knopLayout() };
  }, []);

  useEffect(
    () => () => {
      const p = parts;
      [p.base, p.shaft, ...p.arms, p.knop, p.lamp, p.oil, p.flame, p.core].forEach((g) => g.dispose());
      p.halo.map?.dispose();
      [p.gold, p.oilMat, p.flameMat, p.coreMat, p.halo].forEach((m) => m.dispose());
      p.bump.dispose();
    },
    [parts],
  );

  const flames = useRef<(THREE.Group | null)[]>([]);
  const halos = useRef<(THREE.Sprite | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flames.current.forEach((f, i) => {
      if (!f) return;
      const s = flicker(t, i);
      f.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      f.rotation.z = 0.07 * Math.sin(t * 5.3 + i * 2.1);
    });
    halos.current.forEach((h, i) => h?.scale.setScalar(0.24 * (0.92 + 0.08 * flicker(t + 0.05, i))));
  });

  const { gold } = parts;
  return (
    <group scale={1.12}>
      <mesh geometry={parts.base} material={gold} castShadow receiveShadow />
      <mesh geometry={parts.shaft} material={gold} castShadow />
      {parts.arms.map((g, i) => (
        <mesh key={i} geometry={g} material={gold} castShadow />
      ))}
      {parts.knops.map((k, i) => (
        <mesh key={i} geometry={parts.knop} material={gold} position={k.position} quaternion={k.quaternion} scale={k.scale} castShadow />
      ))}
      {LAMPS.map((x, i) => (
        <group key={x} position={[x, LAMP_Y, 0]}>
          <mesh geometry={parts.lamp} material={gold} castShadow />
          <mesh geometry={parts.oil} material={parts.oilMat} />
          <group ref={(g) => { flames.current[i] = g; }} position={[0, 0.034, 0]}>
            <mesh geometry={parts.flame} material={parts.flameMat} renderOrder={2} />
            <mesh geometry={parts.core} material={parts.coreMat} position={[0, 0.004, 0]} />
          </group>
          <sprite ref={(s) => { halos.current[i] = s; }} material={parts.halo} position={[0, 0.07, 0]} scale={0.24} renderOrder={3} />
        </group>
      ))}
      <pointLight position={[0, LAMP_Y + 0.14, 0.12]} intensity={0.35} distance={1.6} decay={2} color="#ffb36b" />
    </group>
  );
}

// ---------- Ram's-horn trumpet (shofar) ----------
// Joshua 6: "seven trumpets of rams' horns". A tapering, slightly twisted horn with
// growth ridges and an open bell, resting in two cradles on a wooden stand.

/** The horn's centre line, from mouthpiece to bell. */
const HORN_PATH = new THREE.CatmullRomCurve3(
  [
    [-0.6, 0.53, -0.02],
    [-0.52, 0.45, 0],
    [-0.34, 0.36, 0.03],
    [-0.08, 0.32, 0.05],
    [0.18, 0.35, 0.05],
    [0.38, 0.44, 0.02],
    [0.5, 0.58, -0.03],
    [0.54, 0.74, -0.09],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal',
);

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** Radius of the horn at t (0 = mouthpiece, 1 = bell), before ridges. */
function hornRadius(t: number): number {
  return 0.021 + 0.056 * Math.pow(t, 1.35) + 0.022 * Math.pow(smooth(0.82, 1, t), 2);
}

/** How much flatter the horn is in one direction: ram's horns are oval, not round. */
const HORN_FLAT = 0.82;

function hornGeometry(): THREE.BufferGeometry {
  const LEN = 160; // rings along the outside
  const INNER = 24; // rings back inside the bell
  const SEG = 40; // vertices around each ring
  const frames = HORN_PATH.computeFrenetFrames(LEN, false);
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const p = new THREE.Vector3();
  const ring = (t: number, frame: number, radius: number, u: number, shade: number) => {
    HORN_PATH.getPointAt(t, p);
    const n = frames.normals[frame];
    const b = frames.binormals[frame];
    const twist = t * 1.1;
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2 + twist;
      const cx = Math.cos(a) * radius;
      const cy = Math.sin(a) * radius * HORN_FLAT;
      pos.push(p.x + n.x * cx + b.x * cy, p.y + n.y * cx + b.y * cy, p.z + n.z * cx + b.z * cy);
      uv.push(u, j / SEG);
      col.push(shade, shade, shade);
    }
  };
  // Outside, with growth ridges that fade in towards the bell.
  for (let i = 0; i <= LEN; i++) {
    const t = i / LEN;
    const ridge = 1 + 0.04 * Math.sin(t * 74) * smooth(0.12, 0.5, t) * (1 - smooth(0.9, 1, t));
    ring(t, i, hornRadius(t) * ridge, t, 1);
  }
  // The lip of the bell, then the inside, running back into the horn and darkening.
  const wall = 0.008;
  ring(1, LEN, hornRadius(1) - wall, 1, 0.8);
  for (let k = 1; k <= INNER; k++) {
    const t = 1 - (k / INNER) * 0.35;
    ring(t, Math.round(t * LEN), Math.max(0.004, hornRadius(t) - wall), t, 0.75 - 0.45 * (k / INNER));
  }
  const rings = LEN + 1 + 1 + INNER;
  const index: number[] = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * (SEG + 1) + j;
      const b = a + SEG + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Average the normals where each ring meets itself, so the seam doesn't show.
  const nor = geo.attributes.normal;
  for (let i = 0; i < rings; i++) {
    const a = i * (SEG + 1);
    const b = a + SEG;
    const nx = nor.getX(a) + nor.getX(b);
    const ny = nor.getY(a) + nor.getY(b);
    const nz = nor.getZ(a) + nor.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nor.setXYZ(a, nx / l, ny / l, nz / l);
    nor.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return geo;
}

/** Where the stand holds the horn. */
const CRADLES = [0.3, 0.7];
const STAND_TOP = 0.04;

export function Shofar() {
  const parts = useMemo(() => {
    const map = hornTexture();
    const horn = new THREE.MeshPhysicalMaterial({
      map, color: '#e6c08c', vertexColors: true, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.35, side: THREE.DoubleSide,
    });
    const grain = woodGrain();
    const wood = new THREE.MeshStandardMaterial({ map: grain, color: '#b07a4c', roughness: 0.6 });
    const geometry = hornGeometry();
    const cradles = CRADLES.map((t) => {
      const at = HORN_PATH.getPointAt(t);
      const tangent = HORN_PATH.getTangentAt(t);
      const r = hornRadius(t) * 1.06;
      const ring = new THREE.TorusGeometry(r, 0.009, 8, 24, Math.PI);
      ring.rotateZ(Math.PI); // the lower half, a U under the horn
      ring.rotateY(Math.PI / 2);
      const bottom = at.y - r;
      const postH = bottom - STAND_TOP;
      const post = new THREE.CylinderGeometry(0.016, 0.02, postH, 14);
      return { at, ring, post, postH, bottom, turn: -Math.atan2(tangent.z, tangent.x) };
    });
    return { map, horn, grain, wood, geometry, cradles };
  }, []);
  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.cradles.forEach((c) => { c.ring.dispose(); c.post.dispose(); });
      parts.map.dispose();
      parts.grain.dispose();
      parts.horn.dispose();
      parts.wood.dispose();
    },
    [parts],
  );
  return (
    <group>
      <RoundedBox args={[1.12, STAND_TOP, 0.3]} radius={0.012} smoothness={3} position={[0, STAND_TOP / 2, 0]} material={parts.wood} castShadow receiveShadow />
      {parts.cradles.map((c, i) => (
        <group key={i}>
          <mesh geometry={c.post} material={parts.wood} position={[c.at.x, STAND_TOP + c.postH / 2, c.at.z]} castShadow />
          <mesh geometry={c.ring} material={parts.wood} position={c.at} rotation={[0, c.turn, 0]} castShadow />
        </group>
      ))}
      <mesh geometry={parts.geometry} material={parts.horn} castShadow receiveShadow />
    </group>
  );
}

// ---------- Alabaster jar ----------
// Mark 14:3: "an alabaster jar of ointment of pure nard—very costly. She broke the jar
// and poured it over his head." A banded-stone alabastron with a rounded base and a flat
// lip, its neck snapped off and lying beside it, the jar standing in a ring on a stand.

const JAR_S = 1.18;
/** The outside of the jar from its rounded base to the neck, as [radius, height] before scaling. */
const JAR_OUTSIDE: Array<[number, number]> = [
  [0.0, 0.0], [0.055, 0.006], [0.1, 0.03], [0.135, 0.07], [0.157, 0.13], [0.166, 0.2], [0.164, 0.28],
  [0.154, 0.37], [0.138, 0.46], [0.117, 0.54], [0.094, 0.61], [0.07, 0.665], [0.05, 0.7], [0.04, 0.73], [0.036, 0.765],
];
const BREAK_Y = 0.8;
const NECK_R = 0.036;
const BORE_R = 0.022;
const LIP_R = 0.078;
const JAR_SEGMENTS = 72;

/** How far the break wanders above or below BREAK_Y, all the way around (periodic in phi). */
function breakEdge(phi: number): number {
  return 0.013 * Math.sin(3 * phi + 0.7) + 0.008 * Math.sin(7 * phi + 2.1) + 0.007 * Math.abs(Math.sin(11 * phi + 0.3)) - 0.004;
}

/** The jar's outside radius at height y (before scaling), read off the profile. */
function jarRadius(y: number): number {
  for (let k = 1; k < JAR_OUTSIDE.length; k++) {
    const [r0, y0] = JAR_OUTSIDE[k - 1];
    const [r1, y1] = JAR_OUTSIDE[k];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return NECK_R;
}

/**
 * Turns a profile into a lathe whose bands follow the surface, with `shade` darkening rows
 * (the inside of the jar) and the rows in `jagged` moved up or down along the break.
 */
function turnedGeometry(profile: THREE.Vector2[], shade: (j: number) => number, jagged: number[]): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(profile, JAR_SEGMENTS);
  const n = profile.length;
  const along: number[] = [0];
  for (let j = 1; j < n; j++) along.push(along[j - 1] + profile[j].distanceTo(profile[j - 1]));
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const col: number[] = [];
  for (let i = 0; i <= JAR_SEGMENTS; i++) {
    const phi = (i / JAR_SEGMENTS) * Math.PI * 2;
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      uv.setY(k, (along[j] / JAR_S) * 1.6);
      if (jagged.includes(j)) pos.setY(k, pos.getY(k) + breakEdge(phi) * JAR_S);
      const s = shade(j);
      col.push(s, s, s);
    }
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

function jarGeometry(): THREE.BufferGeometry {
  const v = (r: number, y: number) => new THREE.Vector2(r * JAR_S, y * JAR_S);
  const outside = new THREE.SplineCurve(JAR_OUTSIDE.map(([r, y]) => v(r, y))).getPoints(70);
  outside[0].x = 0;
  const inside = [v(BORE_R, BREAK_Y), v(BORE_R, 0.75), v(0.026, 0.7), v(0.03, 0.66), v(0, 0.64)];
  const profile = [...outside, v(NECK_R, BREAK_Y), ...inside];
  const breakOut = outside.length;
  const breakIn = breakOut + 1;
  return turnedGeometry(
    profile,
    (j) => (j < breakOut ? 1 : j <= breakIn ? 0.9 : 0.55 - 0.35 * ((j - breakIn) / (profile.length - 1 - breakIn))),
    [breakOut, breakIn],
  );
}

/** The broken-off neck and lip, in the jar's own coordinates. */
function neckGeometry(): THREE.BufferGeometry {
  const v = (r: number, y: number) => new THREE.Vector2(r * JAR_S, y * JAR_S);
  const profile = [
    v(NECK_R, BREAK_Y), v(NECK_R - 0.001, 0.835), v(0.039, 0.86), v(0.052, 0.871), v(LIP_R, 0.877),
    v(LIP_R + 0.004, 0.887), v(LIP_R, 0.897), v(0.042, 0.9), v(BORE_R + 0.004, 0.896), v(BORE_R, 0.878),
    v(BORE_R, BREAK_Y), v(NECK_R, BREAK_Y),
  ];
  const last = profile.length - 1;
  return turnedGeometry(profile, (j) => (j >= 8 && j < last ? 0.55 : 1), [0, last - 1, last]);
}

const STAND = { w: 0.92, h: 0.04, d: 0.42 };
const JAR_X = -0.16;
const RING = { r: 0.1, tube: 0.016 };

export function AlabasterJar() {
  const parts = useMemo(() => {
    const map = alabasterTexture();
    map.wrapT = THREE.RepeatWrapping;
    const stone = new THREE.MeshPhysicalMaterial({
      map, color: '#f4dcb6', vertexColors: true, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25,
      sheen: 0.35, sheenColor: new THREE.Color('#fff1da'), side: THREE.DoubleSide,
    });
    // Lugs and chips have no vertex colours, so they get a copy of the stone without them.
    const solid = stone.clone();
    solid.vertexColors = false;
    const nard = new THREE.MeshPhysicalMaterial({ color: '#7a4a14', roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05 });
    const grain = woodGrain();
    const wood = new THREE.MeshStandardMaterial({ map: grain, color: '#9c6a42', roughness: 0.6 });

    const jar = jarGeometry();
    // Seat the rounded base in the ring: find where the jar is just narrower than the ring.
    const ringY = STAND.h + RING.tube;
    const touchR = (RING.r - RING.tube * 0.55) / JAR_S;
    let touchY = 0;
    while (jarRadius(touchY) < touchR) touchY += 0.002;
    const jarY = ringY + RING.tube * 0.83 - touchY * JAR_S;

    const neck = neckGeometry();
    // Lay the neck on its side: lip towards the viewer's right, tilted so lip and neck both touch.
    const tilt = Math.asin(((LIP_R - NECK_R) * JAR_S) / ((0.897 - BREAK_Y) * JAR_S));
    neck.translate(0, -BREAK_Y * JAR_S, 0);
    neck.rotateZ(-Math.PI / 2 + tilt);
    neck.rotateY(-0.5);
    neck.computeBoundingBox();
    neck.translate(0.2, STAND.h - neck.boundingBox!.min.y, 0.07);

    // A run of nard down the outside of the neck, from a low point of the break.
    const phiDrip = 1.9;
    const dripPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 8; k++) {
      const y = BREAK_Y + breakEdge(phiDrip) - 0.012 - k * 0.022;
      const r = jarRadius(y) + 0.004;
      dripPts.push(new THREE.Vector3(Math.sin(phiDrip) * r * JAR_S, y * JAR_S + jarY, Math.cos(phiDrip) * r * JAR_S));
    }
    const drip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dripPts), 32, 0.0055, 8);
    const bead = new THREE.SphereGeometry(0.0095, 12, 10);
    const beadAt = dripPts[dripPts.length - 1];
    // Drops on the stand and a few chips of stone from the break.
    const drop = new THREE.SphereGeometry(1, 20, 8);
    const chip = new THREE.IcosahedronGeometry(1, 0);
    const ring = new THREE.TorusGeometry(RING.r, RING.tube, 12, 48);
    ring.rotateX(Math.PI / 2);
    // Two small solid lugs on the shoulder, as on ancient alabastra.
    const lug = new THREE.SphereGeometry(1, 16, 12);
    lug.scale(0.02 * JAR_S, 0.026 * JAR_S, 0.024 * JAR_S);
    const lugR = jarRadius(0.56) * JAR_S + 0.006;
    return { map, stone, solid, nard, grain, wood, jar, jarY, neck, drip, bead, beadAt, drop, chip, ring, lug, lugR };
  }, []);
  useEffect(
    () => () => {
      [parts.jar, parts.neck, parts.drip, parts.bead, parts.drop, parts.chip, parts.ring, parts.lug].forEach((g) => g.dispose());
      [parts.stone, parts.solid, parts.nard, parts.wood].forEach((m) => m.dispose());
      parts.map.dispose();
      parts.grain.dispose();
    },
    [parts],
  );
  const top = STAND.h;
  return (
    <group>
      <RoundedBox args={[STAND.w, STAND.h, STAND.d]} radius={0.012} smoothness={3} position={[0, STAND.h / 2, 0]} material={parts.wood} castShadow receiveShadow />
      <mesh geometry={parts.ring} material={parts.wood} position={[JAR_X, top + RING.tube, 0]} castShadow receiveShadow />
      <group position={[JAR_X, 0, 0]}>
        <mesh geometry={parts.jar} material={parts.stone} position={[0, parts.jarY, 0]} castShadow receiveShadow />
        {[0, Math.PI].map((turn) => (
          <mesh key={turn} geometry={parts.lug} material={parts.solid} rotation={[0, turn, 0]} position={[Math.cos(turn) * parts.lugR, parts.jarY + 0.56 * JAR_S, 0]} castShadow />
        ))}
        <mesh geometry={parts.drip} material={parts.nard} />
        <mesh geometry={parts.bead} material={parts.nard} position={parts.beadAt} />
      </group>
      <mesh geometry={parts.neck} material={parts.stone} castShadow receiveShadow />
      {[
        [0.02, 0.11, 0.035, 0.026],
        [0.075, 0.15, 0.02, 0.016],
        [-0.02, 0.16, 0.012, 0.01],
      ].map(([x, z, rx, rz], i) => (
        <mesh key={`d${i}`} geometry={parts.drop} material={parts.nard} position={[x, top + 0.002, z]} scale={[rx, 0.004, rz]} receiveShadow />
      ))}
      {[
        [0.11, -0.09, 0.016, 0.4],
        [0.31, -0.05, 0.011, 1.3],
        [0.36, 0.13, 0.009, 2.2],
      ].map(([x, z, s, rot], i) => (
        <mesh key={`c${i}`} geometry={parts.chip} material={parts.solid} position={[x, top + s * 0.55, z]} rotation={[rot, rot * 1.7, rot * 0.6]} scale={[s, s * 0.6, s * 1.2]} castShadow />
      ))}
    </group>
  );
}

// ---------- David's harp ----------
// 1 Samuel 16:23: "David took the harp and played with his hand." The harp of David was a
// kinnor, a lyre: a wooden soundbox, two arms of unequal length, and a slanted yoke with a
// tuning collar for each string. Ten gut strings run from a tailpiece over a bridge to the
// yoke. The lyre stands upright in a wooden cradle.

const BOX = { bottom: 0.31, top: 0.26, h: 0.3, depth: 0.088, bevel: 0.006 };
const BOX_FRONT = BOX.depth / 2 + BOX.bevel;
const BOARD_T = 0.004;
const STRINGS = 10;
const CRADLE_TOP = 0.04;
const YOKE = { half: 0.355, mid: 0.81, slope: -0.296, r: 0.02 };
const YOKE_Z = 0.042;
const YOKE_ANGLE = Math.atan(YOKE.slope);

/** A rounded trapezoid, the outline of the soundbox, inset by `inset`. */
function boxShape(inset: number): THREE.Shape {
  const b = BOX.bottom - inset;
  const t = BOX.top - inset;
  const y0 = inset;
  const y1 = BOX.h - inset;
  const c = Math.max(0.012, 0.045 - inset);
  const s = new THREE.Shape();
  s.moveTo(-b + c, y0);
  s.lineTo(b - c, y0);
  s.quadraticCurveTo(b, y0, b - c * 0.17, y0 + c);
  s.lineTo(t + c * 0.17, y1 - c);
  s.quadraticCurveTo(t, y1, t - c, y1);
  s.lineTo(-t + c, y1);
  s.quadraticCurveTo(-t, y1, -t - c * 0.17, y1 - c);
  s.lineTo(-b + c * 0.17, y0 + c);
  s.quadraticCurveTo(-b, y0, -b + c, y0);
  return s;
}

/** A tube whose radius follows `radius(t)` along the curve. */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, segments: number, radial: number, radius: (t: number) => number) {
  const geo = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, p);
    const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      pos.setXYZ(k, p.x + (pos.getX(k) - p.x) * r, p.y + (pos.getY(k) - p.y) * r, p.z + (pos.getZ(k) - p.z) * r);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const ARM_LEFT = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.2, 0.22, 0),
  new THREE.Vector3(-0.245, 0.36, 0),
  new THREE.Vector3(-0.305, 0.52, 0),
  new THREE.Vector3(-0.318, 0.68, 0),
  new THREE.Vector3(-0.29, 0.84, 0),
  new THREE.Vector3(-0.255, 0.95, 0),
]);
const ARM_RIGHT = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.2, 0.22, 0),
  new THREE.Vector3(0.245, 0.36, 0),
  new THREE.Vector3(0.288, 0.5, 0),
  new THREE.Vector3(0.29, 0.64, 0),
  new THREE.Vector3(0.262, 0.765, 0),
]);
const armRadius = (t: number) => 0.033 - 0.012 * t + 0.004 * Math.sin(Math.PI * t);

/** A point on the yoke, given distance along it from its centre and an offset across it. */
function yokePoint(along: number, up: number, out: number): THREE.Vector3 {
  const c = Math.cos(YOKE_ANGLE);
  const s = Math.sin(YOKE_ANGLE);
  return new THREE.Vector3(along * c - up * s, YOKE.mid + along * s + up * c, YOKE_Z + out);
}

export function Harp() {
  const parts = useMemo(() => {
    const grain = woodGrain();
    const wood = new THREE.MeshPhysicalMaterial({ map: grain, color: '#9a5f34', roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4 });
    // The arms' grain should run along them: tube texture coordinates run u along, v around.
    const armGrain = woodGrain();
    armGrain.center.set(0.5, 0.5);
    armGrain.rotation = Math.PI / 2;
    const armWood = new THREE.MeshPhysicalMaterial({ map: armGrain, color: '#a5683a', roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35 });
    const boardGrain = woodGrain();
    boardGrain.repeat.set(2, 1);
    const board = new THREE.MeshStandardMaterial({ map: boardGrain, color: '#e0b27a', roughness: 0.55 });
    const ebonyGrain = woodGrain();
    const ebony = new THREE.MeshStandardMaterial({ map: ebonyGrain, color: '#5a3820', roughness: 0.4 });
    const standGrain = woodGrain();
    const stand = new THREE.MeshStandardMaterial({ map: standGrain, color: '#7d5233', roughness: 0.6 });
    const gut = new THREE.MeshPhysicalMaterial({ color: '#f1e6c8', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const leather = new THREE.MeshStandardMaterial({ color: '#6e3f22', roughness: 0.75 });
    const cord = new THREE.MeshStandardMaterial({ color: '#b08a58', roughness: 0.85 });
    const gold = new THREE.MeshStandardMaterial({ color: '#d4a948', metalness: 0.85, roughness: 0.3 });
    const hole = new THREE.MeshStandardMaterial({ color: '#160c06', roughness: 1 });

    const box = new THREE.ExtrudeGeometry(boxShape(0), {
      depth: BOX.depth, bevelEnabled: true, bevelThickness: BOX.bevel, bevelSize: BOX.bevel, bevelSegments: 3, curveSegments: 10,
    });
    box.translate(0, BOX.bevel, -BOX.depth / 2);
    const boardGeo = new THREE.ExtrudeGeometry(boxShape(0.026), { depth: BOARD_T, bevelEnabled: false, curveSegments: 10 });
    boardGeo.translate(0, BOX.bevel, BOX_FRONT - 0.001);
    const boardFront = BOX_FRONT - 0.001 + BOARD_T;

    const arms = [taperedTube(ARM_LEFT, 64, 14, armRadius), taperedTube(ARM_RIGHT, 56, 14, armRadius)];
    // Turned finials on the arm tops, leaning with the arm.
    const finial = new THREE.LatheGeometry(
      [[0, 0], [0.02, 0.004], [0.029, 0.022], [0.021, 0.042], [0.009, 0.052], [0.013, 0.06], [0.007, 0.07], [0, 0.072]].map(([r, y]) => new THREE.Vector2(r, y)),
      24,
    );
    const finials = [ARM_LEFT, ARM_RIGHT].map((curve) => {
      const at = curve.getPointAt(1);
      const tan = curve.getTangentAt(1);
      return { at, turn: -Math.atan2(tan.x, tan.y) };
    });

    // The yoke, its rounded ends, the tuning collars and the cord lashing it to the arms.
    const yokeLen = (2 * YOKE.half) / Math.cos(YOKE_ANGLE);
    const yoke = new THREE.CylinderGeometry(YOKE.r, YOKE.r, yokeLen, 20);
    yoke.rotateZ(Math.PI / 2);
    const yokeEnd = new THREE.SphereGeometry(YOKE.r * 1.25, 18, 12);
    const collar = new THREE.CylinderGeometry(YOKE.r * 1.32, YOKE.r * 1.32, 0.016, 18);
    collar.rotateZ(Math.PI / 2);
    const lash = new THREE.TorusGeometry(YOKE.r * 1.12, 0.0045, 6, 20);
    lash.rotateY(Math.PI / 2);
    const lashAt = [ARM_LEFT, ARM_RIGHT].map((curve) => {
      // Where the arm passes behind the yoke: the point whose height matches the yoke there.
      let best = 0;
      let gap = Infinity;
      for (let i = 0; i <= 200; i++) {
        const p = curve.getPointAt(i / 200);
        const d = Math.abs(p.y - (YOKE.mid + YOKE.slope * p.x));
        if (d < gap) { gap = d; best = i / 200; }
      }
      return curve.getPointAt(best).x / Math.cos(YOKE_ANGLE);
    });

    // Strings: tailpiece, over the bridge, up to the collars.
    const tailY = 0.068;
    const bridgeY = 0.236;
    const BRIDGE_D = 0.016;
    const segs: THREE.BufferGeometry[] = [];
    const collarAt: number[] = [];
    const pins: THREE.Vector3[] = [];
    for (let k = 0; k < STRINGS; k++) {
      const f = k / (STRINGS - 1) - 0.5;
      const tail = new THREE.Vector3(f * 0.12, tailY, boardFront + 0.019);
      const bridge = new THREE.Vector3(f * 0.17, bridgeY + 0.009, boardFront + BRIDGE_D);
      const along = (f * 0.4) / Math.cos(YOKE_ANGLE);
      collarAt.push(along);
      const top = yokePoint(along, -YOKE.r * 0.55, YOKE.r * 0.8);
      segs.push(new THREE.TubeGeometry(new THREE.LineCurve3(tail, bridge), 1, 0.0021, 5));
      segs.push(new THREE.TubeGeometry(new THREE.LineCurve3(bridge, top), 1, 0.0021, 5));
      pins.push(tail);
    }
    const strings = mergeGeometries(segs);
    segs.forEach((g) => g.dispose());
    const pin = new THREE.SphereGeometry(0.0048, 10, 8);
    const holeDisc = new THREE.CircleGeometry(0.036, 32);
    const inlay = new THREE.TorusGeometry(0.043, 0.0035, 8, 40);
    return {
      grain, armGrain, boardGrain, ebonyGrain, standGrain,
      wood, armWood, board, ebony, stand, gut, leather, cord, gold, hole,
      box, boardGeo, boardFront, arms, finial, finials, yoke, yokeEnd, yokeLen, collar, collarAt, lash, lashAt,
      strings, pin, pins, holeDisc, inlay, tailY, bridgeY, BRIDGE_D,
    };
  }, []);
  useEffect(
    () => () => {
      [parts.box, parts.boardGeo, ...parts.arms, parts.finial, parts.yoke, parts.yokeEnd, parts.collar, parts.lash, parts.strings, parts.pin, parts.holeDisc, parts.inlay].forEach((g) => g.dispose());
      [parts.wood, parts.armWood, parts.board, parts.ebony, parts.stand, parts.gut, parts.leather, parts.cord, parts.gold, parts.hole].forEach((m) => m.dispose());
      [parts.grain, parts.armGrain, parts.boardGrain, parts.ebonyGrain, parts.standGrain].forEach((t) => t.dispose());
    },
    [parts],
  );
  const yokeCentre = yokePoint(0, 0, 0);
  const holeY = 0.148;
  return (
    <group>
      {/* The cradle: a base, a low rail in front and a taller one behind. */}
      <RoundedBox args={[0.86, CRADLE_TOP, 0.34]} radius={0.012} smoothness={3} position={[0, CRADLE_TOP / 2, 0]} material={parts.stand} castShadow receiveShadow />
      <RoundedBox args={[0.6, 0.032, 0.026]} radius={0.008} smoothness={3} position={[0, CRADLE_TOP + 0.016, BOX_FRONT + 0.013]} material={parts.stand} castShadow receiveShadow />
      <RoundedBox args={[0.6, 0.085, 0.03]} radius={0.01} smoothness={3} position={[0, CRADLE_TOP + 0.0425, -BOX_FRONT - 0.015]} material={parts.stand} castShadow receiveShadow />
      <group position={[0, CRADLE_TOP, 0]}>
        <mesh geometry={parts.box} material={parts.wood} castShadow receiveShadow />
        <mesh geometry={parts.boardGeo} material={parts.board} receiveShadow />
        <mesh geometry={parts.holeDisc} material={parts.hole} position={[0, holeY, parts.boardFront + 0.0005]} />
        <mesh geometry={parts.inlay} material={parts.gold} position={[0, holeY, parts.boardFront + 0.001]} />
        {parts.arms.map((g, i) => (
          <mesh key={i} geometry={g} material={parts.armWood} castShadow receiveShadow />
        ))}
        {parts.finials.map((f, i) => (
          <mesh key={i} geometry={parts.finial} material={parts.ebony} position={f.at} rotation={[0, 0, f.turn]} castShadow />
        ))}
        <group position={yokeCentre} rotation={[0, 0, YOKE_ANGLE]}>
          <mesh geometry={parts.yoke} material={parts.armWood} castShadow receiveShadow />
          {[-1, 1].map((side) => (
            <mesh key={side} geometry={parts.yokeEnd} material={parts.ebony} position={[(side * parts.yokeLen) / 2, 0, 0]} castShadow />
          ))}
          {parts.collarAt.map((x, i) => (
            <mesh key={i} geometry={parts.collar} material={parts.leather} position={[x, 0, 0]} castShadow />
          ))}
          {parts.lashAt.flatMap((x, i) => [-0.012, 0, 0.012].map((d) => (
            <mesh key={`${i}${d}`} geometry={parts.lash} material={parts.cord} position={[x + d, 0, -0.004]} />
          )))}
        </group>
        <RoundedBox args={[0.2, 0.02, parts.BRIDGE_D]} radius={0.004} smoothness={2} position={[0, parts.bridgeY, parts.boardFront + parts.BRIDGE_D / 2]} material={parts.ebony} castShadow />
        <RoundedBox args={[0.16, 0.028, 0.016]} radius={0.005} smoothness={2} position={[0, parts.tailY, parts.boardFront + 0.008]} material={parts.ebony} castShadow />
        {parts.pins.map((p, i) => (
          <mesh key={i} geometry={parts.pin} material={parts.gold} position={p} />
        ))}
        <mesh geometry={parts.strings} material={parts.gut} castShadow />
      </group>
    </group>
  );
}

// ---------- Royal crown ----------
// 2 Kings 11:12: "he brought out the king's son, and put the crown on him, and gave him the
// covenant". A gold circlet with alternating tall and short points and a rolled edge, a beaded
// border, carnelian and lapis stones in gold settings, and rosettes, an emblem stamped on royal
// jar handles in Judah's later monarchy. It rests on a purple cushion with gold piping and tassels.

const CROWN = { r: 0.2, t: 0.011, band: 0.115, tall: 0.31, short: 0.235, flare: 0.024, points: 12 };
const CROWN_SEG = (Math.PI * 2) / CROWN.points;
const CUSHION = { w: 0.72, d: 0.55, seam: 0.052, edge: 0.013, puff: 0.12 };

/** Height of the crown's top edge at angle theta; theta 0 faces the viewer, at a tall point. */
function crownTop(theta: number): number {
  const TAU = Math.PI * 2;
  const a = (((theta + CROWN_SEG / 2) % TAU) + TAU) % TAU;
  const k = Math.floor(a / CROWN_SEG);
  const c = Math.abs(a / CROWN_SEG - k - 0.5) * 2;
  const peak = k % 2 === 0 ? CROWN.tall : CROWN.short;
  return CROWN.band + (peak - CROWN.band) * Math.pow(1 - c, 1.5);
}

/** The circlet flares outwards a little towards the top. */
const crownRadius = (y: number) => CROWN.r + CROWN.flare * Math.pow(Math.max(y, 0) / CROWN.tall, 1.6);

/** How far the crown's face leans out at height y, as an angle. */
const crownLean = (y: number) => Math.atan((CROWN.flare * 1.6 * Math.pow(Math.max(y, 1e-4) / CROWN.tall, 0.6)) / CROWN.tall);

/** A point at angle theta and height y, `out` beyond the crown's outer face. */
const crownPoint = (theta: number, y: number, out = 0) => {
  const r = crownRadius(y) + out;
  return new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r);
};

/** Where to put something on the crown's face, turned so its +Z faces out from the crown. */
const onCrown = (theta: number, y: number, out: number) => ({
  position: crownPoint(theta, y, out),
  rotation: new THREE.Euler(crownLean(y), theta, 0, 'YXZ'),
});

/** A surface through rows of points, rows[i][j], with its faces turned towards `outward`. */
function sheet(rows: THREE.Vector3[][], uvs: (p: THREE.Vector3, i: number) => [number, number], outward: (p: THREE.Vector3) => THREE.Vector3) {
  const n = rows.length;
  const m = rows[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  rows.forEach((row, i) => row.forEach((p) => { pos.push(p.x, p.y, p.z); uv.push(...uvs(p, i)); }));
  const i0 = n >> 1;
  const j0 = (m - 1) >> 1;
  const a = rows[i0][j0];
  const normal = new THREE.Vector3().crossVectors(rows[i0 + 1][j0].clone().sub(a), rows[i0][j0 + 1].clone().sub(a));
  const flip = normal.dot(outward(a)) < 0;
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const p = i * m + j;
      const q = (i + 1) * m + j;
      if (flip) idx.push(p, p + 1, q, q, p + 1, q + 1);
      else idx.push(p, q, p + 1, q, q + 1, p + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const CROWN_N = CROWN.points * 48;

function crownGeometry(): THREE.BufferGeometry {
  const M = 18;
  // Start at the back, so the seam where the band closes is out of sight.
  const thetas = Array.from({ length: CROWN_N + 1 }, (_, i) => Math.PI + (i / CROWN_N) * Math.PI * 2);
  const face = (out: number) => thetas.map((th) => {
    const h = crownTop(th);
    return Array.from({ length: M + 1 }, (_, j) => crownPoint(th, (j / M) * h, out));
  });
  const uvs = (p: THREE.Vector3, i: number): [number, number] => [(i / CROWN_N) * 8, p.y * 3];
  const radial = (p: THREE.Vector3) => new THREE.Vector3(p.x, 0, p.z).normalize();
  return mergeGeometries([
    sheet(face(0), uvs, radial),
    sheet(face(-CROWN.t), uvs, (p) => radial(p).negate()),
    sheet(thetas.map((th) => [crownPoint(th, crownTop(th)), crownPoint(th, crownTop(th), -CROWN.t)]), uvs, () => UP),
    sheet(thetas.map((th) => [crownPoint(th, 0), crownPoint(th, 0, -CROWN.t)]), uvs, () => UP.clone().negate()),
  ])!;
}

/** A rolled edge along the top of the points. */
function crownEdgeGeometry(): THREE.BufferGeometry {
  const pts = Array.from({ length: CROWN_N }, (_, i) => {
    const th = (i / CROWN_N) * Math.PI * 2;
    return crownPoint(th, crownTop(th) - 0.002, -CROWN.t / 2);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), CROWN_N * 2, 0.0072, 8, true);
}

/** An eight-petalled rosette, facing +Z. */
function rosetteGeometry(radius: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const K = 128;
  for (let i = 0; i <= K; i++) {
    const a = (i / K) * Math.PI * 2;
    const r = radius * (0.58 + 0.42 * Math.pow(Math.abs(Math.cos(a * 4)), 0.7));
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.003, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0016, bevelSegments: 2, curveSegments: 1,
  });
}

/** The cushion's natural height at (x, z), before the crown presses into it. */
function cushionTop(x: number, z: number): number {
  const puff = Math.sqrt(Math.max(0, Math.cos((Math.PI * x) / CUSHION.w) * Math.cos((Math.PI * z) / CUSHION.d)));
  return CUSHION.seam + CUSHION.edge + CUSHION.puff * puff;
}

function cushionBottom(x: number, z: number): number {
  const puff = Math.sqrt(Math.max(0, Math.cos((Math.PI * x) / CUSHION.w) * Math.cos((Math.PI * z) / CUSHION.d)));
  return (CUSHION.seam - CUSHION.edge) * (1 - Math.pow(puff, 0.3));
}

/** The level the crown's rim presses the cushion down to: a little below its lowest point under the rim. */
function cushionSeat(): number {
  let low = Infinity;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    low = Math.min(low, cushionTop(Math.sin(a) * CROWN.r, Math.cos(a) * CROWN.r));
  }
  return low - 0.012;
}

/** The cushion's top with the crown resting in it: flat under the rim, domed inside it. */
function seatedTop(x: number, z: number, level: number): number {
  const natural = cushionTop(x, z);
  const r = Math.hypot(x, z);
  const ring = CROWN.r + 0.004;
  const pressed = r <= ring
    ? level + 0.04 * Math.max(0, 1 - (r / ring) ** 2)
    : level + (natural - level) * smooth(ring, ring + 0.09, r);
  return Math.min(natural, pressed);
}

function cushionGeometry(level: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(2, 2, 2, 48, 2, 40);
  const pos = geo.attributes.position;
  // Crowd the vertices towards the edges, where the cushion curves fastest.
  const crowd = (s: number) => Math.sign(s) * (1 - (1 - Math.abs(s)) ** 2);
  for (let i = 0; i < pos.count; i++) {
    const x = (crowd(pos.getX(i)) * CUSHION.w) / 2;
    const z = (crowd(pos.getZ(i)) * CUSHION.d) / 2;
    const top = seatedTop(x, z, level);
    const bottom = cushionBottom(x, z);
    pos.setXYZ(i, x, bottom + ((top - bottom) * (pos.getY(i) + 1)) / 2, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gold piping along the cushion's seam, with slightly rounded corners. */
function pipingGeometry(): THREE.BufferGeometry {
  const hw = CUSHION.w / 2;
  const hd = CUSHION.d / 2;
  const corners = [new THREE.Vector3(hw, CUSHION.seam, hd), new THREE.Vector3(-hw, CUSHION.seam, hd),
    new THREE.Vector3(-hw, CUSHION.seam, -hd), new THREE.Vector3(hw, CUSHION.seam, -hd)];
  const pts: THREE.Vector3[] = [];
  corners.forEach((a, k) => {
    // Each edge, stopping just short of the corners so the curve rounds them tightly.
    const b = corners[(k + 1) % 4];
    const dir = b.clone().sub(a).normalize();
    const from = a.clone().addScaledVector(dir, 0.012);
    const to = b.clone().addScaledVector(dir, -0.012);
    for (let s = 0; s <= 10; s++) pts.push(from.clone().lerp(to, s / 10));
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 200, 0.0095, 8, true);
}

/** A tassel hanging along -Y from its knot: a bound head and a fluted skirt of threads. */
function tasselGeometry(): THREE.BufferGeometry {
  const geo = lathe([
    [0.001, 0.012], [0.009, 0.01], [0.013, 0.002], [0.01, -0.008], [0.008, -0.012], [0.012, -0.016],
    [0.014, -0.024], [0.016, -0.034], [0.018, -0.042], [0.016, -0.046], [0.001, -0.047],
  ], 32);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > -0.016) continue;
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const f = 1 + 0.09 * Math.sin(a * 22);
    pos.setXYZ(i, pos.getX(i) * f, y, pos.getZ(i) * f);
  }
  geo.computeVertexNormals();
  return geo;
}

export function Crown() {
  const parts = useMemo(() => {
    const bump = hammered();
    const gold = new THREE.MeshStandardMaterial({ color: '#e7b04a', metalness: 1, roughness: 0.24, bumpMap: bump, bumpScale: 0.5 });
    const velvet = new THREE.MeshPhysicalMaterial({
      color: '#381241', roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#9c6fb4'),
    });
    const thread = new THREE.MeshStandardMaterial({ color: '#c99a3e', metalness: 0.6, roughness: 0.48 });
    const carnelian = new THREE.MeshPhysicalMaterial({ color: '#a8261c', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 });
    const lapis = new THREE.MeshPhysicalMaterial({ color: '#21408f', roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.2 });
    const pearl = new THREE.MeshPhysicalMaterial({
      color: '#f1e8d8', roughness: 0.3, clearcoat: 0.6, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'),
    });

    const level = cushionSeat();
    const band = crownGeometry();
    const edge = crownEdgeGeometry();
    const rim = new THREE.TorusGeometry(crownRadius(0.009) - CROWN.t / 2, 0.0105, 12, 120);
    rim.rotateX(Math.PI / 2);
    rim.translate(0, 0.009, 0);
    const wire = new THREE.TorusGeometry(crownRadius(0.028) + 0.001, 0.0035, 8, 120);
    wire.rotateX(Math.PI / 2);
    wire.translate(0, 0.028, 0);
    // A row of beads along the top of the band, below the points.
    const beadY = CROWN.band - 0.016;
    const beads = mergeGeometries(Array.from({ length: 120 }, (_, i) => {
      const th = (i / 120) * Math.PI * 2;
      const g = new THREE.SphereGeometry(0.0062, 8, 6);
      const p = crownPoint(th, beadY, 0.002);
      g.translate(p.x, p.y, p.z);
      return g;
    }))!;
    const rosette = rosetteGeometry(0.024);
    const boss = new THREE.SphereGeometry(0.0075, 16, 10);
    boss.scale(1, 1, 0.7);
    const gem = new THREE.SphereGeometry(1, 24, 16);
    const setting = new THREE.TorusGeometry(1, 0.15, 8, 40);
    // A teardrop stone for the tall points, pointing up, flattened to a cabochon.
    const drop = lathe([[0.001, -1], [0.55, -0.85], [0.92, -0.42], [0.9, 0.05], [0.6, 0.5], [0.25, 0.85], [0.001, 1]], 32);
    drop.scale(0.016, 0.026, 0.009);
    const tip = new THREE.SphereGeometry(0.0095, 16, 12);
    const cushion = cushionGeometry(level);
    const piping = pipingGeometry();
    const tassel = tasselGeometry();

    const tall = Array.from({ length: CROWN.points / 2 }, (_, k) => k * CROWN_SEG * 2);
    const short = tall.map((th) => th + CROWN_SEG);
    const tassels = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => {
      // Each tassel hangs from its corner, splaying a little outwards to rest on the plinth.
      const dir = new THREE.Vector3(sx * 0.42, -0.9, sz * 0.12).normalize();
      return {
        position: new THREE.Vector3(sx * (CUSHION.w / 2 + 0.008), CUSHION.seam, sz * (CUSHION.d / 2 - 0.004)),
        quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir),
      };
    }));
    return {
      bump, gold, velvet, thread, carnelian, lapis, pearl, level,
      band, edge, rim, wire, beads, rosette, boss, gem, setting, drop, tip, cushion, piping, tassel,
      tall, short, tassels,
    };
  }, []);
  useEffect(
    () => () => {
      [parts.band, parts.edge, parts.rim, parts.wire, parts.beads, parts.rosette, parts.boss, parts.gem, parts.setting,
        parts.drop, parts.tip, parts.cushion, parts.piping, parts.tassel].forEach((g) => g.dispose());
      [parts.gold, parts.velvet, parts.thread, parts.carnelian, parts.lapis, parts.pearl].forEach((m) => m.dispose());
      parts.bump.dispose();
    },
    [parts],
  );
  const bandMid = 0.062;
  return (
    <group>
      <mesh geometry={parts.cushion} material={parts.velvet} castShadow receiveShadow />
      <mesh geometry={parts.piping} material={parts.thread} castShadow />
      {parts.tassels.map((t, i) => (
        <mesh key={`t${i}`} geometry={parts.tassel} material={parts.thread} position={t.position} quaternion={t.quaternion} castShadow />
      ))}
      <group position={[0, parts.level - 0.001, 0]}>
        <mesh geometry={parts.band} material={parts.gold} castShadow receiveShadow />
        <mesh geometry={parts.edge} material={parts.gold} castShadow />
        <mesh geometry={parts.rim} material={parts.gold} castShadow />
        <mesh geometry={parts.wire} material={parts.gold} />
        <mesh geometry={parts.beads} material={parts.gold} castShadow />
        {parts.tall.map((th) => {
          const stone = onCrown(th, bandMid, 0.001);
          const drop = onCrown(th, 0.2, 0.002);
          const top = crownPoint(th, CROWN.tall + 0.007, -CROWN.t / 2);
          return (
            <group key={`a${th}`}>
              <group position={stone.position} rotation={stone.rotation}>
                <mesh geometry={parts.gem} material={parts.carnelian} scale={[0.019, 0.025, 0.01]} castShadow />
                <mesh geometry={parts.setting} material={parts.gold} scale={[0.021, 0.027, 0.018]} />
              </group>
              <group position={drop.position} rotation={drop.rotation}>
                <mesh geometry={parts.drop} material={parts.lapis} castShadow />
              </group>
              <mesh geometry={parts.tip} material={parts.pearl} position={top} castShadow />
            </group>
          );
        })}
        {parts.short.map((th) => {
          const flower = onCrown(th, bandMid, 0.001);
          const dot = onCrown(th, 0.165, 0.001);
          const top = crownPoint(th, CROWN.short + 0.007, -CROWN.t / 2);
          return (
            <group key={`b${th}`}>
              <group position={flower.position} rotation={flower.rotation}>
                <mesh geometry={parts.rosette} material={parts.gold} castShadow />
                <mesh geometry={parts.boss} material={parts.gold} position={[0, 0, 0.006]} />
              </group>
              <group position={dot.position} rotation={dot.rotation}>
                <mesh geometry={parts.gem} material={parts.carnelian} scale={[0.011, 0.011, 0.007]} />
                <mesh geometry={parts.setting} material={parts.gold} scale={[0.013, 0.013, 0.014]} />
              </group>
              <mesh geometry={parts.tip} material={parts.pearl} position={top} castShadow />
            </group>
          );
        })}
      </group>
    </group>
  );
}

// ---------- Scroll of the Law ----------
// Nehemiah 8:4-5: "Ezra the scribe stood on a pulpit of wood... Ezra opened the book in the
// sight of all the people." A scroll lies open on a sloping wooden reading desk: two rolls of
// parchment on turned wooden rollers, and between them a sheet with columns of writing.

const DESK = { half: 0.24, front: 0.3, back: 0.57, inner: 0.55, cheek: 0.04, board: 0.026 };
const DESK_SLOPE = Math.atan2(DESK.back - DESK.front, DESK.half * 2);
const DESK_LEN = Math.hypot(DESK.back - DESK.front, DESK.half * 2);
/** The scroll, in the desk top's own frame: x across, y up the slope, z out of the board. */
const SCROLL = { h: 0.34, roll: 0.07, x: 0.37, axis: 0.085, plate: 0.085, plateT: 0.014 };
/** Where the sheet leaves each roll: this far round from straight down, on the inner side. */
const SHEET_LEAVE = THREE.MathUtils.degToRad(50);

/** One side of the desk: a sloping top edge, with an arch cut from the bottom between its feet. */
function cheekGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const f = DESK.half;
  s.moveTo(f, 0);
  s.lineTo(f, DESK.front);
  s.lineTo(-f, DESK.back);
  s.lineTo(-f, 0);
  s.lineTo(-0.14, 0);
  s.bezierCurveTo(-0.14, 0.1, 0.14, 0.1, 0.14, 0);
  s.lineTo(f, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: DESK.cheek - 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 24 });
  geo.translate(0, 0, 0.004);
  geo.rotateY(-Math.PI / 2); // the shape's x runs front to back; it is extruded towards -x
  return geo;
}

/** The open sheet between the rolls, and how much of it (0–1 across) lies flat. */
function scrollSheetGeometry(): { geometry: THREE.BufferGeometry; aspect: number; flatFrom: number } {
  const edgeX = SCROLL.x - SCROLL.roll * Math.sin(SHEET_LEAVE);
  const edgeZ = SCROLL.axis - SCROLL.roll * Math.cos(SHEET_LEAVE);
  const flat = 0.004;
  const curl = edgeX - 0.11;
  const lift = (x: number) => {
    const a = Math.abs(x);
    if (a <= curl) return flat;
    const t = (a - curl) / (edgeX - curl);
    return flat + (edgeZ - flat) * t * t * t;
  };
  const NX = 180;
  const NY = 28;
  const xs = Array.from({ length: NX + 1 }, (_, i) => -edgeX + (2 * edgeX * i) / NX);
  // Texture u follows the length along the surface, so the writing isn't stretched in the curls.
  const along = [0];
  for (let i = 1; i <= NX; i++) along.push(along[i - 1] + Math.hypot(xs[i] - xs[i - 1], lift(xs[i]) - lift(xs[i - 1])));
  const total = along[NX];
  const rows = xs.map((x) => Array.from({ length: NY + 1 }, (_, j) => {
    const y = -SCROLL.h / 2 + (SCROLL.h * j) / NY;
    // Parchment never lies perfectly flat: a faint cockle across the sheet.
    const cockle = Math.abs(x) <= curl ? 0.0012 * Math.sin(y * 38 + x * 9) * Math.sin(x * 21) : 0;
    return new THREE.Vector3(x, y, lift(x) + cockle);
  }));
  const geometry = sheet(rows, (p, i) => [along[i] / total, (p.y + SCROLL.h / 2) / SCROLL.h], () => new THREE.Vector3(0, 0, 1));
  const flatFrom = along[xs.findIndex((x) => x >= -curl)] / total;
  return { geometry, aspect: total / SCROLL.h, flatFrom };
}

export function Scroll() {
  const parts = useMemo(() => {
    // Cedar for the desk, with the grain running along the boards and up the sides.
    const grain = woodGrain();
    grain.repeat.set(2.5, 1);
    const across = woodGrain();
    across.center.set(0.5, 0.5);
    across.rotation = Math.PI / 2;
    across.repeat.set(2.5, 1);
    const wood = new THREE.MeshStandardMaterial({ map: across, color: '#f2cfa0', roughness: 0.55 });
    const sides = new THREE.MeshStandardMaterial({ map: grain, color: '#f2cfa0', roughness: 0.55 });
    const dark = new THREE.MeshPhysicalMaterial({ map: grain, color: '#8a5a3a', roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.35 });
    const { geometry: sheetGeo, aspect, flatFrom } = scrollSheetGeometry();
    const writing = scrollSheet(aspect, flatFrom + 0.03, 1 - flatFrom - 0.03);
    const page = new THREE.MeshStandardMaterial({ map: writing, color: '#f4e4c4', roughness: 0.82, side: THREE.DoubleSide });
    const rollMap = parchmentTexture();
    const vellum = new THREE.MeshStandardMaterial({ map: rollMap, color: '#ecd8b0', roughness: 0.82 });

    const cheek = cheekGeometry();
    const roll = new THREE.CylinderGeometry(SCROLL.roll, SCROLL.roll, SCROLL.h, 72, 1, true);
    const half = SCROLL.plateT / 2;
    const plate = lathe([
      [0.001, -half], [SCROLL.plate - 0.008, -half], [SCROLL.plate, -half + 0.004], [SCROLL.plate, half - 0.004],
      [SCROLL.plate - 0.01, half], [0.05, half + 0.002], [0.026, half + 0.006], [0.001, half + 0.006],
    ], 64);
    // A turned handle, from the plate outwards: a collar, a neck and a round knob.
    const handle = lathe([
      [0.001, 0], [0.019, 0], [0.019, 0.01], [0.012, 0.02], [0.011, 0.034], [0.016, 0.042], [0.021, 0.054],
      [0.021, 0.064], [0.016, 0.074], [0.009, 0.08], [0.001, 0.082],
    ], 32);
    const stretcher = new THREE.CylinderGeometry(0.014, 0.014, DESK.inner * 2, 16);
    stretcher.rotateZ(Math.PI / 2);
    return { grain, across, wood, sides, dark, sheetGeo, writing, page, rollMap, vellum, cheek, roll, plate, handle, stretcher };
  }, []);
  useEffect(
    () => () => {
      [parts.sheetGeo, parts.cheek, parts.roll, parts.plate, parts.handle, parts.stretcher].forEach((g) => g.dispose());
      [parts.wood, parts.sides, parts.dark, parts.page, parts.vellum].forEach((m) => m.dispose());
      [parts.grain, parts.across, parts.writing, parts.rollMap].forEach((t) => t.dispose());
    },
    [parts],
  );
  const plateY = SCROLL.h / 2 + SCROLL.plateT / 2 + 0.002;
  const handleY = plateY + SCROLL.plateT / 2 + 0.006;
  const boardMid = (DESK.front + DESK.back) / 2;
  // Drawn a little small, then scaled up to sit as large on the shelf as the other pieces.
  return (
    <group scale={1.12}>
      {/* The desk: two arched sides, a front and back panel, a stretcher and the sloping top. */}
      <mesh geometry={parts.cheek} material={parts.sides} position={[DESK.inner + DESK.cheek, 0, 0]} castShadow receiveShadow />
      <mesh geometry={parts.cheek} material={parts.sides} position={[-DESK.inner, 0, 0]} castShadow receiveShadow />
      <RoundedBox args={[DESK.inner * 2, 0.155, 0.022]} radius={0.005} smoothness={2} position={[0, 0.2075, DESK.half - 0.016]} material={parts.wood} castShadow receiveShadow />
      <RoundedBox args={[DESK.inner * 2, 0.3, 0.022]} radius={0.005} smoothness={2} position={[0, 0.39, -DESK.half + 0.016]} material={parts.wood} castShadow receiveShadow />
      <mesh geometry={parts.stretcher} material={parts.wood} position={[0, 0.125, 0]} castShadow />
      <group position={[0, boardMid, 0]} rotation={[DESK_SLOPE - Math.PI / 2, 0, 0]}>
        <RoundedBox args={[DESK.inner * 2, DESK_LEN, DESK.board]} radius={0.006} smoothness={2} position={[0, 0, -DESK.board / 2]} material={parts.wood} castShadow receiveShadow />
        {/* A lip along the front edge to hold the scroll. */}
        <RoundedBox args={[DESK.inner * 2, 0.02, 0.026]} radius={0.006} smoothness={2} position={[0, -DESK_LEN / 2 + 0.01, 0.011]} material={parts.wood} castShadow />
        <mesh geometry={parts.sheetGeo} material={parts.page} castShadow receiveShadow />
        {[-1, 1].map((side) => (
          <group key={side} position={[side * SCROLL.x, 0, SCROLL.axis]}>
            <mesh geometry={parts.roll} material={parts.vellum} rotation={[0, side * 0.6, 0]} castShadow receiveShadow />
            {[-1, 1].map((end) => (
              <group key={end} rotation={[end < 0 ? Math.PI : 0, 0, 0]}>
                <mesh geometry={parts.plate} material={parts.dark} position={[0, plateY, 0]} castShadow receiveShadow />
                <mesh geometry={parts.handle} material={parts.dark} position={[0, handleY, 0]} castShadow />
              </group>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

// ---------- Incense censer ----------
// Psalm 141:2: "Let my prayer be set before you like incense." A golden thurible with a pierced
// lid, hung on chains from a bronze stand, with embers glowing inside and smoke rising from it.

/** Heights on the thurible, measured from the bottom of its foot. */
const THURIBLE = { rim: 0.205, band: 0.226, shoulder: 0.358, turret: 0.43, finial: 0.506 };
const LUG = { r: 0.168, y: 0.2, size: 0.012 };
const CHAIN_CAP = 0.795;
const TOP_RING = { y: 0.862, r: 0.02, tube: 0.004 };
/** Height on the thurible where its top ring rests in the stand's eye: the point it swings from. */
const HANG = TOP_RING.y + TOP_RING.r - TOP_RING.tube;
/** Where that point is on the stand. */
const PIVOT = new THREE.Vector3(0.19, 0.953, 0);
const POLE_X = -0.23;
const SMOKE_N = 28;
const SMOKE_LIFE = 5;

/** A straight chain of interlocking oval links from `a` to `b`. */
function chainGeometry(a: THREE.Vector3, b: THREE.Vector3, size = 0.0072, wire = 0.0017): THREE.BufferGeometry {
  const link = new THREE.TorusGeometry(size, wire, 6, 16);
  link.scale(0.72, 1.3, 1);
  const dir = b.clone().sub(a);
  const n = Math.max(2, Math.round(dir.length() / (2 * (1.3 * size - wire))));
  const pitch = dir.length() / n;
  dir.normalize();
  const align = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const twist = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2);
  const links: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const q = i % 2 ? align.clone().multiply(twist) : align;
    m.compose(a.clone().addScaledVector(dir, pitch * (i + 0.5)), q, new THREE.Vector3(1, 1, 1));
    links.push(link.clone().applyMatrix4(m));
  }
  link.dispose();
  const merged = mergeGeometries(links)!;
  links.forEach((g) => g.dispose());
  return merged;
}

/** Where the incense smoke leaves the lid, given the swing angle. */
function smokeSource(angle: number, target: THREE.Vector3): THREE.Vector3 {
  const down = HANG - THURIBLE.turret + 0.01;
  return target.set(PIVOT.x + Math.sin(angle) * down, PIVOT.y - Math.cos(angle) * down, 0);
}

const swingAngle = (t: number) => 0.045 * Math.sin(t * 1.7);

export function Censer() {
  const parts = useMemo(() => {
    const bump = hammered();
    bump.repeat.set(4, 1);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    const gold = new THREE.MeshStandardMaterial({ color: '#e0ad4c', metalness: 1, roughness: 0.26, bumpMap: bump, bumpScale: 0.6 });
    const chainGold = new THREE.MeshStandardMaterial({ color: '#d9a646', metalness: 1, roughness: 0.3 });
    const domeAlpha = censerPierce(true);
    const turretAlpha = censerPierce(false);
    const pierced = (alphaMap: THREE.Texture) =>
      new THREE.MeshStandardMaterial({ color: '#e0ad4c', metalness: 1, roughness: 0.28, alphaMap, alphaTest: 0.5, side: THREE.DoubleSide });
    const domeMat = pierced(domeAlpha);
    const turretMat = pierced(turretAlpha);
    const bronze = new THREE.MeshStandardMaterial({ color: '#6e5232', metalness: 1, roughness: 0.42 });

    // Foot, stem with a knop, and bowl, with the bowl's inside turned back down to the coals.
    const body = lathe([
      [0.001, 0], [0.074, 0], [0.08, 0.005], [0.079, 0.013], [0.066, 0.02], [0.048, 0.028], [0.036, 0.042],
      [0.03, 0.058], [0.038, 0.064], [0.043, 0.072], [0.038, 0.08], [0.03, 0.086], [0.042, 0.096], [0.07, 0.106],
      [0.1, 0.118], [0.128, 0.136], [0.146, 0.158], [0.153, 0.18], [0.158, 0.192], [0.164, 0.198], [0.164, THURIBLE.rim],
      [0.15, THURIBLE.rim], [0.146, 0.19], [0.132, 0.165], [0.1, 0.142], [0.001, 0.13],
    ], 64);
    // A moulded band the lid sits on, the pierced dome, a shoulder, the pierced turret and a little cupola.
    const band = lathe([
      [0.15, THURIBLE.rim], [0.16, THURIBLE.rim + 0.002], [0.162, 0.212], [0.16, 0.22], [0.156, THURIBLE.band], [0.15, THURIBLE.band],
    ], 64);
    const domePts: [number, number][] = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * (Math.PI / 2);
      domePts.push([0.07 + 0.084 * Math.cos(a), THURIBLE.band - 0.002 + (THURIBLE.shoulder - THURIBLE.band + 0.002) * Math.sin(a)]);
    }
    const dome = lathe(domePts, 72);
    const shoulder = lathe([
      [0.07, THURIBLE.shoulder - 0.004], [0.079, THURIBLE.shoulder], [0.078, THURIBLE.shoulder + 0.009], [0.06, THURIBLE.shoulder + 0.013],
    ], 48);
    const turret = lathe([[0.056, THURIBLE.shoulder + 0.01], [0.056, THURIBLE.turret]], 48);
    const cupola = lathe([
      [0.066, THURIBLE.turret - 0.002], [0.068, 0.434], [0.062, 0.441], [0.046, 0.455], [0.03, 0.466], [0.016, 0.474],
      [0.012, 0.481], [0.017, 0.488], [0.012, 0.494], [0.004, 0.497],
    ], 48);
    const finial = new THREE.TorusGeometry(0.01, 0.0028, 8, 20);
    finial.translate(0, THURIBLE.finial, 0);
    // Three lugs on the rim for the chains that carry the bowl.
    const lugAngles = [Math.PI / 2, Math.PI / 2 + (2 * Math.PI) / 3, Math.PI / 2 + (4 * Math.PI) / 3];
    const lugs = mergeGeometries(
      lugAngles.map((a) => {
        const g = new THREE.TorusGeometry(LUG.size, 0.0034, 8, 18);
        g.rotateY(-a);
        g.translate(Math.cos(a) * LUG.r, LUG.y, Math.sin(a) * LUG.r);
        return g;
      }),
    )!;
    // The chain cap that gathers the chains, and the ring above it.
    const cap = lathe([
      [0.001, CHAIN_CAP], [0.03, CHAIN_CAP], [0.034, CHAIN_CAP + 0.006], [0.031, CHAIN_CAP + 0.015], [0.02, CHAIN_CAP + 0.025],
      [0.01, CHAIN_CAP + 0.031], [0.007, CHAIN_CAP + 0.04], [0.009, CHAIN_CAP + 0.044], [0.001, CHAIN_CAP + 0.046],
    ], 40);
    const ring = new THREE.TorusGeometry(TOP_RING.r, TOP_RING.tube, 10, 32);
    ring.rotateY(Math.PI / 2);
    ring.translate(0, TOP_RING.y, 0);
    const chains = mergeGeometries([
      ...lugAngles.map((a) =>
        chainGeometry(
          new THREE.Vector3(Math.cos(a) * LUG.r, LUG.y + LUG.size, Math.sin(a) * LUG.r),
          new THREE.Vector3(Math.cos(a) * 0.026, CHAIN_CAP + 0.002, Math.sin(a) * 0.026),
        ),
      ),
      chainGeometry(new THREE.Vector3(0, THURIBLE.finial + 0.009, 0), new THREE.Vector3(0, CHAIN_CAP + 0.004, 0)),
    ])!;

    // Embers: a mound of rough coals with grains of incense on them.
    const coal = new THREE.IcosahedronGeometry(0.024, 0);
    const coalMat = new THREE.MeshStandardMaterial({ color: '#2a1c14', roughness: 0.95, emissive: '#ff5a1c', emissiveIntensity: 1.4 });
    const rand = rng(hashString('embers'));
    const coals = Array.from({ length: 11 }, (_, i) => {
      const a = i * 2.4 + rand();
      const d = i === 0 ? 0 : 0.035 + rand() * 0.06;
      return {
        position: [Math.cos(a) * d, 0.142 + (0.1 - d) * 0.25 + rand() * 0.01, Math.sin(a) * d] as [number, number, number],
        rotation: [rand() * 3, rand() * 3, rand() * 3] as [number, number, number],
        scale: 0.7 + rand() * 0.5,
      };
    });
    const ember = new THREE.SpriteMaterial({
      map: glow(), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });

    // The stand: a weighted foot, and a pole that curves over into an arm with an eye at its tip.
    const foot = lathe([
      [0.001, 0], [0.12, 0], [0.125, 0.007], [0.12, 0.018], [0.094, 0.028], [0.056, 0.038], [0.034, 0.052],
      [0.024, 0.07], [0.028, 0.08], [0.02, 0.09], [0.0145, 0.096],
    ], 48);
    foot.translate(POLE_X, 0, 0);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(POLE_X, 0.09, 0),
      new THREE.Vector3(POLE_X, 0.5, 0),
      new THREE.Vector3(POLE_X, 0.84, 0),
      new THREE.Vector3(POLE_X + 0.02, 0.928, 0),
      new THREE.Vector3(POLE_X + 0.085, 0.978, 0),
      new THREE.Vector3(POLE_X + 0.2, 0.994, 0),
      new THREE.Vector3(0.09, 0.99, 0),
      new THREE.Vector3(PIVOT.x + 0.03, 0.986, 0),
    ]);
    const arm = taperedTube(armCurve, 160, 14, (t) => 0.0135 - 0.0035 * t);
    // A turned collar partway up the pole.
    const knop = lathe([
      [0.013, -0.03], [0.018, -0.024], [0.021, -0.012], [0.026, -0.004], [0.026, 0.004], [0.021, 0.012], [0.018, 0.024], [0.013, 0.03],
    ], 32);
    knop.translate(POLE_X, 0.56, 0);
    const tip = lathe([[0.001, -0.012], [0.008, -0.009], [0.012, 0], [0.009, 0.01], [0.001, 0.014]], 24);
    tip.rotateZ(-Math.PI / 2);
    tip.translate(PIVOT.x + 0.032, 0.986, 0);
    const eyeR = 0.016;
    const eye = new THREE.TorusGeometry(eyeR, 0.004, 10, 28);
    eye.translate(PIVOT.x, PIVOT.y + eyeR - 0.004, 0);

    const puff = smokePuff();
    const smoke = Array.from({ length: SMOKE_N }, () =>
      new THREE.SpriteMaterial({ map: puff, color: '#e4ddd2', transparent: true, opacity: 0, depthWrite: false }),
    );
    const seeds = Array.from({ length: SMOKE_N }, (_, i) => ({ phase: i / SMOKE_N, drift: rand() * Math.PI * 2, spin: rand() - 0.5 }));

    return {
      bump, gold, chainGold, domeAlpha, turretAlpha, domeMat, turretMat, bronze, body, band, dome, shoulder, turret, cupola,
      finial, lugs, cap, ring, chains, coal, coalMat, coals, ember, foot, arm, knop, tip, eye, puff, smoke, seeds,
    };
  }, []);

  useEffect(
    () => () => {
      const p = parts;
      [p.body, p.band, p.dome, p.shoulder, p.turret, p.cupola, p.finial, p.lugs, p.cap, p.ring, p.chains, p.coal, p.foot, p.arm, p.knop, p.tip, p.eye]
        .forEach((g) => g.dispose());
      [p.gold, p.chainGold, p.domeMat, p.turretMat, p.bronze, p.coalMat, p.ember, ...p.smoke].forEach((m) => m.dispose());
      p.ember.map?.dispose();
      [p.bump, p.domeAlpha, p.turretAlpha, p.puff].forEach((t) => t.dispose());
    },
    [parts],
  );

  const swing = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const puffs = useRef<(THREE.Sprite | null)[]>([]);
  // Each puff remembers where the lid was when it was released, so the plume trails the swing.
  const born = useMemo(() => parts.seeds.map(() => ({ cycle: -1, at: new THREE.Vector3() })), [parts]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const angle = swingAngle(t);
    if (swing.current) swing.current.rotation.z = angle;
    const heat = 1 + 0.12 * Math.sin(t * 3.1) + 0.07 * Math.sin(t * 7.7);
    parts.coalMat.emissiveIntensity = 1.3 * heat;
    if (light.current) light.current.intensity = 0.32 * heat;
    puffs.current.forEach((s, i) => {
      if (!s) return;
      const seed = parts.seeds[i];
      const life = t / SMOKE_LIFE + seed.phase;
      const cycle = Math.floor(life);
      const age = life - cycle;
      const b = born[i];
      if (b.cycle !== cycle) {
        b.cycle = cycle;
        smokeSource(swingAngle(t - age * SMOKE_LIFE), b.at);
      }
      const rise = Math.pow(age, 0.8) * 0.5;
      const sway = Math.sin(age * 4 + seed.drift) * 0.035 * age + 0.05 * age * age;
      s.position.set(b.at.x + sway, b.at.y + rise, b.at.z + Math.cos(age * 3 + seed.drift) * 0.02 * age);
      s.scale.setScalar(0.06 + 0.3 * age);
      const m = parts.smoke[i];
      m.opacity = 0.75 * smooth(0, 0.12, age) * Math.pow(1 - age, 1.3);
      m.rotation = seed.drift + seed.spin * age * 2;
    });
  });

  return (
    <group scale={1.12}>
      <mesh geometry={parts.foot} material={parts.bronze} castShadow receiveShadow />
      <mesh geometry={parts.arm} material={parts.bronze} castShadow />
      <mesh geometry={parts.knop} material={parts.bronze} castShadow />
      <mesh geometry={parts.tip} material={parts.bronze} castShadow />
      <mesh geometry={parts.eye} material={parts.bronze} castShadow />
      <group position={PIVOT} ref={swing}>
        <group position={[0, -HANG, 0]}>
          <mesh geometry={parts.body} material={parts.gold} castShadow receiveShadow />
          <mesh geometry={parts.band} material={parts.gold} castShadow />
          <mesh geometry={parts.dome} material={parts.domeMat} castShadow />
          <mesh geometry={parts.shoulder} material={parts.gold} castShadow />
          <mesh geometry={parts.turret} material={parts.turretMat} castShadow />
          <mesh geometry={parts.cupola} material={parts.gold} castShadow />
          <mesh geometry={parts.finial} material={parts.chainGold} />
          <mesh geometry={parts.lugs} material={parts.chainGold} />
          <mesh geometry={parts.cap} material={parts.gold} castShadow />
          <mesh geometry={parts.ring} material={parts.chainGold} castShadow />
          <mesh geometry={parts.chains} material={parts.chainGold} castShadow />
          {parts.coals.map((c, i) => (
            <mesh key={i} geometry={parts.coal} material={parts.coalMat} position={c.position} rotation={c.rotation} scale={c.scale} />
          ))}
          <sprite material={parts.ember} position={[0, 0.2, 0]} scale={0.22} renderOrder={2} />
          <pointLight ref={light} position={[0, 0.2, 0]} intensity={0.32} distance={0.32} decay={2} color="#ff7a2e" />
        </group>
      </group>
      {parts.smoke.map((m, i) => (
        <sprite key={i} ref={(s) => { puffs.current[i] = s; }} material={m} scale={0.05} renderOrder={4} />
      ))}
    </group>
  );
}

// ---------- Anchor of hope ----------
// Hebrews 6:19: "This hope we have as an anchor of the soul, a hope both sure and steadfast." A wrought-iron
// anchor standing in a wooden cradle, its rope made fast to the ring and laid in a flat coil, on an oak base
// with a brass plaque engraved ΕΛΠΙΣ, the Greek word for hope.

/** The oak base. Everything else stands on its top. */
const ANCHOR_BASE = { w: 0.98, h: 0.07, d: 0.46 };
/** Measurements of the anchor itself, with y = 0 at the top of the base. */
const ANCHOR = {
  crown: 0.062, // underside of the crown
  crownR: 0.03, // thickness of the arms where they meet
  tipR: 0.016, // and at their tips
  armR: 0.3, // radius of the arc the arms follow
  sweep: 1.22, // how far each arm sweeps up from the crown, in radians
  shankTop: 0.836,
  stockY: 0.735,
  eyeY: 0.85,
  eyeR: 0.024,
  eyeTube: 0.011,
  ringR: 0.058,
  ringTube: 0.0105,
};
const ARC_Y = ANCHOR.crown + ANCHOR.crownR + ANCHOR.armR;
const RING_Y = ANCHOR.eyeY + ANCHOR.ringR;
/** The anchor is turned a little on its base, so the stock and the arms both show from the front. */
const ANCHOR_TURN = 0.42;
const ANCHOR_AT = new THREE.Vector3(-0.12, ANCHOR_BASE.h, 0);
const ROPE_R = 0.0112;
const COIL = { x: 0.3, z: -0.03, inner: 0.034, turns: 3 };

/** The arms: an arc through the crown, from one tip to the other. */
class ArmsCurve extends THREE.Curve<THREE.Vector3> {
  constructor() {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = -Math.PI / 2 + ANCHOR.sweep * (2 * t - 1);
    return target.set(ANCHOR.armR * Math.cos(a), ARC_Y + ANCHOR.armR * Math.sin(a), 0);
  }
}

/** A spade-shaped palm (fluke) at the end of an arm, pointing along `dir` in the plane of the arms. */
function palmGeometry(tip: THREE.Vector3, dir: THREE.Vector3): THREE.BufferGeometry {
  const outline: [number, number][] = [
    [-0.06, 0.013], [-0.03, 0.03], [-0.004, 0.044], [0.018, 0.043], [0.046, 0.026], [0.074, 0.007], [0.084, 0],
  ];
  const s = new THREE.Shape([
    ...outline.map(([u, v]) => new THREE.Vector2(u, -v)),
    ...outline.slice(0, -1).reverse().map(([u, v]) => new THREE.Vector2(u, v)),
  ]);
  const depth = 0.012;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  g.rotateZ(Math.atan2(dir.y, dir.x));
  g.translate(tip.x, tip.y, tip.z);
  return g;
}

/** The wooden chock the crown rests in: a block with its top hollowed to the curve of the arms. */
function cradleGeometry(): THREE.BufferGeometry {
  const half = 0.12;
  const hollow = ANCHOR.armR + ANCHOR.crownR + 0.006;
  const top = (x: number) => ARC_Y - Math.sqrt(hollow * hollow - x * x);
  const s = new THREE.Shape();
  s.moveTo(-half, 0);
  s.lineTo(half, 0);
  for (let i = 0; i <= 24; i++) {
    const x = half - (2 * half * i) / 24;
    s.lineTo(x, top(x));
  }
  s.lineTo(-half, 0);
  const depth = 0.11;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0.006, -depth / 2);
  return g;
}

/** Turns a point in the anchor's own frame into the base's frame. */
function onBase(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z).applyAxisAngle(UP, ANCHOR_TURN).add(ANCHOR_AT);
}

/**
 * The rope's centre line: from its end in the middle of the coil, out round the coil, across the base,
 * up past the arms, through the ring and round its top, and back down to be seized to itself.
 */
function ropePath(): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const y = ANCHOR_BASE.h + ROPE_R;
  const pitch = 2 * ROPE_R + 0.0016;
  // A flat spiral, wound so that its outer end leaves heading towards the anchor (-x).
  const sweep = Math.PI * 2 * COIL.turns;
  const steps = COIL.turns * 28;
  for (let i = 0; i <= steps; i++) {
    const a = (sweep * i) / steps;
    const r = COIL.inner + (pitch * a) / (Math.PI * 2);
    pts.push(new THREE.Vector3(COIL.x + r * Math.cos(a + Math.PI / 2), y, COIL.z + r * Math.sin(a + Math.PI / 2)));
  }
  // Across the base towards the anchor, then up in front of the arms.
  const out = COIL.inner + pitch * COIL.turns;
  pts.push(
    new THREE.Vector3(COIL.x - 0.07, y, COIL.z + out - 0.003),
    onBase(0.2, ROPE_R, 0.125),
    onBase(0.165, 0.024, 0.12),
    onBase(0.14, 0.1, 0.11),
    onBase(0.1, 0.3, 0.08),
    onBase(0.078, 0.5, 0.045),
    onBase(0.066, 0.66, 0.016),
    // The standing part, seized to the end that comes back down beside it.
    onBase(0.063, 0.74, 0.012),
    onBase(0.06, 0.8, 0.012),
    onBase(0.04, 0.872, 0.012),
    // Through the ring, up the far side, over the top and down again.
    onBase(0.004, 0.905, 0.003),
    onBase(-0.02, 0.932, 0),
  );
  const over = ANCHOR.ringTube + ROPE_R + 0.0012;
  const ringTop = RING_Y + ANCHOR.ringR;
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI - (Math.PI * i) / 6;
    pts.push(onBase(over * Math.cos(a), ringTop + over * Math.sin(a), 0));
  }
  pts.push(
    onBase(0.028, 0.935, -0.006),
    onBase(0.048, 0.872, -0.012),
    onBase(0.06, 0.8, -0.012),
    onBase(0.063, 0.74, -0.012),
    onBase(0.064, 0.712, -0.012),
  );
  return pts;
}

export function Anchor() {
  const parts = useMemo(() => {
    const rust = ironTexture();
    const iron = new THREE.MeshStandardMaterial({ map: rust, bumpMap: rust, bumpScale: 1.6, color: '#d6cec6', metalness: 0.55, roughness: 0.62 });
    const grain = woodGrain();
    const oak = new THREE.MeshStandardMaterial({ map: grain, color: '#a4774e', roughness: 0.62 });
    const ropeTex = ropeTexture();
    const rope = new THREE.MeshStandardMaterial({ map: ropeTex, bumpMap: ropeTex, bumpScale: 2.2, roughness: 0.92 });
    const twine = new THREE.MeshStandardMaterial({ color: '#3b2c1d', roughness: 0.85 });
    const plaque = plaqueTexture();
    const brass = new THREE.MeshStandardMaterial({ map: plaque.map, bumpMap: plaque.bump, bumpScale: 1.4, metalness: 0.9, roughness: 0.32 });
    const pin = new THREE.MeshStandardMaterial({ color: '#c9a04c', metalness: 1, roughness: 0.3 });

    // The shank, swelling at the crown and where the stock passes through it.
    const shank = lathe([
      [0.001, ANCHOR.crown + 0.004], [0.026, ANCHOR.crown + 0.01], [0.036, ANCHOR.crown + 0.032], [0.034, ANCHOR.crown + 0.056],
      [0.027, 0.15], [0.024, 0.24], [0.021, 0.45], [0.019, 0.68], [0.023, 0.703], [0.03, 0.714], [0.031, 0.735],
      [0.03, 0.756], [0.023, 0.767], [0.019, 0.79], [0.018, ANCHOR.shankTop], [0.001, ANCHOR.shankTop + 0.006],
    ], 40);
    const arms = taperedTube(new ArmsCurve(), 140, 16, (t) => ANCHOR.tipR + (ANCHOR.crownR - ANCHOR.tipR) * Math.pow(Math.sin(Math.PI * t), 0.75));
    const curve = new ArmsCurve();
    const palms = mergeGeometries([0, 1].map((t) => {
      const tip = curve.getPoint(t);
      const dir = curve.getTangent(t);
      if (t === 0) dir.negate();
      return palmGeometry(tip.addScaledVector(dir, -0.012), dir);
    }))!;
    // The eye at the top of the shank, and the ring through it.
    const eye = new THREE.TorusGeometry(ANCHOR.eyeR, ANCHOR.eyeTube, 14, 32);
    eye.translate(0, ANCHOR.eyeY, 0);
    const ring = new THREE.TorusGeometry(ANCHOR.ringR, ANCHOR.ringTube, 14, 56);
    ring.rotateY(Math.PI / 2);
    ring.translate(0, RING_Y, 0);
    // The stock: a straight bar through the shank, at right angles to the arms, with a ball at each end.
    const stock = lathe([
      [0.001, -0.258], [0.012, -0.255], [0.02, -0.246], [0.022, -0.236], [0.02, -0.226], [0.013, -0.216], [0.0135, -0.205],
      [0.016, -0.12], [0.019, -0.04], [0.0195, 0], [0.019, 0.04], [0.016, 0.12], [0.0135, 0.205], [0.013, 0.216],
      [0.02, 0.226], [0.022, 0.236], [0.02, 0.246], [0.012, 0.255], [0.001, 0.258],
    ], 28);
    stock.rotateX(Math.PI / 2);
    stock.translate(0, ANCHOR.stockY, 0);
    const cradle = cradleGeometry();
    const bolt = new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 6);
    bolt.rotateX(Math.PI / 2);

    // The rope, with its ends whipped and two seizings binding the end to the standing part.
    const path = new THREE.CatmullRomCurve3(ropePath(), false, 'centripetal');
    const length = path.getLength();
    const ropeGeo = new THREE.TubeGeometry(path, Math.ceil(length / 0.004), ROPE_R, 12, false);
    ropeTex.repeat.set(length / 0.085, 1);
    const whip = (t: number) => {
      const g = new THREE.CylinderGeometry(ROPE_R + 0.0014, ROPE_R + 0.0014, 0.018, 16);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, path.getTangentAt(t)));
      const p = path.getPointAt(t);
      g.translate(p.x, p.y, p.z);
      return g;
    };
    const seizing = (y: number) => {
      const s = new THREE.Shape();
      const half = 0.0125;
      const outer = ROPE_R + 0.0026;
      s.absarc(0, half, outer, 0, Math.PI, false);
      s.absarc(0, -half, outer, Math.PI, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, half, ROPE_R, 0, Math.PI, false);
      hole.absarc(0, -half, ROPE_R, Math.PI, Math.PI * 2, false);
      s.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.013, bevelEnabled: false, curveSegments: 12 });
      g.rotateX(Math.PI / 2);
      g.translate(0.0615, y + 0.0065, 0);
      return g;
    };
    const whips = mergeGeometries([whip(0.004), whip(0.996)])!;
    const seizings = mergeGeometries([seizing(0.785), seizing(0.748)])!;

    const plate = new THREE.BoxGeometry(0.266, 0.06, 0.004);
    const face = new THREE.PlaneGeometry(0.26, 0.054);
    return {
      rust, iron, grain, oak, ropeTex, rope, twine, plaque, brass, pin, shank, arms, palms, eye, ring, stock, cradle, bolt,
      ropeGeo, whips, seizings, plate, face,
    };
  }, []);

  useEffect(
    () => () => {
      const p = parts;
      [p.shank, p.arms, p.palms, p.eye, p.ring, p.stock, p.cradle, p.bolt, p.ropeGeo, p.whips, p.seizings, p.plate, p.face]
        .forEach((g) => g.dispose());
      [p.iron, p.oak, p.rope, p.twine, p.brass, p.pin].forEach((m) => m.dispose());
      [p.rust, p.grain, p.ropeTex, p.plaque.map, p.plaque.bump].forEach((t) => t.dispose());
    },
    [parts],
  );

  const B = ANCHOR_BASE;
  return (
    <group>
      <RoundedBox args={[B.w, B.h, B.d]} radius={0.014} smoothness={3} position={[0, B.h / 2, 0]} material={parts.oak} castShadow receiveShadow />
      {/* The plaque on the front of the base, with a brass pin at each end. */}
      <mesh geometry={parts.plate} material={parts.pin} position={[0, B.h / 2, B.d / 2 + 0.002]} castShadow />
      <mesh geometry={parts.face} material={parts.brass} position={[0, B.h / 2, B.d / 2 + 0.0041]} />
      {[-0.121, 0.121].map((x) => (
        <mesh key={x} material={parts.pin} position={[x, B.h / 2, B.d / 2 + 0.0045]} scale={[1, 1, 0.5]}>
          <sphereGeometry args={[0.004, 12, 8]} />
        </mesh>
      ))}
      <group position={ANCHOR_AT} rotation={[0, ANCHOR_TURN, 0]}>
        <mesh geometry={parts.cradle} material={parts.oak} castShadow receiveShadow />
        {[-0.085, 0.085].flatMap((x) => [0.061, -0.061].map((z) => (
          <mesh key={`${x}${z}`} geometry={parts.bolt} material={parts.iron} position={[x, 0.04, z]} castShadow />
        )))}
        <mesh geometry={parts.shank} material={parts.iron} castShadow receiveShadow />
        <mesh geometry={parts.arms} material={parts.iron} castShadow receiveShadow />
        <mesh geometry={parts.palms} material={parts.iron} castShadow receiveShadow />
        <mesh geometry={parts.stock} material={parts.iron} castShadow receiveShadow />
        <mesh geometry={parts.eye} material={parts.iron} castShadow />
        <mesh geometry={parts.ring} material={parts.iron} castShadow />
        <mesh geometry={parts.seizings} material={parts.twine} castShadow />
      </group>
      <mesh geometry={parts.ropeGeo} material={parts.rope} castShadow receiveShadow />
      <mesh geometry={parts.whips} material={parts.twine} castShadow />
    </group>
  );
}

// ---------- The potter's vessel ----------
// Jeremiah 18:3-4: "I went down to the potter's house, and behold, he was making something on the wheels. When the
// vessel that he made of the clay was marred in the hand of the potter, he made it again another vessel." A wooden
// wheel on a basalt pivot stone carries a jug still wet from throwing. Beside it slumps the pot that was marred,
// and on the right stands a fired storage jar with two handles and bands of red slip.

const POT_BASE = { w: 1.04, h: 0.06, d: 0.5 };
const WHEEL = { x: -0.13, z: 0, pivotH: 0.07, r: 0.235, h: 0.045 };
const WHEEL_TOP = POT_BASE.h + WHEEL.pivotH + WHEEL.h;
const POT_SEGMENTS = 96;

/** Outside of the jug on the wheel, as [radius, height] from its foot. */
const JUG: Array<[number, number]> = [
  [0, 0], [0.07, 0], [0.085, 0.008], [0.105, 0.04], [0.13, 0.1], [0.146, 0.16], [0.149, 0.21], [0.14, 0.27],
  [0.118, 0.32], [0.088, 0.36], [0.068, 0.39], [0.061, 0.415], [0.064, 0.44], [0.076, 0.462], [0.083, 0.472],
];
/** Outside of the fired storage jar. */
const STORE: Array<[number, number]> = [
  [0, 0], [0.045, 0.004], [0.075, 0.03], [0.102, 0.09], [0.125, 0.19], [0.14, 0.3], [0.148, 0.41], [0.146, 0.49],
  [0.132, 0.55], [0.104, 0.6], [0.07, 0.632], [0.052, 0.65], [0.048, 0.685], [0.054, 0.71], [0.062, 0.724],
];
/** Outside of the marred pot, before it slumps. */
const MARRED: Array<[number, number]> = [
  [0, 0], [0.058, 0], [0.07, 0.012], [0.079, 0.05], [0.078, 0.1], [0.07, 0.135], [0.073, 0.152],
];
const STORE_AT = new THREE.Vector3(0.3, POT_BASE.h, -0.02);
const MARRED_AT = new THREE.Vector3(-0.405, POT_BASE.h, 0.155);
/** The jar's handles sit on a line turned this far from the x axis, so neither points at the wheel or the viewer. */
const HANDLE_TURN = 0.95;

interface Pot {
  geo: THREE.BufferGeometry;
  /** The outside profile as sampled, from the foot to the rim. */
  outside: THREE.Vector2[];
  /** Texture V at height y on the outside, and at the inner edge of the rim (when V runs 0 to 1 over the pot). */
  vAt: (y: number) => number;
  vRim: number;
}

/** Radius of a sampled outside profile at height y. */
function profileRadius(pts: THREE.Vector2[], y: number): number {
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1];
    const b = pts[k];
    if (b.y >= y && b.y > a.y) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  }
  return pts[pts.length - 1].x;
}

/**
 * A thrown pot: the outline smoothed and sampled, ridged with throwing rings of height `ridge`, over a rounded rim
 * of thickness `wall` and down the inside to a floor at `floorY`. The inside is shaded darker the deeper it goes.
 * V runs over the surface: in metres times `perMetre`, or from 0 to 1 when `perMetre` is 0.
 */
function potGeometry(outline: Array<[number, number]>, wall: number, floorY: number, ridge: number, perMetre: number): Pot {
  const top = outline[outline.length - 1][1];
  const rimR = outline[outline.length - 1][0];
  const outside = new THREE.SplineCurve(outline.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(260);
  outside[0].set(0, 0);
  for (const p of outside) {
    p.y = Math.max(0, p.y);
    if (p.x > 0.02) p.x += ridge * Math.sin((p.y / 0.024) * Math.PI * 2) * smooth(0.03, 0.09, p.y) * (1 - smooth(top - 0.07, top - 0.02, p.y));
  }
  const rim = [0.2, 0.4, 0.6, 0.8, 1].map((t) => {
    const a = Math.PI * t;
    return new THREE.Vector2(rimR - wall / 2 + (wall / 2) * Math.cos(a), top + (wall / 2) * Math.sin(a));
  });
  const inside = outside
    .filter((p) => p.y > floorY && p.y < top)
    .reverse()
    .map((p) => new THREE.Vector2(Math.max(0.002, p.x - wall), p.y));
  const profile = [...outside, ...rim, ...inside, new THREE.Vector2(0, floorY)];
  const rimEnd = outside.length + rim.length - 1;

  const along: number[] = [0];
  for (let j = 1; j < profile.length; j++) along.push(along[j - 1] + profile[j].distanceTo(profile[j - 1]));
  const total = along[along.length - 1];
  const v = (s: number) => (perMetre ? s * perMetre : s / total);

  const geo = new THREE.LatheGeometry(profile, POT_SEGMENTS);
  const uv = geo.attributes.uv;
  const col: number[] = [];
  const n = profile.length;
  for (let i = 0; i <= POT_SEGMENTS; i++) {
    for (let j = 0; j < n; j++) {
      uv.setY(i * n + j, v(along[j]));
      const depth = j <= rimEnd ? 0 : (along[j] - along[rimEnd]) / (total - along[rimEnd]);
      const s = j <= rimEnd ? 1 : 0.72 - 0.5 * Math.sqrt(depth);
      col.push(s, s, s);
    }
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();

  const vAt = (y: number) => {
    for (let k = 1; k < outside.length; k++) {
      if (outside[k].y >= y && outside[k].y > outside[k - 1].y) {
        const f = (y - outside[k - 1].y) / (outside[k].y - outside[k - 1].y);
        return v(along[k - 1] + f * (along[k] - along[k - 1]));
      }
    }
    return v(along[outside.length - 1]);
  };
  return { geo, outside, vAt, vRim: v(along[rimEnd]) };
}

/** Pushes a pot in on one side, wrinkles it and slumps its top over: the vessel "marred in the hand of the potter". */
function marGeometry(geo: THREE.BufferGeometry, height: number) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = Math.min(1, y / height);
    const phi = Math.atan2(z, x);
    const dent = 1 - 0.4 * t * Math.pow(Math.max(0, Math.cos(phi - 0.6)), 2);
    const wrinkle = 1 + t * (0.07 * Math.sin(5 * phi + 1.3) + 0.03 * Math.sin(9 * phi + 0.4));
    x *= dent * wrinkle;
    z *= dent * wrinkle;
    y -= height * 0.34 * t * t * (0.55 + 0.45 * Math.sin(2 * phi + 0.4));
    x += 0.045 * t * t;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
}

/** One loop handle, from the shoulder of the storage jar down to its side, turned `turn` about the jar's axis. */
function handleGeometry(outside: THREE.Vector2[], turn: number): THREE.BufferGeometry {
  const R = (y: number) => profileRadius(outside, y);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(R(0.53) - 0.006, 0.53, 0),
    new THREE.Vector3(R(0.53) + 0.026, 0.545, 0),
    new THREE.Vector3(R(0.49) + 0.05, 0.51, 0),
    new THREE.Vector3(R(0.45) + 0.044, 0.46, 0),
    new THREE.Vector3(R(0.43) + 0.012, 0.432, 0),
    new THREE.Vector3(R(0.425) - 0.006, 0.425, 0),
  ], false, 'centripetal');
  const g = taperedTube(curve, 56, 12, (t) => 0.0115 + 0.0045 * Math.pow(1 - Math.sin(Math.PI * t), 2));
  g.rotateY(-turn);
  return g;
}

/** A potter's rib: the flat kidney-shaped wooden tool for smoothing the wall, lying on the base. */
function ribGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.046, 0);
  s.quadraticCurveTo(-0.046, 0.03, 0, 0.027);
  s.quadraticCurveTo(0.046, 0.03, 0.046, 0);
  s.quadraticCurveTo(0.046, -0.02, 0, -0.011);
  s.quadraticCurveTo(-0.046, -0.02, -0.046, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 16 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.0012, 0);
  return g;
}

export function PottersVessel() {
  const parts = useMemo(() => {
    const jug = potGeometry(JUG, 0.01, 0.34, 0.0006, 2);
    const store = potGeometry(STORE, 0.012, 0.6, 0, 0);
    const marred = potGeometry(MARRED, 0.009, 0.012, 0.0012, 2);
    marGeometry(marred.geo, 0.152);

    const wetMap = clayTexture('wet-clay', '#6a3b25', ['#4e2c1a', '#7e4c32', '#5c321f', '#8a5a40'], 90);
    wetMap.repeat.set(3, 1);
    const wet = new THREE.MeshPhysicalMaterial({
      map: wetMap, bumpMap: wetMap, bumpScale: 0.4, vertexColors: true, roughness: 0.36, clearcoat: 0.4, clearcoatRoughness: 0.3,
      side: THREE.DoubleSide,
    });
    // The slip lies flat, where a clear coat would catch the whole sky, so it is only damp.
    const slipMat = new THREE.MeshStandardMaterial({ map: wetMap, color: '#7c5c4c', roughness: 0.82 });

    // Red slip painted on the fired jar: two lines and a wave on the shoulder, and the lip dipped.
    const firedMap = clayTexture('terracotta', '#b66a40', ['#9c5432', '#c98458', '#a85e38', '#d29670'], 8, (ctx, W, H) => {
      const y = (v: number) => (1 - v) * H;
      const px = (metres: number) => (metres / 0.9) * H;
      ctx.fillStyle = 'rgba(122, 44, 24, 0.88)';
      ctx.strokeStyle = 'rgba(122, 44, 24, 0.88)';
      for (const h of [0.468, 0.497]) ctx.fillRect(0, y(store.vAt(h)) - px(0.0035), W, px(0.007));
      ctx.fillRect(0, y(store.vRim), W, y(store.vAt(0.7)) - y(store.vRim));
      ctx.lineWidth = px(0.005);
      for (const dx of [0, W]) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 4) {
          const yy = y(store.vAt(0.432)) + px(0.011) * Math.sin((2 * Math.PI * 6 * x) / W);
          if (x === 0) ctx.moveTo(x - dx, yy);
          else ctx.lineTo(x - dx, yy);
        }
        ctx.stroke();
      }
    });
    firedMap.repeat.set(2, 1);
    const fired = new THREE.MeshStandardMaterial({ map: firedMap, bumpMap: firedMap, bumpScale: 0.35, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    const plainMap = clayTexture('terracotta-plain', '#b66a40', ['#9c5432', '#c98458', '#a85e38'], 0);
    const firedPlain = new THREE.MeshStandardMaterial({ map: plainMap, bumpMap: plainMap, bumpScale: 0.35, roughness: 0.74 });
    const handles = mergeGeometries([handleGeometry(store.outside, HANDLE_TURN), handleGeometry(store.outside, HANDLE_TURN + Math.PI)])!;

    const basaltMap = clayTexture('basalt', '#43403c', ['#2a2826', '#5a5652', '#4c4540'], 0);
    const basalt = new THREE.MeshStandardMaterial({ map: basaltMap, bumpMap: basaltMap, bumpScale: 1.2, roughness: 0.88 });
    const stoneMap = clayTexture('limestone', '#a8977a', ['#93805f', '#bcae92', '#8a7a60'], 0);
    const limestone = new THREE.MeshStandardMaterial({ map: stoneMap, bumpMap: stoneMap, bumpScale: 0.8, roughness: 0.9 });
    const grain = woodGrain();
    const wood = new THREE.MeshStandardMaterial({ map: grain, color: '#a8754c', roughness: 0.6 });

    const pivot = lathe([
      [0.001, 0], [0.118, 0], [0.124, 0.012], [0.119, 0.05], [0.1, 0.064], [0.05, 0.07], [0.001, WHEEL.pivotH],
    ], 48);
    const wheel = new THREE.CylinderGeometry(WHEEL.r, WHEEL.r - 0.008, WHEEL.h, 96);
    // A wet skin of slip on the wheel around the jug's foot, with a ragged edge.
    const slip = new THREE.CircleGeometry(0.165, 96);
    const sp = slip.attributes.position;
    for (let i = 1; i < sp.count; i++) {
      const a = Math.atan2(sp.getY(i), sp.getX(i));
      const k = 1 + 0.07 * Math.sin(3 * a + 0.5) + 0.04 * Math.sin(8 * a + 1.7);
      sp.setXY(i, sp.getX(i) * k, sp.getY(i) * k);
    }
    slip.rotateX(-Math.PI / 2);
    const rib = ribGeometry();
    return {
      jug: jug.geo, store: store.geo, marred: marred.geo, handles, pivot, wheel, slip, rib,
      wetMap, wet, slipMat, firedMap, fired, plainMap, firedPlain, basaltMap, basalt, stoneMap, limestone, grain, wood,
    };
  }, []);

  useEffect(
    () => () => {
      const p = parts;
      [p.jug, p.store, p.marred, p.handles, p.pivot, p.wheel, p.slip, p.rib].forEach((g) => g.dispose());
      [p.wet, p.slipMat, p.fired, p.firedPlain, p.basalt, p.limestone, p.wood].forEach((m) => m.dispose());
      [p.wetMap, p.firedMap, p.plainMap, p.basaltMap, p.stoneMap, p.grain].forEach((t) => t.dispose());
    },
    [parts],
  );

  const B = POT_BASE;
  return (
    <group>
      <RoundedBox args={[B.w, B.h, B.d]} radius={0.014} smoothness={3} position={[0, B.h / 2, 0]} material={parts.limestone} castShadow receiveShadow />
      <group position={[WHEEL.x, B.h, WHEEL.z]}>
        <mesh geometry={parts.pivot} material={parts.basalt} castShadow receiveShadow />
        <mesh geometry={parts.wheel} material={parts.wood} position={[0, WHEEL.pivotH + WHEEL.h / 2, 0]} castShadow receiveShadow />
      </group>
      <mesh geometry={parts.slip} material={parts.slipMat} position={[WHEEL.x, WHEEL_TOP + 0.0012, WHEEL.z]} receiveShadow />
      <mesh geometry={parts.jug} material={parts.wet} position={[WHEEL.x, WHEEL_TOP, WHEEL.z]} castShadow receiveShadow />
      <mesh geometry={parts.marred} material={parts.wet} position={MARRED_AT} rotation={[0, Math.PI / 2 + 0.35, 0]} castShadow receiveShadow />
      <group position={STORE_AT}>
        <mesh geometry={parts.store} material={parts.fired} castShadow receiveShadow />
        <mesh geometry={parts.handles} material={parts.firedPlain} castShadow receiveShadow />
      </group>
      <mesh geometry={parts.rib} material={parts.wood} position={[0.075, B.h, 0.195]} rotation={[0, 0.45, 0]} castShadow receiveShadow />
    </group>
  );
}

// ---------- The plumb line ----------
// Amos 7:7-8: "the Lord stood beside a wall made by a plumb line, with a plumb line in his hand." A corner of dressed
// limestone, its blocks cut with drafted margins like the royal masonry of Samaria, is being raised the way masons
// raise a wall: the corner first, true to the line, with the courses stepping down behind it. A beam laid on the top
// course and weighted with a field stone holds a linen cord, and a bronze bob hangs a hand's breadth from the
// corner's face, showing it upright. A spare block with a chisel on it, and a mallet, wait on the base.

const PLUMB_BASE = { w: 1.12, h: 0.05, d: 0.5 };
const WALL = { right: 0.12, z: -0.07, d: 0.2, joint: 0.005 };
const COURSES: Array<{ h: number; left: number }> = [
  { h: 0.14, left: -0.52 }, { h: 0.13, left: -0.52 }, { h: 0.13, left: -0.49 },
  { h: 0.125, left: -0.37 }, { h: 0.125, left: -0.24 }, { h: 0.12, left: -0.1 },
];
const WALL_TOP = PLUMB_BASE.h + COURSES.reduce((sum, c) => sum + c.h, 0);
const BEAM = { from: -0.07, to: 0.25, h: 0.034, d: 0.052 };
/** The cord hangs a little short of the beam's end, clear of the corner's face. */
const CORD_X = 0.212;
const CORD_R = 0.0028;
const BOB_TIP = PLUMB_BASE.h + 0.034;
const BOB_H = 0.1;
const EYE = { r: 0.0056, tube: 0.0017 };
const KNOT_Y = BOB_TIP + BOB_H + 2 * EYE.r + 0.003;

type Faces = { front?: boolean; back?: boolean; left?: boolean; right?: boolean };

/**
 * One dressed block, centred on the origin and slightly chamfered. Each face named in `faces` has a smooth drafted
 * margin round a raised, roughly pecked boss. The block is tinted a little lighter or darker than its neighbours,
 * and its UVs are projected flat on each face at a random offset, so no two blocks show the same patch of stone.
 */
function ashlarGeometry(w: number, h: number, d: number, faces: Faces, rand: () => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new RoundedBoxGeometry(w, h, d, 2, 0.005)];
  const margin = 0.014;
  const proud = 0.0065;
  const sink = 0.004;
  const [s1, s2, s3] = [rand() * 100, rand() * 100, rand() * 100];
  const boss = (fw: number) => {
    const bw = fw - 2 * margin;
    const bh = h - 2 * margin;
    const g = new THREE.BoxGeometry(bw, bh, proud + sink, Math.max(2, Math.round(bw / 0.01)), Math.max(2, Math.round(bh / 0.01)), 1);
    g.translate(0, 0, (proud + sink) / 2 - sink);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < proud - 1e-6) continue;
      const x = p.getX(i);
      const y = p.getY(i);
      // Pillowed towards the margin, and pecked all over.
      // Clamped at 0 too: on the boss's own edges rounding can leave it a hair below, and its square root NaN.
      const edge = Math.min(1, Math.max(0, Math.min(bw / 2 - Math.abs(x), bh / 2 - Math.abs(y)) / 0.007));
      const n = 0.5 * Math.sin(x * 157 + s1) * Math.sin(y * 181 + s2) + 0.35 * Math.sin(x * 409 + y * 353 + s3)
        + 0.15 * Math.sin(x * 977 - y * 811 + s1);
      p.setZ(i, proud * (0.45 + 0.55 * Math.sqrt(edge)) + 0.0022 * n * edge);
    }
    g.computeVertexNormals();
    // A rounded box has no index, so neither may anything merged with it.
    const flat = g.toNonIndexed();
    g.dispose();
    return flat;
  };
  if (faces.front) parts.push(boss(w).translate(0, 0, d / 2));
  if (faces.back) parts.push(boss(w).rotateY(Math.PI).translate(0, 0, -d / 2));
  if (faces.right) parts.push(boss(d).rotateY(Math.PI / 2).translate(w / 2, 0, 0));
  if (faces.left) parts.push(boss(d).rotateY(-Math.PI / 2).translate(-w / 2, 0, 0));
  // The bosses are left rough and so look a little darker than the smooth margins.
  const smoothCount = parts[0].attributes.position.count;
  const geo = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());

  const shade = 0.84 + rand() * 0.16;
  const tint = [shade * (1 + (rand() - 0.5) * 0.05), shade, shade * (1 + (rand() - 0.5) * 0.09)];
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const [du, dv] = [rand(), rand()];
  const tile = 1.1;
  for (let i = 0; i < pos.count; i++) {
    const k = i < smoothCount ? 1.04 : 0.9;
    colors.set([tint[0] * k, tint[1] * k, tint[2] * k * 0.98], i * 3);
    const [ax, ay, az] = [Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))];
    const [u, v] = az >= ax && az >= ay ? [pos.getX(i), pos.getY(i)] : ax >= ay ? [pos.getZ(i), pos.getY(i)] : [pos.getX(i), pos.getZ(i)];
    uv.setXY(i, u / tile + du, v / tile + dv);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** The wall, course by course, and the dark rubble core that shows in its joints. */
function wallGeometry(): { blocks: THREE.BufferGeometry; core: THREE.BufferGeometry } {
  const rand = rng(hashString('samaria'));
  const blocks: THREE.BufferGeometry[] = [];
  const cores: THREE.BufferGeometry[] = [];
  let y = PLUMB_BASE.h;
  COURSES.forEach((c, i) => {
    // Laid from the corner leftwards. The corner alternates a long block and a short one, so joints never line up.
    let x = WALL.right;
    let first = true;
    while (x > c.left + 1e-6) {
      let len = first ? (i % 2 === 0 ? 0.27 : 0.19) : 0.17 + rand() * 0.13;
      if (x - len < c.left + 0.1) len = x - c.left;
      const last = x - len <= c.left + 1e-6;
      const g = ashlarGeometry(len - WALL.joint, c.h - WALL.joint, WALL.d, { front: true, back: true, right: first, left: last }, rand);
      blocks.push(g.translate(x - len / 2, y + c.h / 2, WALL.z));
      x -= len;
      first = false;
    }
    // Kept just below the blocks' tops, so it never shows on a step of the wall.
    cores.push(new THREE.BoxGeometry(WALL.right - c.left - 0.02, c.h - 0.002, WALL.d - 0.024).translate((WALL.right + c.left) / 2, y + c.h / 2 - 0.003, WALL.z));
    y += c.h;
  });
  const out = { blocks: mergeGeometries(blocks)!, core: mergeGeometries(cores)! };
  [...blocks, ...cores].forEach((g) => g.dispose());
  return out;
}

/** A field stone: a lumpy, flat-bottomed pebble, sitting on y = 0. */
function fieldStoneGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.09 * Math.sin(v.x * 3.1 + 1.2) * Math.sin(v.y * 2.7 + 0.4) + 0.06 * Math.sin(v.z * 5.3 + v.x * 2.2) + 0.03 * Math.sin(v.y * 9.1 + v.z * 7.7);
    v.multiplyScalar(k);
    if (v.y < -0.55) v.y = -0.55 + (v.y + 0.55) * 0.15;
    p.setXYZ(i, v.x * 0.058, v.y * 0.042, v.z * 0.046);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.min.y, 0);
  return g;
}

/** A loop of cord lashed round the beam, as a rounded rectangle in the plane x = 0. */
function lashingGeometry(): THREE.BufferGeometry {
  const a = BEAM.d / 2 + CORD_R * 0.9;
  const b = BEAM.h / 2 + CORD_R * 0.9;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push(new THREE.Vector3(0, b * Math.sign(s) * Math.pow(Math.abs(s), 0.3), a * Math.sign(c) * Math.pow(Math.abs(c), 0.3)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 72, CORD_R, 8, true);
}

/** A chisel lying flat: a bronze bar, with the cutting end ground thin. Along x, cutting edge at +x. */
function chiselGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.13, 0.009, 0.014, 12, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const t = smooth(0.02, 0.065, x);
    p.setY(i, p.getY(i) * (1 - 0.78 * t) - 0.0035 * t);
    p.setZ(i, p.getZ(i) * (1 + 0.25 * t));
    // The struck end is a little burred.
    if (x < -0.06) p.setZ(i, p.getZ(i) * 1.12);
  }
  g.computeVertexNormals();
  return g;
}

export function PlumbLine() {
  const parts = useMemo(() => {
    const wall = wallGeometry();
    const spare = ashlarGeometry(0.21, 0.11, 0.15, { front: true, back: true, left: true, right: true }, rng(hashString('spare')));
    const stoneMap = clayTexture('ashlar', '#b89c72', ['#ae936b', '#c2a67c', '#b2966e', '#bda177'], 0);
    // No bump map: the bosses' thin edges have almost no UV span, and bump mapping turns them into bright lines.
    const ashlar = new THREE.MeshStandardMaterial({ map: stoneMap, vertexColors: true, roughness: 0.9 });
    const rubble = new THREE.MeshStandardMaterial({ color: '#463c32', roughness: 1 });
    const fieldMap = clayTexture('fieldstone', '#6f6962', ['#57514b', '#8a837a', '#655d55', '#7d7066'], 0);
    const field = new THREE.MeshStandardMaterial({ map: fieldMap, bumpMap: fieldMap, bumpScale: 1.2, roughness: 0.82 });
    const fieldStone = fieldStoneGeometry();

    const grain = woodGrain();
    const walnut = new THREE.MeshStandardMaterial({ map: grain, color: '#7a5539', roughness: 0.55 });
    const oak = new THREE.MeshStandardMaterial({ map: grain, color: '#b08a60', roughness: 0.7 });

    const ropeTex = ropeTexture();
    const cordLength = WALL_TOP - KNOT_Y;
    ropeTex.repeat.set(cordLength / 0.014, 1);
    const linen = new THREE.MeshStandardMaterial({ map: ropeTex, bumpMap: ropeTex, bumpScale: 1.2, color: '#efe4cc', roughness: 0.9 });
    const twine = new THREE.MeshStandardMaterial({ color: '#d4c39d', roughness: 0.9 });
    const cord = new THREE.TubeGeometry(
      new THREE.LineCurve3(new THREE.Vector3(CORD_X, WALL_TOP, WALL.z), new THREE.Vector3(CORD_X, KNOT_Y, WALL.z)), 1, CORD_R, 10, false,
    );
    const lashing = mergeGeometries([-1, 0, 1].map((k) => lashingGeometry().translate(CORD_X + k * 2.1 * CORD_R, WALL_TOP + BEAM.h / 2 + 0.001, WALL.z)))!;

    const dents = hammered();
    const bronze = new THREE.MeshStandardMaterial({ color: '#a8743f', metalness: 1, roughness: 0.34, bumpMap: dents, bumpScale: 0.25 });
    // The bob: a pear of cast bronze with two cut rings round its shoulder, and a neck for the eye.
    const bob = lathe([
      [0.0006, 0], [0.004, 0.004], [0.0105, 0.017], [0.0175, 0.034], [0.0232, 0.051], [0.0262, 0.0625], [0.0257, 0.0645],
      [0.0272, 0.0665], [0.0277, 0.072], [0.0265, 0.0755], [0.0258, 0.077], [0.0262, 0.0785], [0.024, 0.084], [0.019, 0.0895],
      [0.012, 0.0935], [0.0072, 0.0955], [0.0064, 0.0975], [0.0068, BOB_H - 0.001], [0.0005, BOB_H],
    ], 48);
    const eye = new THREE.TorusGeometry(EYE.r, EYE.tube, 10, 28);
    const knot = new THREE.SphereGeometry(CORD_R * 1.7, 14, 10);
    const chisel = chiselGeometry();
    // The mallet: a turned olive-wood head with a handle wedged through it.
    const head = lathe([[0.001, 0], [0.026, 0], [0.031, 0.004], [0.034, 0.02], [0.035, 0.0475], [0.034, 0.075], [0.031, 0.091], [0.026, 0.095], [0.001, 0.095]], 40);
    head.translate(0, -0.0475, 0).rotateZ(Math.PI / 2);
    const handle = new THREE.CylinderGeometry(0.0082, 0.0092, 0.19, 20).rotateX(Math.PI / 2).translate(0, 0, 0.059);
    return {
      wall, spare, stoneMap, ashlar, rubble, fieldMap, field, fieldStone, grain, walnut, oak, ropeTex, linen, twine, cord, lashing,
      dents, bronze, bob, eye, knot, chisel, head, handle,
    };
  }, []);

  useEffect(
    () => () => {
      const p = parts;
      [p.wall.blocks, p.wall.core, p.spare, p.fieldStone, p.cord, p.lashing, p.bob, p.eye, p.knot, p.chisel, p.head, p.handle].forEach((g) => g.dispose());
      [p.ashlar, p.rubble, p.field, p.walnut, p.oak, p.linen, p.twine, p.bronze].forEach((m) => m.dispose());
      [p.stoneMap, p.fieldMap, p.grain, p.ropeTex, p.dents].forEach((t) => t.dispose());
    },
    [parts],
  );

  const B = PLUMB_BASE;
  // The mallet lies on its head with the end of its handle on the base.
  const handleEnd = 0.059 + 0.095;
  const tilt = Math.asin((0.035 - 0.0087) / handleEnd);
  return (
    <group>
      <RoundedBox args={[B.w, B.h, B.d]} radius={0.014} smoothness={3} position={[0, B.h / 2, 0]} material={parts.walnut} castShadow receiveShadow />
      <mesh geometry={parts.wall.core} material={parts.rubble} receiveShadow />
      <mesh geometry={parts.wall.blocks} material={parts.ashlar} castShadow receiveShadow />
      {/* The beam across the top course, weighted with a field stone, and the cord lashed to its end. */}
      <RoundedBox
        args={[BEAM.to - BEAM.from, BEAM.h, BEAM.d]} radius={0.005} smoothness={2} material={parts.oak}
        position={[(BEAM.from + BEAM.to) / 2, WALL_TOP + BEAM.h / 2 + 0.001, WALL.z]} castShadow receiveShadow
      />
      <mesh geometry={parts.fieldStone} material={parts.field} position={[-0.012, WALL_TOP + BEAM.h + 0.001, WALL.z + 0.004]} rotation={[0, 0.5, 0]} castShadow receiveShadow />
      <mesh geometry={parts.lashing} material={parts.twine} castShadow />
      <mesh geometry={parts.cord} material={parts.linen} castShadow />
      <mesh geometry={parts.knot} material={parts.twine} position={[CORD_X, KNOT_Y, WALL.z]} castShadow />
      <group position={[CORD_X, BOB_TIP, WALL.z]} rotation={[0, 0.6, 0]}>
        <mesh geometry={parts.bob} material={parts.bronze} castShadow receiveShadow />
        <mesh geometry={parts.eye} material={parts.bronze} position={[0, BOB_H + EYE.r - 0.0012, 0]} castShadow />
      </group>
      {/* A spare block with a chisel on it, and a mallet in front of the corner. */}
      <group position={[0.39, B.h + 0.055, 0.105]} rotation={[0, 0.32, 0]}>
        <mesh geometry={parts.spare} material={parts.ashlar} castShadow receiveShadow />
        <mesh geometry={parts.chisel} material={parts.bronze} position={[-0.01, 0.055 + 0.0045, 0.02]} rotation={[0, -0.5, 0]} castShadow />
      </group>
      <group position={[0.12, B.h + 0.035, 0.155]} rotation={[0, -0.9, 0]}>
        <group rotation={[tilt, 0, 0]}>
          <mesh geometry={parts.head} material={parts.oak} castShadow receiveShadow />
          <mesh geometry={parts.handle} material={parts.oak} castShadow receiveShadow />
        </group>
      </group>
    </group>
  );
}

// ---------- Gifts of the Magi ----------

const MAGI_BASE = { w: 1.12, h: 0.05, d: 0.52 };
const RUNNER = { w: 1.0, h: 0.012, d: 0.42 };
const MAGI_FLOOR = MAGI_BASE.h + RUNNER.h;
const CASKET = { w: 0.3, d: 0.18, h: 0.15, t: 0.012, lift: 0.026, open: 1.95 };
const CASKET_AT = new THREE.Vector3(0.01, MAGI_FLOOR, 0.03);
const CASKET_SCALE = 1.15;
const CASKET_TURN = -0.14;
const COIN = { r: 0.0125, t: 0.0028 };
const MYRRH_AT = new THREE.Vector3(-0.36, MAGI_FLOOR, -0.06);
const MYRRH_SCALE = 0.86;
const FRANK_AT = new THREE.Vector3(0.36, MAGI_FLOOR, -0.02);

// The myrrh jar: a tall covered jar of silver on a knopped stem, its body closed at the top under the lid.
const MYRRH_JAR: Array<[number, number]> = [
  [0.001, 0], [0.088, 0], [0.092, 0.006], [0.09, 0.014], [0.08, 0.02], [0.05, 0.032], [0.036, 0.046], [0.03, 0.066], [0.032, 0.078],
  [0.05, 0.088], [0.054, 0.096], [0.05, 0.104], [0.036, 0.112], [0.034, 0.12], [0.05, 0.13], [0.09, 0.165], [0.122, 0.22], [0.136, 0.28],
  [0.132, 0.34], [0.115, 0.4], [0.088, 0.45], [0.062, 0.49], [0.052, 0.515], [0.05, 0.54], [0.056, 0.55], [0.064, 0.556], [0.064, 0.566],
  [0.001, 0.566],
];
const MYRRH_LID: Array<[number, number]> = [
  [0.001, 0], [0.068, 0], [0.07, 0.008], [0.066, 0.014], [0.06, 0.02], [0.058, 0.034], [0.05, 0.06], [0.036, 0.085], [0.022, 0.1],
  [0.016, 0.108], [0.018, 0.116], [0.014, 0.122], [0.009, 0.124], [0.001, 0.125],
];
const MYRRH_TOP = 0.566;
// The frankincense bowl: a tall-stemmed tazza, outside up to the lip and back down the inside.
const TAZZA: Array<[number, number]> = [
  [0.001, 0], [0.075, 0], [0.078, 0.006], [0.074, 0.013], [0.05, 0.022], [0.03, 0.036], [0.02, 0.06], [0.017, 0.1], [0.019, 0.12],
  [0.03, 0.128], [0.032, 0.134], [0.022, 0.142], [0.022, 0.15], [0.04, 0.158], [0.08, 0.172], [0.11, 0.19], [0.128, 0.21], [0.134, 0.222],
  [0.138, 0.228], [0.132, 0.232], [0.124, 0.226], [0.104, 0.208], [0.07, 0.19], [0.001, 0.184],
];
/** Height of the heap of frankincense in the bowl at distance r from the axis. */
const frankHeap = (r: number) => 0.206 + 0.05 * Math.max(0, 1 - Math.pow(r / 0.126, 2)) ** 0.8;

/** A lump of resin: a drop, rounder at the bottom, roughened, with smooth shared normals. */
function resinGeometry(rand: () => number, drop: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, 2);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const geo = mergeVertices(ico);
  ico.dispose();
  const k = [rand() * 6, rand() * 6, rand() * 6];
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const bumps = 1 + 0.12 * Math.sin(v.x * 4.1 + k[0]) * Math.sin(v.y * 3.7 + k[1]) + 0.08 * Math.sin(v.z * 5.3 + k[2] + v.x * 2);
    const taper = 1 - drop * Math.max(0, v.y) * 0.55;
    pos.setXYZ(i, v.x * bumps * taper, v.y * bumps * (1 + drop * 0.35), v.z * bumps * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Many lumps of resin merged into one geometry, each placed by `place`. */
function resinPile(seed: string, n: number, place: (i: number, rand: () => number) => { at: THREE.Vector3; size: number }): THREE.BufferGeometry {
  const rand = rng(hashString(seed));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const lumps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const { at, size } = place(i, rand);
    const g = resinGeometry(rand, 0.4 + rand() * 0.6);
    e.set((rand() - 0.5) * 2.4, rand() * Math.PI * 2, (rand() - 0.5) * 2.4);
    m.compose(at, q.setFromEuler(e), new THREE.Vector3(size * (0.8 + rand() * 0.3), size * (0.9 + rand() * 0.5), size * (0.75 + rand() * 0.3)));
    lumps.push(g.applyMatrix4(m));
  }
  const merged = mergeGeometries(lumps)!;
  lumps.forEach((g) => g.dispose());
  return merged;
}

/** A small domed gem, lying on the xy plane and facing +z. */
const cabochon = (r: number) => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.55);

/** An eight-pointed star, the Magi's guide, as a thin gold appliqué facing +z. */
function starGeometry(outer: number, inner: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 16; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 8;
    const r = i % 2 === 0 ? (i % 4 === 0 ? outer : outer * 0.72) : inner;
    if (i === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.4, bevelSegments: 2 });
}

/** The casket's walls, mouldings and straps, in its own frame: centred on x and z, feet on y = 0. */
function casketBodyGeometry(): THREE.BufferGeometry {
  const { w, d, h, t, lift } = CASKET;
  const parts: THREE.BufferGeometry[] = [];
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, r = 0.0025) =>
    parts.push(new RoundedBoxGeometry(sx, sy, sz, 2, r).translate(x, y, z));
  const y0 = lift;
  box(w, t, d, 0, y0 + t / 2, 0);
  box(w, h, t, 0, y0 + h / 2, d / 2 - t / 2);
  box(w, h, t, 0, y0 + h / 2, -d / 2 + t / 2);
  box(t, h, d - 2 * t, -w / 2 + t / 2, y0 + h / 2, 0);
  box(t, h, d - 2 * t, w / 2 - t / 2, y0 + h / 2, 0);
  // A moulded plinth round the bottom and a lip round the top.
  box(w + 0.016, 0.022, d + 0.016, 0, y0 + 0.011, 0, 0.004);
  box(w + 0.008, 0.014, t + 0.008, 0, y0 + h - 0.007, d / 2 - t / 2);
  box(w + 0.008, 0.014, t + 0.008, 0, y0 + h - 0.007, -d / 2 + t / 2);
  box(t + 0.008, 0.014, d - 2 * t, -w / 2 + t / 2, y0 + h - 0.007, 0);
  box(t + 0.008, 0.014, d - 2 * t, w / 2 - t / 2, y0 + h - 0.007, 0);
  // Straps down the front and round the ends.
  for (const x of [-0.085, 0.085]) box(0.022, h - 0.036, 0.005, x, y0 + h / 2 + 0.004, d / 2 + 0.0025, 0.0015);
  for (const x of [-1, 1]) box(0.005, h - 0.036, 0.022, x * (w / 2 + 0.0025), y0 + h / 2 + 0.004, 0, 0.0015);
  // The lock plate.
  box(0.054, 0.062, 0.006, 0, y0 + h - 0.046, d / 2 + 0.003, 0.002);
  // Four bun feet.
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const foot = new THREE.SphereGeometry(0.021, 16, 10).scale(1, 0.8, 1).translate(x * (w / 2 - 0.028), 0.0168, z * (d / 2 - 0.028));
      parts.push(foot.toNonIndexed());
      foot.dispose();
    }
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

/** The barrel lid, hinged along the x axis at the origin and closing forwards over +z. */
function casketLidGeometry(): { shell: THREE.BufferGeometry; lining: THREE.BufferGeometry } {
  const { w, d } = CASKET;
  const R = d / 2;
  const vault = (radius: number, length: number, x: number) =>
    new THREE.CylinderGeometry(radius, radius, length, 40, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.62, 1).translate(x, 0, R);
  const parts = [
    vault(R, w, 0).toNonIndexed(),
    vault(R + 0.0035, 0.022, -0.085).toNonIndexed(),
    vault(R + 0.0035, 0.022, 0.085).toNonIndexed(),
    new RoundedBoxGeometry(w + 0.008, 0.012, d + 0.008, 2, 0.003).translate(0, 0.006 - 0.004, R),
  ];
  const shell = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
  parts.forEach((g) => g.dispose());
  const lining = new THREE.BoxGeometry(w - 0.012, 0.003, d - 0.012).translate(0, -0.0035, R);
  return { shell, lining };
}

/** Gold coins heaped in the casket and a few spilled in front, in the casket's frame. */
function coinsGeometry(): { coins: THREE.BufferGeometry; bed: THREE.BufferGeometry } {
  const { w, d, h, t, lift } = CASKET;
  const rand = rng(hashString('magi-coins'));
  const fillTop = lift + h - 0.034;
  const iw = w / 2 - t - 0.011;
  const id = d / 2 - t - 0.011;
  const mound = (x: number, z: number) => fillTop + 0.008 + 0.05 * (1 - (x / (w / 2)) ** 2) * (1 - (z / (d / 2)) ** 2);
  const coin = new THREE.CylinderGeometry(COIN.r, COIN.r, COIN.t, 22);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const list: THREE.BufferGeometry[] = [];
  const put = (x: number, y: number, z: number, rx: number, rz: number) => {
    m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, rand() * Math.PI, rz)), one);
    list.push(coin.clone().applyMatrix4(m));
  };
  for (let i = 0; i < 230; i++) {
    const x = (rand() * 2 - 1) * iw;
    const z = (rand() * 2 - 1) * id;
    const top = mound(x, z);
    // Tilt each coin roughly with the slope of the heap, plus a little at random.
    const sx = (mound(x + 0.01, z) - mound(x - 0.01, z)) / 0.02;
    const sz = (mound(x, z + 0.01) - mound(x, z - 0.01)) / 0.02;
    put(x, top - rand() * 0.012, z, Math.atan(sz) + (rand() - 0.5) * 0.7, -Math.atan(sx) + (rand() - 0.5) * 0.7);
  }
  // Spilled on the cloth in front, and a short stack.
  const spill: Array<[number, number]> = [[0.05, 0.125], [0.11, 0.14], [-0.03, 0.132], [0.16, 0.11], [0.075, 0.13]];
  for (const [x, z] of spill) put(x, COIN.t / 2 + 0.0004, z, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05);
  for (let k = 0; k < 4; k++) put(-0.11 + (rand() - 0.5) * 0.003, COIN.t / 2 + k * COIN.t * 1.02, 0.128 + (rand() - 0.5) * 0.003, 0, 0);
  const coins = mergeGeometries(list)!;
  list.forEach((g) => g.dispose());
  coin.dispose();
  // A bed under the heap so no gaps show between the coins.
  const bed = new THREE.PlaneGeometry(2 * (w / 2 - t), 2 * (d / 2 - t), 18, 12).rotateX(-Math.PI / 2);
  const pos = bed.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(fillTop, mound(pos.getX(i), pos.getZ(i)) - 0.009));
  bed.computeVertexNormals();
  return { coins, bed };
}

export function MagiGifts() {
  const parts = useMemo(() => {
    const grain = woodGrain();
    const walnut = new THREE.MeshStandardMaterial({ map: grain, color: '#6e4b33', roughness: 0.5 });
    const runner = new THREE.MeshPhysicalMaterial({ color: '#1b1838', roughness: 0.9, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color('#4d4596') });
    const lining = new THREE.MeshPhysicalMaterial({ color: '#6a1020', roughness: 0.9, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color('#c45064') });
    const dents = hammered();
    const gold = new THREE.MeshStandardMaterial({ color: '#dba844', metalness: 1, roughness: 0.24, bumpMap: dents, bumpScale: 0.12 });
    const coinGold = new THREE.MeshStandardMaterial({ color: '#e8bb55', metalness: 1, roughness: 0.3 });
    const bedGold = new THREE.MeshStandardMaterial({ color: '#8a6520', metalness: 1, roughness: 0.5 });
    const silver = new THREE.MeshStandardMaterial({ color: '#d2d5da', metalness: 1, roughness: 0.27, bumpMap: dents, bumpScale: 0.08 });
    const ruby = new THREE.MeshPhysicalMaterial({ color: '#9b0f22', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#3a0008', emissiveIntensity: 0.4 });
    const sapphire = new THREE.MeshPhysicalMaterial({ color: '#1d3a9c', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#050c33', emissiveIntensity: 0.4 });
    const frankincense = new THREE.MeshPhysicalMaterial({ color: '#dfb865', roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3, emissive: '#6a4210', emissiveIntensity: 0.28 });
    const myrrh = new THREE.MeshPhysicalMaterial({ color: '#5e200c', roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.15, emissive: '#2c0a02', emissiveIntensity: 0.35 });

    const body = casketBodyGeometry();
    const lid = casketLidGeometry();
    const hoard = coinsGeometry();
    const star = starGeometry(0.036, 0.014, 0.0022).rotateX(Math.PI / 2);
    const gem = cabochon(0.0125);
    const smallGem = cabochon(0.0078);

    const jar = lathe(MYRRH_JAR, 72);
    const jarLid = lathe(MYRRH_LID, 72);
    const finial = new THREE.SphereGeometry(0.019, 24, 16);
    const bands = mergeGeometries([
      new THREE.TorusGeometry(0.036, 0.005, 10, 48).rotateX(Math.PI / 2).translate(0, 0.12, 0),
      new THREE.TorusGeometry(0.1365, 0.0065, 12, 96).rotateX(Math.PI / 2).translate(0, 0.28, 0),
      new THREE.TorusGeometry(0.0525, 0.0045, 10, 48).rotateX(Math.PI / 2).translate(0, 0.515, 0),
      new THREE.TorusGeometry(0.0695, 0.0045, 10, 48).rotateX(Math.PI / 2).translate(0, MYRRH_TOP + 0.006, 0),
    ])!;
    const tazza = lathe(TAZZA, 72);
    const heap = lathe(Array.from({ length: 13 }, (_, i) => [Math.max(0.001, (i / 12) * 0.127), frankHeap((i / 12) * 0.127) - 0.012] as [number, number]).reverse(), 48);
    const tears = resinPile('frankincense', 70, (i, rand) => {
      if (i < 62) {
        const r = 0.118 * Math.sqrt(rand());
        const a = rand() * Math.PI * 2;
        return { at: new THREE.Vector3(r * Math.cos(a), frankHeap(r) - 0.006 + rand() * 0.008, r * Math.sin(a)), size: 0.011 + rand() * 0.007 };
      }
      // A few tears fallen on the cloth in front of the bowl.
      const a = -0.6 + rand() * 1.6;
      const r = 0.1 + rand() * 0.07;
      return { at: new THREE.Vector3(r * Math.sin(a) - 0.02, 0.008, 0.06 + r * Math.cos(a) * 0.9), size: 0.009 + rand() * 0.005 };
    });
    const lumps = resinPile('myrrh', 5, (i, rand) => {
      const a = 0.3 + i * 0.32 + rand() * 0.1;
      const r = 0.125 + rand() * 0.03;
      return { at: new THREE.Vector3(r * Math.sin(a), 0.01, r * Math.cos(a)), size: 0.012 + rand() * 0.005 };
    });
    return {
      grain, walnut, runner, lining, dents, gold, coinGold, bedGold, silver, ruby, sapphire, frankincense, myrrh,
      body, lid, hoard, star, gem, smallGem, jar, jarLid, finial, bands, tazza, heap, tears, lumps,
    };
  }, []);

  useEffect(
    () => () => {
      const p = parts;
      [p.body, p.lid.shell, p.lid.lining, p.hoard.coins, p.hoard.bed, p.star, p.gem, p.smallGem, p.jar, p.jarLid, p.finial, p.bands, p.tazza, p.heap, p.tears, p.lumps]
        .forEach((g) => g.dispose());
      [p.walnut, p.runner, p.lining, p.gold, p.coinGold, p.bedGold, p.silver, p.ruby, p.sapphire, p.frankincense, p.myrrh].forEach((m) => m.dispose());
      [p.grain, p.dents].forEach((t) => t.dispose());
    },
    [parts],
  );

  const B = MAGI_BASE;
  const C = CASKET;
  const front = C.d / 2 + 0.006;
  // Gems on the jar's belly band, facing outwards.
  const jarGems = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (i * Math.PI) / 3 + 0.25;
    return { i, position: [0.142 * Math.sin(a), 0.28, 0.142 * Math.cos(a)] as [number, number, number], rotation: [0, a, 0] as [number, number, number] };
  });
  return (
    <group>
      <RoundedBox args={[B.w, B.h, B.d]} radius={0.014} smoothness={3} position={[0, B.h / 2, 0]} material={parts.walnut} castShadow receiveShadow />
      <RoundedBox args={[RUNNER.w, RUNNER.h, RUNNER.d]} radius={0.005} smoothness={2} position={[0, B.h + RUNNER.h / 2, 0]} material={parts.runner} receiveShadow />

      {/* Gold: a gilded casket, its lid thrown back to show the coins. */}
      <group position={CASKET_AT} rotation={[0, CASKET_TURN, 0]} scale={CASKET_SCALE}>
        <mesh geometry={parts.body} material={parts.gold} castShadow receiveShadow />
        <mesh geometry={parts.hoard.bed} material={parts.bedGold} receiveShadow />
        <mesh geometry={parts.hoard.coins} material={parts.coinGold} castShadow receiveShadow />
        <mesh geometry={parts.gem} material={parts.ruby} position={[0, C.lift + C.h - 0.046, front]} />
        {[-0.085, 0.085].map((x) => (
          <mesh key={x} geometry={parts.smallGem} material={parts.sapphire} position={[x, C.lift + C.h / 2, C.d / 2 + 0.005]} />
        ))}
        <group position={[0, C.lift + C.h, -C.d / 2]} rotation={[-C.open, 0, 0]}>
          <mesh geometry={parts.lid.shell} material={parts.gold} castShadow receiveShadow />
          <mesh geometry={parts.lid.lining} material={parts.lining} receiveShadow />
          <mesh geometry={parts.star} material={parts.gold} position={[0, -0.005, C.d / 2]} castShadow />
        </group>
      </group>

      {/* Myrrh: a tall covered jar of silver, with a few lumps of the red-brown resin at its foot. */}
      <group position={MYRRH_AT} scale={MYRRH_SCALE}>
        <mesh geometry={parts.jar} material={parts.silver} castShadow receiveShadow />
        <mesh geometry={parts.bands} material={parts.gold} castShadow />
        <mesh geometry={parts.jarLid} material={parts.silver} position={[0, MYRRH_TOP, 0]} castShadow receiveShadow />
        <mesh geometry={parts.finial} material={parts.gold} position={[0, MYRRH_TOP + 0.125 + 0.015, 0]} castShadow />
        {jarGems.map((g) => (
          <mesh key={g.i} geometry={parts.smallGem} material={g.i % 2 ? parts.sapphire : parts.ruby} position={g.position} rotation={g.rotation} />
        ))}
        <mesh geometry={parts.lumps} material={parts.myrrh} castShadow receiveShadow />
      </group>

      {/* Frankincense: a footed bowl heaped with pale tears of resin. */}
      <group position={FRANK_AT}>
        <mesh geometry={parts.tazza} material={parts.gold} castShadow receiveShadow />
        <mesh geometry={parts.heap} material={parts.frankincense} receiveShadow />
        <mesh geometry={parts.tears} material={parts.frankincense} castShadow receiveShadow />
      </group>
    </group>
  );
}

// ---------- Veiled placeholder ----------

/** A cloth-covered shape that stands in for an artifact not yet earned. */
export function Veiled({ gilded = false }: { gilded?: boolean }) {
  const { geometry, material } = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    const N = 40;
    for (let i = 0; i <= N; i++) {
      // More points near the top, where the curve turns fastest.
      const t = Math.sin((i / N) * (Math.PI / 2));
      // Wide hem at the bottom, rounding over the hidden object at the top.
      const y = t * 0.9;
      const radius = t < 0.08 ? 0.5 - t * 0.6 : 0.45 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.08) / 0.92, 2.2)));
      pts.push(new THREE.Vector2(Math.max(radius, 0.001), y));
    }
    const geo = new THREE.LatheGeometry(pts, 96);
    // Folds that fade out towards the top.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const a = Math.atan2(z, x);
      const fold = 1 + Math.sin(a * 9 + Math.sin(a * 3) * 0.8) * 0.045 * (1 - y / 0.9);
      pos.setXYZ(i, x * fold, y, z * fold);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshPhysicalMaterial({
      color: gilded ? '#7a5a1e' : '#5c1f24',
      roughness: 0.85,
      sheen: 1,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(gilded ? '#e8c46a' : '#b0555c'),
    });
    return { geometry: geo, material: mat };
  }, [gilded]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

/** The modeled artifacts, by artifact id. Each stands on y = 0, about 1 tall and at most 1.4 wide. */
const MODELS: Record<string, ComponentType> = {
  tablets: Tablets,
  lampstand: Lampstand,
  shofar: Shofar,
  alabaster: AlabasterJar,
  harp: Harp,
  crown: Crown,
  scroll: Scroll,
  censer: Censer,
  anchor: Anchor,
  vessel: PottersVessel,
  plumbline: PlumbLine,
  magi: MagiGifts,
};

/** An artifact on its plinth, or the veiled stand-in. About 1.8 wide and 1.2 tall. */
export function ArtifactPiece({ id, tier, modeled }: { id: string; tier: Tier | null; modeled: boolean }) {
  const Model = tier !== null && modeled ? MODELS[id] : undefined;
  return (
    <group>
      <Plinth tier={tier} />
      <group position={[0, PLINTH_TOP, 0]}>
        {Model ? <Model /> : <Veiled gilded={tier !== null} />}
      </group>
    </group>
  );
}
