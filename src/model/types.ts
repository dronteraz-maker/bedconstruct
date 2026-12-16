import type { ProfileKind } from '../data/gostCatalog';

export type Vec3 = [number, number, number];
export type EulerDeg = [number, number, number];

export type PartType =
  | 'profile' // металлопрокат: труба, уголок, полоса, швеллер
  | 'sheetPlate' // пластина/косынка/кронштейн из листа
  | 'slat' // ламель
  | 'bolt'
  | 'nut'
  | 'lockNut'
  | 'washer'
  | 'springWasher'
  | 'bearing'
  | 'caster'
  | 'mattress'
  | 'axle';

export type KinematicMode = 'base' | 'seat' | 'back' | 'link' | 'axle' | 'pinB' | 'none';

export interface Hole {
  id: string;
  /** Локальные координаты центра отверстия (в системе координат детали), мм */
  p: Vec3;
  /** Локальная нормаль грани (единичный вектор вдоль оси) */
  n: Vec3;
  /** Диаметр отверстия, мм */
  diameter: number;
  through: boolean;
  /** Роль отверстия в механизме */
  role?: 'hinge-seat' | 'hinge-back' | 'guide-axle';
}

export interface PartDims {
  /** Габарит сечения по Y, мм */
  h: number;
  /** Габарит сечения по Z, мм */
  b: number;
  /** Толщина стенки/полки/листа, мм */
  s: number;
  /** Наружный радиус скругления, мм */
  r: number;
  /** Размеры пластины (X × Y), мм */
  plateW?: number;
  plateH?: number;
}

export interface MattressMeta {
  w: number;
  l: number;
  h: number;
  /** id жёсткости из каталога */
  firmness: string;
}

export interface FastenerMeta {
  sizeId: string;
  fastenerKind: 'bolt' | 'nut' | 'lockNut' | 'washer' | 'springWasher';
}

export interface Part {
  id: string;
  name: string;
  type: PartType;
  profileId?: string;
  kind?: ProfileKind;
  /** Длина реза, мм (для профилей) / длина детали */
  length: number;
  cutAngle?: 90 | 45;
  dims: PartDims;
  /** Референсное (разложенное) положение центра в мировых координатах, мм */
  position: Vec3;
  /** Референсный поворот, град (Euler XYZ) */
  rotation: EulerDeg;
  /** Группа жёсткости (сварной узел / rigid body) */
  groupId: string;
  massKg: number;
  holes: Hole[];
  mattress?: MattressMeta;
  fastener?: FastenerMeta;
  bearingId?: string;
  casterId?: string;
  /** Кинематическая принадлежность (наследуется от группы; может быть переопределена) */
  kinematic?: KinematicMode;
  /** Исключить из проверки коллизий */
  noCollide?: boolean;
  /** Привязка к механизму */
  jointId?: string;
  locked?: boolean;
}

export type JointKind = 'revolute' | 'prismatic';

export interface Joint {
  id: string;
  name: string;
  kind: JointKind;
  partA: string;
  partB: string;
  holeA?: string;
  holeB?: string;
  /** Ось в мировых координатах (референс), мм */
  axis: Vec3;
  /** Точка на оси (референс), мм */
  point: Vec3;
  boltDiameter: number;
  boltLength: number;
  sizeId: string;
  boltPartId?: string;
  nutPartId?: string;
  washerPartIds?: string[];
  role?: 'hinge' | 'guide' | 'user';
  rangeDeg?: [number, number];
}

export interface RigidGroup {
  id: string;
  name: string;
  color: string;
  kinematic: KinematicMode;
}

export interface BackBox {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

export interface KinematicParams {
  enabled: boolean;
  scheme: 'z-offset-hinge' | 'manual';
  /** Угол спинки в разложенном и сложенном состоянии, град */
  thetaOpen: number;
  thetaFold: number;
  /** Референсный центр рам (разложенное состояние) */
  yRef: number;
  zRefBack: number;
  zRefSeat: number;
  /** Ось подшипников/направляющей (верхняя ось спинки) */
  uP: number;
  vP: number;
  zg: number;
  /** Смещённый шарнир: ось B на спинке, ось A на сиденье */
  uH: number;
  vH: number;
  aH: number;
  vSeatH: number;
  /** Зазор под нижней точкой спинки в разложенном/сложенном состоянии, мм */
  clearanceOpen: number;
  clearanceFold: number;
  /** Локальный габарит группы «спинка» в координатах (u, v) */
  backBox: BackBox;
  /** Скорость анимации, долей/с */
  animSpeed: number;
}

export type ToolMode = 'select' | 'move' | 'drill' | 'weld' | 'hinge' | 'place';
export type SnapMode = 'grid' | 'vertex' | 'hole';

export interface CollisionIssue {
  a: string;
  b: string;
  label: string;
  penetrationMm: number;
  pairKey: string;
}

export interface ProjectState {
  name: string;
  parts: Part[];
  groups: RigidGroup[];
  joints: Joint[];
  kinematic: KinematicParams;
  preset: string;
}
