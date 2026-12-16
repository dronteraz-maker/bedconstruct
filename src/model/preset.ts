import {
  ACCORDION_MECHANISMS,
  BEARINGS,
  BIRCH_DENSITY_KG_M3,
  CASTERS,
  FASTENER_SIZES,
  MATTRESS_FIRMNESS,
  SLAT_THICKNESS,
  STEEL_DENSITY_KG_M3,
  findFastener,
  findProfile,
  profileMassKg,
  slatMassKg,
  type SteelProfile,
} from '../data/gostCatalog';
import type { BackBox, Hole, KinematicParams, Joint, Part, PartDims, ProjectState, RigidGroup, Vec3 } from './types';
import { solvePose } from '../kinematics/pose';

export const PRESET_ID = 'z-transformer-1600x2000';
export const PRESET_NAME = 'Z-трансформер со смещённым шарниром (1600×2000)';

const TUBE_ID = 'square_30x30x2';
const CHANNEL_ID = 'channel_32x20x2';
const SLAT_GOST = 'ГОСТ 21178-2006';
const STEEL_COLOR = '#8b96a7';

const tube = findProfile(TUBE_ID)!;
const channel = findProfile(CHANNEL_ID)!;

function dimsOf(profile: SteelProfile): PartDims {
  return { h: profile.h, b: profile.b, s: profile.s, r: profile.r };
}

function partId(prefix: string, i: number): string {
  return `${prefix}-${String(i).padStart(3, '0')}`;
}

function pushProfile(
  parts: Part[],
  name: string,
  profile: SteelProfile,
  length: number,
  position: Vec3,
  rotation: [number, number, number],
  groupId: string,
  kinematic: Part['kinematic'],
  opts: Partial<Part> = {},
): Part {
  const part: Part = {
    id: opts.id ?? `p-${Math.random().toString(36).slice(2, 9)}`,
    name,
    type: 'profile',
    profileId: profile.id,
    kind: profile.kind,
    length,
    cutAngle: 90,
    dims: dimsOf(profile),
    position,
    rotation,
    groupId,
    massKg: profileMassKg(profile, length),
    holes: [],
    kinematic,
    ...opts,
  };
  parts.push(part);
  return part;
}

function pushSheet(
  parts: Part[],
  name: string,
  w: number,
  h: number,
  thickness: number,
  position: Vec3,
  rotation: [number, number, number],
  groupId: string,
  holes: Hole[],
  kinematic: Part['kinematic'],
  id: string,
): Part {
  const area = w * h * thickness;
  const part: Part = {
    id,
    name,
    type: 'sheetPlate',
    profileId: `sheet_${thickness}`,
    kind: 'sheet',
    length: w,
    dims: { h, b: w, s: thickness, r: 0, plateW: w, plateH: h },
    position,
    rotation,
    groupId,
    massKg: (area * 1e-9) * STEEL_DENSITY_KG_M3,
    holes,
    kinematic,
  };
  parts.push(part);
  return part;
}

function addFrame(
  parts: Part[],
  label: string,
  centerZ: number,
  groupId: string,
  kinematic: 'seat' | 'back',
  startIndex: number,
  withHingeHoles: boolean,
): { nextIndex: number; sideRailIds: [string, string] } {
  let i = startIndex;
  const memberCenterY = 115;
  const railZ = 995 / 2 - tube.h / 2; // 482.5; наружный габарит рамы 995 мм
  const sideX = 1600 / 2 - tube.b / 2; // 785 мм; наружный габарит 1600 мм
  const sideRailIds: [string, string] = ['', ''];

  // Поперечины рамы (вдоль X, ширина 1600), на изголовье и изножье.
  for (const [idx, zOff, suffix] of [
    [0, -railZ, 'изголовье'],
    [1, railZ, 'изножье'],
  ] as const) {
    const holes: Hole[] = [];
    const p = pushProfile(
      parts,
      `${label} · поперечина ${suffix} · 30×30×2`,
      tube,
      1600,
      [0, memberCenterY, centerZ + zOff],
      [0, 0, 0],
      groupId,
      kinematic,
      { id: partId(kinematic === 'seat' ? 'seat-cross' : 'back-cross', i), holes },
    );
    i++;
    void p;
  }

  // Продольные боковины (вдоль Z, длина 995), каждую разворачиваем на 90° вокруг Y.
  for (const [idx, x] of [-sideX, sideX].entries()) {
    const id = partId(kinematic === 'seat' ? 'seat-side' : 'back-side', i);
    const holes: Hole[] = [];
    pushProfile(
      parts,
      `${label} · продольная боковина ${idx === 0 ? 'левая' : 'правая'} · 30×30×2`,
      tube,
      995,
      [x, memberCenterY, centerZ],
      [0, 90, 0],
      groupId,
      kinematic,
      { id, holes },
    );
    if (idx === 0) sideRailIds[0] = id;
    else sideRailIds[1] = id;
    i++;
  }

  // Центральные рёбра жёсткости: два поперечных элемента вдоль ширины, смещены внутрь рамы.
  for (const [j, zOff] of [-240, 240].entries()) {
    pushProfile(
      parts,
      `${label} · ребро жёсткости ${j + 1} · 30×30×2`,
      tube,
      1540,
      [0, memberCenterY, centerZ + zOff],
      [0, 0, 0],
      groupId,
      kinematic,
      { id: partId(kinematic === 'seat' ? 'seat-rib' : 'back-rib', i) },
    );
    i++;
  }

  // Берёзовые гнутоклееные ламели: по две штуки 53×8×790 мм на каждый ряд,
  // 14 рядов по глубине 995 мм; расположены рядом поперёк ширины ложа.
  const rows = 14;
  const endGap = 38;
  for (let row = 0; row < rows; row++) {
    const zOff = -railZ + endGap + (row * (2 * railZ - 2 * endGap)) / (rows - 1);
    for (let half = 0; half < 2; half++) {
      const x = half === 0 ? -400 : 400;
      const slat: Part = {
        id: partId(kinematic === 'seat' ? 'seat-slat' : 'back-slat', i),
        name: `${label} · ламель ${row + 1}.${half + 1} · 53×8×790 мм`,
        type: 'slat',
        length: 790,
        dims: { h: 8, b: 53, s: SLAT_THICKNESS, r: 0 },
        position: [x, 142, centerZ + zOff],
        rotation: [0, 0, 0],
        groupId,
        massKg: slatMassKg(53, 8, 790),
        holes: [],
        kinematic,
        noCollide: true, // ламели входят в общий габарит спинки/матраса, исключаем самопересечения
      };
      parts.push(slat);
      i++;
    }
  }
  return { nextIndex: i, sideRailIds };
}

function addBaseFrame(parts: Part[]): string[] {
  const ids: string[] = [];
  let i = 0;
  const cx = 0;
  const cy = 460;
  const zc = 190;
  const xSide = 815;
  const zEnd = 190;
  // Вертикальные стойки по углам: ось профиля X → Y через поворот вокруг Z.
  for (const x of [-xSide, xSide]) {
    for (const z of [15, 365]) {
      const p = pushProfile(
        parts,
        `Рундук · стойка 30×30×2 (${x < 0 ? 'Л' : 'П'})`,
        tube,
        920,
        [x, cy, z],
        [0, 0, 90],
        'base',
        'base',
        { id: partId('base-post', i) },
      );
      ids.push(p.id);
      i++;
    }
  }
  // Верхняя/нижняя поперечины вдоль X по передней и задней плоскости короба.
  for (const y of [15, 905]) {
    const crossZ = [15];
    for (const z of crossZ) {
      const p = pushProfile(parts, `Рундук · поперечина ${y < 100 ? 'нижняя' : 'верхняя'} 30×30×2`, tube, 1630, [0, y, z], [0, 0, 0], 'base', 'base', { id: partId('base-cross', i) });
      ids.push(p.id);
      i++;
    }
  }
  // Боковые продольные элементы глубиной 380 мм.
  for (const x of [-xSide, xSide]) {
    for (const y of [15, 905]) {
      const p = pushProfile(parts, `Рундук · боковая перемычка 30×30×2`, tube, 380, [x, y, zc], [0, 90, 0], 'base', 'base', { id: partId('base-depth', i) });
      ids.push(p.id);
      i++;
    }
  }
  // Подножка/средние поперечины для жёсткости.
  for (const y of [235, 675]) {
    const p = pushProfile(parts, `Рундук · ригель жёсткости 30×30×2`, tube, 1630, [cx, y, 45], [0, 0, 0], 'base', 'base', { id: partId('base-rib', i) });
    ids.push(p.id);
    i++;
  }
  return ids;
}

function addGuide(parts: Part[], index: number): string {
  // Профиль 32×20×2, вертикальная длина 920 мм, открытый паз смотрит к подшипнику.
  const x = index === 0 ? -820 : 820;
  const g: Part = {
    id: `guide-${index}`,
    name: `Вертикальная направляющая П32×20×2 · ${index === 0 ? 'левая' : 'правая'}`,
    type: 'profile',
    profileId: channel.id,
    kind: 'channel',
    length: 1000,
    dims: dimsOf(channel),
    position: [x, 500, 335],
    rotation: [0, 0, 90],
    groupId: 'base',
    massKg: profileMassKg(channel, 1000),
    holes: [],
    kinematic: 'base',
  };
  parts.push(g);
  return g.id;
}

function addCaster(parts: Part[], id: string, groupId: string, pos: Vec3, name: string, kine: Part['kinematic']): Part {
  const spec = CASTERS.find((c) => c.id === id)!;
  const p: Part = {
    id: `caster-${parts.length}`,
    name,
    type: 'caster',
    length: spec.wheelDiameter,
    dims: { h: spec.totalHeight, b: spec.wheelDiameter, s: 4, r: 0 },
    position: pos,
    rotation: [0, 0, 0],
    groupId,
    massKg: spec.massKg,
    holes: [],
    casterId: id,
    kinematic: kine,
    noCollide: true,
  };
  parts.push(p);
  return p;
}

function addBearing(parts: Part[], x: number, name: string): Part {
  const spec = BEARINGS.find((b) => b.id === '6001')!;
  const p: Part = {
    id: `bearing-${parts.length}`,
    name,
    type: 'bearing',
    length: spec.B,
    dims: { h: spec.D, b: spec.d, s: spec.B, r: 0 },
    position: [x, 310, 335],
    rotation: [0, 0, 0],
    groupId: 'back',
    massKg: spec.massKg,
    holes: [],
    bearingId: spec.id,
    kinematic: 'back',
  };
  parts.push(p);
  return p;
}

function addMattress(parts: Part[], id: string, groupId: string, centerZ: number, name: string, kinematic: 'seat' | 'back'): Part {
  const w = 1600;
  const l = 1000;
  const h = 180;
  const p: Part = {
    id,
    name,
    type: 'mattress',
    length: l,
    dims: { h, b: w, s: h, r: 18 },
    position: [0, 220, centerZ],
    rotation: [0, 0, 0],
    groupId,
    massKg: 0,
    holes: [],
    mattress: { w, l, h, firmness: 'medium' },
    kinematic,
  };
  parts.push(p);
  return p;
}

function createPlateLink(
  parts: Part[],
  side: 'left' | 'right',
  x: number,
  groupId: string,
  kinematic: 'link',
  length: number,
  theta: number,
): Part {
  // Пластина тяги 4 мм с отверстиями Ø10.5; локальная плоскость XY, длина вдоль ZY.
  // Ось X толщины задаётся поворотом вокруг Y на 90°, чтобы пластина лежала в ZY.
  const hY = 195; // высота осей над центром рамы
  const halfLen = length / 2;
  const holes: Hole[] = [
    { id: `link-${side}-a`, p: [0, -halfLen, 0], n: [0, 0, 1], diameter: 10.5, through: true, role: 'hinge-seat' },
    { id: `link-${side}-b`, p: [0, halfLen, 0], n: [0, 0, 1], diameter: 10.5, through: true, role: 'hinge-back' },
  ];
  return pushSheet(
    parts,
    `Смещённый шарнир · тяга ${side === 'left' ? 'левая' : 'правая'} · лист 4 мм`,
    48,
    length,
    4,
    [x, hY, 0],
    [90, 0, 0],
    groupId,
    holes,
    kinematic,
    `link-${side}`,
  );
}

/** Листовая щека-кронштейн 50×200×4 мм с монтажными отверстиями и осью М10. */
function addPivotBracket(parts: Part[], group: 'seat' | 'back', side: 'left' | 'right', pivotZ: number): Part {
  const xSign = side === 'left' ? -1 : 1;
  const holes: Hole[] = [
    { id: `pivot-${group}-${side}`, p: [0, 95, 0], n: [0, 0, 1], diameter: 10.5, through: true, role: group === 'seat' ? 'hinge-seat' : 'hinge-back' },
    { id: `mount-${group}-${side}-1`, p: [0, -50, 0], n: [0, 0, 1], diameter: 6.5, through: true },
    { id: `mount-${group}-${side}-2`, p: [0, -78, 0], n: [0, 0, 1], diameter: 6.5, through: true },
  ];
  return pushSheet(
    parts,
    `Кронштейн смещённого шарнира · ${group === 'seat' ? 'сиденье' : 'спинка'} · ${side === 'left' ? 'левый' : 'правый'} · лист 4 мм`,
    50,
    200,
    4,
    [xSign * 842, 215, pivotZ],
    [0, 90, 0],
    group,
    holes,
    group,
    `bracket-${group}-${side}`,
  );
}

/** Создать стартовый пресет проекта */
export function makeZTransformerPreset(): ProjectState {
  const parts: Part[] = [];
  const groups: RigidGroup[] = [
    { id: 'base', name: 'Рундук и направляющие', color: '#8996a9', kinematic: 'base' },
    { id: 'seat', name: 'Рама сиденья', color: '#f59e0b', kinematic: 'seat' },
    { id: 'back', name: 'Рама спинки', color: '#38bdf8', kinematic: 'back' },
    { id: 'link', name: 'Смещённые шарниры / тяги', color: '#a78bfa', kinematic: 'link' },
    { id: 'axle', name: 'Ось подшипников / направляющие ролики', color: '#34d399', kinematic: 'axle' },
  ];

  // Постоянный базовый рундук с заявленными габаритами 1660×920×380 мм.
  addBaseFrame(parts);
  const guideIds = [addGuide(parts, 0), addGuide(parts, 1)];

  // Рамы 1600×995 мм: референсная поза — единая плоскость кровати.
  const seatFrame = addFrame(parts, 'Сиденье', 1802.5, 'seat', 'seat', 0, true);
  const backFrame = addFrame(parts, 'Спинка', 802.5, 'back', 'back', 0, true);
  addMattress(parts, 'mattress-seat', 'seat', 1802.5, 'Полуматрасс сиденья 1600×1000×180 мм', 'seat');
  addMattress(parts, 'mattress-back', 'back', 802.5, 'Полуматрасс спинки 1600×1000×180 мм', 'back');

  // Пластинчатые смещённые тяги: пара на боковинах, лист 4 мм. Оси задаются отверстиями Ø10.5 под М10.
  // Геометрия центров тяг будет пересчитана по кинематической позе; стартовая длина из референса.
  const linkLength = 505;
  createPlateLink(parts, 'left', -835, 'link', 'link', linkLength, 0);
  createPlateLink(parts, 'right', 835, 'link', 'link', linkLength, 0);
  for (const side of ['left', 'right'] as const) {
    addPivotBracket(parts, 'seat', side, 1590);
    addPivotBracket(parts, 'back', side, 1085);
  }

  // Ось подшипников 6001 (2 шт. в верхней оси спинки), ось по X; D=28, B=8.
  const bearingIds = [
    addBearing(parts, -820, 'Подшипник 6001-2RS · левый').id,
    addBearing(parts, 820, 'Подшипник 6001-2RS · правый').id,
  ];
  const axle: Part = {
    id: 'back-axle',
    name: 'Ось верхних подшипников · Ø12 мм',
    type: 'axle',
    length: 1640,
    dims: { h: 12, b: 12, s: 12, r: 0 },
    position: [0, 980, 335],
    rotation: [0, 0, 0],
    groupId: 'axle',
    massKg: Math.PI * 6 * 6 * 1640 * 1e-9 * STEEL_DENSITY_KG_M3,
    holes: [],
    kinematic: 'axle',
    noCollide: true,
  };
  parts.push(axle);

  // 4 поворотных опоры Ø75 мм под передней (свободный передний край) стороной сиденья.
  // Высота H=100, нагрузка 70 кг на опору; крепление снизу рамы при открытом положении.
  const casterId = 'caster_75';
  for (const x of [-750, 750]) {
    for (const zOff of [-430, 430]) {
      // Положение опор относительно сиденья, поверхность рамы на Y=130, площадка опоры снизу на Y=100.
      addCaster(parts, casterId, 'seat', [x, 100, 1802.5 + zOff], `Колесо Ø75 · сиденье (${x < 0 ? 'Л' : 'П'})`, 'seat');
    }
  }
  // 4 опоры под основанием рундука (две передние/две задние) — тоже входят в базовую сборку.
  for (const x of [-750, 750]) {
    for (const z of [50, 330]) {
      addCaster(parts, casterId, 'base', [x, 100, z], `Колесо Ø75 · рундук (${x < 0 ? 'Л' : 'П'})`, 'base');
    }
  }

  // Болтовые оси М10×50 на точках A и B каждой тяги (4 вращательные пары), шайбы и гайки DIN 985.
  const m10 = findFastener('M10');
  const jointId = 'hinge-seat-back';
  for (const side of ['left', 'right'] as const) {
    const sgn = side === 'left' ? -1 : 1;
    for (const end of ['A', 'B'] as const) {
      const endName = end === 'A' ? 'сиденье' : 'спинка';
      const id = `hinge-${end}-${side}`;
      parts.push({
        id,
        name: `Болт М10×50 · ${side === 'left' ? 'левая' : 'правая'} ось ${endName}`,
        type: 'bolt',
        length: 50,
        dims: { h: m10.s, b: m10.d, s: m10.d, r: 0 },
        position: [sgn * 817, 310, 1200],
        rotation: [0, 0, 0],
        groupId: 'link',
        massKg: m10.boltMass(50),
        holes: [],
        fastener: { sizeId: 'M10', fastenerKind: 'bolt' },
        kinematic: 'pinB',
        jointId,
        noCollide: true,
      });
      parts.push({
        id: `hinge-washer-${end}-${side}`,
        name: `Шайба М10 ГОСТ 11371-78 · ${side === 'left' ? 'левая' : 'правая'} ось ${endName}`,
        type: 'washer',
        length: 2,
        dims: { h: 20, b: 10, s: 2, r: 0 },
        position: [sgn * 845, 310, 1200],
        rotation: [0, 0, 0],
        groupId: 'link',
        massKg: m10.washerMass,
        holes: [],
        fastener: { sizeId: 'M10', fastenerKind: 'washer' },
        kinematic: 'pinB',
        jointId,
        noCollide: true,
      });
      parts.push({
        id: `hinge-locknut-${end}-${side}`,
        name: `Гайка самоконтрящаяся М10 DIN 985 · ${side === 'left' ? 'левая' : 'правая'} ось ${endName}`,
        type: 'lockNut',
        length: 8,
        dims: { h: 17, b: 10, s: 8, r: 0 },
        position: [sgn * 852, 310, 1227],
        rotation: [0, 0, 0],
        groupId: 'link',
        massKg: m10.lockNutMass,
        holes: [],
        fastener: { sizeId: 'M10', fastenerKind: 'lockNut' },
        kinematic: 'pinB',
        jointId,
        noCollide: true,
      });
    }
  }

  // Основные точки осей и параметры решателя. u>0 — к изголовью (−Z) на спинке.
  const backBox: BackBox = { uMin: -502.5, uMax: 502.5, vMin: -15, vMax: 195 };
  const kinematic: KinematicParams = {
    enabled: true,
    scheme: 'z-offset-hinge',
    thetaOpen: 0,
    thetaFold: 90,
    yRef: 115,
    zRefBack: 802.5,
    zRefSeat: 1802.5,
    uP: 467.5,
    vP: 195,
    zg: 335,
    uH: -282.5,
    vH: 195,
    aH: -212.5,
    vSeatH: 195,
    clearanceOpen: 100,
    clearanceFold: 10,
    backBox,
    animSpeed: 0.18,
  };

  // Начальные позы смещённых тяг и шарнирного крепежа согласуем с решателем на folded e=0.
  const poseFold = solvePose(0, kinematic);
  // Статические отверстия на боковинах рам отмечают текущие шарнирные точки.
  const seatHoles = parts.filter((p) => p.kinematic === 'seat' && p.holes.some((h) => h.role === 'hinge-seat'));
  for (const p of seatHoles) {
    for (const h of p.holes) {
      if (h.role === 'hinge-seat') {
        // Геометрия рамы имеет референсное положение — точки оси отображаются отдельными marker-ами,
        // отверстия на раме остаются редактируемыми в локальных координатах.
        h.p = [0, 0, 0];
      }
    }
  }
  void poseFold;
  void guideIds;
  void seatFrame;
  void backFrame;
  void ACCORDION_MECHANISMS;
  void MATTRESS_FIRMNESS;
  void BIRCH_DENSITY_KG_M3;

  const joints: Joint[] = [];
  for (const side of ['left', 'right'] as const) {
    const x = side === 'left' ? -842 : 842;
    for (const end of ['A', 'B'] as const) {
      const pin = end === 'A' ? poseFold.pinA : poseFold.pinB;
      joints.push({
        id: `joint-${end.toLowerCase()}-${side}`,
        name: `Смещённый шарнир · ${end === 'A' ? 'ось сиденья' : 'ось спинки'} · ${side === 'left' ? 'левая' : 'правая'}`,
        kind: 'revolute',
        partA: end === 'A' ? `bracket-seat-${side}` : `link-${side}`,
        partB: end === 'A' ? `link-${side}` : `bracket-back-${side}`,
        holeA: end === 'A' ? `pivot-seat-${side}` : `link-${side}-b`,
        holeB: end === 'A' ? `link-${side}-a` : `pivot-back-${side}`,
        axis: [1, 0, 0],
        point: [x, pin[1], pin[0]],
        boltDiameter: 10,
        boltLength: 50,
        sizeId: 'M10',
        role: 'hinge',
        rangeDeg: [0, 180],
        boltPartId: `hinge-${end}-${side}`,
        washerPartIds: [`hinge-washer-${end}-${side}`],
        nutPartId: `hinge-locknut-${end}-${side}`,
      });
    }
  }
  for (const side of ['left', 'right'] as const) {
    const ix = side === 'left' ? 0 : 1;
    const x = side === 'left' ? -820 : 820;
    joints.push({
      id: `joint-back-guide-${side}`,
      name: `${side === 'left' ? 'Левый' : 'Правый'} ролик в вертикальной направляющей`,
      kind: 'prismatic',
      partA: `guide-${ix}`,
      partB: bearingIds[ix],
      axis: [0, 1, 0],
      point: [x, poseFold.bearing[1], poseFold.bearing[0]],
      boltDiameter: 12,
      boltLength: 40,
      sizeId: 'M12',
      role: 'guide',
      rangeDeg: [-10, 1030],
    });
  }

  const project: ProjectState = {
    name: PRESET_NAME,
    parts,
    groups,
    joints,
    kinematic,
    preset: PRESET_ID,
  };
  return project;
}

export const PRESET_CATALOG = [
  {
    id: PRESET_ID,
    name: PRESET_NAME,
    description: 'Двухсекционное спальное место 1600×2000 мм, смещённая тяга и вертикальные направляющие',
    getProject: makeZTransformerPreset,
  },
  {
    id: 'accordion-1600',
    name: '«Аккордеон» · 1600×2000 (3 секции)',
    description: 'Трёхсекционная конструкция с шагом складывания 667 мм',
    getProject: () => makeAccordionPreset(1600, 2000),
  },
  {
    id: 'empty-project',
    name: 'Новый пустой проект',
    description: 'Пустая сцена с ГОСТ-каталогом и инструментами CAD',
    getProject: makeEmptyProject,
  },
];

export function makeEmptyProject(): ProjectState {
  return {
    name: 'Новый проект',
    parts: [],
    groups: [
      { id: 'base', name: 'Основная конструкция', color: '#8b96a7', kinematic: 'base' },
      { id: 'seat', name: 'Рама сиденья', color: '#f59e0b', kinematic: 'seat' },
      { id: 'back', name: 'Рама спинки', color: '#38bdf8', kinematic: 'back' },
      { id: 'link', name: 'Шарнирные связи', color: '#a78bfa', kinematic: 'link' },
      { id: 'axle', name: 'Направляющие', color: '#34d399', kinematic: 'axle' },
    ],
    joints: [],
    kinematic: makeZTransformerPreset().kinematic,
    preset: 'empty-project',
  };
}

function makeAccordionPreset(w: number, l: number): ProjectState {
  const project = makeZTransformerPreset();
  project.name = `Механизм «Аккордеон» ${w}×${l}`;
  project.preset = 'accordion-1600';
  // Демонстрационный аккордеон: те же ГОСТ-профили, три сегмента с ламелями и двумя шарнирными осями.
  const frameParts = project.parts.filter((p) => p.kinematic === 'seat' || p.kinematic === 'back');
  const segment2 = frameParts.map((p, i) => ({
    ...structuredClone(p),
    id: `accordion-mid-${i}`,
    name: p.name.replace('Спинка', 'Секция 2').replace('Сиденье', 'Секция 2'),
    groupId: 'back',
    kinematic: 'back' as const,
    position: [p.position[0], p.position[1], p.position[2] - 995] as Vec3,
  }));
  project.parts.push(...segment2);
  return project;
}
