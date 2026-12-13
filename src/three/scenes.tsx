// The two collection scenes: the cabinet of twelve niches, and the close-up of one artifact.

import { ContactShadows, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Tier } from '../lib/plan';
import { ArtifactPiece, StudioEnvironment } from './models';
import { woodGrain } from './textures';

export interface ShelfItem {
  month: number;
  id: string;
  tier: Tier | null;
  modeled: boolean;
}

const COLS = 4;
const ROWS = 3;
const NICHE_W = 1.0;
const NICHE_H = 1.0;
const DEPTH = 0.72;
const T = 0.08;
const CAB_W = COLS * NICHE_W + (COLS + 1) * T;
const CAB_H = ROWS * NICHE_H + (ROWS + 1) * T;
const PIECE_SCALE = 0.52;

function nicheCenter(index: number): [number, number] {
  const c = index % COLS;
  const r = Math.floor(index / COLS);
  return [-CAB_W / 2 + T + NICHE_W / 2 + c * (NICHE_W + T), CAB_H / 2 - T - NICHE_H / 2 - r * (NICHE_H + T)];
}

/** Moves the camera back far enough that the whole cabinet fits, whatever the canvas shape. */
function FitCamera({ width, height }: { width: number; height: number }) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const aspect = size.width / size.height;
    const d = Math.max(height / (2 * tan), width / (2 * tan * aspect));
    cam.position.set(0, 0, d + DEPTH / 2);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [camera, size, width, height]);
  return null;
}

function Cabinet() {
  const { wood, back } = useMemo(() => {
    const tex = woodGrain();
    const backTex = tex.clone();
    backTex.repeat.set(3, 1);
    return {
      wood: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62 }),
      back: new THREE.MeshStandardMaterial({ map: backTex, color: '#7d6a5c', roughness: 0.8 }),
    };
  }, []);
  useEffect(
    () => () => {
      wood.map?.dispose();
      back.map?.dispose();
      wood.dispose();
      back.dispose();
    },
    [wood, back],
  );
  const boards: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [];
  for (let r = 0; r <= ROWS; r++) {
    boards.push({ pos: [0, CAB_H / 2 - T / 2 - r * (NICHE_H + T), 0], size: [CAB_W, T, DEPTH] });
  }
  for (let c = 0; c <= COLS; c++) {
    boards.push({ pos: [-CAB_W / 2 + T / 2 + c * (NICHE_W + T), 0, 0], size: [T, CAB_H, DEPTH] });
  }
  return (
    <group>
      <mesh position={[0, 0, -DEPTH / 2 - 0.02]} material={back} receiveShadow>
        <boxGeometry args={[CAB_W, CAB_H, 0.04]} />
      </mesh>
      {boards.map((b, i) => (
        <mesh key={i} position={b.pos} material={wood} castShadow receiveShadow>
          <boxGeometry args={b.size} />
        </mesh>
      ))}
    </group>
  );
}

function Niche({ item, index, onSelect }: { item: ShelfItem; index: number; onSelect: (month: number) => void }) {
  const [x, y] = nicheCenter(index);
  const spin = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const earned = item.tier !== null;
  useFrame((_, dt) => {
    if (!spin.current) return;
    const target = hover ? 0.6 : 0;
    if (earned) spin.current.rotation.y += dt * 0.35;
    else spin.current.rotation.y += (target - spin.current.rotation.y) * Math.min(1, dt * 6);
  });
  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : '';
    return () => { document.body.style.cursor = ''; };
  }, [hover]);
  return (
    <group position={[x, y - NICHE_H / 2, 0.02]}>
      {/* A warm light in each earned niche. */}
      {earned && <pointLight position={[0, NICHE_H * 0.85, DEPTH * 0.25]} intensity={0.9} distance={1.4} decay={1.6} color="#ffd9a0" />}
      <group
        ref={spin}
        scale={PIECE_SCALE}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(item.month);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      >
        <ArtifactPiece id={item.id} tier={item.tier} modeled={item.modeled} />
      </group>
    </group>
  );
}

export function ShelfScene({ items, onSelect }: { items: ShelfItem[]; onSelect: (month: number) => void }) {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, near: 0.1, far: 50 }} role="img" aria-label="Your collection cabinet">
      <color attach="background" args={['#191512']} />
      <StudioEnvironment intensity={0.55} />
      <FitCamera width={CAB_W + 0.3} height={CAB_H + 0.3} />
      <ambientLight intensity={0.15} />
      <directionalLight
        position={[2.5, 4, 6]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0004}
      />
      <Cabinet />
      {items.map((item, i) => (
        <Niche key={item.month} item={item} index={i} onSelect={onSelect} />
      ))}
    </Canvas>
  );
}

export function InspectScene({ item }: { item: ShelfItem }) {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, position: [0, 1.15, 4.4], near: 0.1, far: 50 }} role="img" aria-label="The artifact, which you can turn">
      <color attach="background" args={['#191512']} />
      <StudioEnvironment intensity={0.7} />
      <ambientLight intensity={0.1} />
      <spotLight position={[2.5, 4, 3]} angle={0.5} penumbra={0.8} intensity={40} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0002} />
      <spotLight position={[-3, 2, -2]} angle={0.6} penumbra={1} intensity={14} color="#ffd9a0" />
      <ArtifactPiece id={item.id} tier={item.tier} modeled={item.modeled} />
      <ContactShadows position={[0, 0, 0]} opacity={0.55} scale={5} blur={2.4} far={1.5} resolution={512} />
      <OrbitControls
        target={[0, 0.62, 0]}
        enablePan={false}
        minDistance={2.4}
        maxDistance={6}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2 - 0.05}
        autoRotate
        autoRotateSpeed={1.1}
        enableDamping
      />
    </Canvas>
  );
}
