// The collection's 3D pieces. Everything is built from code: no model files to download.

import { RoundedBox } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Tier } from '../lib/plan';
import { tabletFace } from './textures';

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

/** An artifact on its plinth, or the veiled stand-in. About 1.8 wide and 1.2 tall. */
export function ArtifactPiece({ id, tier, modeled }: { id: string; tier: Tier | null; modeled: boolean }) {
  const reveal = tier !== null && modeled;
  return (
    <group>
      <Plinth tier={tier} />
      <group position={[0, PLINTH_TOP, 0]}>
        {reveal && id === 'tablets' ? <Tablets /> : <Veiled gilded={tier !== null} />}
      </group>
    </group>
  );
}
