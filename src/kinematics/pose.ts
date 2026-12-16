import type { KinematicParams, BackBox, Vec3, EulerDeg } from '../model/types';

/**
 * Кинематика пресета «Z-трансформер со смещенным шарниром (1600×2000)».
 *
 * Система координат мира: X — ширина (1600), Y — вверх, Z — от изголовья (задняя стенка
 * рундука) к переднему краю. Пол — Y = 0. Все величины в мм.
 *
 * Группы:
 *  - base — рундук + направляющие + колёса: неподвижны.
 *  - seat — рама сиденья 1600×995 с колёсами: поступательное движение вдоль Z (Y фиксирован).
 *  - back — рама спинки 1600×995 + ламели + матрас: жёсткое тело.
 *  - link — 2 пластины смещённого шарнира (тяги), шарнирно связаны с seat (ось A) и back (ось B).
 *  - axle — ось подшипников 6001 в направляющей + подшипники: фиксированный Z = zg, скользит по Y.
 *
 * Референсное состояние — разложенная кровать (θ = θ_open = 0):
 *  - центр рамы спинки: (0, yRef=115, zRefBack=832.5);
 *  - центр рамы сиденья: (0, yRef=115, zRefSeat=1847.5);
 *  - «рамочные» координаты на раме спинки: u — вдоль рамы к изголовью наклонной
 *    (в референсе мировая Z = zRefBack − u, Y = yRef + v);
 *  - на раме сиденья: a — вдоль рамы к изголовью (в референсе Z = zS + a, Y = yRef + v).
 *
 * Связи:
 *  1) Ось подшипников P (на спинке, u = uP, v = vP) скользит в вертикальной направляющей
 *     с фиксированной Z = zg (prismatic joint: Z = zg).
 *  2) Смещённый шарнир: тяга длины L соединяет ось B на спинке (u = uH, v = vH)
 *     и ось A на сиденье (a = aH, v = vSeatH). В референсе L = |A − B|.
 *     При движении длина L сохраняется (revolute-revolute link), что задаёт zS.
 *
 * Управление: параметр e ∈ [0..1] (0 — сложено, 1 — разложено). θ = lerp(θ_fold, θ_open, e).
 * Положение группы «спинка» по высоте выбирается так, чтобы минимальный зазор под самой
 * низкой точкой группы (рама + матрас) равнялся clearance(e) = lerp(clearanceFold, clearanceOpen, e):
 *  - в сложенном состоянии спинка стоит на полу (зазор 10 мм, колёса рундука Ø75 H=100);
 *  - при раскладывании спинка приподнимается на подшипниковом узле и ложится на уровень
 *    130 мм (нижняя плоскость матраса = верх ламелей/рамы сиденья), образуя ровное спальное место.
 */

export const DEG = Math.PI / 180;

/** Рамочные координаты (u,v) → мировые (Z,Y) в референсе (θ=0) */
export function uvToWorldRef(u: number, v: number, k: KinematicParams): [number, number] {
  return [k.zRefBack - u, k.yRef + v];
}

/** Мировые (Z,Y) референса → рамочные (u,v) спинки */
export function worldRefToUV(z: number, y: number, k: KinematicParams): [number, number] {
  return [k.zRefBack - z, y - k.yRef];
}

export interface Pose {
  e: number;
  thetaDeg: number;
  thetaRad: number;
  /** Центр группы «спинка» в референсной ориентации (θ=0): (Yc, Zc) */
  backCenterY: number;
  backCenterZ: number;
  /** Центр группы «сиденье»: Z (Y = yRef) */
  seatCenterZ: number;
  /** Длина тяги L */
  rodLength: number;
  /** Мировые координаты осей (Z,Y) */
  pinA: [number, number]; // ось A (сиденье)
  pinB: [number, number]; // ось B (спинка)
  bearing: [number, number]; // ось подшипников (Z=zg, Y)
  /** Угол тяги A→B в плоскости ZY, рад */
  rodAngle: number;
  /** Невязка длины тяги, мм (должна быть ~0) */
  rodError: number;
  feasible: boolean;
  /** Минимальная высота спинки/матраса в текущей позе */
  minY: number;
  /** Габарит по Z */
  maxZ: number;
}

/**
 * Вычисляет позу для параметра e.
 * Формулы замкнутые (без итераций):
 *  θ = θ_fold + (θ_open − θ_fold)·e
 *  Yc из клиренса: Yc = clearance(e) − min_{(u,v)∈box}[ v·cosθ + u·sinθ ]
 *  Zc из условия Z(подшипника) = zg: Zc = zg − vP·sinθ + uP·cosθ
 *  Ось B (спинка): B = (Zc + vH·sinθ − uH·cosθ, Yc + vH·cosθ + uH·sinθ)
 *  Ось A (сиденье): A = (zS + aH, yRef + vSeatH)
 *  |AB| = L → zS = Z_A_from_B − sqrt(L² − (yB − yA)²) − aH,  где Z_A_from_B = zB − ...
 *  Точнее: zS = zB + (−dz) − aH, где dz = sqrt(L² − (yB − yA)²) (A левее B по Z).
 */
export function solvePose(eRaw: number, k: KinematicParams): Pose {
  const e = Math.min(1, Math.max(0, eRaw));
  const thetaDeg = k.thetaFold + (k.thetaOpen - k.thetaFold) * e;
  const th = thetaDeg * DEG;
  const c = Math.cos(th);
  const s = Math.sin(th);

  const clearance = k.clearanceFold + (k.clearanceOpen - k.clearanceFold) * e;
  const b = k.backBox;
  let minY = Infinity;
  for (const u of [b.uMin, b.uMax]) {
    for (const v of [b.vMin, b.vMax]) {
      const y = v * c + u * s;
      if (y < minY) minY = y;
    }
  }
  const Yc = clearance - minY;
  const Zc = k.zg - k.vP * s + k.uP * c;

  // Ось подшипников на спинке:
  const yP = Yc + k.vP * c + k.uP * s;

  // Ось B на спинке (мировая):
  const yB = Yc + k.vH * c + k.uH * s;
  const zB = Zc + k.vH * s - k.uH * c;

  // Длина тяги в референсе (θ=θ_open):
  const thO = k.thetaOpen * DEG;
  const cO = Math.cos(thO);
  const sO = Math.sin(thO);
  // В референсе: центр спинки (yRef, zRefBack), Yc=clearanceOpen−minY(θ_open)
  let minYO = Infinity;
  for (const u of [b.uMin, b.uMax]) {
    for (const v of [b.vMin, b.vMax]) {
      const y = v * cO + u * sO;
      if (y < minYO) minYO = y;
    }
  }
  const YcO = k.clearanceOpen - minYO;
  const ZcO = k.zg - k.vP * sO + k.uP * cO;
  const yBO = YcO + k.vH * cO + k.uH * sO;
  const zBO = ZcO + k.vH * sO - k.uH * cO;
  const yA = k.yRef + k.vSeatH;
  const L = Math.hypot(zBO - (k.zRefSeat + k.aH), yBO - yA);

  const dy = yA - yB;
  const feasible = Math.abs(dy) <= L - 0.01;
  const dz = feasible ? Math.sqrt(Math.max(L * L - dy * dy, 0)) : 0;
  // Ось A = (zS + aH, yA); |zS + aH − zB| = dz, причём ось A ближе к переднему краю (zS > zB)
  const zS = zB + dz - k.aH;
  const zA = zS + k.aH;
  const rodError = Math.hypot(zA - zB, yA - yB) - L;
  const rodAngle = Math.atan2(yA - yB, zA - zB);

  return {
    e,
    thetaDeg,
    thetaRad: th,
    backCenterY: Yc,
    backCenterZ: Zc,
    seatCenterZ: zS,
    rodLength: L,
    pinA: [zA, yA],
    pinB: [zB, yB],
    bearing: [k.zg, yP],
    rodAngle,
    rodError,
    feasible,
    minY: clearance,
    maxZ: zS + 497.5,
  };
}

/**
 * Преобразование точки группы «спинка» из референсного положения (θ=θ_open)
 * в текущую позу: поворот вокруг оси X на (θ − θ_open) относительно оси вращения,
 * проходящей через (zRefBack, yRef) в референсе, и перенос её в (Zc, Yc).
 */
export function backPointWorld(
  refPoint: Vec3,
  pose: Pose,
  k: KinematicParams,
): Vec3 {
  const dth = (pose.thetaDeg - k.thetaOpen) * DEG;
  const c = Math.cos(dth);
  const s = Math.sin(dth);
  const ry = refPoint[1] - k.yRef;
  const rz = refPoint[2] - k.zRefBack;
  return [refPoint[0], pose.backCenterY + ry * c - rz * s, pose.backCenterZ + ry * s + rz * c];
}

/** Обратное преобразование для точки спинки */
export function backPointRef(world: Vec3, pose: Pose, k: KinematicParams): Vec3 {
  const dth = -(pose.thetaDeg - k.thetaOpen) * DEG;
  const c = Math.cos(dth);
  const s = Math.sin(dth);
  const ry = world[1] - pose.backCenterY;
  const rz = world[2] - pose.backCenterZ;
  return [world[0], k.yRef + ry * c - rz * s, k.zRefBack + ry * s + rz * c];
}

/** Поворот (Euler XYZ, град) детали группы «спинка»: к референсному повороту добавляется поворот вокруг X */
export function backEuler(refRot: EulerDeg, pose: Pose, k: KinematicParams): EulerDeg {
  // Поворот вокруг X на dθ = θ − θ_open. Референсный поворот деталей спинки имеет вид [rx, 0, 0]
  // либо [rx, 0, 0] с доп. поворотами вокруг Z/Y (ламели, матрас).
  // Для корректного преобразования используем композицию кватернионов: q_ref * q_rotX.
  const dthDeg = pose.thetaDeg - k.thetaOpen;
  const qRef = quatFromEulerDeg(refRot);
  const qX = quatFromAxisAngleDeg([1, 0, 0], dthDeg);
  const q = quatMul(qRef, qX);
  return eulerDegFromQuat(q);
}

/** Сиденье: только перенос вдоль Z */
export function seatPointWorld(refPoint: Vec3, pose: Pose, k: KinematicParams): Vec3 {
  return [refPoint[0], refPoint[1], refPoint[2] + (pose.seatCenterZ - k.zRefSeat)];
}

// ──────────────────── кватернионы (Y-вверх, правая система, порядок Euler 'XYZ') ────────────────────

export type Quat = [number, number, number, number]; // x, y, z, w

export function quatFromAxisAngleDeg(axis: Vec3, deg: number): Quat {
  const h = (deg * DEG) / 2;
  const s = Math.sin(h);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
}

export function quatFromEulerDeg(e: EulerDeg): Quat {
  const qx = quatFromAxisAngleDeg([1, 0, 0], e[0]);
  const qy = quatFromAxisAngleDeg([0, 1, 0], e[1]);
  const qz = quatFromAxisAngleDeg([0, 0, 1], e[2]);
  // THREE.Euler 'XYZ' — внутренние повороты, итоговый кватернион: qx * qy * qz
  return quatMul(quatMul(qx, qy), qz);
}

export function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function eulerDegFromQuat(q: Quat): EulerDeg {
  const [x, y, z, w] = q;
  const m11 = 1 - 2 * (y * y + z * z);
  const m12 = 2 * (x * y - z * w);
  const m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z);
  const m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w);
  const m33 = 1 - 2 * (x * x + y * y);
  const signY = m12 * 0; // unused
  void signY;
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  let ex: number;
  let ez: number;
  if (Math.abs(Math.cos(ey)) > 1e-6) {
    ex = Math.atan2(-m23, m33);
    ez = Math.atan2(-m12, m11);
  } else {
    ex = Math.atan2(m32, m22);
    ez = 0;
  }
  const R = 180 / Math.PI;
  return [ex * R, ey * R, ez * R];
}

export function lerpEuler(a: EulerDeg, b: EulerDeg, t: number): EulerDeg {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
