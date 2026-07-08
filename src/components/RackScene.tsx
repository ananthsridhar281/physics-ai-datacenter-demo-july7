import { useRef, useEffect, Suspense } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../state/store';

// ── Layout constants (rack interior) ──────────────────────────────────────
const RACK_W = 0.7;
const RACK_D = 1.0;
const RACK_H = 2.2;
const TRAY_H = 0.11;   // each liquid tray slab
const TRAY_GAP = 0.01;
const TRAYS_PER_RACK = 18;
const AIR_SHELF_H = 0.08;   // residual air components (top)
const POWER_SHELF_H = 0.1;  // power shelf (bottom)
const MANIFOLD_W = 0.08;

// Rack body constants
const TOTAL_TRAY_HEIGHT = TRAYS_PER_RACK * (TRAY_H + TRAY_GAP);

// Colors
const COLD_COLOR  = new THREE.Color('#2563EB');
const HOT_COLOR   = new THREE.Color('#EA580C');
const TRAY_NEUTRAL = new THREE.Color('#374151');
const POWER_SHELF_COLOR = '#374151';
const MANIFOLD_COLOR = '#1E3A5F';

function trayColor(junctionC: number, out = new THREE.Color()): THREE.Color {
  // 40°C = cold, 90°C = hot
  const t = Math.max(0, Math.min(1, (junctionC - 40) / 50));
  return out.copy(COLD_COLOR).lerp(HOT_COLOR, t);
}

// ── Instanced tray stack ───────────────────────────────────────────────────

interface TrayStackProps {
  trayIds: string[];
  rackId: string;
  frame: import('../state/store').StoreState['frame'];
  overlays: import('../state/store').StoreState['overlays'];
  selection: import('../state/store').StoreState['selection'];
  onSelect: (trayId: string) => void;
}

function TrayStack({ trayIds, rackId, frame, overlays, selection, onSelect }: TrayStackProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const dummy = useRef(new THREE.Object3D());
  const count = Math.min(trayIds.length, TRAYS_PER_RACK);

  const rackTel = frame?.rack[rackId];

  // Static transforms
  useEffect(() => {
    const d = dummy.current;
    for (let i = 0; i < count; i++) {
      const y = POWER_SHELF_H + i * (TRAY_H + TRAY_GAP) + TRAY_H / 2;
      d.position.set(0, y, 0);
      d.scale.set(1, 1, 1);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      meshRef.current.setMatrixAt(i, d.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  // Colors
  useEffect(() => {
    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const trayId = trayIds[i];
      const isSelected = selection?.id === trayId;
      if (isSelected) {
        tmpColor.set('#0066FF');
      } else if ((overlays.temperature || overlays.liquid) && rackTel) {
        // Approximate per-tray: rack telemetry split evenly across trays
        const approxTrayTemp = rackTel.hottestJunctionC - (count - i - 1) * 0.5;
        trayColor(approxTrayTemp, tmpColor);
      } else {
        tmpColor.copy(TRAY_NEUTRAL);
      }
      meshRef.current.setColorAt(i, tmpColor);
    }
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [trayIds, rackTel, overlays, selection, count]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleClick(e: { instanceId?: number; stopPropagation: () => void }) {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const trayId = trayIds[e.instanceId];
    if (trayId) onSelect(trayId);
  }

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, count]}
      castShadow
      onClick={handleClick}
    >
      <boxGeometry args={[RACK_W - 0.06, TRAY_H, RACK_D - 0.06]} />
      <meshStandardMaterial metalness={0.3} roughness={0.55} />
    </instancedMesh>
  );
}

// ── Rack body shell (outer frame) ──────────────────────────────────────────

function RackShell() {
  return (
    <>
      {/* Back panel */}
      <mesh position={[0, RACK_H / 2, -RACK_D / 2 + 0.015]}>
        <boxGeometry args={[RACK_W, RACK_H, 0.02]} />
        <meshStandardMaterial color="#1F2937" metalness={0.3} roughness={0.6} />
      </mesh>
      {/* Left side */}
      <mesh position={[-RACK_W / 2 + 0.015, RACK_H / 2, 0]}>
        <boxGeometry args={[0.02, RACK_H, RACK_D]} />
        <meshStandardMaterial color="#1F2937" metalness={0.3} roughness={0.6} />
      </mesh>
      {/* Right side */}
      <mesh position={[RACK_W / 2 - 0.015, RACK_H / 2, 0]}>
        <boxGeometry args={[0.02, RACK_H, RACK_D]} />
        <meshStandardMaterial color="#1F2937" metalness={0.3} roughness={0.6} />
      </mesh>
      {/* Power shelf (bottom) */}
      <mesh position={[0, POWER_SHELF_H / 2, 0]} castShadow>
        <boxGeometry args={[RACK_W - 0.04, POWER_SHELF_H, RACK_D - 0.04]} />
        <meshStandardMaterial color={POWER_SHELF_COLOR} metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Air shelf (top) */}
      <mesh position={[0, TOTAL_TRAY_HEIGHT + POWER_SHELF_H + AIR_SHELF_H / 2, 0]}>
        <boxGeometry args={[RACK_W - 0.04, AIR_SHELF_H, RACK_D - 0.04]} />
        <meshStandardMaterial color="#4B5563" metalness={0.2} roughness={0.7} />
      </mesh>
      {/* Manifold — right side pipe */}
      <mesh position={[RACK_W / 2 + MANIFOLD_W / 2 + 0.01, RACK_H * 0.5, 0]}>
        <boxGeometry args={[MANIFOLD_W, RACK_H * 0.8, MANIFOLD_W]} />
        <meshStandardMaterial color={MANIFOLD_COLOR} metalness={0.5} roughness={0.4} />
      </mesh>
    </>
  );
}

// ── Telemetry tags ─────────────────────────────────────────────────────────

function TelemetryTags({ rackId, frame }: { rackId: string; frame: import('../state/store').StoreState['frame'] }) {
  const tel = frame?.rack[rackId];
  if (!tel) return null;

  const throttleMarginC = tel.throttleMarginC;
  const barFraction = Math.max(0, Math.min(1, throttleMarginC / 30));
  const barColor = barFraction > 0.5 ? '#16A34A' : barFraction > 0.25 ? '#D97706' : '#DC2626';

  return (
    <Html
      position={[-RACK_W / 2 - 0.15, RACK_H * 0.85, 0]}
      center
      distanceFactor={8}
      style={{ pointerEvents: 'none' }}
    >
      <div style={{
        background: 'rgba(15,23,42,0.92)',
        border: '1px solid #334155',
        borderRadius: 7,
        padding: '7px 10px',
        width: 130,
        fontFamily: 'Inter, monospace',
        fontSize: 9,
        color: '#94A3B8',
        lineHeight: 1.7,
      }}>
        <div style={{ color: '#E2E8F0', fontWeight: 700, fontSize: 10, marginBottom: 4 }}>
          Rack Telemetry
        </div>
        <div>Power: <span style={{ color: '#FCD34D' }}>{tel.powerKw.toFixed(1)} kW</span></div>
        <div>Liq: <span style={{ color: '#38BDF8' }}>{tel.liquidHeatKw.toFixed(1)} kW</span></div>
        <div>Air: <span style={{ color: '#FB923C' }}>{tel.airHeatKw.toFixed(1)} kW</span></div>
        <div>Tsup: <span style={{ color: '#67E8F9' }}>{tel.coolantInC.toFixed(1)}°C</span></div>
        <div>Tret: <span style={{ color: '#F97316' }}>{tel.coolantOutC.toFixed(1)}°C</span></div>
        <div>Flow: <span style={{ color: '#A78BFA' }}>{tel.branchFlowLpm.toFixed(0)} L/m</span></div>
        <div>Tjmax: <span style={{ color: tel.hottestJunctionC > 80 ? '#F87171' : '#86EFAC' }}>
          {tel.hottestJunctionC.toFixed(1)}°C
        </span></div>

        {/* Thermal margin bar */}
        <div style={{ marginTop: 5 }}>
          <div style={{ fontSize: 8, color: '#64748B', marginBottom: 2 }}>
            Thermal margin: {throttleMarginC.toFixed(1)}°C
          </div>
          <div style={{ background: '#1E293B', borderRadius: 3, height: 5, overflow: 'hidden' }}>
            <div style={{ width: `${barFraction * 100}%`, height: '100%', background: barColor, borderRadius: 3 }} />
          </div>
        </div>
      </div>
    </Html>
  );
}

// ── Camera setup ───────────────────────────────────────────────────────────

function CameraSetup() {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(-1.2, RACK_H * 0.8, 2.5);
    camera.lookAt(0, RACK_H * 0.5, 0);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// ── RackScene (main export) ────────────────────────────────────────────────

export function RackScene() {
  const topology        = useStore((s) => s.topology);
  const frame           = useStore((s) => s.frame);
  const overlays        = useStore((s) => s.overlays);
  const selection       = useStore((s) => s.selection);
  const breadcrumbPath  = useStore((s) => s.breadcrumbPath);
  const select          = useStore((s) => s.select);

  const rackEntry = breadcrumbPath.find((e) => e.kind === 'rack');
  const rackId    = rackEntry?.id ?? null;
  const rack      = rackId ? topology?.racks[rackId] : null;

  if (!topology || !rack) {
    return (
      <div className="flex h-full items-center justify-center bg-scenebg text-slate-400">
        <span className="text-sm">Select a rack to view</span>
      </div>
    );
  }

  return (
    <Canvas
      shadows
      camera={{ position: [-1, 1.5, 2.5], fov: 50 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ width: '100%', height: '100%', background: '#EDF1F6' }}
    >
      <color attach="background" args={['#EDF1F6']} />

      <ambientLight intensity={0.6} />
      <hemisphereLight args={['#FFFFFF', '#D8DEE7', 0.5]} />
      <directionalLight position={[-3, 5, 3]} intensity={1.2} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <directionalLight position={[3, 3, -2]} intensity={0.4} />

      <Suspense fallback={null}>
        <CameraSetup />

        {/* Floor */}
        <mesh receiveShadow position={[0, -0.01, 0]}>
          <boxGeometry args={[RACK_W + 1.5, 0.04, RACK_D + 1.5]} />
          <meshStandardMaterial color="#D1D5DB" roughness={0.9} />
        </mesh>

        <RackShell />

        <TrayStack
          trayIds={rack.trayIds}
          rackId={rack.id}
          frame={frame}
          overlays={overlays}
          selection={selection}
          onSelect={(trayId) => select('tray', trayId)}
        />

        <TelemetryTags rackId={rack.id} frame={frame} />
      </Suspense>

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 1.9}
        minDistance={0.8}
        maxDistance={10}
        target={[0, RACK_H / 2, 0]}
      />
    </Canvas>
  );
}
