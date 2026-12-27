/** Draws the quads of vfx-quads.ts in one instanced draw call, plus the arrows (real meshes). */
import * as THREE from 'three';
import { buildArrow } from '../../../../shared/character-viewer/bow-shot';
import { ATLAS_COLUMNS, ATLAS_ROWS, drawAtlas, tileIndex } from './vfx-atlas';
import { ARROW_SCALE, VFX_MAX_QUADS, type VfxFrame, type VfxQuad } from './vfx-quads';

const VERTEX = /* glsl */`
attribute vec4 aColor; attribute vec2 aTile; attribute float aAdd;
varying vec2 vUv; varying vec4 vColor; varying float vAdd;
void main() {
  // Half a texel in: neighbouring tiles never bleed.
  vUv = (aTile + uv * 0.96875 + 0.015625) / vec2(${ATLAS_COLUMNS}.0, ${ATLAS_ROWS}.0);
  vColor = aColor; vAdd = aAdd;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
/** Premultiplied output: alpha says how much of the background stays, so one blend mode covers solid and glowing quads. */
const FRAGMENT = /* glsl */`
uniform sampler2D map;
varying vec2 vUv; varying vec4 vColor; varying float vAdd;
void main() {
  vec4 texel = texture2D(map, vUv);
  float a = texel.a * vColor.a;
  if (a < 0.02) discard;
  gl_FragColor = vec4(texel.rgb * vColor.rgb, 1.0);
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vAdd));
}`;

export class VfxLayer {
  readonly group = new THREE.Group();
  private readonly texture: THREE.CanvasTexture;
  private readonly geometry = new THREE.PlaneGeometry(1, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.InstancedMesh;
  private readonly color: THREE.InstancedBufferAttribute;
  private readonly tile: THREE.InstancedBufferAttribute;
  private readonly add: THREE.InstancedBufferAttribute;
  private readonly arrows: THREE.Object3D[] = [];
  private readonly colors = new Map<string, [number, number, number]>();
  private readonly m = new THREE.Matrix4();
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3(); private readonly back = new THREE.Vector3();
  private readonly x = new THREE.Vector3(); private readonly y = new THREE.Vector3(); private readonly n = new THREE.Vector3(); private readonly p = new THREE.Vector3();

  constructor(private readonly maxQuads = VFX_MAX_QUADS, renderOrder = 18) {
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(maxQuads * 4), 4);
    this.tile = new THREE.InstancedBufferAttribute(new Float32Array(maxQuads * 2), 2);
    this.add = new THREE.InstancedBufferAttribute(new Float32Array(maxQuads), 1);
    this.texture = new THREE.CanvasTexture(drawAtlas());
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = true;
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.texture } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    for (const a of [this.color, this.tile, this.add]) a.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aColor', this.color); this.geometry.setAttribute('aTile', this.tile); this.geometry.setAttribute('aAdd', this.add);
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, maxQuads);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.count = 0;
    this.mesh.name = 'vfx';
    this.group.add(this.mesh);
  }

  update(frame: VfxFrame, camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(this.right, this.up, this.back);
    const n = Math.min(frame.quads.length, this.maxQuads);
    for (let i = 0; i < n; i++) this.place(i, frame.quads[i]);
    this.mesh.count = n;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.color.needsUpdate = true; this.tile.needsUpdate = true; this.add.needsUpdate = true;
    }
    while (this.arrows.length < frame.arrows.length) { const arrow = buildArrow(); this.arrows.push(arrow); this.group.add(arrow); }
    this.arrows.forEach((arrow, i) => {
      const a = frame.arrows[i];
      arrow.visible = !!a;
      if (!a) return;
      arrow.position.set(a.at.x, a.at.y, a.at.z);
      arrow.scale.setScalar(ARROW_SCALE * a.scale);
      arrow.quaternion.setFromUnitVectors(this.y.set(0, 1, 0), this.n.set(a.ahead.x - a.at.x, a.ahead.y - a.at.y, a.ahead.z - a.at.z).normalize());
    });
  }

  /** Quads on screen (tests). */
  count(): number { return this.mesh.count; }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.dispose(); this.geometry.dispose(); this.material.dispose(); this.texture.dispose();
  }

  private place(i: number, q: VfxQuad): void {
    const { x, y, n, p } = this;
    if (q.flat) { x.set(Math.cos(q.rot), 0, Math.sin(q.rot)); y.set(Math.sin(q.rot), 0, -Math.cos(q.rot)); n.set(0, 1, 0); }
    else if (q.axis) {
      // Width along the direction as the camera sees it.
      x.set(q.axis.x, q.axis.y, q.axis.z).normalize();
      y.crossVectors(this.back, x);
      if (y.lengthSq() < 1e-4) y.copy(this.up); else y.normalize();
      n.crossVectors(x, y);
    } else {
      const c = Math.cos(q.rot), s = Math.sin(q.rot);
      x.copy(this.right).multiplyScalar(c).addScaledVector(this.up, s);
      y.copy(this.up).multiplyScalar(c).addScaledVector(this.right, -s);
      n.copy(this.back);
    }
    p.set(q.x, q.y, q.z).addScaledVector(this.back, q.pull).addScaledVector(this.right, q.ox ?? 0).addScaledVector(this.up, q.oy ?? 0);
    this.m.makeBasis(x.multiplyScalar(q.w), y.multiplyScalar(q.h), n).setPosition(p);
    this.mesh.setMatrixAt(i, this.m);
    let rgb = this.colors.get(q.color);
    // Display colours, written to the sRGB canvas as they are (no lighting, no tone mapping).
    if (!rgb) { const c = new THREE.Color().setStyle(q.color, THREE.LinearSRGBColorSpace); rgb = [c.r, c.g, c.b]; this.colors.set(q.color, rgb); }
    this.color.setXYZW(i, rgb[0], rgb[1], rgb[2], q.alpha);
    const t = tileIndex[q.tile];
    this.tile.setXY(i, t % ATLAS_COLUMNS, ATLAS_ROWS - 1 - Math.floor(t / ATLAS_COLUMNS));
    this.add.setX(i, q.add);
  }
}
