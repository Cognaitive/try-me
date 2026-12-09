import * as THREE from "three";

/**
 * Stand a generated watch up in the orbit viewer.
 * The thinnest axis faces the camera (+Z) when it is clearly flatter than the
 * other two. The longest axis goes up (+Y) when it is clearly longer.
 * Axes that are already close stay put, so a model Tripo already framed
 * front-on is left alone. Call this with the parent group at identity.
 */
export function orientGeneratedWatch(model: THREE.Object3D) {
  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.scale.set(1, 1, 1);
  model.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const dims = [size.x, size.y, size.z];
  const localAxes = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  ];
  const [thinI, midI, longI] = [0, 1, 2].sort((a, b) => dims[a] - dims[b]);

  const thinClearly = dims[thinI] < dims[midI] * 0.8;
  const longClearly = dims[longI] > dims[midI] * 1.15;

  let face = thinClearly ? localAxes[thinI].clone() : new THREE.Vector3(0, 0, 1);
  let up = longClearly ? localAxes[longI].clone() : new THREE.Vector3(0, 1, 0);

  if (Math.abs(up.dot(face)) > 0.9) {
    up = Math.abs(face.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  }

  const right = new THREE.Vector3().crossVectors(up, face);
  if (right.lengthSq() < 1e-8) {
    model.position.set(-center.x, -center.y, -center.z);
    return;
  }

  right.normalize();
  up.normalize();
  face = new THREE.Vector3().crossVectors(right, up).normalize();

  const fromLocal = new THREE.Matrix4().makeBasis(right, up, face);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(fromLocal.transpose());

  model.quaternion.copy(quaternion);
  center.applyQuaternion(quaternion);
  model.position.copy(center.negate());
  model.updateMatrixWorld(true);
}
