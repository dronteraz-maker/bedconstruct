import { create } from 'zustand';
import { CASTERS, FASTENER_SIZES, findFastener, findProfile, profileMassKg } from '../data/gostCatalog';
import type { Hole, Joint, KinematicMode, Part, ProjectState, RigidGroup, SnapMode, ToolMode, Vec3 } from '../model/types';
import { makeZTransformerPreset } from '../model/preset';
import { computeMass } from '../model/geometry';

const STORAGE_KEY = 'bedconstruct.project.v1';

interface CADStore {
  project: ProjectState;
  activeLeftTab: 'steel' | 'fasteners' | 'furniture' | 'mattresses' | 'presets';
  selectedIds: string[];
  progress: number;
  playing: boolean;
  xray: boolean;
  gridVisible: boolean;
  snapMode: SnapMode;
  gridStep: number;
  tool: ToolMode;
  drillDiameter: number;
  drillX: number;
  drillY: number;
  trimLength: number;
  trimAngle: 90 | 45;
  activeModal: 'specification' | 'project' | 'shortcuts' | null;
  toast: { message: string; kind: 'info' | 'success' | 'warning' | 'error' } | null;
  savedAt: number | null;
  simulationCollision: { message: string; penetrationMm: number } | null;
  collisionIds: Set<string>;
  setActiveLeftTab: (tab: CADStore['activeLeftTab']) => void;
  selectPart: (id: string, additive?: boolean) => void;
  selectMany: (ids: string[]) => void;
  clearSelection: () => void;
  setProgress: (progress: number) => void;
  setPlaying: (playing: boolean) => void;
  setXray: (xray: boolean) => void;
  setGridVisible: (visible: boolean) => void;
  setSnapMode: (mode: SnapMode) => void;
  setGridStep: (step: number) => void;
  setTool: (tool: ToolMode) => void;
  setDrillDiameter: (diameter: number) => void;
  setDrillCoords: (x: number, y: number) => void;
  setTrimLength: (length: number) => void;
  setTrimAngle: (angle: 90 | 45) => void;
  openModal: (modal: CADStore['activeModal']) => void;
  notify: (message: string, kind?: CADStore['toast'] extends infer T ? T extends { kind: infer K } ? K : never : never) => void;
  clearToast: () => void;
  setCollision: (value: CADStore['simulationCollision']) => void;
  setCollisionIds: (ids: Set<string>) => void;
  addPart: (part: Part) => void;
  addProfile: (profileId: string, length: number, cutAngle: 90 | 45) => void;
  updatePart: (id: string, updates: Partial<Part>) => void;
  updatePartPosition: (id: string, position: Vec3) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  addHole: (partId: string, hole: Hole) => void;
  createJointFromHoles: (partAId: string, holeAId: string, partBId: string, holeBId: string) => void;
  weldSelected: () => void;
  loadPreset: (project: ProjectState) => void;
  updateKinematic: (updates: Partial<ProjectState['kinematic']>) => void;
  setProjectName: (name: string) => void;
  replaceProject: (project: ProjectState) => void;
  saveProject: () => void;
  addToast: (message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

function persist(project: ProjectState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // localStorage may be disabled or full; explicit JSON export remains available.
  }
}

function readInitialProject(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const value = JSON.parse(raw) as ProjectState;
      if (value && Array.isArray(value.parts) && Array.isArray(value.groups) && value.kinematic) return value;
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
  return makeZTransformerPreset();
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useCADStore = create<CADStore>((set, get) => ({
  project: readInitialProject(),
  activeLeftTab: 'steel',
  selectedIds: [],
  progress: 0,
  playing: false,
  xray: false,
  gridVisible: true,
  snapMode: 'grid',
  gridStep: 10,
  tool: 'select',
  drillDiameter: 10.5,
  drillX: 0,
  drillY: 0,
  trimLength: 800,
  trimAngle: 90,
  activeModal: null,
  toast: null,
  savedAt: null,
  simulationCollision: null,
  collisionIds: new Set<string>(),

  setActiveLeftTab: (activeLeftTab) => set({ activeLeftTab }),
  selectPart: (id, additive = false) =>
    set((s) => ({ selectedIds: additive ? (s.selectedIds.includes(id) ? s.selectedIds.filter((v) => v !== id) : [...s.selectedIds, id]) : [id] })),
  selectMany: (selectedIds) => set({ selectedIds }),
  clearSelection: () => set({ selectedIds: [] }),
  setProgress: (progress) => set({ progress: Math.max(0, Math.min(100, progress)) }),
  setPlaying: (playing) => set({ playing }),
  setXray: (xray) => set({ xray }),
  setGridVisible: (gridVisible) => set({ gridVisible }),
  setSnapMode: (snapMode) => set({ snapMode }),
  setGridStep: (gridStep) => set({ gridStep: Math.max(1, gridStep) }),
  setTool: (tool) => set({ tool }),
  setDrillDiameter: (drillDiameter) => set({ drillDiameter }),
  setDrillCoords: (drillX, drillY) => set({ drillX, drillY }),
  setTrimLength: (trimLength) => set({ trimLength: Math.max(1, Math.round(trimLength)) }),
  setTrimAngle: (trimAngle) => set({ trimAngle }),
  openModal: (activeModal) => set({ activeModal }),
  notify: (message, kind = 'info') => {
    set({ toast: { message, kind } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 3600);
  },
  clearToast: () => set({ toast: null }),
  setCollision: (simulationCollision) => set({ simulationCollision }),
  setCollisionIds: (collisionIds) => set({ collisionIds }),
  addPart: (part) => {
    const project = { ...get().project, parts: [...get().project.parts, part] };
    persist(project);
    set({ project, selectedIds: [part.id] });
  },
  addProfile: (profileId, length, cutAngle) => {
    const profile = findProfile(profileId);
    if (!profile) return;
    const id = `part-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const side = get().project.parts.filter((p) => p.type === 'profile').length % 2 === 0 ? -1 : 1;
    const p: Part = {
      id,
      name: `${profile.name} · рез ${length} мм`,
      type: 'profile',
      profileId,
      kind: profile.kind,
      length,
      cutAngle,
      dims: { h: profile.h, b: profile.b, s: profile.s, r: profile.r },
      position: [side * 900, 160, 900],
      rotation: [0, 0, 0],
      groupId: 'base',
      massKg: profileMassKg(profile, length),
      holes: [],
      kinematic: 'none',
    };
    get().addPart(p);
    get().addToast(`Добавлено: ${profile.shortName}, ${length} мм`, 'success');
  },
  updatePart: (id, updates) => {
    const project = {
      ...get().project,
      parts: get().project.parts.map((p) => p.id === id ? { ...p, ...updates } : p),
    };
    persist(project);
    set({ project });
  },
  updatePartPosition: (id, position) => {
    const project = {
      ...get().project,
      parts: get().project.parts.map((p) => p.id === id ? { ...p, position } : p),
    };
    persist(project);
    set({ project });
  },
  deleteSelected: () => {
    const ids = new Set(get().selectedIds);
    if (!ids.size) return;
    const project = { ...get().project, parts: get().project.parts.filter((p) => !ids.has(p.id)) };
    persist(project);
    set({ project, selectedIds: [] });
    get().notify(`Удалено деталей: ${ids.size}`, 'success');
  },
  duplicateSelected: () => {
    const { project, selectedIds } = get();
    const selected = project.parts.filter((p) => selectedIds.includes(p.id));
    const copies = selected.map((p) => ({
      ...structuredClone(p),
      id: `${p.id}-copy-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${p.name} · копия`,
      groupId: 'base',
      kinematic: 'none' as KinematicMode,
      position: [p.position[0] + 90, p.position[1] + 35, p.position[2] + 90] as Vec3,
      holes: p.holes.map((h) => ({ ...h, id: `${h.id}-copy` })),
    }));
    const next = { ...project, parts: [...project.parts, ...copies] };
    persist(next);
    set({ project: next, selectedIds: copies.map((p) => p.id) });
    get().notify(`Создано копий: ${copies.length}`, 'success');
  },
  addHole: (partId, hole) => {
    const part = get().project.parts.find((p) => p.id === partId);
    if (!part) return;
    if (part.holes.some((h) => Math.hypot(h.p[0] - hole.p[0], h.p[1] - hole.p[1], h.p[2] - hole.p[2]) < hole.diameter)) {
      get().notify('Слишком близко к существующему отверстию', 'warning');
      return;
    }
    const project = {
      ...get().project,
      parts: get().project.parts.map((p) => p.id === partId ? { ...p, holes: [...p.holes, hole] } : p),
    };
    persist(project);
    set({ project });
    get().notify(`Отверстие Ø${hole.diameter.toFixed(1)} мм добавлено`, 'success');
  },
  createJointFromHoles: (partAId, holeAId, partBId, holeBId) => {
    const { project } = get();
    const a = project.parts.find((p) => p.id === partAId);
    const b = project.parts.find((p) => p.id === partBId);
    const ha = a?.holes.find((h) => h.id === holeAId);
    const hb = b?.holes.find((h) => h.id === holeBId);
    if (!a || !b || !ha || !hb) return;
    const diameter = Math.min(ha.diameter, hb.diameter);
    const fast = FASTENER_SIZES.find((f) => Math.abs(f.clearanceHole - diameter) < 0.05) ?? findFastener('M8');
    const candidates = fast.lengths.filter((length) => length >= a.dims.s + b.dims.s + 12);
    const boltLength = candidates[0] ?? fast.lengths[fast.lengths.length - 1];
    const jointId = `joint-${Date.now()}`;
    const mid: Vec3 = [
      (a.position[0] + b.position[0]) / 2,
      (a.position[1] + b.position[1]) / 2,
      (a.position[2] + b.position[2]) / 2,
    ];
    const newJoint: Joint = {
      id: jointId,
      name: `Болтовое соединение ${fast.name}×${boltLength}`,
      kind: 'revolute',
      partA: a.id,
      partB: b.id,
      holeA: ha.id,
      holeB: hb.id,
      axis: ha.n,
      point: mid,
      boltDiameter: fast.d,
      boltLength,
      sizeId: fast.id,
      role: 'user',
    };
    const bolt: Part = {
      id: `${jointId}-bolt`, name: `Болт ${fast.name}×${boltLength} · ${a.name}/${b.name}`,
      type: 'bolt', length: boltLength,
      dims: { h: fast.s, b: fast.d, s: fast.d, r: 0 },
      position: mid, rotation: [0, 0, 0], groupId: 'base', massKg: fast.boltMass(boltLength),
      holes: [], fastener: { sizeId: fast.id, fastenerKind: 'bolt' }, kinematic: 'none', jointId, noCollide: true,
    };
    const nut: Part = {
      id: `${jointId}-nut`, name: `Гайка ${fast.name} ГОСТ 5915-70`, type: 'nut', length: fast.d * 0.8,
      dims: { h: fast.s, b: fast.d, s: fast.d * 0.8, r: 0 }, position: [mid[0], mid[1], mid[2] + boltLength / 2],
      rotation: [0, 0, 0], groupId: 'base', massKg: fast.nutMass, holes: [],
      fastener: { sizeId: fast.id, fastenerKind: 'nut' }, kinematic: 'none', jointId, noCollide: true,
    };
    const washers: Part[] = [-1, 1].map((side) => ({
      id: `${jointId}-washer-${side}`, name: `Шайба ${fast.name} ГОСТ 11371-78`, type: 'washer', length: 2,
      dims: { h: fast.s * 1.2, b: fast.d, s: 2, r: 0 },
      position: [mid[0], mid[1], mid[2] + side * (boltLength / 2 - 3)], rotation: [0, 0, 0], groupId: 'base',
      massKg: fast.washerMass, holes: [], fastener: { sizeId: fast.id, fastenerKind: 'washer' }, kinematic: 'none', jointId, noCollide: true,
    }));
    const next = { ...project, parts: [...project.parts, bolt, ...washers, nut], joints: [...project.joints, newJoint] };
    persist(next);
    set({ project, activeModal: null });
    set({ project: next });
    get().notify(`Создан шарнир: ${fast.name}×${boltLength} мм`, 'success');
  },
  weldSelected: () => {
    const { project, selectedIds } = get();
    if (selectedIds.length < 2) {
      get().notify('Для сварного узла выберите минимум две детали', 'warning');
      return;
    }
    const groupId = `weld-${Date.now()}`;
    const group: RigidGroup = { id: groupId, name: `Сварной узел ${project.groups.length + 1}`, color: '#94a3b8', kinematic: 'none' };
    const next = {
      ...project,
      groups: [...project.groups, group],
      parts: project.parts.map((p) => selectedIds.includes(p.id) ? { ...p, groupId, kinematic: 'none' as KinematicMode } : p),
    };
    persist(next);
    set({ project: next });
    get().notify(`Жёсткий сварной узел создан из ${selectedIds.length} деталей`, 'success');
  },
  loadPreset: (project) => {
    persist(project);
    set({ project, selectedIds: [], progress: 0, playing: false, simulationCollision: null, activeModal: null });
  },
  updateKinematic: (updates) => {
    const project = { ...get().project, kinematic: { ...get().project.kinematic, ...updates } };
    persist(project);
    set({ project });
  },
  setProjectName: (name) => {
    const project = { ...get().project, name };
    persist(project);
    set({ project });
  },
  replaceProject: (project) => {
    persist(project);
    set({ project, selectedIds: [], progress: 0, playing: false, simulationCollision: null, activeModal: null });
  },
  saveProject: () => {
    const { project } = get();
    persist(project);
    set({ savedAt: Date.now() });
    get().notify('Проект сохранён в браузере', 'success');
  },
  addToast: (message, kind = 'info') => {
    set({ toast: { message, kind } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 3600);
  },
}));

export function selectedParts(): Part[] {
  const s = useCADStore.getState();
  return s.project.parts.filter((p) => s.selectedIds.includes(p.id));
}

export function selectedPart(): Part | null {
  return selectedParts()[0] ?? null;
}
