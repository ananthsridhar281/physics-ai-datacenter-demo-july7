import { useEffect, useState, Suspense } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../state/store';
import type { DataHall } from '../types/index';

// ── Color helpers ──────────────────────────────────────────────────────────

const COLD_COLOR = new THREE.Color('#2563EB');
const HOT_COLOR  = new THREE.Color('#EA580C');
const NEUTRAL    = new THREE.Color('#94A3B8');
const HOVER_TINT = new THREE.Color('#60A5FA');
const ALARM_COLOR = new THREE.Color('#DC2626');

/** Map a value in [0,1] from cold blue → hot orange */
function heatColor(t: number): string {
  const c = COLD_COLOR.clone().lerp(HOT_COLOR, Math.max(0, Math.min(1, t)));
  return `#${c.getHexString()}`;
}

// ── Layout constants ───────────────────────────────────────────────────────
const HALL_W = 7;    // world-unit width
const HALL_D = 14;   // world-unit depth
const HALL_H = 0.5;  // slab height
const GAP    = 2;    // gap between halls
const FLOOR_COLOR = '#D1D5DB';

// ── Per-hall component ─────────────────────────────────────────────────────

interface HallBoxProps {
  hall: DataHall;
  position: [number, number, number];
  powerMw: number;
  maxPowerMw: number;
  hasAlarm: boolean;
  overlayTemperature: boolean;
  overlayPower: boolean;
  overlayAlarms: boolean;
  onSelect: () => void;
}

function HallBox({
  hall, position, powerMw, maxPowerMw,
  hasAlarm, overlayTemperature, overlayPower, overlayAlarms, onSelect,
}: HallBoxProps) {
  const [hovered, setHovered] = useState(false);

  // Determine fill color based on active overlays
  let fillColor: string;
  if (overlayAlarms && hasAlarm) {
    fillColor = `#${ALARM_COLOR.getHexString()}`;
  } else if (overlayTemperature || overlayPower) {
    // power as proxy for temperature load
    const t = maxPowerMw > 0 ? powerMw / maxPowerMw : 0;
    fillColor = heatColor(t);
  } else {
    fillColor = `#${NEUTRAL.getHexString()}`;
  }

  const color = hovered
    ? `#${new THREE.Color(fillColor).lerp(HOVER_TINT, 0.4).getHexString()}`
    : fillColor;

  const rackCount = hall.suIds.length * 8; // 19 SUs × 8 racks each = 152

  return (
    <group
      position={position}
      onPointerEnter={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerLeave={(e) => { e.stopPropagation(); setHovered(false); }}
      onClick={(e) => { e.stopPropagation(); onSelect(); }}
    >
      {/* Hall slab */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[HALL_W, HALL_H, HALL_D]} />
        <meshStandardMaterial color={color} metalness={0.1} roughness={0.65} />
      </mesh>

      {/* Alarm badge — raised red dot */}
      {hasAlarm && (
        <mesh position={[HALL_W / 2 - 0.5, HALL_H / 2 + 0.3, -HALL_D / 2 + 0.5]}>
          <sphereGeometry args={[0.3, 16, 16]} />
          <meshStandardMaterial color="#DC2626" emissive="#DC2626" emissiveIntensity={0.6} />
        </mesh>
      )}

      {/* Label — shown via Html overlay so it reads clearly */}
      <Html
        position={[0, HALL_H / 2 + 0.4, 0]}
        center
        distanceFactor={18}
        style={{ pointerEvents: 'none' }}
      >
        <div
          style={{
            background: 'rgba(255,255,255,0.88)',
            borderRadius: 6,
            padding: '3px 7px',
            fontSize: 11,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 600,
            color: '#1e293b',
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 4px rgba(0,0,0,0.12)',
          }}
        >
          <div>{hall.name}</div>
          <div style={{ fontWeight: 400, color: '#64748b', fontSize: 10 }}>
            {powerMw.toFixed(1)} MW · {rackCount} racks
          </div>
        </div>
      </Html>
    </group>
  );
}

// ── Scene interior (needs Three context) ──────────────────────────────────

function FacilitySceneContent() {
  const topology  = useStore((s) => s.topology);
  const frame     = useStore((s) => s.frame);
  const overlays  = useStore((s) => s.overlays);
  const select    = useStore((s) => s.select);

  if (!topology) return null;

  const hallList = Object.values(topology.halls);
  const cols     = Math.min(5, hallList.length); // 5 per row max
  const rows     = Math.ceil(hallList.length / cols);

  // Compute max hall power for color normalization
  const powers   = hallList.map((h) => frame?.hallPowerMw[h.id] ?? 0);
  const maxPower = Math.max(...powers, 1);

  // Collect alarm equipment ids per hall id prefix
  const alarmHallIds = new Set<string>(
    (frame?.alarms ?? [])
      .filter((a) => a.active)
      .map((a) => {
        // equipmentId often is "rackId" which begins with e.g. "rack-H2-S5-3"
        // Hall ids are "hall-0", "hall-1", etc.
        // Match if equipmentId contains the hall id
        for (const h of hallList) {
          if (a.equipmentId.startsWith(h.id) || a.equipmentId.includes(`-${h.id.replace('hall-', 'H')}`)) {
            return h.id;
          }
        }
        return null;
      })
      .filter(Boolean) as string[]
  );

  // Also detect via rack → hall mapping in topology
  const alarmEquipIds = new Set((frame?.alarms ?? []).filter((a) => a.active).map((a) => a.equipmentId));
  const alarmHallIds2 = new Set<string>();
  for (const rack of Object.values(topology.racks)) {
    if (alarmEquipIds.has(rack.id)) {
      alarmHallIds2.add(rack.hallId);
    }
  }

  // Total floor bounds for a subtle floor plane
  const totalW = cols * HALL_W + (cols - 1) * GAP;
  const totalD = rows * HALL_D + (rows - 1) * GAP;
  const cx     = totalW / 2 - HALL_W / 2;
  const cz     = totalD / 2 - HALL_D / 2;

  return (
    <>
      {/* Subtle floor */}
      <mesh receiveShadow position={[cx, -HALL_H / 2 - 0.01, cz]}>
        <boxGeometry args={[totalW + GAP * 2, 0.05, totalD + GAP * 2]} />
        <meshStandardMaterial color={FLOOR_COLOR} roughness={0.9} metalness={0.0} />
      </mesh>

      {hallList.map((hall, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x   = col * (HALL_W + GAP);
        const z   = row * (HALL_D + GAP);

        return (
          <HallBox
            key={hall.id}
            hall={hall}
            position={[x, 0, z]}
            powerMw={frame?.hallPowerMw[hall.id] ?? 0}
            maxPowerMw={maxPower}
            hasAlarm={alarmHallIds.has(hall.id) || alarmHallIds2.has(hall.id)}
            overlayTemperature={overlays.temperature}
            overlayPower={overlays.power}
            overlayAlarms={overlays.alarms}
            onSelect={() => select('hall', hall.id)}
          />
        );
      })}
    </>
  );
}

// ── Camera auto-fit on mount ───────────────────────────────────────────────

function CameraSetup({ hallCount }: { hallCount: number }) {
  const { camera } = useThree();
  useEffect(() => {
    const cols  = Math.min(5, hallCount);
    const rows  = Math.ceil(hallCount / cols);
    const totalW = cols * HALL_W + (cols - 1) * GAP;
    const totalD = rows * HALL_D + (rows - 1) * GAP;
    const cx    = totalW / 2 - HALL_W / 2;
    const cz    = totalD / 2 - HALL_D / 2;
    const dist  = Math.max(totalW, totalD) * 1.2;
    camera.position.set(cx + dist * 0.6, dist * 0.7, cz + dist * 0.9);
    camera.lookAt(cx, 0, cz);
  }, [hallCount]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// ── Public export ──────────────────────────────────────────────────────────

export function FacilityScene() {
  const topology = useStore((s) => s.topology);
  const hallCount = topology ? Object.keys(topology.halls).length : 5;

  return (
    <Canvas
      shadows
      camera={{ position: [20, 22, 30], fov: 50 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ width: '100%', height: '100%', background: '#EDF1F6' }}
    >
      <color attach="background" args={['#EDF1F6']} />
      <fog attach="fog" args={['#EDF1F6', 60, 180]} />

      <ambientLight intensity={0.7} />
      <hemisphereLight args={['#FFFFFF', '#D8DEE7', 0.6]} />
      <directionalLight
        position={[20, 35, 15]}
        intensity={1.4}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
      />
      <directionalLight position={[-15, 20, -10]} intensity={0.4} />

      <Suspense fallback={null}>
        <CameraSetup hallCount={hallCount} />
        <FacilitySceneContent />
      </Suspense>

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2.1}
        minDistance={4}
        maxDistance={120}
      />
    </Canvas>
  );
}
