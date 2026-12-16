import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import {
  Edges,
  GizmoHelper,
  GizmoViewport,
  Grid,
  Html,
  OrbitControls,
  TransformControls,
} from '@react-three/drei';
import * as THREE from 'three';
import { BoxSelect, MousePointer2, Move3d, Ruler, ScanLine } from 'lucide-react';
import type { Hole, Part, ToolMode, Vec3 } from '../../model/types';
import { buildPartGeometry } from '../../model/geometry';
import { resolvePartTransform } from '../../kinematics/resolvePart';
import { solvePose } from '../../kinematics/pose';
import { detectCollisions } from '../../kinematics/collision';
import { useCADStore } from '../../store/useCADStore';

const PROFILE_METAL = '#8d9bad';
const STEEL_LIGHT = '#b8c3d0';
const STEEL_DARK = '#657286';
const SLAT_COLOR = '#c39a67';
const MATTRESS_COLOR = '#e8e1d6';
const FLOOR_COLOR = '#111720';

const kindColors: Record<string, string> = {
  profile: PROFILE_METAL,
  sheetPlate: '#718096',
  slat: SLAT_COLOR,
  bolt: '#cbd5e1',
  nut: '#aeb9c6',
  lockNut: '#aeb9c6',
  washer: '#cbd5e1',
  springWasher: '#94a3b8',
  bearing: '#49b8a8',
  caster: '#303a49',
  mattress: MATTRESS_COLOR,
  axle: '#697586',
};

function partMaterial(part: Part, selected: boolean, collision: boolean, xray: boolean): THREE.MeshStandardMaterial {
  const base = collision ? '#ff2b38' : selected ? '#ffd166' : (part.groupId === 'seat' ? '#f3a93b' : part.groupId === 'back' ? '#68bce8' : part.groupId === 'link' ? '#a78bfa' : part.groupId === 'axle' ? '#34d399' : kindColors[part.type] ?? PROFILE_METAL);
  const metal = ['profile', 'sheetPlate', 'bolt', 'nut', 'lockNut', 'washer', 'springWasher', 'bearing', 'axle'].includes(part.type);
  return new THREE.MeshStandardMaterial({
    color: base,
    metalness: metal ? (part.type === 'bearing' ? 0.72 : 0.66) : 0.08,
    roughness: metal ? 0.32 : part.type === 'mattress' ? 0.78 : 0.54,
    transparent: part.type === 'mattress' && xray,
    opacity: part.type === 'mattress' && xray ? 0.3 : 1,
    side: THREE.DoubleSide,
    emissive: collision ? new THREE.Color('#ff001c') : selected ? new THREE.Color('#6f4300') : new THREE.Color('#000000'),
    emissiveIntensity: collision ? 0.55 : selected ? 0.2 : 0,
  });
}

function localHolePoint(part: Part, hole: Hole): THREE.Vector3 {
  return new THREE.Vector3(...hole.p);
}

function PartMesh({ part, progress }: { part: Part; progress: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const selected = useCADStore((s) => s.selectedIds.includes(part.id));
  const collision = useCADStore((s) => s.collisionIds?.has(part.id) ?? false);
  const xray = useCADStore((s) => s.xray);
  const tool = useCADStore((s) => s.tool);
  const selectPart = useCADStore((s) => s.selectPart);
  const updatePartPosition = useCADStore((s) => s.updatePartPosition);
  const addHole = useCADStore((s) => s.addHole);
  const drillDiameter = useCADStore((s) => s.drillDiameter);
  const drillX = useCADStore((s) => s.drillX);
  const drillY = useCADStore((s) => s.drillY);
  const snapMode = useCADStore((s) => s.snapMode);
  const gridStep = useCADStore((s) => s.gridStep);
  const notify = useCADStore((s) => s.addToast);

  const k = useCADStore((s) => s.project.kinematic);
  const geometry = useMemo(() => buildPartGeometry(part), [part]);
  const mat = useMemo(() => partMaterial(part, selected, collision, xray), [part, selected, collision, xray]);
  const transform = useMemo(() => resolvePartTransform(part, progress / 100, k), [part, progress, k]);
  const q = transform.quaternion;
  const localHoleObjects = useMemo(() => part.holes.map((h) => ({ hole: h, p: localHolePoint(part, h) })), [part]);

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    if (tool === 'select' || tool === 'move' || tool === 'weld' || tool === 'hinge') {
      selectPart(part.id, event.shiftKey || tool === 'weld' || tool === 'hinge');
      return;
    }
    if (tool === 'drill') {
      const hit = event.point.clone();
      const euler = new THREE.Euler((transform.rotation[0] * Math.PI) / 180, (transform.rotation[1] * Math.PI) / 180, (transform.rotation[2] * Math.PI) / 180, 'XYZ');
      const invQ = new THREE.Quaternion().setFromEuler(euler).invert();
      const local = hit.sub(new THREE.Vector3(...transform.position)).applyQuaternion(invQ);
      const geo = geometry;
      const bb = geo.boundingBox ?? (geo.computeBoundingBox(), geo.boundingBox!);
      const dx = Math.min(Math.abs(local.x - bb.min.x), Math.abs(local.x - bb.max.x));
      const dy = Math.min(Math.abs(local.y - bb.min.y), Math.abs(local.y - bb.max.y));
      const dz = Math.min(Math.abs(local.z - bb.min.z), Math.abs(local.z - bb.max.z));
      let n: Vec3;
      let p: Vec3;
      const isPlate = part.kind === 'sheet' || part.type === 'sheetPlate';
      if (isPlate) {
        n = [0, 0, local.z >= 0 ? 1 : -1];
        p = [drillX, drillY, n[2] * part.dims.s / 2];
      } else if (dx <= dy && dx <= dz) {
        n = [local.x >= 0 ? 1 : -1, 0, 0];
        p = [n[0] * part.length / 2, drillX, drillY];
      } else if (dy <= dz) {
        n = [0, local.y >= 0 ? 1 : -1, 0];
        p = [drillX, n[1] * part.dims.h / 2, drillY];
      } else {
        n = [0, 0, local.z >= 0 ? 1 : -1];
        p = [drillX, drillY, n[2] * part.dims.b / 2];
      }

      const normalAxis = n.findIndex((v) => Math.abs(v) > 0.5);
      const freeAxes = [0, 1, 2].filter((i) => i !== normalAxis);
      const clampToBounds = (axis: number, value: number) => Math.min(bb.max.getComponent(axis), Math.max(bb.min.getComponent(axis), value));
      for (const axis of freeAxes) {
        if (snapMode === 'grid') p[axis] = Math.round(p[axis] / gridStep) * gridStep;
        else if (snapMode === 'vertex') {
          const lo = bb.min.getComponent(axis);
          const hi = bb.max.getComponent(axis);
          p[axis] = Math.abs(p[axis] - lo) <= Math.abs(p[axis] - hi) ? lo : hi;
        } else {
          const candidates = part.holes.filter((h) => Math.abs(h.n[normalAxis]) > 0.5);
          if (candidates.length) {
            const nearest = candidates.reduce((best, hole) => {
              const a = Math.hypot(hole.p[freeAxes[0]] - p[freeAxes[0]], hole.p[freeAxes[1]] - p[freeAxes[1]]);
              const b = Math.hypot(best.p[freeAxes[0]] - p[freeAxes[0]], best.p[freeAxes[1]] - p[freeAxes[1]]);
              return a < b ? hole : best;
            });
            p[freeAxes[0]] = nearest.p[freeAxes[0]];
            p[freeAxes[1]] = nearest.p[freeAxes[1]];
          }
        }
        p[axis] = clampToBounds(axis, p[axis]);
      }
      selectPart(part.id);
      addHole(part.id, {
        id: `hole-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        p,
        n,
        diameter: drillDiameter,
        through: true,
      });
      return;
    }
    if (tool === 'place') {
      selectPart(part.id);
    }
  };

  const onPointerOver = (event: ThreeEvent<PointerEvent>) => {
    if (tool === 'drill' || tool === 'select') event.stopPropagation();
  };

  const color = collision ? '#ff2939' : selected ? '#ffd166' : kindColors[part.type] ?? PROFILE_METAL;

  return (
    <group
      ref={groupRef}
      position={transform.position}
      quaternion={q}
      onPointerDown={onPointerDown}
      onPointerOver={onPointerOver}
      userData={{ partId: part.id }}
    >
      <mesh geometry={geometry} material={mat} castShadow receiveShadow frustumCulled={false} dispose={null}>
        {selected && <Edges color="#ffe082" threshold={25} scale={1.002} />}
      </mesh>
      {part.type === 'mattress' && (
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[part.mattress?.w ?? 1600, part.mattress?.h ?? 180, part.mattress?.l ?? 1000]} />
          <meshStandardMaterial color={xray ? '#58c8e8' : '#efe9df'} transparent opacity={xray ? 0.12 : 0.96} roughness={0.78} side={THREE.DoubleSide} />
          <Edges color={collision ? '#ff2939' : '#ffffff'} threshold={20} scale={1.002} />
        </mesh>
      )}
      {localHoleObjects.map(({ hole, p }) => (
        <HoleMarker key={hole.id} part={part} hole={hole} position={p} selected={selected} />
      ))}
      {part.type === 'bearing' && (
        <mesh geometry={geometry} position={[0, 0, 0]}>
          <meshStandardMaterial color="#2dd4bf" metalness={0.82} roughness={0.24} wireframe />
        </mesh>
      )}
    </group>
  );
}

function HoleMarker({ part, hole, position, selected }: { part: Part; hole: Hole; position: THREE.Vector3; selected: boolean }) {
  const tool = useCADStore((s) => s.tool);
  const setTool = useCADStore((s) => s.setTool);
  const createJoint = useCADStore((s) => s.createJointFromHoles);
  const notify = useCADStore((s) => s.addToast);
  const normal = new THREE.Vector3(...hole.n);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (tool === 'hinge') {
      const previous = (window as Window & { __bedconstructHole?: { partId: string; holeId: string } }).__bedconstructHole;
      if (!previous) {
        (window as Window & { __bedconstructHole?: { partId: string; holeId: string } }).__bedconstructHole = { partId: part.id, holeId: hole.id };
        notify('Отверстие выбрано. Теперь выберите отверстие на второй детали.', 'info');
        return;
      }
      if (previous.partId === part.id) {
        notify('Выберите отверстие на другой детали.', 'warning');
        return;
      }
      createJoint(previous.partId, previous.holeId, part.id, hole.id);
      delete (window as Window & { __bedconstructHole?: { partId: string; holeId: string } }).__bedconstructHole;
      setTool('select');
    }
  };

  return (
    <mesh position={position} quaternion={quat} onClick={onClick} renderOrder={5}>
      <cylinderGeometry args={[hole.diameter / 2, hole.diameter / 2, 0.8, 18]} />
      <meshBasicMaterial color={tool === 'hinge' ? '#fbbf24' : '#111827'} depthWrite={false} />
      {selected && tool === 'hinge' && <Html distanceFactor={1200} position={[0, 0, 4]} center>
        <span className="rounded bg-amber-500 px-1 text-[9px] text-black">Ø{hole.diameter.toFixed(1)}</span>
      </Html>}
    </mesh>
  );
}

function Floor({ visible }: { visible: boolean }) {
  return (
    <group>
      <mesh position={[0, -1, 1100]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6000, 6000]} />
        <meshStandardMaterial color={FLOOR_COLOR} roughness={0.88} metalness={0.1} />
      </mesh>
      {visible && <>
        <Grid
          position={[0, 0.2, 1100]}
          rotation={[0, 0, 0]}
          args={[6000, 6000]}
          cellSize={100}
          cellThickness={0.5}
          cellColor="#243141"
          sectionSize={500}
          sectionThickness={1.2}
          sectionColor="#44546a"
          fadeDistance={5200}
          fadeStrength={1.2}
          infiniteGrid
        />
        <gridHelper args={[6000, 120, '#3c4a5c', '#202a38']} position={[0, 0.35, 1100]} rotation={[0, 0, 0]} />
      </>}
    </group>
  );
}

function SceneLighting() {
  return (
    <>
      <ambientLight intensity={0.7} />
      <hemisphereLight args={['#b7d8ff', '#0c1420', 1.1]} />
      <directionalLight position={[1600, 2400, 1000]} intensity={2.1} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-2400} shadow-camera-right={2400} shadow-camera-top={2400} shadow-camera-bottom={-1600} />
      <directionalLight position={[-1200, 1200, -1000]} intensity={0.8} color="#67b8ff" />
      <pointLight position={[0, 1600, 1300]} intensity={0.6} color="#ffc76b" distance={3800} />
    </>
  );
}

function CameraTarget() {
  const { camera } = useThree();
  useMemo(() => {
    camera.lookAt(0, 520, 1100);
    camera.updateProjectionMatrix();
  }, [camera]);
  return null;
}

function TransformGizmo() {
  const selectedIds = useCADStore((s) => s.selectedIds);
  const tool = useCADStore((s) => s.tool);
  const parts = useCADStore((s) => s.project.parts);
  const update = useCADStore((s) => s.updatePartPosition);
  const e = useCADStore((s) => s.progress);
  const k = useCADStore((s) => s.project.kinematic);
  const ref = useRef<THREE.Group>(new THREE.Group());
  const part = parts.find((p) => p.id === selectedIds[0]);
  if (!part || selectedIds.length !== 1 || (tool !== 'move' && tool !== 'select')) return null;
  const t = resolvePartTransform(part, e / 100, k);
  if (part.kinematic === 'seat' || part.kinematic === 'back' || part.kinematic === 'link') return null;
  return (
    <TransformControls
      object={ref}
      mode="translate"
      size={0.8}
      onMouseUp={() => {
        if (!ref.current) return;
        update(part.id, [ref.current.position.x, ref.current.position.y, ref.current.position.z]);
      }}
    >
      <group ref={ref} position={t.position} quaternion={t.quaternion}>
        <mesh visible={false}><boxGeometry args={[30, 30, 30]} /><meshBasicMaterial transparent opacity={0} /></mesh>
      </group>
    </TransformControls>
  );
}

function CollisionOverlay() {
  const parts = useCADStore((s) => s.project.parts);
  const k = useCADStore((s) => s.project.kinematic);
  const progress = useCADStore((s) => s.progress);
  const setCollision = useCADStore((s) => s.setCollision);
  const setCollisionIds = useCADStore((s) => s.setCollisionIds);
  useEffect(() => {
    const issues = detectCollisions(parts, progress / 100, k);
    setCollisionIds(new Set(issues.flatMap((c) => [c.a, c.b])));
    setCollision(issues.length ? { message: issues[0].label, penetrationMm: issues[0].penetrationMm } : null);
  }, [parts, progress, k, setCollision, setCollisionIds]);
  return null;
}

function MeasureOverlay() {
  const progress = useCADStore((s) => s.progress);
  const k = useCADStore((s) => s.project.kinematic);
  const pose = useMemo(() => solvePose(progress / 100, k), [progress, k]);
  return (
    <group>
      <mesh position={[-880, pose.backCenterY, pose.backCenterZ]}>
        <sphereGeometry args={[9, 12, 12]} />
        <meshBasicMaterial color="#e879f9" />
      </mesh>
      <mesh position={[880, pose.backCenterY, pose.backCenterZ]}>
        <sphereGeometry args={[9, 12, 12]} />
        <meshBasicMaterial color="#e879f9" />
      </mesh>
    </group>
  );
}

function SimulationDriver() {
  const accumulator = useRef(0);
  useFrame((_, delta) => {
    const state = useCADStore.getState();
    if (!state.playing || !state.project.kinematic.enabled) return;
    accumulator.current += Math.min(delta, 0.06);
    if (accumulator.current < 0.085) return;
    const dt = accumulator.current;
    accumulator.current = 0;
    const next = Math.min(100, state.progress + dt * state.project.kinematic.animSpeed * 100);
    const pose = solvePose(next / 100, state.project.kinematic);
    if (!pose.feasible) {
      state.setPlaying(false);
      state.setCollision({ message: 'Кинематическая цепь не замыкается при текущих координатах осей.', penetrationMm: Math.abs(pose.rodError) });
      state.addToast('Анимация остановлена: невозможно замкнуть тягу. Проверьте координаты осей.', 'warning');
      return;
    }
    const issues = detectCollisions(state.project.parts, next / 100, state.project.kinematic);
    if (issues.length) {
      state.setPlaying(false);
      state.setCollision({ message: issues[0].label, penetrationMm: issues[0].penetrationMm });
      state.setCollisionIds(new Set(issues.flatMap((issue) => [issue.a, issue.b])));
      state.addToast(`Анимация остановлена: нахлёст ${issues[0].penetrationMm.toFixed(1)} мм`, 'warning');
      return;
    }
    state.setCollision(null);
    state.setProgress(next);
    if (next >= 100) state.setPlaying(false);
  });
  return null;
}

function SceneContents() {
  const parts = useCADStore((s) => s.project.parts);
  const progress = useCADStore((s) => s.progress);
  const gridVisible = useCADStore((s) => s.gridVisible);
  const k = useCADStore((s) => s.project.kinematic);
  return (
    <>
      <color attach="background" args={['#0c1118']} />
      <fog attach="fog" args={['#0c1118', 3600, 9200]} />
      <SceneLighting />
      <SimulationDriver />
      <Floor visible={gridVisible} />
      {parts.map((part) => <PartMesh key={part.id} part={part} progress={progress} />)}
      <TransformGizmo />
      <CollisionOverlay />
      <MeasureOverlay />
      <OrbitControls
        makeDefault
        target={[0, 500, 1120]}
        minDistance={700}
        maxDistance={7200}
        maxPolarAngle={Math.PI * 0.495}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.65}
        panSpeed={0.8}
        zoomSpeed={0.9}
      />
      <GizmoHelper alignment="bottom-right" margin={[82, 70]}>
        <GizmoViewport axisColors={['#ff647c', '#6ce0ad', '#63adff']} labelColor="#d4deeb" />
      </GizmoHelper>
      <CameraTarget />
      <Suspense fallback={null} />
    </>
  );
}

export function CADScene() {
  const selectedIds = useCADStore((s) => s.selectedIds);
  const setTool = useCADStore((s) => s.setTool);
  const tool = useCADStore((s) => s.tool);
  const setGridVisible = useCADStore((s) => s.setGridVisible);
  const gridVisible = useCADStore((s) => s.gridVisible);
  const snapMode = useCADStore((s) => s.snapMode);
  const setSnapMode = useCADStore((s) => s.setSnapMode);
  const setProgress = useCADStore((s) => s.setProgress);
  const k = useCADStore((s) => s.project.kinematic);
  const progress = useCADStore((s) => s.progress);
  const parts = useCADStore((s) => s.project.parts);
  const collision = useCADStore((s) => s.simulationCollision);

  const tools = [
    { id: 'select' as ToolMode, icon: MousePointer2, label: 'Выбор' },
    { id: 'move' as ToolMode, icon: Move3d, label: 'Перемещение' },
    { id: 'drill' as ToolMode, icon: Ruler, label: 'Сверление' },
    { id: 'weld' as ToolMode, icon: ScanLine, label: 'Сварной узел' },
    { id: 'hinge' as ToolMode, icon: BoxSelect, label: 'Шарнир' },
  ];

  const pose = useMemo(() => solvePose(progress / 100, k), [progress, k]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0c1118]">
      <Canvas
        shadows
        dpr={[1, 1.6]}
        orthographic
        camera={{ position: [3100, 2400, 3600], zoom: 0.33, near: 1, far: 16000 }}
        gl={{ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true }}
        onCreated={({ gl, scene }) => {
          gl.setClearColor('#0c1118');
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.12;
          scene.background = new THREE.Color('#0c1118');
        }}
      >
        <SceneContents />
      </Canvas>

      {/* In-scene CAD controls */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-white/10 bg-[#111821]/90 p-1.5 shadow-xl backdrop-blur">
          {tools.map(({ id, icon: Icon, label }) => (
            <button key={id} onClick={() => setTool(id)} title={label} className={`tool-button ${tool === id ? 'tool-button-active' : ''}`}>
              <Icon size={15} strokeWidth={1.8} />
              <span className="hidden xl:inline">{label}</span>
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-white/10" />
          <button onClick={() => setGridVisible(!gridVisible)} title="Сетка 100 мм" className={`tool-button ${gridVisible ? 'text-cad-info' : ''}`}>
            <ScanLine size={15} /><span className="hidden xl:inline">Сетка</span>
          </button>
        </div>
        <div className="pointer-events-auto flex items-center rounded-lg border border-white/10 bg-[#111821]/90 p-1 shadow-xl backdrop-blur">
          {(['grid', 'vertex', 'hole'] as const).map((mode) => (
            <button key={mode} onClick={() => setSnapMode(mode)} className={`snap-button ${snapMode === mode ? 'snap-button-active' : ''}`}>
              {mode === 'grid' ? 'Сетка' : mode === 'vertex' ? 'Вершина' : 'Отверстие'}
            </button>
          ))}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto rounded-md border border-white/10 bg-[#111821]/90 px-2.5 py-1.5 text-[10px] font-mono text-slate-400 shadow-lg backdrop-blur">
          <span className="mr-2 text-cad-info">Z</span>{pose.seatCenterZ.toFixed(0)} мм
          <span className="mx-2 text-slate-700">/</span>
          <span className="mr-2 text-emerald-300">Y</span>{pose.backCenterY.toFixed(0)} мм
          <span className="mx-2 text-slate-700">/</span>
          <span className="mr-2 text-amber-300">θ</span>{pose.thetaDeg.toFixed(1)}°
        </div>
        <div className="pointer-events-auto rounded-md border border-white/10 bg-[#111821]/90 px-2.5 py-1.5 text-[10px] text-slate-500 shadow-lg backdrop-blur">
          {selectedIds.length ? `Выбрано: ${selectedIds.length} · ${parts.find((p) => p.id === selectedIds[0])?.name}` : 'Выберите деталь · ЛКМ вращение · колесо масштаб · ПКМ панорама'}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col items-end gap-2">
        {collision && <div className="pointer-events-auto max-w-[320px] rounded-lg border border-red-500/30 bg-red-950/80 px-3 py-2 text-[11px] text-red-200 shadow-lg backdrop-blur">
          <div className="font-semibold">Коллизия · нахлёст {collision.penetrationMm.toFixed(1)} мм</div>
          <div className="mt-0.5 text-red-200/75">{collision.message}</div>
        </div>}
        <div className="pointer-events-auto rounded-md border border-white/10 bg-[#111821]/85 px-2 py-1 text-[9px] text-slate-500 backdrop-blur">
          {parts.length} деталей · 1 unit = 1 мм · OBB collision
        </div>
      </div>
    </div>
  );
}
