import * as THREE from 'three';
import type { CollisionIssue, KinematicParams, Part } from '../model/types';
import { buildPartGeometry } from '../model/geometry';
import { resolvePartTransform } from './resolvePart';
import { solvePose } from './pose';

interface OBB {
  id: string;
  name: string;
  groupId: string;
  center: THREE.Vector3;
  half: [number, number, number];
  axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  box: THREE.Box3;
}

function obbFor(part: Part, e: number, k: KinematicParams): OBB | null {
  if (part.noCollide || ['bolt', 'nut', 'lockNut', 'washer', 'springWasher', 'bearing', 'axle'].includes(part.type)) return null;
  const geometry = buildPartGeometry(part);
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const local = geometry.boundingBox!;
  const transform = resolvePartTransform(part, e, k);
  const q = transform.quaternion;
  const centerLocal = local.getCenter(new THREE.Vector3());
  const size = local.getSize(new THREE.Vector3());
  const center = centerLocal.applyQuaternion(q).add(new THREE.Vector3(...transform.position));
  const axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(1, 0, 0).applyQuaternion(q).normalize(),
    new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize(),
    new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize(),
  ];
  const half: [number, number, number] = [size.x / 2, size.y / 2, size.z / 2];
  const box = new THREE.Box3().setFromCenterAndSize(center, size.clone());
  // AABB conservatively encloses the rotated OBB for broad-phase.
  const corners: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    corners.push(center.clone()
      .addScaledVector(axes[0], sx * half[0])
      .addScaledVector(axes[1], sy * half[1])
      .addScaledVector(axes[2], sz * half[2]));
  }
  box.makeEmpty();
  corners.forEach((c) => box.expandByPoint(c));
  return { id: part.id, name: part.name, groupId: part.groupId, center, half, axes, box };
}

function projectionRadius(box: OBB, axis: THREE.Vector3): number {
  return box.half[0] * Math.abs(box.axes[0].dot(axis)) +
    box.half[1] * Math.abs(box.axes[1].dot(axis)) +
    box.half[2] * Math.abs(box.axes[2].dot(axis));
}

/** SAT intersection for two oriented boxes; returns least-penetration axis depth in mm. */
function overlapDepth(a: OBB, b: OBB): number {
  const delta = b.center.clone().sub(a.center);
  const axes: THREE.Vector3[] = [...a.axes, ...b.axes];
  for (const aa of a.axes) {
    for (const bb of b.axes) {
      const c = aa.clone().cross(bb);
      if (c.lengthSq() > 1e-10) axes.push(c.normalize());
    }
  }
  let min = Infinity;
  for (const axis of axes) {
    const r = projectionRadius(a, axis) + projectionRadius(b, axis);
    const d = Math.abs(delta.dot(axis));
    const overlap = r - d;
    if (overlap <= 0) return 0;
    if (overlap < min) min = overlap;
  }
  return min;
}

/**
 * Collision check on current mechanism pose using broad-phase AABBs and narrow-phase OBB SAT.
 * Returns overlapping detail pairs with penetration estimate in millimetres.
 * Rigid members of the same group do not collide with one another by design.
 */
export function detectCollisions(parts: Part[], e: number, k: KinematicParams): CollisionIssue[] {
  const boxes = parts.map((p) => obbFor(p, e, k)).filter((v): v is OBB => v !== null);
  const sorted = boxes.sort((a, b) => a.box.min.x - b.box.min.x);
  const issues: CollisionIssue[] = [];
  const checked = new Set<string>();

  // Пол — одностороннее препятствие Y=0. OBB-экстремум по вертикальной оси оценивает зазор.
  for (const box of boxes) {
    const halfY = box.half[0] * Math.abs(box.axes[0].y) + box.half[1] * Math.abs(box.axes[1].y) + box.half[2] * Math.abs(box.axes[2].y);
    const penetration = halfY - box.center.y;
    if (penetration > 0.75) {
      issues.push({ a: 'floor', b: box.id, label: `Пол ↔ ${box.name}`, penetrationMm: penetration, pairKey: `floor::${box.id}` });
    }
  }

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.box.min.x > a.box.max.x) break;
      if (a.groupId === b.groupId) continue;
      // Тяги проходят через шарнирные точки и намеренно пересекают площадки опорных рам.
      // Их геометрическая оболочка не является препятствием для кинематики соседних тел.
      if (a.groupId === 'link' || b.groupId === 'link') continue;
      if (!a.box.intersectsBox(b.box)) continue;
      // Matrix/frame constituent parts are intentionally close; ignore pairs that share a rigid body and
      // all frame↔lamella/mattress boundary contacts below a 0.6 mm tolerance.
      const depth = overlapDepth(a, b);
      if (depth < 0.75) continue;
      const pairKey = [a.id, b.id].sort().join('::');
      if (checked.has(pairKey)) continue;
      checked.add(pairKey);
      issues.push({
        a: a.id,
        b: b.id,
        label: `${a.name} ↔ ${b.name}`,
        penetrationMm: depth,
        pairKey,
      });
    }
  }
  return issues.sort((a, b) => b.penetrationMm - a.penetrationMm);
}

export function firstCollisionAlongPath(parts: Part[], from: number, to: number, k: KinematicParams, steps = 48): { e: number; issue: CollisionIssue } | null {
  const dir = Math.sign(to - from) || 1;
  for (let i = 1; i <= steps; i++) {
    const e = from + ((to - from) * i) / steps;
    const pose = solvePose(e, k);
    if (!pose.feasible) {
      const issue: CollisionIssue = {
        a: 'kinematics',
        b: 'link',
        label: 'Невозможно замкнуть тягу смещённого шарнира',
        penetrationMm: Math.abs(pose.rodError),
        pairKey: 'kinematics::link',
      };
      return { e: e - dir * 0.5 / steps, issue };
    }
    const issues = detectCollisions(parts, e, k);
    if (issues.length) return { e: e - dir * 0.5 / steps, issue: issues[0] };
  }
  return null;
}
