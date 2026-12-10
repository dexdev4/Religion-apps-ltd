// The collection's 3D pieces. Everything is built from code: no model files to download.

import { RoundedBox } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ComponentType } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Tier } from '../lib/plan';
import { glow, hammered, tabletFace } from './textures';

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
