import * as THREE from 'three';
import { findProfile, STEEL_DENSITY_KG_M3, slatMassKg } from '../data/gostCatalog';
import type { Hole, Part, PartDims } from './types';

/**
 * Точная геометрия деталей. 1 unit = 1 мм.
 * Локальные оси:
 *  - профили (труба/уголок/полоса/швеллер): длина вдоль X, сечение в YZ, центр в (0,0,0);
 *  - лист/плита: плоскость XY, толщина по Z, центр в (0,0,0).
 */

const geoCache = new Map<string, THREE.BufferGeometry>();

function holeKey(h: Hole): string {
  return `${h.id}:${h.p.map((v) => v.toFixed(2)).join(',')}:${h.diameter}:${h.through ? 1 : 0}`;
}

function cacheKey(part: Part): string {
  const d = part.dims;
  return [
    part.type,
    part.kind ?? '',
    part.profileId ?? '',
    part.length.toFixed(2),
    part.cutAngle ?? 90,
    d.h.toFixed(2),
    d.b.toFixed(2),
    d.s.toFixed(2),
    d.r.toFixed(2),
    d.plateW ?? '',
    d.plateH ?? '',
    part.bearingId ?? '',
    part.casterId ?? '',
    part.mattress ? `${part.mattress.w}x${part.mattress.h}x${part.mattress.l}` : '',
    part.holes.map(holeKey).join('|'),
  ].join('#');
}

function roundedRectPoints(h: number, b: number, r: number): [number, number][] {
  const hh = h / 2;
  const bb = b / 2;
  const rr = Math.max(0.001, Math.min(r, hh - 0.001, bb - 0.001));
  const pts: [number, number][] = [];
  const steps = 6;
  const corner = (cx: number, cy: number, start: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = start + (Math.PI / 2) * (i / steps);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  };
  corner(bb - rr, hh - rr, 0);
  corner(-(bb - rr), hh - rr, Math.PI / 2);
  corner(-(bb - rr), -(hh - rr), Math.PI);
  corner(bb - rr, -(hh - rr), Math.PI * 1.5);
  return pts;
}

/** Квадратная/прямоугольная труба: наружные скругления R = 2S (ГОСТ 8639-82) и стенка S */
function tubeShape(d: PartDims): THREE.Shape {
  const h = d.h;
  const b = d.b;
  const s = Math.max(d.s, 0.4);
  const rOut = Math.min(d.r, h / 2 - 0.01, b / 2 - 0.01);
  const hIn = Math.max(h - 2 * s, 0.5);
  const bIn = Math.max(b - 2 * s, 0.5);
  const rIn = Math.max(rOut - s, 0.01);

  const outer = roundedRectPoints(h, b, rOut);
  const shape = new THREE.Shape();
  outer.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();

  const inner = roundedRectPoints(hIn, bIn, Math.min(rIn, hIn / 2 - 0.01, bIn / 2 - 0.01)).reverse();
  const hole = new THREE.Path();
  inner.forEach(([x, y], i) => (i === 0 ? hole.moveTo(x, y) : hole.lineTo(x, y)));
  hole.closePath();
  shape.holes.push(hole);
  return shape;
}

/** Уголок равнополочный ГОСТ 8509-93 (полки по +Y и +Z, внутренний угол в начале координат) */
function angleShape(d: PartDims): THREE.Shape {
  const s = d.s;
  const b = d.b;
  // сечение: полка вертикальная (Y от 0 до b, Z от 0 до s), полка горизонтальная (Y от 0 до s, Z от 0 до b), центрируем по габариту
  const hb = b / 2;
  const pts: [number, number][] = [
    [-hb, -hb],
    [hb, -hb],
    [hb, -hb + s],
    [-hb + s, -hb + s],
    [-hb + s, hb],
    [-hb, hb],
  ];
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

function stripShape(d: PartDims): THREE.Shape {
  const hb = d.b / 2;
  const hs = d.s / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hb, -hs);
  shape.lineTo(hb, -hs);
  shape.lineTo(hb, hs);
  shape.lineTo(-hb, hs);
  shape.closePath();
  return shape;
}

/**
 * Гнутый П-образный профиль (швеллер) 32×20×2: открытая часть направлена в +Z,
 * стенка снаружи на Z = -b. Наружная ширина по Y = h.
 */
function channelShape(d: PartDims): THREE.Shape {
  const halfWidthY = d.h / 2;
  const depthZ = d.b;
  const s = d.s;
  // Shape X becomes profile Z, shape Y becomes profile Y after the extrusion transform.
  // The web sits at Z=-depthZ..-depthZ+S; the open mouth faces +Z.
  const pts: [number, number][] = [
    [-depthZ, -halfWidthY],
    [0, -halfWidthY],
    [0, -halfWidthY + s],
    [-depthZ + s, -halfWidthY + s],
    [-depthZ + s, halfWidthY - s],
    [0, halfWidthY - s],
    [0, halfWidthY],
    [-depthZ, halfWidthY],
  ];
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

/**
 * Выдавливание сечения вдоль X.
 * shape (x=Z профиля, y=Y профиля) экструдируется по +Z shape, затем поворачивается:
 * (sx, sy, sz) -> (sz, sy, -sx). Чтобы shapeX совпал с Z профиля, берём -sx.
 */
function extrudeAlongX(shape: THREE.Shape, length: number, cutAngle: 90 | 45): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 6,
  });
  geo.translate(0, 0, -length / 2);
  // shapeX -> Z, shapeY -> Y, extrudeZ -> X
  geo.rotateY(-Math.PI / 2);
  // после rotateY(-90°): (x,y,z) -> (-z, y, x): экструдирование идёт по X,
  // shapeX остаётся координатой Z. Направление длины несущественно (центр детали — 0).
  if (cutAngle === 45) {
    // Срез торцов под 45°: сдвигаем крайние вершины вдоль X пропорционально Y
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const half = length / 2;
    const maxY = Math.max(...shape.getPoints(1).map((p) => Math.abs(p.y)), 1);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      if (Math.abs(Math.abs(x) - half) < 1e-3) {
        const y = pos.getY(i);
        const shift = ((y + maxY) / (2 * maxY)) * maxY * Math.tan(Math.PI / 4) * 0.5;
        pos.setX(i, x + Math.sign(x) * (shift - maxY * 0.25));
      }
    }
    pos.needsUpdate = true;
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Отверстия в трубе/профиле: вырезаем их, только если они лежат на грани и «сквозные» через стенку.
 * Для производительности отверстия в профилях рисуем как тёмные цилиндры-вставки (см. Scene),
 * а запекаем в геометрию только отверстия в пластинах. */
function buildPlateGeometry(part: Part): THREE.BufferGeometry {
  const w = part.dims.plateW ?? part.dims.b;
  const h = part.dims.plateH ?? part.dims.h;
  const t = part.dims.s;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();
  for (const hole of part.holes) {
    if (Math.abs(hole.n[2]) < 0.5) continue;
    if (part.kind === 'sheet' && Math.abs(hole.p[2]) > t / 2 + 0.1) continue;
    const rad = hole.diameter / 2;
    if (Math.abs(hole.p[0]) + rad > w / 2 || Math.abs(hole.p[1]) + rad > h / 2) continue;
    const p = new THREE.Path();
    p.absarc(hole.p[0], hole.p[1], rad, 0, Math.PI * 2, true);
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, steps: 1, curveSegments: 24 });
  geo.translate(0, 0, -t / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildSlatGeometry(part: Part): THREE.BufferGeometry {
  // Ламель: длина по X, ширина по Z, толщина по Y
  return new THREE.BoxGeometry(part.length, part.dims.s, part.dims.b, 1, 1, 1);
}

function ringGeo(outerR: number, innerR: number, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.max(innerR, 0.1), 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 28 });
  geo.translate(0, 0, -height / 2);
  // ось кольца -> X
  geo.rotateY(Math.PI / 2);
  return geo;
}

function buildBearingGeometry(part: Part): THREE.BufferGeometry {
  const id = part.bearingId ?? '6001';
  const dims =
    { '608': { d: 8, D: 22, B: 7 }, '6001': { d: 12, D: 28, B: 8 }, '6201': { d: 12, D: 32, B: 10 } }[id] ??
    { d: 12, D: 28, B: 8 };
  const ringW = Math.max(dims.B * 0.32, 2);
  const outer = ringGeo(dims.D / 2, dims.D / 2 - ringW, dims.B);
  const inner = ringGeo(dims.d / 2 + ringW, dims.d / 2, dims.B);
  const geos = [outer, inner];
  const pitchR = (dims.D + dims.d) / 4;
  const ballR = Math.max((dims.D - dims.d) / 2 - ringW * 2, 1.2) / 2;
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8;
    const ball = new THREE.SphereGeometry(ballR, 8, 8);
    ball.translate(0, Math.cos(a) * pitchR, Math.sin(a) * pitchR);
    geos.push(ball);
  }
  const merged = mergeGeometries(geos);
  merged.rotateZ(Math.PI / 2); // ось по X
  return merged;
}

function boltHex(part: Part): { s: number; d: number; hexR: number } {
  const sizeId = part.fastener?.sizeId ?? 'M8';
  const s = { M6: 10, M8: 13, M10: 17, M12: 19 }[sizeId] ?? 13;
  const d = { M6: 6, M8: 8, M10: 10, M12: 12 }[sizeId] ?? 8;
  return { s, d, hexR: s / Math.sqrt(3) };
}

function buildBoltGeometry(part: Part): THREE.BufferGeometry {
  const { d, hexR } = boltHex(part);
  const headH = d * 0.65;
  const L = part.length;
  const shankLen = Math.max(L - headH, 1);
  const shank = new THREE.CylinderGeometry(d / 2, d / 2, shankLen, 16, 1);
  shank.rotateZ(-Math.PI / 2);
  shank.translate(-L / 2 + shankLen / 2, 0, 0);
  const head = new THREE.CylinderGeometry(hexR, hexR, headH, 6, 1);
  head.rotateZ(-Math.PI / 2);
  head.translate(L / 2 - headH / 2, 0, 0);
  return mergeGeometries([shank, head]);
}

function buildNutGeometry(part: Part): THREE.BufferGeometry {
  const { d, hexR } = boltHex(part);
  const h = d * 0.8;
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const x = Math.cos(a) * hexR;
    const y = Math.sin(a) * hexR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, d / 2, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 20 });
  geo.translate(0, 0, -h / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

function buildWasherGeometry(part: Part, spring: boolean): THREE.BufferGeometry {
  const { d } = boltHex(part);
  const outerD = spring
    ? { M6: 11.7, M8: 15.7, M10: 20.2, M12: 24.1 }[part.fastener?.sizeId ?? 'M8'] ?? 15.7
    : { M6: 12, M8: 16, M10: 20, M12: 24 }[part.fastener?.sizeId ?? 'M8'] ?? 16;
  const thick = spring ? 2.0 : ({ M6: 1.6, M8: 1.6, M10: 2.0, M12: 2.5 }[part.fastener?.sizeId ?? 'M8'] ?? 1.6);
  if (spring) {
    const geo = new THREE.TorusGeometry(outerD / 2 - thick / 2, thick / 2.1, 8, 26);
    geo.rotateY(Math.PI / 2);
    return geo;
  }
  return ringGeo(outerD / 2, d / 2 + 0.35, thick);
}

function buildAxleGeometry(part: Part): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(part.dims.b / 2, part.dims.b / 2, part.length, 22, 1);
  geo.rotateZ(-Math.PI / 2);
  return geo;
}

/** Поворотная колёсная опора: крепёжная площадка в Y=0, колесо снизу.
 * Высота H и диаметр колеса D берутся из casterId (масштабирование выполняется здесь).
 */
function buildCasterGeometry(part: Part): THREE.BufferGeometry {
  const spec = part.casterId ?? 'caster_75';
  const params: Record<string, { D: number; H: number }> = {
    caster_50: { D: 50, H: 70 },
    caster_50_brake: { D: 50, H: 70 },
    caster_75: { D: 75, H: 100 },
    caster_75_brake: { D: 75, H: 100 },
    caster_100: { D: 100, H: 128 },
    caster_100_brake: { D: 100, H: 128 },
  };
  const { D, H } = params[spec] ?? { D: 75, H: 100 };
  const plateT = 5;
  const plate = new THREE.BoxGeometry(44, plateT, 44);
  plate.translate(0, -plateT / 2, 0);
  const wheelW = Math.max(D * 0.34, 20);
  const wheelR = D / 2;
  const forkT = 4;
  const forkTop = -plateT - 4;
  const forkH = H - plateT - wheelR + 2;
  const fL = new THREE.BoxGeometry(forkT, forkH, D * 0.28);
  fL.translate(-wheelW / 2 - forkT / 2, forkTop - forkH / 2, -D * 0.08);
  const fR = fL.clone();
  fR.translate(wheelW + forkT, 0, 0);
  const wheel = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24, 1);
  wheel.rotateZ(Math.PI / 2);
  wheel.translate(0, -H + wheelR, D * 0.08);
  const geos = [plate, fL, fR, wheel];
  if (spec.endsWith('_brake')) {
    const brake = new THREE.BoxGeometry(wheelW + forkT * 2 + 4, 6, D * 0.22);
    brake.translate(0, -H + wheelR + wheelR * 0.55, D * 0.28);
    geos.push(brake);
  }
  return mergeGeometries(geos);
}

function buildMattressGeometry(part: Part): THREE.BufferGeometry {
  const m = part.mattress ?? { w: part.dims.b, l: part.length, h: part.dims.h };
  // Толщина по Y, ширина по X, длина по Z
  return new THREE.BoxGeometry(m.w, m.h, m.l, 1, 1, 1);
}

export function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  let hasIndex = false;
  let anyUV = false;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    if (g.index) {
      hasIndex = true;
      totalIndices += g.index.count;
    }
    if (g.attributes.uv) anyUV = true;
  }
  if (!hasIndex) totalIndices = totalVerts;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = anyUV ? new Float32Array(totalVerts * 2) : null;
  const indices = new Uint32Array(totalIndices);
  let vOff = 0;
  let iOff = 0;

  for (const g of geos) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, vOff * 3);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const normal = g.getAttribute('normal') as THREE.BufferAttribute;
    normals.set(normal.array as Float32Array, vOff * 3);
    if (uvs && g.attributes.uv) uvs.set(g.attributes.uv.array as Float32Array, vOff * 2);
    if (g.index) {
      const idx = g.index as THREE.BufferAttribute;
      for (let i = 0; i < idx.count; i++) indices[iOff + i] = idx.getX(i) + vOff;
      iOff += idx.count;
    } else {
      for (let i = 0; i < pos.count; i++) indices[iOff + i] = vOff + i;
      iOff += pos.count;
    }
    vOff += pos.count;
  }
  const res = new THREE.BufferGeometry();
  res.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  res.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) res.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  res.setIndex(new THREE.BufferAttribute(indices, 1));
  res.computeBoundingBox();
  res.computeBoundingSphere();
  return res;
}

/** Построить геометрию детали (кэшируется) */
export function buildPartGeometry(part: Part): THREE.BufferGeometry {
  const key = cacheKey(part);
  const cached = geoCache.get(key);
  if (cached) return cached;

  let geo: THREE.BufferGeometry;
  switch (part.type) {
    case 'profile': {
      const kind = part.kind ?? 'square';
      if (kind === 'square' || kind === 'rect') {
        geo = extrudeAlongX(tubeShape(part.dims), part.length, part.cutAngle ?? 90);
      } else if (kind === 'angle') {
        geo = extrudeAlongX(angleShape(part.dims), part.length, part.cutAngle ?? 90);
      } else if (kind === 'strip') {
        geo = extrudeAlongX(stripShape(part.dims), part.length, part.cutAngle ?? 90);
      } else if (kind === 'channel') {
        geo = extrudeAlongX(channelShape(part.dims), part.length, part.cutAngle ?? 90);
      } else {
        geo = buildPlateGeometry(part);
      }
      break;
    }
    case 'sheetPlate':
      geo = buildPlateGeometry(part);
      break;
    case 'slat':
      geo = buildSlatGeometry(part);
      break;
    case 'bolt':
      geo = buildBoltGeometry(part);
      break;
    case 'nut':
    case 'lockNut':
      geo = buildNutGeometry(part);
      break;
    case 'washer':
      geo = buildWasherGeometry(part, false);
      break;
    case 'springWasher':
      geo = buildWasherGeometry(part, true);
      break;
    case 'bearing':
      geo = buildBearingGeometry(part);
      break;
    case 'caster':
      geo = buildCasterGeometry(part);
      break;
    case 'mattress':
      geo = buildMattressGeometry(part);
      break;
    case 'axle':
      geo = buildAxleGeometry(part);
      break;
    default:
      geo = new THREE.BoxGeometry(10, 10, 10);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geoCache.set(key, geo);
  return geo;
}

export function clearGeometryCache(): void {
  geoCache.clear();
}

/** Размеры и центр ограничивающего бокса в локальных координатах */
export function partLocalBox(part: Part): { size: [number, number, number]; center: [number, number, number] } {
  const bb = buildPartGeometry(part).boundingBox!;
  return {
    size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z],
    center: [(bb.max.x + bb.min.x) / 2, (bb.max.y + bb.min.y) / 2, (bb.max.z + bb.min.z) / 2],
  };
}

/** Расчёт массы детали, кг */
export function computeMass(part: Part): number {
  if (part.type === 'profile' || part.type === 'sheetPlate' || part.kind === 'sheet') {
    if (part.kind === 'sheet' || part.type === 'sheetPlate') {
      const w = part.dims.plateW ?? part.dims.b;
      const h = part.dims.plateH ?? part.dims.h;
      return w * h * part.dims.s * 1e-9 * STEEL_DENSITY_KG_M3;
    }
    const p = part.profileId ? findProfile(part.profileId) : undefined;
    if (p) return (p.kgPerM * part.length) / 1000;
    const outer = part.dims.h * part.dims.b;
    const inner = Math.max(part.dims.h - 2 * part.dims.s, 0) * Math.max(part.dims.b - 2 * part.dims.s, 0);
    return Math.max(outer - inner, 1) * part.length * 1e-9 * STEEL_DENSITY_KG_M3;
  }
  if (part.type === 'slat') return slatMassKg(part.dims.b, part.dims.s, part.length);
  if (part.type === 'mattress') return 0; // масса матраса считается по площади в спецификации
  return part.massKg;
}

export function partEuler(part: Part): THREE.Euler {
  return new THREE.Euler(
    THREE.MathUtils.degToRad(part.rotation[0]),
    THREE.MathUtils.degToRad(part.rotation[1]),
    THREE.MathUtils.degToRad(part.rotation[2]),
    'XYZ',
  );
}

export function partQuaternion(part: Part): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(partEuler(part));
}

export function partMatrix(part: Part, position?: THREE.Vector3, quaternion?: THREE.Quaternion): THREE.Matrix4 {
  const pos = position ?? new THREE.Vector3(...part.position);
  const q = quaternion ?? partQuaternion(part);
  return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
}

/** Мировые координаты центра отверстия и его нормаль в референсном состоянии */
export function holeWorld(part: Part, hole: Hole): { point: THREE.Vector3; normal: THREE.Vector3 } {
  const m = partMatrix(part);
  const point = new THREE.Vector3(...hole.p).applyMatrix4(m);
  const normal = new THREE.Vector3(...hole.n).transformDirection(m);
  return { point, normal };
}

/** Число знаков и мм-строка */
export function fmtMm(v: number): string {
  return `${v.toFixed(1)} мм`;
}
