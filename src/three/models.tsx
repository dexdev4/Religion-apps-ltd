// The collection's 3D pieces. Everything is built from code: no model files to download.

import { RoundedBox } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentType } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Tier } from '../lib/plan';
import { alabasterTexture, glow, hammered, hornTexture, tabletFace, woodGrain } from './textures';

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
