import * as THREE from 'three';

// OpenCV camera coordinates: right/down/forward. Three.js: right/up/back.
export class SceneView {
  constructor(camera, group) {
    this.camera = camera; this.group = group;
    this.pivot = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.rotationPivot = new THREE.Vector3();
    this.calibration = null; this.initial = null;
  }
  setInitial(metadata, bounds) {
    const camera = this.camera;
    const extent = bounds.isEmpty() ? 1 : Math.max(.01, bounds.getSize(new THREE.Vector3()).length());
    if (metadata) {
      const pose = new THREE.Matrix4().set(...metadata.c2w.flat());
      camera.position.setFromMatrixPosition(pose);
      const basis = pose.clone().multiply(new THREE.Matrix4().makeScale(1, -1, -1));
      camera.quaternion.setFromRotationMatrix(basis);
      this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      this.pivot.fromArray(metadata.orbit_center);
      this.calibration = metadata;
    } else {
      this.pivot.copy(bounds.isEmpty() ? new THREE.Vector3() : bounds.getCenter(new THREE.Vector3()));
      camera.position.copy(this.pivot).add(new THREE.Vector3(0, -.2 * extent, -extent * 1.2));
      camera.up.set(0, -1, 0); camera.lookAt(this.pivot); this.up.copy(camera.up);
      this.calibration = null;
    }
    camera.up.copy(this.up);
    camera.near = Math.max(.00001, Math.min(extent, camera.position.distanceTo(this.pivot)) / 10000);
    camera.far = Math.max(100, extent * 100, camera.position.distanceTo(this.pivot) * 100);
    this.rotationPivot.copy(this.pivot);
    this.initial = {position:camera.position.clone(), quaternion:camera.quaternion.clone(), pivot:this.pivot.clone()};
    this.rotateScene(0, 0, 0);
  }
  resize(width, height) {
    const camera = this.camera;
    camera.aspect = width / height;
    if (!this.calibration) { camera.updateProjectionMatrix(); return; }
    const [h, w] = this.calibration.image_hw;
    const [fx, fy, cx, cy] = this.calibration.intrinsics;
    const scale = Math.min(width / w, height / h);
    const centerX = cx * scale + (width - w * scale) / 2;
    const centerY = cy * scale + (height - h * scale) / 2;
    const near = camera.near;
    camera.projectionMatrix.makePerspective(-centerX / (fx * scale) * near, (width - centerX) / (fx * scale) * near,
      centerY / (fy * scale) * near, -(height - centerY) / (fy * scale) * near, near, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  orbit(dx, dy) {
    const horizontal = new THREE.Quaternion().setFromAxisAngle(this.up, -dx * .006);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).applyQuaternion(horizontal);
    const vertical = new THREE.Quaternion().setFromAxisAngle(right, -dy * .006);
    const delta = vertical.multiply(horizontal);
    this.camera.position.sub(this.pivot).applyQuaternion(delta).add(this.pivot);
    this.camera.quaternion.premultiply(delta).normalize();
  }
  zoom(delta) {
    const offset = this.camera.position.clone().sub(this.pivot);
    const distance = offset.length();
    if (distance) this.camera.position.copy(this.pivot).add(offset.multiplyScalar(
      Math.max(.001, Math.min(this.camera.far / 2, distance * Math.exp(delta * .001))) / distance));
  }
  pan(dx, dy, width, height) {
    const distance = this.camera.position.distanceTo(this.pivot);
    const projection = this.camera.projectionMatrix.elements;
    const offset = new THREE.Vector3(-2 * dx * distance / (width * projection[0]),
      2 * dy * distance / (height * projection[5]), 0).applyQuaternion(this.camera.quaternion);
    this.camera.position.add(offset); this.pivot.add(offset);
  }
  recenter(point) {
    if (!point || !Number.isFinite(point.lengthSq())) return;
    this.pivot.copy(point);
    // Keep the eye in place and point its optical axis at the new target.
    this.camera.up.copy(this.up); this.camera.lookAt(this.pivot);
  }
  rotateScene(x, y, z) {
    this.group.rotation.set(...[x, y, z].map(THREE.MathUtils.degToRad), 'XYZ');
    this.group.position.copy(this.rotationPivot).sub(this.rotationPivot.clone().applyQuaternion(this.group.quaternion));
    this.group.updateMatrixWorld(true);
  }
  reset() {
    if (!this.initial) return;
    this.camera.position.copy(this.initial.position); this.camera.quaternion.copy(this.initial.quaternion);
    this.pivot.copy(this.initial.pivot);
  }
}
