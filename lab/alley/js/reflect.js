/* Planar reflection for the (nearly flat) wet road, y = 0.
   Renders the scene from a mirrored camera into a half-res HDR target and exposes a
   world-space texture matrix so any material can sample it (puddles, wet film, streaks). */
import * as THREE from "three";

export const NO_REFLECT_LAYER = 3; // objects that should not appear in the reflection (the road itself)

export class PlanarReflection {
  constructor(renderer, { scale = 0.5, clipBias = 0.003 } = {}) {
    this.scale = scale;
    this.clipBias = clipBias;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x * scale, size.y * scale, {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    this.camera = new THREE.PerspectiveCamera();
    this.textureMatrix = new THREE.Matrix4();
    this._plane = new THREE.Plane();
    this._clip = new THREE.Vector4();
    this._q = new THREE.Vector4();
  }

  setSize(w, h) {
    this.target.setSize(Math.max(1, w * this.scale), Math.max(1, h * this.scale));
  }

  update(renderer, scene, camera) {
    const vc = this.camera;
    const normal = new THREE.Vector3(0, 1, 0);
    const camPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y <= 0) return;

    // Mirror position, look direction and up vector about the plane.
    const view = new THREE.Vector3(camPos.x, -camPos.y, camPos.z);
    const rot = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(camPos);
    const target = new THREE.Vector3(look.x, -look.y, look.z);
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot);
    up.y = -up.y;

    vc.position.copy(view);
    vc.up.copy(up);
    vc.lookAt(target);
    vc.far = camera.far;
    vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    vc.layers.mask = camera.layers.mask & ~(1 << NO_REFLECT_LAYER);

    // World-space texture matrix: bias * proj * view
    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);

    // Oblique near plane = the mirror plane (Lengyel), so nothing below the road leaks in.
    this._plane.setFromNormalAndCoplanarPoint(normal, new THREE.Vector3());
    this._plane.applyMatrix4(vc.matrixWorldInverse);
    const c = this._clip.set(this._plane.normal.x, this._plane.normal.y, this._plane.normal.z, this._plane.constant);
    const pm = vc.projectionMatrix;
    const q = this._q;
    q.x = (Math.sign(c.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(c.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0;
    q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    c.multiplyScalar(2.0 / c.dot(q));
    pm.elements[2] = c.x;
    pm.elements[6] = c.y;
    pm.elements[10] = c.z + 1.0 - this.clipBias;
    pm.elements[14] = c.w;

    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false; // reuse this frame's shadow maps
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.setRenderTarget(prevTarget);
  }
}
