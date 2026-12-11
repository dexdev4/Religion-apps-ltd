// The collection's 3D pieces. Everything is built from code: no model files to download.

import { RoundedBox } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentType } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Tier } from '../lib/plan';
import { glow, hammered, hornTexture, tabletFace, woodGrain } from './textures';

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
