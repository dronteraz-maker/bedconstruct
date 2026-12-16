/**
 * Сортамент комплектующих по ГОСТ РФ.
 * Все размеры — в миллиметрах, масса — в килограммах.
 * Плотность стали ρ = 7850 кг/м³, ламелей (берёза гнутоклееная) ρ ≈ 680 кг/м³.
 */

export const STEEL_DENSITY_KG_M3 = 7850;
export const BIRCH_DENSITY_KG_M3 = 680;

export type ProfileKind = 'square' | 'rect' | 'angle' | 'strip' | 'sheet' | 'channel' | 'shaft';

export interface SteelProfile {
  id: string;
  kind: ProfileKind;
  name: string;
  shortName: string;
  gost: string;
  /** Габарит по высоте сечения, мм */
  h: number;
  /** Габарит по ширине сечения, мм */
  b: number;
  /** Толщина стенки / полки / листа, мм */
  s: number;
  /** Наружный радиус скругления углов, мм (для труб R = 2*S по ГОСТ 8639-82) */
  r: number;
  /** Погонная масса, кг/м */
  kgPerM: number;
  /** Площадь сечения, мм² */
  areaMm2: number;
  /** Стандартная длина хлыста, мм */
  stockLength: number;
}

function tubeAreaSquare(a: number, s: number, r: number): number {
  // Площадь квадратной трубы с наружным скруглением R и внутренним r_in = max(R - s, 0)
  const aIn = a - 2 * s;
  const rIn = Math.max(r - s, 0);
  const outer = a * a - (4 - Math.PI) * r * r;
  const inner = aIn * aIn - (4 - Math.PI) * rIn * rIn;
  return outer - inner;
}

function tubeAreaRect(h: number, b: number, s: number, r: number): number {
  // Точная площадь прямоугольной трубы: наружный контур со скруглениями R,
  // внутренний — со скруглениями max(R-S, 0)
  const outer = h * b - (4 - Math.PI) * r * r;
  const hIn = h - 2 * s;
  const bIn = b - 2 * s;
  const rIn = Math.max(r - s, 0);
  const inner = Math.max(hIn, 0) * Math.max(bIn, 0) - (4 - Math.PI) * rIn * rIn;
  return outer - inner;
}

function angleArea(b: number, s: number): number {
  // Равнополочный уголок по ГОСТ 8509: площадь = s*(2b - s)
  return s * (2 * b - s);
}

function mkTube(kind: 'square' | 'rect', a: number, b: number, s: number): SteelProfile {
  const r = 2 * s; // R = 2S по ГОСТ 8639-82 / 30245-2003
  const area = kind === 'square' ? tubeAreaSquare(a, s, r) : tubeAreaRect(a, b, s, r);
  const kgPerM = (area * 1000 * STEEL_DENSITY_KG_M3) / 1e9;
  const name =
    kind === 'square'
      ? `Труба квадратная ${a}×${a}×${s} мм`
      : `Труба прямоугольная ${Math.max(a, b)}×${Math.min(a, b)}×${s} мм`;
  return {
    id: `${kind}_${a}x${b}x${s}`,
    kind,
    name,
    shortName: kind === 'square' ? `□${a}×${s}` : `▭${a}×${b}×${s}`,
    gost: kind === 'square' ? 'ГОСТ 8639-82 / 30245-2003' : 'ГОСТ 8645-68 / 30245-2003',
    h: a,
    b,
    s,
    r,
    kgPerM,
    areaMm2: area,
    stockLength: 6000,
  };
}

function mkAngle(b: number, s: number): SteelProfile {
  const area = angleArea(b, s);
  const kgPerM = (area * 1000 * STEEL_DENSITY_KG_M3) / 1e9;
  return {
    id: `angle_${b}x${b}x${s}`,
    kind: 'angle',
    name: `Уголок равнополочный ${b}×${b}×${s} мм`,
    shortName: `∟${b}×${s}`,
    gost: 'ГОСТ 8509-93',
    h: b,
    b,
    s,
    r: Math.max(3 * s, 5),
    kgPerM,
    areaMm2: area,
    stockLength: 6000,
  };
}

function mkStrip(w: number, s: number): SteelProfile {
  const area = w * s;
  const kgPerM = (area * 1000 * STEEL_DENSITY_KG_M3) / 1e9;
  return {
    id: `strip_${w}x${s}`,
    kind: 'strip',
    name: `Полоса стальная ${w}×${s} мм`,
    shortName: `—${w}×${s}`,
    gost: 'ГОСТ 103-2006',
    h: s,
    b: w,
    s,
    r: 0,
    kgPerM,
    areaMm2: area,
    stockLength: 6000,
  };
}

function mkSheet(t: number): SteelProfile {
  return {
    id: `sheet_${t}`,
    kind: 'sheet',
    name: `Лист стальной горячекатаный ${t} мм`,
    shortName: `Лист ${t}`,
    gost: 'ГОСТ 19903-2015',
    h: t,
    b: 1250,
    s: t,
    r: 0,
    kgPerM: (t * 1250 * STEEL_DENSITY_KG_M3) / 1e6,
    areaMm2: t * 1250,
    stockLength: 2500,
  };
}

export const SQ_TUBES: SteelProfile[] = [
  mkTube('square', 20, 20, 1.5),
  mkTube('square', 20, 20, 2.0),
  mkTube('square', 25, 25, 1.5),
  mkTube('square', 25, 25, 2.0),
  mkTube('square', 30, 30, 2.0),
  mkTube('square', 30, 30, 3.0),
  mkTube('square', 40, 40, 2.0),
  mkTube('square', 40, 40, 3.0),
  mkTube('square', 40, 40, 4.0),
  mkTube('square', 50, 50, 2.0),
  mkTube('square', 50, 50, 3.0),
];

export const RECT_TUBES: SteelProfile[] = [
  mkTube('rect', 40, 20, 1.5),
  mkTube('rect', 40, 20, 2.0),
  mkTube('rect', 40, 25, 2.0),
  mkTube('rect', 50, 25, 2.0),
  mkTube('rect', 50, 25, 3.0),
  mkTube('rect', 60, 30, 2.0),
  mkTube('rect', 60, 30, 3.0),
  mkTube('rect', 60, 40, 2.0),
  mkTube('rect', 60, 40, 3.0),
];

export const ANGLES: SteelProfile[] = [
  mkAngle(25, 3),
  mkAngle(25, 4),
  mkAngle(32, 3),
  mkAngle(32, 4),
  mkAngle(40, 4),
  mkAngle(50, 4),
  mkAngle(50, 5),
];

export const STRIPS: SteelProfile[] = [
  mkStrip(30, 4),
  mkStrip(40, 4),
  mkStrip(40, 5),
  mkStrip(50, 4),
  mkStrip(50, 5),
];

export const SHEETS: SteelProfile[] = [mkSheet(3), mkSheet(4), mkSheet(5)];

/**
 * Гнутый П-образный профиль (швеллер) 32×20×2 мм — вертикальная направляющая пресета
 * «Z-трансформер со смещенным шарниром». Внутренний размер 32 − 2·2 = 28 мм точно
 * соответствует наружному диаметру подшипника 6001 (D = 28 мм, ГОСТ 8338-75).
 * Размер задан требованиями пресета (в сортаменте труб/уголков ГОСТ его нет).
 */
function mkChannel(width: number, depth: number, s: number): SteelProfile {
  // Развёртка сечения П-профиля: web + 2 полки
  const developed = width + 2 * depth;
  const area = developed * s;
  const kgPerM = (area * 1000 * STEEL_DENSITY_KG_M3) / 1e9;
  return {
    id: `channel_${width}x${depth}x${s}`,
    kind: 'channel',
    name: `Швеллер гнутый П-образный ${width}×${depth}×${s} мм`,
    shortName: `П${width}×${depth}×${s}`,
    gost: 'Гнутый профиль (направляющая пресета)',
    h: width,
    b: depth,
    s,
    r: 0,
    kgPerM,
    areaMm2: area,
    stockLength: 6000,
  };
}

export const CHANNELS: SteelProfile[] = [mkChannel(32, 20, 2)];

export const STEEL_PROFILES: SteelProfile[] = [...SQ_TUBES, ...RECT_TUBES, ...ANGLES, ...STRIPS, ...SHEETS, ...CHANNELS];

export function findProfile(id: string): SteelProfile | undefined {
  return STEEL_PROFILES.find((p) => p.id === id);
}

/** Масса профиля заданной длины реза, кг */
export function profileMassKg(p: SteelProfile, lengthMm: number): number {
  return (p.kgPerM * lengthMm) / 1000;
}

// ─────────────────────────── КРЕПЁЖ ───────────────────────────

export interface FastenerSize {
  id: string;
  name: string;
  /** Номинальный диаметр резьбы d, мм */
  d: number;
  /** Размер под ключ S, мм */
  s: number;
  /** Диаметр отверстия под болт (с зазором), мм */
  clearanceHole: number;
  /** Стандартные длины болтов, мм */
  lengths: number[];
  /** Масса болта длиной L, кг (оценка: головка + стержень) */
  boltMass: (L: number) => number;
  nutMass: number;
  washerMass: number;
  springWasherMass: number;
  lockNutMass: number;
}

const boltSizes: FastenerSize[] = [
  {
    id: 'M6',
    name: 'М6',
    d: 6,
    s: 10,
    clearanceHole: 6.5,
    lengths: [20, 30, 40, 50, 60],
    boltMass: (L) => (Math.PI * 36 * 0.25 * L * 7.85e-6 + 6 * 5.2 * 4 * 7.85e-6) * 1.0,
    nutMass: 4.1e-3,
    washerMass: 1.4e-3,
    springWasherMass: 0.9e-3,
    lockNutMass: 5.2e-3,
  },
  {
    id: 'M8',
    name: 'М8',
    d: 8,
    s: 13,
    clearanceHole: 8.5,
    lengths: [20, 30, 40, 50, 60, 70, 80],
    boltMass: (L) => (Math.PI * 64 * 0.25 * L * 7.85e-6 + 13 * 6.5 * 5.5 * 7.85e-6) * 1.0,
    nutMass: 7.5e-3,
    washerMass: 2.6e-3,
    springWasherMass: 1.8e-3,
    lockNutMass: 9.5e-3,
  },
  {
    id: 'M10',
    name: 'М10',
    d: 10,
    s: 17,
    clearanceHole: 10.5,
    lengths: [30, 40, 50, 60, 70, 80, 100],
    boltMass: (L) => (Math.PI * 100 * 0.25 * L * 7.85e-6 + 17 * 8.4 * 6.4 * 7.85e-6) * 1.0,
    nutMass: 15e-3,
    washerMass: 4.5e-3,
    springWasherMass: 3.2e-3,
    lockNutMass: 19e-3,
  },
  {
    id: 'M12',
    name: 'М12',
    d: 12,
    s: 19,
    clearanceHole: 12.5,
    lengths: [40, 50, 60, 80, 100],
    boltMass: (L) => (Math.PI * 144 * 0.25 * L * 7.85e-6 + 19 * 10.2 * 7.5 * 7.85e-6) * 1.0,
    nutMass: 24e-3,
    washerMass: 7.8e-3,
    springWasherMass: 5.7e-3,
    lockNutMass: 30e-3,
  },
];

export const FASTENER_SIZES: FastenerSize[] = boltSizes;
export function findFastener(id: string): FastenerSize {
  return FASTENER_SIZES.find((f) => f.id === id) ?? FASTENER_SIZES[1];
}

export const FASTENER_GOST = {
  bolt: 'ГОСТ 7798-70 / ISO 4017',
  nut: 'ГОСТ 5915-70',
  lockNut: 'DIN 985',
  washer: 'ГОСТ 11371-78',
  springWasher: 'ГОСТ 6402-70',
};

// ─────────────────────────── ПОДШИПНИКИ ───────────────────────────

export interface BearingSpec {
  id: string;
  name: string;
  series: string;
  gostNumber: string;
  gost: string;
  /** Внутренний диаметр d, мм */
  d: number;
  /** Наружный диаметр D, мм */
  D: number;
  /** Ширина B, мм */
  B: number;
  massKg: number;
}

export const BEARINGS: BearingSpec[] = [
  { id: '608', name: 'Подшипник 608 (18)', series: '608', gostNumber: 'ГОСТ 18 / 80018', gost: 'ГОСТ 8338-75 / ISO 15', d: 8, D: 22, B: 7, massKg: 0.012 },
  { id: '6001', name: 'Подшипник 6001 (101)', series: '6001', gostNumber: 'ГОСТ 101 / 180101', gost: 'ГОСТ 8338-75 / ISO 15', d: 12, D: 28, B: 8, massKg: 0.021 },
  { id: '6201', name: 'Подшипник 6201 (201)', series: '6201', gostNumber: 'ГОСТ 201 / 180201', gost: 'ГОСТ 8338-75 / ISO 15', d: 12, D: 32, B: 10, massKg: 0.037 },
];

// ─────────────────────────── ЛАМЕЛИ ───────────────────────────

export interface SlatSpec {
  id: string;
  name: string;
  width: number;
  thickness: number;
  length: number;
  gost: string;
}

export const SLAT_WIDTHS = [53, 63];
export const SLAT_LENGTHS = [690, 790, 890];
export const SLAT_THICKNESS = 8;

export const SLATS: SlatSpec[] = SLAT_WIDTHS.flatMap((w) =>
  SLAT_LENGTHS.map((l) => ({
    id: `slat_${w}x${SLAT_THICKNESS}x${l}`,
    name: `Ламель берёзовая гнутоклееная ${w}×${SLAT_THICKNESS}×${l} мм`,
    width: w,
    thickness: SLAT_THICKNESS,
    length: l,
    gost: 'ГОСТ 21178-2006',
  })),
);

export function slatMassKg(width: number, thickness: number, length: number): number {
  return (width * thickness * length * 1e-9) * BIRCH_DENSITY_KG_M3;
}

// ─────────────────────────── КОЛЕСА ───────────────────────────

export interface CasterSpec {
  id: string;
  name: string;
  wheelDiameter: number;
  totalHeight: number;
  loadKg: number;
  withBrake: boolean;
  massKg: number;
}

export const CASTERS: CasterSpec[] = [
  { id: 'caster_50', name: 'Опора поворотная Ø50 мм, H=70, 50 кг', wheelDiameter: 50, totalHeight: 70, loadKg: 50, withBrake: false, massKg: 0.28 },
  { id: 'caster_50_brake', name: 'Опора поворотная Ø50 мм, H=70, 50 кг, с тормозом', wheelDiameter: 50, totalHeight: 70, loadKg: 50, withBrake: true, massKg: 0.32 },
  { id: 'caster_75', name: 'Опора поворотная Ø75 мм, H=100, 70 кг', wheelDiameter: 75, totalHeight: 100, loadKg: 70, withBrake: false, massKg: 0.55 },
  { id: 'caster_75_brake', name: 'Опора поворотная Ø75 мм, H=100, 70 кг, с тормозом', wheelDiameter: 75, totalHeight: 100, loadKg: 70, withBrake: true, massKg: 0.62 },
  { id: 'caster_100', name: 'Опора поворотная Ø100 мм, H=128, 100 кг', wheelDiameter: 100, totalHeight: 128, loadKg: 100, withBrake: false, massKg: 0.95 },
  { id: 'caster_100_brake', name: 'Опора поворотная Ø100 мм, H=128, 100 кг, с тормозом', wheelDiameter: 100, totalHeight: 128, loadKg: 100, withBrake: true, massKg: 1.08 },
];

export function casterById(id: string): CasterSpec {
  return CASTERS.find((c) => c.id === id) ?? CASTERS[2];
}

// ─────────────────────────── МАТРАСЫ ───────────────────────────

export interface MattressSize {
  w: number;
  l: number;
  label: string;
  group: 'single' | 'section' | 'double';
}

export const MATTRESS_SIZES: MattressSize[] = [
  { w: 800, l: 2000, label: '800×2000 (односпальный)', group: 'single' },
  { w: 900, l: 2000, label: '900×2000 (односпальный)', group: 'single' },
  { w: 1400, l: 1000, label: '1400×1000 (секция)', group: 'section' },
  { w: 1600, l: 1000, label: '1600×1000 (секция)', group: 'section' },
  { w: 1800, l: 1000, label: '1800×1000 (секция)', group: 'section' },
  { w: 1400, l: 2000, label: '1400×2000 (двуспальный)', group: 'double' },
  { w: 1600, l: 2000, label: '1600×2000 (двуспальный)', group: 'double' },
  { w: 1800, l: 2000, label: '1800×2000 (двуспальный)', group: 'double' },
];

export const MATTRESS_THICKNESSES = [100, 120, 140, 160, 180, 200, 220];

export interface MattressFirmness {
  id: string;
  name: string;
  /** Коэффициент деформации под нагрузкой (0..1) */
  compliance: number;
  massPerM2Kg: number;
}

export const MATTRESS_FIRMNESS: MattressFirmness[] = [
  { id: 'soft', name: 'Мягкий (низкая жёсткость)', compliance: 0.85, massPerM2Kg: 8 },
  { id: 'medium', name: 'Средней жёсткости', compliance: 0.55, massPerM2Kg: 10 },
  { id: 'firm', name: 'Жёсткий', compliance: 0.25, massPerM2Kg: 12 },
];

// ─────────────────────────── МЕХАНИЗМЫ ───────────────────────────

export interface GasSpringSpec {
  id: string;
  name: string;
  length: number;
  forceN: number;
}

export const GAS_SPRINGS: GasSpringSpec[] = [];
for (const length of [250, 350, 450, 500]) {
  for (const forceN of [500, 800, 1000, 1200, 1500, 2000]) {
    GAS_SPRINGS.push({
      id: `gas_${length}_${forceN}`,
      name: `Газлифт мебельный L=${length} мм, ${forceN} Н`,
      length,
      forceN,
    });
  }
}

export interface AccordionMechanismSpec {
  id: string;
  name: string;
  sections: number;
  stepMm: number;
  description: string;
}

export const ACCORDION_MECHANISMS: AccordionMechanismSpec[] = [
  { id: 'accordion_1600', name: 'Механизм «Аккордеон» 3-секционный 1600×2000', sections: 3, stepMm: 667, description: 'Металлокаркас 3 секции, шаг складывания 667 мм' },
  { id: 'accordion_1800', name: 'Механизм «Аккордеон» 3-секционный 1800×2000', sections: 3, stepMm: 750, description: 'Металлокаркас 3 секции, шаг складывания 750 мм' },
];

// ─────────────────────────── ОТВЕРСТИЯ ───────────────────────────

export const DRILL_DIAMETERS = [6.5, 8.5, 10.5, 12.5];

export const HOLE_BOLT_MAP: Record<string, { sizeId: string; label: string }> = {
  '6.5': { sizeId: 'M6', label: 'М6 (ГОСТ 7798-70)' },
  '8.5': { sizeId: 'M8', label: 'М8 (ГОСТ 7798-70)' },
  '10.5': { sizeId: 'M10', label: 'М10 (ГОСТ 7798-70)' },
  '12.5': { sizeId: 'M12', label: 'М12 (ГОСТ 7798-70)' },
};
