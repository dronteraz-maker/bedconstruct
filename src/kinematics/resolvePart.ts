import * as THREE from 'three';
import type { KinematicParams, Part, Vec3, EulerDeg } from '../model/types';
import { backPointWorld, quatFromAxisAngleDeg, quatFromEulerDeg, quatMul, eulerDegFromQuat, solvePose, type Pose } from './pose';

export interface ResolvedTransform {
  position: Vec3;
  rotation: EulerDeg;
  quaternion: THREE.Quaternion;
}

/** Resolve a part's world transform for an animation progress value. */
export function resolvePartTransform(part: Part, e: number, k: KinematicParams, pose?: Pose): ResolvedTransform {
  const p = pose ?? solvePose(e, k);
  if (part.kinematic === 'seat') {
    const delta = p.seatCenterZ - k.zRefSeat;
    const position: Vec3 = [part.position[0], part.position[1], part.position[2] + delta];
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((part.rotation[0] * Math.PI) / 180, (part.rotation[1] * Math.PI) / 180, (part.rotation[2] * Math.PI) / 180, 'XYZ'),
    );
    return { position, rotation: part.rotation, quaternion: q };
  }
  if (part.kinematic === 'back') {
    const position = backPointWorld(part.position, p, k);
    const qRef = quatFromEulerDeg(part.rotation);
    const qDelta = quatFromAxisAngleDeg([1, 0, 0], p.thetaDeg - k.thetaOpen);
    const qWorld = quatMul(qDelta, qRef);
    const rotation = eulerDegFromQuat(qWorld);
    const quaternion = new THREE.Quaternion(qWorld[0], qWorld[1], qWorld[2], qWorld[3]);
    return { position, rotation, quaternion };
  }
  if (part.kinematic === 'link') {
    const x = part.position[0];
    const z = (p.pinA[0] + p.pinB[0]) / 2;
    const y = (p.pinA[1] + p.pinB[1]) / 2;
    const angle = Math.atan2(p.pinB[0] - p.pinA[0], p.pinB[1] - p.pinA[1]);
    const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle);
    const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const q = qX.multiply(qY);
    return {
      position: [x, y, z],
      rotation: [angle * 180 / Math.PI, 90, 0],
      quaternion: q,
    };
  }
  if (part.kinematic === 'pinB') {
    const point = part.id.includes('-B-') ? p.pinB : p.pinA;
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, 0, (part.rotation[2] * Math.PI) / 180, 'XYZ'),
    );
    return {
      position: [part.position[0], point[1], point[0]],
      rotation: [0, 0, part.rotation[2]],
      quaternion: q,
    };
  }
  if (part.kinematic === 'axle') {
    // Ось/подшипники едут вместе с роликом по вертикальной направляющей.
    const position: Vec3 = [part.position[0], p.bearing[1], p.bearing[0]];
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((part.rotation[0] * Math.PI) / 180, (part.rotation[1] * Math.PI) / 180, (part.rotation[2] * Math.PI) / 180, 'XYZ'),
    );
    return { position, rotation: part.rotation, quaternion: q };
  }
  return {
    position: part.position,
    rotation: part.rotation,
    quaternion: new THREE.Quaternion().setFromEuler(
      new THREE.Euler((part.rotation[0] * Math.PI) / 180, (part.rotation[1] * Math.PI) / 180, (part.rotation[2] * Math.PI) / 180, 'XYZ'),
    ),
  };
}

/** Rigid transform helper, useful for BVH and matrix-based geometry. */
export function resolvedMatrix(part: Part, e: number, k: KinematicParams, pose?: Pose): THREE.Matrix4 {
  const t = resolvePartTransform(part, e, k, pose);
  return new THREE.Matrix4().compose(new THREE.Vector3(...t.position), t.quaternion, new THREE.Vector3(1, 1, 1));
}
