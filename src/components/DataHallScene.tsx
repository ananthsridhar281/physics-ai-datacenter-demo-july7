import { useRef, useEffect, Suspense } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../state/store';
import type { ScalableUnit, Rack } from '../types/index';

// ── Layout constants ───────────────────────────────────────────────────────
const RACK_W  = 0.7;
const RACK_D  = 1.0;
const RACK_H  = 2.2;
const CDU_W   = 0.8;
const CDU_D   = 1.0;
const CDU_H   = 1.8;
const ROW_GAP = 0.3;   // gap between rack and CDU along row
const SU_GAP  = 1.0;   // gap between SUs (aisle)
const COL_GAP = 0.15;  // gap between racks within an SU
// header/busway heights incorporated inline in pipe positions

// ── Color helpers ──────────────────────────────────────────────────────────
const COLD_COLOR  = new THREE.Color('#2563EB');
const HOT_COLOR   = new THREE.Color('#EA580C');
const NEUTRAL_RACK = new THREE.Color('#4B5563');
const SELECT_COLOR = new THREE.Color('#0066FF');
const CDU_COLOR   = new THREE.Color('#1E3A5F');
const BUSWAY_COLOR = new THREE.Color('#78716C');

function thermalRackColor(tempC: number, out = new THREE.Color()): THREE.Color {
  // 40°C cold, 90°C hot
  const t = Math.max(0, Math.min(1, (tempC - 40) / 50));
  return out.copy(COLD_COLOR).lerp(HOT_COLOR, t);
}

// ── InstancedMesh rack grid ────────────────────────────────────────────────

interface RackGridProps {
  suList: ScalableUnit[];
  racks: Record<string, Rack>;
  frame: import('../state/store').StoreState['frame'];
  overlays: import('../state/store').StoreState['overlays'];
  selection: import('../state/store').StoreState['selection'];
  onSelectRack: (rackId: string) => void;
}

function RackGrid({ suList, racks, frame, overlays, selection, onSelectRack }: RackGridProps) {
  const rackMeshRef  = useRef<THREE.InstancedMesh>(null!);
  const totalRacks   = suList.length * 8; // 8 racks per SU

  // Build position + instanceId → rackId map once
  type Instance = { matrix: THREE.Matrix4; rackId: string; suId: string };
  const instances = useRef<Instance[]>([]);
  const dummy = useRef(new THREE.Object3D());

  // Compute world positions for racks
  useEffect(() => {
    instances.current = [];
    const d = dummy.current;

    suList.forEach((su, suIdx) => {
      const suX = suIdx * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP);

      su.rackIds.forEach((rackId, rackIdx) => {
        const rx = suX + rackIdx * (RACK_W + COL_GAP);
        const ry = RACK_H / 2;
        const rz = 0;
        d.position.set(rx, ry, rz);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        instances.current.push({ matrix: d.matrix.clone(), rackId, suId: su.id });
      });
    });

    // Set all matrices
    if (rackMeshRef.current) {
      instances.current.forEach((inst, i) => {
        rackMeshRef.current.setMatrixAt(i, inst.matrix);
      });
      rackMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [suList]); // eslint-disable-line react-hooks/exhaustive-deps

  // Update colors every frame based on overlays / selection
  useEffect(() => {
    if (!rackMeshRef.current) return;
    const tmpColor = new THREE.Color();

    instances.current.forEach((inst, i) => {
      const rack = racks[inst.rackId];
      const tel  = frame?.rack[inst.rackId];
      const isSelected = selection?.id === inst.rackId || selection?.id === inst.suId;

      if (isSelected) {
        tmpColor.copy(SELECT_COLOR);
      } else if ((overlays.temperature || overlays.liquid) && tel) {
        thermalRackColor(tel.hottestJunctionC, tmpColor);
      } else if (overlays.power && rack) {
        const t = Math.max(0, Math.min(1, rack.nominalPowerKw / 160));
        tmpColor.copy(COLD_COLOR).lerp(HOT_COLOR, t);
      } else {
        tmpColor.copy(NEUTRAL_RACK);
      }
      rackMeshRef.current.setColorAt(i, tmpColor);
    });
    if (rackMeshRef.current.instanceColor) {
      rackMeshRef.current.instanceColor.needsUpdate = true;
    }
  }, [racks, frame, overlays, selection]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleClick(e: { instanceId?: number; stopPropagation: () => void }) {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const inst = instances.current[e.instanceId];
    if (!inst) return;
    onSelectRack(inst.rackId);
  }

  return (
    <instancedMesh
      ref={rackMeshRef}
      args={[undefined, undefined, totalRacks]}
      castShadow
      receiveShadow
      onClick={handleClick}
    >
      <boxGeometry args={[RACK_W, RACK_H, RACK_D]} />
      <meshStandardMaterial metalness={0.2} roughness={0.6} />
    </instancedMesh>
  );
}

// ── CDU boxes ─────────────────────────────────────────────────────────────

interface CduBoxesProps {
  suList: ScalableUnit[];
  frame: import('../state/store').StoreState['frame'];
  selection: import('../state/store').StoreState['selection'];
  onSelectSU: (suId: string) => void;
}

function CduBoxes({ suList, frame, selection, onSelectSU }: CduBoxesProps) {
  return (
    <>
      {suList.map((su, suIdx) => {
        const suX = suIdx * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP);
        const cduX = suX + 8 * (RACK_W + COL_GAP) + ROW_GAP + CDU_W / 2;
        const isSelected = selection?.id === su.id || selection?.id === su.cduId;
        const cduTel = frame?.cdu[su.cduId];

        return (
          <group
            key={su.id}
            onClick={(e) => { e.stopPropagation(); onSelectSU(su.id); }}
          >
            {/* CDU box */}
            <mesh
              position={[cduX, CDU_H / 2, 0]}
              castShadow
            >
              <boxGeometry args={[CDU_W, CDU_H, CDU_D]} />
              <meshStandardMaterial
                color={isSelected ? '#0066FF' : `#${CDU_COLOR.getHexString()}`}
                metalness={0.4}
                roughness={0.45}
              />
            </mesh>

            {/* CDU mini label */}
            {cduTel && (
              <Html
                position={[cduX, CDU_H + 0.3, 0]}
                center
                distanceFactor={22}
                style={{ pointerEvents: 'none' }}
              >
                <div style={{
                  background: 'rgba(255,255,255,0.88)',
                  borderRadius: 5,
                  padding: '2px 6px',
                  fontSize: 9,
                  fontFamily: 'Inter, sans-serif',
                  whiteSpace: 'nowrap',
                  color: '#1e293b',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
                }}>
                  {su.id.replace('su-', 'SU ')} · {cduTel.secondarySupplyTempC.toFixed(1)}°C
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </>
  );
}

// ── Supply/Return header pipes ─────────────────────────────────────────────

interface HeaderPipesProps {
  suList: ScalableUnit[];
}

function HeaderPipes({ suList }: HeaderPipesProps) {
  if (suList.length === 0) return null;

  // Compute total X extent
  const lastSuX = (suList.length - 1) * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP);
  const lastCduX = lastSuX + 8 * (RACK_W + COL_GAP) + ROW_GAP + CDU_W;

  const supplyY = RACK_H + 0.4;
  const returnY = RACK_H + 0.7;
  const pipeZ_front = -RACK_D / 2 - 0.15;

  return (
    <group>
      {/* Supply header — cold blue */}
      <Line
        points={[
          new THREE.Vector3(0, supplyY, pipeZ_front),
          new THREE.Vector3(lastCduX, supplyY, pipeZ_front),
        ]}
        color="#2563EB"
        lineWidth={3}
      />
      {/* Return header — hot orange */}
      <Line
        points={[
          new THREE.Vector3(0, returnY, pipeZ_front),
          new THREE.Vector3(lastCduX, returnY, pipeZ_front),
        ]}
        color="#EA580C"
        lineWidth={3}
      />

      {/* Busway — gray, overhead */}
      <Line
        points={[
          new THREE.Vector3(0, RACK_H + 1.1, 0),
          new THREE.Vector3(lastCduX, RACK_H + 1.1, 0),
        ]}
        color={`#${BUSWAY_COLOR.getHexString()}`}
        lineWidth={2}
      />

      {/* Drop legs for each SU */}
      {suList.map((su, suIdx) => {
        const suX = suIdx * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP);
        const cduX = suX + 8 * (RACK_W + COL_GAP) + ROW_GAP + CDU_W / 2;
        return (
          <group key={su.id}>
            <Line
              points={[
                new THREE.Vector3(cduX, supplyY, pipeZ_front),
                new THREE.Vector3(cduX, CDU_H / 2, pipeZ_front),
              ]}
              color="#2563EB"
              lineWidth={1.5}
            />
            <Line
              points={[
                new THREE.Vector3(cduX, returnY, pipeZ_front),
                new THREE.Vector3(cduX, CDU_H * 0.65, pipeZ_front),
              ]}
              color="#EA580C"
              lineWidth={1.5}
            />
          </group>
        );
      })}
    </group>
  );
}

// ── Flow indicators (animated dots along supply header) ────────────────────

function FlowIndicators({ suList }: { suList: ScalableUnit[] }) {
  const groupRef = useRef<THREE.Group>(null!);
  const dotCount = 12;
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const tmp = useRef(new THREE.Object3D());

  const lastSuX = suList.length > 0
    ? (suList.length - 1) * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP)
    : 20;
  const totalLen = lastSuX + 8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP;

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < dotCount; i++) {
      const frac = ((i / dotCount + t * 0.15) % 1);
      const x = frac * totalLen;
      tmp.current.position.set(x, RACK_H + 0.4, -RACK_D / 2 - 0.15);
      tmp.current.updateMatrix();
      meshRef.current.setMatrixAt(i, tmp.current.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={groupRef}>
      <instancedMesh ref={meshRef} args={[undefined, undefined, dotCount]}>
        <sphereGeometry args={[0.06, 8, 8]} />
        <meshStandardMaterial color="#93C5FD" emissive="#93C5FD" emissiveIntensity={0.5} />
      </instancedMesh>
    </group>
  );
}

// ── Camera setup ───────────────────────────────────────────────────────────

function CameraSetup({ suCount }: { suCount: number }) {
  const { camera } = useThree();
  useEffect(() => {
    const totalX = suCount * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP);
    const cx = totalX / 2;
    camera.position.set(cx, RACK_H * 3.5, RACK_D * 8);
    camera.lookAt(cx, RACK_H, 0);
  }, [suCount]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// ── Floor ──────────────────────────────────────────────────────────────────

function HallFloor({ suCount }: { suCount: number }) {
  const totalX = suCount * (8 * (RACK_W + COL_GAP) + CDU_W + ROW_GAP + SU_GAP);
  return (
    <mesh receiveShadow position={[totalX / 2 - (RACK_W + COL_GAP), -0.01, 0]}>
      <boxGeometry args={[totalX + 4, 0.04, RACK_D + 3]} />
      <meshStandardMaterial color="#D1D5DB" roughness={0.9} />
    </mesh>
  );
}

// ── DataHallScene (main export) ────────────────────────────────────────────

export function DataHallScene() {
  const topology  = useStore((s) => s.topology);
  const frame     = useStore((s) => s.frame);
  const overlays  = useStore((s) => s.overlays);
  const selection = useStore((s) => s.selection);
  const select    = useStore((s) => s.select);

  // Determine which hall is selected
  const hallId = (() => {
    const path = useStore.getState().breadcrumbPath;
    const hallEntry = path.find((e) => e.kind === 'hall');
    return hallEntry?.id ?? topology?.facility.hallIds[0] ?? null;
  })();

  // Note: can't call hooks conditionally, so we compute after
  const hall    = hallId ? topology?.halls[hallId] : null;
  const suList  = hall
    ? hall.suIds.map((id) => topology!.sus[id]).filter(Boolean)
    : [];

  function handleSelectSU(suId: string) {
    select('su', suId);
  }
  function handleSelectRack(rackId: string) {
    select('rack', rackId);
  }

  if (!topology || !hall) {
    return (
      <div className="flex h-full items-center justify-center bg-scenebg text-slate-400">
        <span className="text-sm">Select a data hall to view</span>
      </div>
    );
  }

  return (
    <Canvas
      shadows
      camera={{ position: [30, 8, 12], fov: 55 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ width: '100%', height: '100%', background: '#EDF1F6' }}
    >
      <color attach="background" args={['#EDF1F6']} />
      <fog attach="fog" args={['#EDF1F6', 50, 200]} />

      <ambientLight intensity={0.65} />
      <hemisphereLight args={['#FFFFFF', '#D8DEE7', 0.55]} />
      <directionalLight
        position={[20, 30, 15]}
        intensity={1.3}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />

      <Suspense fallback={null}>
        <CameraSetup suCount={suList.length} />
        <HallFloor suCount={suList.length} />
        <RackGrid
          suList={suList}
          racks={topology.racks}
          frame={frame}
          overlays={overlays}
          selection={selection}
          onSelectRack={handleSelectRack}
        />
        <CduBoxes
          suList={suList}
          frame={frame}
          selection={selection}
          onSelectSU={handleSelectSU}
        />
        <HeaderPipes suList={suList} />
        {overlays.flow && <FlowIndicators suList={suList} />}
      </Suspense>

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={3}
        maxDistance={200}
      />
    </Canvas>
  );
}
