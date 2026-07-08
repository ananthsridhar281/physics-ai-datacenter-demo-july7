import { useRef, useEffect, Suspense } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../state/store';
import type { ScalableUnit } from '../types/index';

// ── Layout constants (SU scale — 8 racks + CDU) ───────────────────────────
const RACK_W  = 0.7;
const RACK_D  = 1.0;
const RACK_H  = 2.2;
const CDU_W   = 0.9;
const CDU_H   = 1.8;
const CDU_D   = 1.0;
const GAP     = 0.15;
// ── Color helpers ──────────────────────────────────────────────────────────
const COLD_COLOR  = new THREE.Color('#2563EB');
const HOT_COLOR   = new THREE.Color('#EA580C');
const NEUTRAL     = new THREE.Color('#4B5563');
const SELECT_COLOR = new THREE.Color('#0066FF');

function thermalColor(tempC: number, out = new THREE.Color()): THREE.Color {
  const t = Math.max(0, Math.min(1, (tempC - 40) / 50));
  return out.copy(COLD_COLOR).lerp(HOT_COLOR, t);
}

// ── 8 Rack boxes ───────────────────────────────────────────────────────────

interface RackBoxesProps {
  su: ScalableUnit;
  frame: import('../state/store').StoreState['frame'];
  overlays: import('../state/store').StoreState['overlays'];
  selection: import('../state/store').StoreState['selection'];
  onSelect: (rackId: string) => void;
}

function RackBoxes({ su, frame, overlays, selection, onSelect }: RackBoxesProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const dummy = useRef(new THREE.Object3D());
  const count = su.rackIds.length;

  useEffect(() => {
    const d = dummy.current;
    su.rackIds.forEach((_rackId, i) => {
      d.position.set(i * (RACK_W + GAP), RACK_H / 2, 0);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      meshRef.current.setMatrixAt(i, d.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [su.rackIds]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const tmpColor = new THREE.Color();
    su.rackIds.forEach((rackId, i) => {
      const tel = frame?.rack[rackId];
      const isSelected = selection?.id === rackId;
      if (isSelected) {
        tmpColor.copy(SELECT_COLOR);
      } else if ((overlays.temperature || overlays.liquid) && tel) {
        thermalColor(tel.hottestJunctionC, tmpColor);
      } else {
        tmpColor.copy(NEUTRAL);
      }
      meshRef.current.setColorAt(i, tmpColor);
    });
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [su.rackIds, frame, overlays, selection]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleClick(e: { instanceId?: number; stopPropagation: () => void }) {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    onSelect(su.rackIds[e.instanceId]);
  }

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, count]}
      castShadow
      receiveShadow
      onClick={handleClick}
    >
      <boxGeometry args={[RACK_W, RACK_H, RACK_D]} />
      <meshStandardMaterial metalness={0.2} roughness={0.6} />
    </instancedMesh>
  );
}

// ── Flow arrows (branch manifold per rack) ─────────────────────────────────

function BranchArrows({ su, frame }: { su: ScalableUnit; frame: import('../state/store').StoreState['frame'] }) {
  const totalW = (su.rackIds.length - 1) * (RACK_W + GAP);
  const supplyY = RACK_H + 0.35;
  const returnY = RACK_H + 0.65;
  const z = -RACK_D / 2 - 0.12;

  return (
    <group>
      {/* Supply header */}
      <Line
        points={[new THREE.Vector3(0, supplyY, z), new THREE.Vector3(totalW, supplyY, z)]}
        color="#2563EB"
        lineWidth={2.5}
      />
      {/* Return header */}
      <Line
        points={[new THREE.Vector3(0, returnY, z), new THREE.Vector3(totalW, returnY, z)]}
        color="#EA580C"
        lineWidth={2.5}
      />
      {/* Per-rack drop legs */}
      {su.rackIds.map((rackId, i) => {
        const x = i * (RACK_W + GAP);
        const tel = frame?.rack[rackId];
        const flow = tel?.branchFlowLpm ?? 0;
        const flowStr = flow > 0 ? `${flow.toFixed(0)} L/m` : '';
        return (
          <group key={rackId}>
            <Line
              points={[new THREE.Vector3(x, supplyY, z), new THREE.Vector3(x, RACK_H * 0.8, z)]}
              color="#93C5FD"
              lineWidth={1.5}
            />
            <Line
              points={[new THREE.Vector3(x, returnY, z), new THREE.Vector3(x, RACK_H * 0.65, z)]}
              color="#FDBA74"
              lineWidth={1.5}
            />
            {flowStr && (
              <Html
                position={[x, RACK_H * 0.72, z]}
                center
                distanceFactor={15}
                style={{ pointerEvents: 'none' }}
              >
                <div style={{
                  fontSize: 8,
                  fontFamily: 'Inter, sans-serif',
                  color: '#475569',
                  background: 'rgba(255,255,255,0.8)',
                  borderRadius: 3,
                  padding: '1px 3px',
                  whiteSpace: 'nowrap',
                }}>
                  {flowStr}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

// ── CDU HMI mini-panel ─────────────────────────────────────────────────────

function CduPanel({ su, frame }: { su: ScalableUnit; frame: import('../state/store').StoreState['frame'] }) {
  const totalW = (su.rackIds.length - 1) * (RACK_W + GAP);
  const cduX = totalW + RACK_W + 0.4 + CDU_W / 2;
  const cduTel = frame?.cdu[su.cduId];

  return (
    <group>
      {/* CDU box */}
      <mesh position={[cduX, CDU_H / 2, 0]} castShadow>
        <boxGeometry args={[CDU_W, CDU_H, CDU_D]} />
        <meshStandardMaterial color="#1E3A5F" metalness={0.45} roughness={0.45} />
      </mesh>

      {/* HMI html panel */}
      {cduTel && (
        <Html
          position={[cduX, CDU_H * 0.85, CDU_D / 2 + 0.05]}
          center
          distanceFactor={12}
          style={{ pointerEvents: 'none' }}
        >
          <div style={{
            background: '#0F172A',
            border: '1px solid #334155',
            borderRadius: 6,
            padding: '6px 8px',
            width: 110,
            fontFamily: 'Inter, monospace',
            fontSize: 9,
            color: '#94A3B8',
            lineHeight: 1.6,
          }}>
            <div style={{ color: '#38BDF8', fontWeight: 700, fontSize: 10, marginBottom: 3 }}>
              CDU HMI
            </div>
            <div>Sup: <span style={{ color: '#FCD34D' }}>{cduTel.secondarySupplyTempC.toFixed(1)}°C</span></div>
            <div>Ret: <span style={{ color: '#F97316' }}>{cduTel.secondaryReturnTempC.toFixed(1)}°C</span></div>
            <div>Pump: <span style={{ color: '#4ADE80' }}>{cduTel.pumpSpeedPct.toFixed(0)}%</span></div>
            <div>ΔP: <span style={{ color: '#E2E8F0' }}>{cduTel.secondaryDpPsid.toFixed(1)} psid</span></div>
            <div>kW: <span style={{ color: '#C084FC' }}>{cduTel.capacityUsedKw.toFixed(0)}</span></div>
          </div>
        </Html>
      )}
    </group>
  );
}

// ── Camera setup ───────────────────────────────────────────────────────────

function CameraSetup({ rackCount }: { rackCount: number }) {
  const { camera } = useThree();
  useEffect(() => {
    const totalW = (rackCount - 1) * (RACK_W + GAP) + CDU_W + 1.5;
    const cx = totalW / 2;
    camera.position.set(cx, RACK_H * 2, RACK_D * 5);
    camera.lookAt(cx, RACK_H * 0.6, 0);
  }, [rackCount]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// ── Floor ──────────────────────────────────────────────────────────────────

function SUFloor({ rackCount }: { rackCount: number }) {
  const totalW = (rackCount - 1) * (RACK_W + GAP) + CDU_W + 2;
  return (
    <mesh receiveShadow position={[totalW / 2 - 0.5, -0.01, 0]}>
      <boxGeometry args={[totalW + 1, 0.04, RACK_D + 2.5]} />
      <meshStandardMaterial color="#D1D5DB" roughness={0.9} />
    </mesh>
  );
}

// ── SUScene (main export) ──────────────────────────────────────────────────

export function SUScene() {
  const topology  = useStore((s) => s.topology);
  const frame     = useStore((s) => s.frame);
  const overlays  = useStore((s) => s.overlays);
  const selection = useStore((s) => s.selection);
  const select    = useStore((s) => s.select);
  const breadcrumbPath = useStore((s) => s.breadcrumbPath);

  const suEntry = breadcrumbPath.find((e) => e.kind === 'su');
  const suId = suEntry?.id ?? null;
  const su = suId ? topology?.sus[suId] : null;

  if (!topology || !su) {
    return (
      <div className="flex h-full items-center justify-center bg-scenebg text-slate-400">
        <span className="text-sm">Select a Scalable Unit to view</span>
      </div>
    );
  }

  return (
    <Canvas
      shadows
      camera={{ position: [5, 5, 8], fov: 50 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ width: '100%', height: '100%', background: '#EDF1F6' }}
    >
      <color attach="background" args={['#EDF1F6']} />
      <fog attach="fog" args={['#EDF1F6', 20, 80]} />

      <ambientLight intensity={0.65} />
      <hemisphereLight args={['#FFFFFF', '#D8DEE7', 0.55]} />
      <directionalLight position={[8, 14, 6]} intensity={1.2} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />

      <Suspense fallback={null}>
        <CameraSetup rackCount={su.rackIds.length} />
        <SUFloor rackCount={su.rackIds.length} />
        <RackBoxes
          su={su}
          frame={frame}
          overlays={overlays}
          selection={selection}
          onSelect={(rackId) => select('rack', rackId)}
        />
        <BranchArrows su={su} frame={frame} />
        <CduPanel su={su} frame={frame} />
      </Suspense>

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={2}
        maxDistance={40}
      />
    </Canvas>
  );
}
