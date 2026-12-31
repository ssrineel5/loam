import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { EffectComposer } from "postprocessing";
import type { Model } from "./care";
import specJson from "./spec.json";

type Spec = { rim: number; soil: number; bottom: number; profile: number[]; width: number };
const SPEC = specJson as unknown as Record<Model, Spec>;
export type View = { az: number; el: number; dist: number; ty: number; sx?: number; sy?: number };
type Uni = Record<string, THREE.IUniform>;
type Built = { group: THREE.Group; roots: THREE.Group; uni: Uni; soilMat: THREE.MeshStandardMaterial; potMat: THREE.MeshStandardMaterial };

const damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Bends foliage: uDroop pulls leaves down and out, uTime adds a light breeze. */
const BEND = `
vec3 bend(vec3 p){
  float h = max(0., p.y - uSoil); float r = length(p.xz);
  float w = smoothstep(0., .16, h + max(0., r - uRimR) * .6);
  float n = sin(p.x * 9. + p.z * 7.) * .5 + .5;
  p.y -= uDroop * w * (h * .3 + r * r * (.75 + n * .5));
  p.xz *= 1. + uDroop * w * .07;
  p.x += sin(uTime * 1.1 + p.y * 5. + p.z * 6.) * .0055 * h * uWind;
  p.z += cos(uTime * .9 + p.y * 4. + p.x * 7.) * .0045 * h * uWind;
  p.y = max(p.y, .012);
  return p;
}`;

export class World {
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(27, 1, 0.1, 40);
  private composer: EffectComposer | null = null; private wantFx = false;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private cache = new Map<Model, Promise<Built>>(); private current: Built | null = null; private model: Model | null = null;
  private spin = new THREE.Group(); private section!: THREE.Mesh; private secUni: Uni = {}; private clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 9);
  private can: THREE.Object3D | null = null; private canPivot = new THREE.Group(); private drops!: THREE.InstancedMesh; private dropT = new Float32Array(320);
  private dust!: THREE.Points; private sun!: THREE.DirectionalLight;
  private pose: View = { az: 0.3, el: 0.16, dist: 3.6, ty: 0.47, sx: 0, sy: 0 }; private goal: View = { ...this.pose };
  private val = { level: 0.7, cut: 0, droop: 0, spin: 0, pour: 0, fade: 1 }; private want = { level: 0.7, cut: 0, droop: 0, spin: 0, pour: 0 };
  private clock = new THREE.Timer(); private raf = 0; private dpr = 1; private slow = 0; private frames = 0; private acc = 0; private canvas: HTMLCanvasElement;
  private labels = new Map<HTMLElement, "top" | "low">(); private v = new THREE.Vector3(); private still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private warm = false; private warmed = false; private dead = false; private jump = true; onLoading: (b: boolean) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    const r = this.renderer; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.8; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.localClippingEnabled = true;
    this.scene.background = new THREE.Color("#0b1a13"); this.scene.fog = new THREE.Fog("#0b1a13", 6, 13);
    this.wantFx = matchMedia("(min-width: 900px) and (pointer: fine)").matches;
    this.room(); this.makeSection(); this.makeWater(); this.makeDust(); this.scene.add(this.spin);
    this.controls(); this.resize(); addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.vis);
    new HDRLoader().load("/m/env.hdr", (t) => {
      const p = new THREE.PMREMGenerator(r); t.mapping = THREE.EquirectangularReflectionMapping; this.scene.environment = p.fromEquirectangular(t).texture;
      this.scene.environmentIntensity = 0.85; this.scene.environmentRotation.y = 1.9; t.dispose(); p.dispose();
    });
    if (this.wantFx) this.fx();
    this.raf = requestAnimationFrame(this.tick);
  }

  private async fx() {
    try {
      const [P, { N8AOPostPass }] = await Promise.all([import("postprocessing"), import("n8ao")]);
      if (this.dead) return;
      const c = new P.EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
      c.addPass(new P.RenderPass(this.scene, this.camera));
      const ao = new N8AOPostPass(this.scene, this.camera); ao.configuration.aoRadius = 0.16; ao.configuration.distanceFalloff = 0.35; ao.configuration.intensity = 1.7; ao.configuration.denoiseRadius = 8; ao.configuration.halfRes = true; ao.configuration.gammaCorrection = false; ao.setQualityMode("Medium"); c.addPass(ao);
      const bloom = new P.BloomEffect({ intensity: 0.32, luminanceThreshold: 0.82, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.6 });
      c.addPass(new P.EffectPass(this.camera, bloom, new P.ToneMappingEffect({ mode: P.ToneMappingMode.NEUTRAL }), new P.VignetteEffect({ offset: 0.3, darkness: 0.4 })));
      this.renderer.toneMapping = THREE.NoToneMapping; this.composer = c; this.resize(); if (this.current) this.warm = true;
    } catch { this.composer = null; this.renderer.toneMapping = THREE.NeutralToneMapping; }
  }

  private room() {
    const tl = new THREE.TextureLoader(); const n = tl.load("/m/wall-n.webp"); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(7, 7); n.anisotropy = 8;
    const wall = new THREE.MeshStandardMaterial({ color: "#1b4433", roughness: 0.92, normalMap: n, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.1 });
    const floor = new THREE.MeshStandardMaterial({ color: "#12382a", roughness: 0.88, envMapIntensity: 0.6, normalMap: n, normalScale: new THREE.Vector2(0.18, 0.18) });
    const geo = new THREE.PlaneGeometry(26, 26);
    const f = new THREE.Mesh(geo, floor); f.rotation.x = -Math.PI / 2; f.receiveShadow = true;
    const w = new THREE.Mesh(geo, wall); w.position.set(0, 13, -2.3); w.receiveShadow = true; this.scene.add(f, w);
    const s = (this.sun = new THREE.DirectionalLight("#ffe4b8", 4.4)); s.position.set(-3.4, 3.5, 3.1); s.target.position.set(0, 0.35, -0.2); s.castShadow = true;
    const m = innerWidth < 900 ? 1536 : 2048; s.shadow.mapSize.set(m, m); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.006; s.shadow.radius = 5;
    Object.assign(s.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.2, near: 0.5, far: 11 }); this.scene.add(s, s.target);
    // An unseen window frame between the sun and the room, so light falls in panes.
    const bars = new THREE.Group(); const none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const bar = (w: number, h: number, x: number, y: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), none); b.position.set(x, y, 0); b.castShadow = true; bars.add(b); };
    for (let i = -3; i <= 3; i++) bar(0.055, 9, i * 1.02 + 0.32, 0); for (let i = -2; i <= 2; i++) bar(9, 0.055, 0, i * 1.18 + 0.5);
    bars.position.copy(s.position).multiplyScalar(0.55).add(new THREE.Vector3(0, 0.3, 0)); bars.lookAt(s.target.position); this.scene.add(bars);
    const rim = new THREE.DirectionalLight("#bfe8d2", 0.9); rim.position.set(3, 2.4, -1.6); this.scene.add(rim);
  }

  private makeSection() {
    const tl = new THREE.TextureLoader(); const map = tl.load("/m/soil.webp"); map.colorSpace = THREE.SRGBColorSpace; const nm = tl.load("/m/soil-n.webp");
    for (const t of [map, nm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    const prof = new THREE.DataTexture(new Float32Array(64), 64, 1, THREE.RedFormat, THREE.FloatType); prof.minFilter = prof.magFilter = THREE.NearestFilter;
    const u = (this.secUni = { uProf: { value: prof }, uZ: { value: 9 }, uRim: { value: 0.4 }, uSoil: { value: 0.37 }, uBottom: { value: 0.02 }, uLevel: { value: 0.7 }, uWall: { value: 0.02 }, uClay: { value: new THREE.Color("#a5583a") } });
    const mat = new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 1, normalScale: new THREE.Vector2(1.5, 1.5), envMapIntensity: 0.8 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vS;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS = position.xy + vec2(0., .6);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec2 vS; uniform sampler2D uProf; uniform float uZ,uRim,uSoil,uBottom,uLevel,uWall; uniform vec3 uClay; float wetK; float clayK;
float prof(float y){ float t = clamp(y / uRim, 0., 1.) * 63.; float i = floor(t); return mix(texture2D(uProf, vec2((i + .5) / 64., .5)).r, texture2D(uProf, vec2((min(i + 1., 63.) + .5) / 64., .5)).r, t - i); }`)
        .replace("#include <map_fragment>", `
float R = prof(vS.y); float d2 = vS.x * vS.x + uZ * uZ; if (vS.y < .002 || vS.y > uRim || d2 > R * R) discard;
float inner = R - uWall; vec4 tx = texture2D(map, vS * 3.4); vec4 tb = texture2D(map, vS * .9 + .3); float n = tb.g + tx.r * .5;
clayK = (vS.y < uBottom || d2 > inner * inner) ? 1. : 0.;
if (clayK < .5 && vS.y > uSoil + (tx.r - .4) * .03) discard;
float line = mix(uBottom - .05, uSoil + .05, uLevel) + (n - .35) * .09;
wetK = (1. - clayK) * (1. - smoothstep(line - .045, line + .035, vS.y));
vec3 dry = tx.rgb * 2.1 + .05; vec3 wet = tx.rgb * vec3(.62, .58, .6) + .006;
float edge = smoothstep(0., .05, inner - sqrt(d2)); 
diffuseColor.rgb = mix(mix(dry, wet, wetK) * mix(.55, 1., edge), uClay * (.75 + tx.r * .5), clayK);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(1., .36, wetK);")
        .replace("#include <normal_fragment_maps>", "vec3 mapN = texture2D(normalMap, vS * 3.4).xyz * 2. - 1.; mapN.xy *= normalScale * (1. - clayK * .85); normal = normalize(tbn * mapN);");
    };
    this.section = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), mat); this.section.position.y = 0.6; this.section.visible = false; this.section.receiveShadow = true; this.scene.add(this.section);
  }

  private makeWater() {
    const m = new THREE.MeshPhysicalMaterial({ color: "#dff3ea", roughness: 0.02, transparent: true, opacity: 0.42, envMapIntensity: 2.6, depthWrite: false });
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0023, 6, 5), m, this.dropT.length); this.drops.frustumCulled = false; this.drops.visible = false;
    for (let i = 0; i < this.dropT.length; i++) this.dropT[i] = Math.random(); this.scene.add(this.drops, this.canPivot); this.canPivot.visible = false;
  }
  private async loadCan() {
    if (this.can) return;
    const g = await this.gltf.loadAsync("/m/can.glb"); const c = g.scene; c.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    c.rotation.y = -Math.PI / 2; c.scale.setScalar(1.25); c.position.set(0.345, -0.2, 0); this.can = c; this.canPivot.add(c);
  }
  private makeDust() {
    const n = 90, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - 0.5) * 3.4; a[i * 3 + 1] = Math.random() * 1.9; a[i * 3 + 2] = (Math.random() - 0.3) * 2; }
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(a, 3));
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffe9bf", size: 0.0065, transparent: true, opacity: 0.4, depthWrite: false })); this.scene.add(this.dust);
  }

  private build(k: Model): Promise<Built> {
    const hit = this.cache.get(k); if (hit) return hit;
    const job = this.gltf.loadAsync(`/m/${k}.glb`).then(async (g) => {
      const s = SPEC[k], group = new THREE.Group(), roots = new THREE.Group(); g.scene.updateMatrixWorld(true);
      const uni: Uni = { uSoil: { value: s.soil }, uRimR: { value: s.profile[63] }, uDroop: { value: 0 }, uTime: { value: 0 }, uWind: { value: this.still ? 0 : 1 }, uZ: { value: 9 } };
      let soilMat!: THREE.MeshStandardMaterial, potMat!: THREE.MeshStandardMaterial;
      const meshes: THREE.Mesh[] = []; g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      for (const m of meshes) {
        const part = /^(pot|soil|plant)/.exec(m.name + " " + (m.parent?.name ?? ""))?.[1] ?? /(pot|soil|plant)$/.exec(m.parent?.name ?? "")?.[1] ?? "plant";
        // Unpack the compressed positions so every part shares one space, measured in pot units.
        const src = m.geometry.getAttribute("position"), pos = new Float32Array(src.count * 3); for (let i = 0; i < src.count; i++) { this.v.fromBufferAttribute(src, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3); }
        const nsrc = m.geometry.getAttribute("normal"), nor = new Float32Array(nsrc.count * 3), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld); for (let i = 0; i < nsrc.count; i++) { this.v.fromBufferAttribute(nsrc, i).applyMatrix3(nm).normalize().toArray(nor, i * 3); }
        const geo = m.geometry.clone(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); geo.computeBoundingSphere();
        const mat = (m.material as THREE.MeshStandardMaterial).clone(); if (mat.map) mat.map.anisotropy = 8;
        const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true;
        if (part === "plant") {
          mesh.frustumCulled = false; mat.side = THREE.DoubleSide; const cutout = mat.alphaTest > 0 || mat.transparent; if (cutout) { mat.alphaTest = 0.45; mat.transparent = false; mat.depthWrite = true; } this.foliage(mat, uni, !/bark/.test(mat.name));
          const d = new THREE.MeshDepthMaterial({ map: cutout ? mat.map : null, alphaTest: cutout ? 0.45 : 0, side: THREE.DoubleSide }); this.foliage(d, uni, false); mesh.customDepthMaterial = d;
        } else { mat.side = THREE.DoubleSide; mat.clippingPlanes = [this.clip]; if (part === "soil") soilMat = mat; else potMat = mat; }
        group.add(mesh);
      }
      this.makeRoots(s, roots, k);
      // Send textures to the graphics card one frame at a time, so switching plants never stutters.
      const seen = new Set<THREE.Texture>(); for (const m of meshes) { const q = m.material as THREE.MeshStandardMaterial; for (const x of [q.map, q.normalMap, q.roughnessMap, q.metalnessMap, q.aoMap]) if (x) seen.add(x); }
      for (const x of seen) { this.renderer.initTexture(x); if (!document.hidden) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); }
      return { group, roots, uni, soilMat, potMat };
    });
    job.catch(() => this.cache.delete(k)); this.cache.set(k, job); return job;
  }

  private foliage(mat: THREE.Material, u: Uni, glow: boolean) {
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uSoil,uRimR,uDroop,uTime,uWind; varying vec3 vP;${BEND}`).replace("#include <begin_vertex>", "vec3 transformed = bend(position); vP = position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vP; uniform float uSoil,uRimR,uZ;")
        // Hide buried stems when the pot is open.
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (uZ < 1. && vP.y < uSoil + .004 && length(vP.xz) < uRimR) discard;");
      if (glow) s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  // Sunlight passing through thin leaves from behind.
  float through = max(0., -dot(normal, directionalLights[0].direction)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.25, .5) * directionalLights[0].color * through * .16;
#endif`);
    };
    mat.customProgramCacheKey = () => `leaf-${glow}`;
  }

  private makeRoots(s: Spec, g: THREE.Group, k: Model) {
    let seed = k.length * 97 + 13; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const mat = new THREE.MeshStandardMaterial({ color: "#a98f66", roughness: 0.95 }); const inner = (y: number) => s.profile[clamp(Math.round((y / s.rim) * 63), 0, 63)] * 0.84;
    const strand = (x: number, y: number, dir: number, len: number, rad: number, depth: number) => {
      const pts: THREE.Vector3[] = []; let a = dir;
      for (let i = 0; i <= 7; i++) { pts.push(new THREE.Vector3(x, y, (rnd() - 0.45) * 0.006)); if (depth && i === 3) { strand(x, y, a - 0.6, len * 0.5, rad * 0.6, depth - 1); strand(x, y, a + 0.65, len * 0.45, rad * 0.6, depth - 1); } a += (rnd() - 0.5) * 1.25; a = lerp(a, 0, 0.12); y -= (Math.cos(a) * len) / 7; x += (Math.sin(a) * len) / 7; const m = inner(y); x = clamp(x, -m, m); if (y < s.bottom + 0.015) break; }
      if (pts.length > 2) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, rad, 5), mat));
    };
    const deep = s.soil - s.bottom; for (let i = 0; i < 13; i++) { const t = i / 12 - 0.5 + (rnd() - 0.5) * 0.09; strand(t * inner(s.soil) * 0.8, s.soil - 0.012, t * 1.9, deep * (0.55 + rnd() * 0.4), deep * (0.0038 + rnd() * 0.0036), 2); }
  }

  async show(k: Model) {
    if (this.model === k) return; this.model = k; let slow = true; const t = setTimeout(() => slow && this.model === k && this.onLoading(true), 120);
    try {
      const [b] = await Promise.all([this.build(k), this.loadCan().catch(() => {})]); if (this.model !== k || this.dead) return;
      this.spin.clear(); this.spin.add(b.group); this.current = b; const old = this.section.children[0]; if (old) this.section.remove(old); this.section.add(b.roots); b.roots.position.set(0, -0.6, 0.004);
      const s = SPEC[k], u = this.secUni; (u.uProf.value as THREE.DataTexture).image.data!.set(s.profile); u.uProf.value.needsUpdate = true; u.uRim.value = s.rim; u.uSoil.value = s.soil; u.uBottom.value = s.bottom; u.uWall.value = s.profile[63] * 0.085;
      (u.uClay.value as THREE.Color).set(k === "succulent" ? "#cfcabd" : "#9c5033"); if (!this.warmed) this.warm = true; this.val.fade = 0; this.val.spin = this.want.spin - (this.still ? 0 : 0.7);
    } finally { slow = false; clearTimeout(t); if (this.model === k) this.onLoading(false); }
  }
  preload(k: Model) { this.build(k).catch(() => {}); }
  get spec() { return this.model ? SPEC[this.model] : null; }
  look(v: Partial<View>) { Object.assign(this.goal, v); }
  set(o: Partial<{ level: number; cut: number; droop: number }>) { Object.assign(this.want, o); }
  snap() { this.jump = true; }
  label(el: HTMLElement | null, at: "top" | "low") { if (!el) return; this.labels.set(el, at); return () => { this.labels.delete(el); }; }
  pour(on: boolean) { if (on) this.loadCan().catch(() => {}); this.want.pour = on ? 1 : 0; }

  private controls() {
    let x = 0, y = 0, on = false, id = -1; const c = this.canvas;
    c.addEventListener("pointerdown", (e) => { on = true; id = e.pointerId; x = e.clientX; y = e.clientY; });
    addEventListener("pointermove", (e) => {
      if (on && e.pointerId === id) { this.want.spin += (e.clientX - x) * 0.008; this.lift = clamp(this.lift + (e.clientY - y) * 0.002, -0.1, 0.5); x = e.clientX; y = e.clientY; }
      else if (e.pointerType === "mouse") { this.mx = (e.clientX / innerWidth - 0.5) * 2; this.my = (e.clientY / innerHeight - 0.5) * 2; }
    }, { passive: true });
    const up = () => { on = false; }; addEventListener("pointerup", up); addEventListener("pointercancel", up);
  }
  private mx = 0; private my = 0; private lift = 0; private sway = { x: 0, y: 0 };

  private resize = () => {
    const w = innerWidth, h = this.canvas.clientHeight || innerHeight; if (!this.dprCap) this.dprCap = Math.min(devicePixelRatio || 1, this.wantFx ? 1.7 : 2); this.dpr = this.dprCap;
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false); this.composer?.setSize(w, h, false); this.camera.aspect = w / h; this.jump = true;
  };
  private dprCap = 0;
  private vis = () => { cancelAnimationFrame(this.raf); if (!document.hidden && !this.dead) { this.clock.reset(); this.raf = requestAnimationFrame(this.tick); } };

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick); this.clock.update(now); const raw = this.clock.getDelta(), dt = Math.min(raw, 0.12), t = this.clock.getElapsed(), j = this.jump || this.still;
    // Drop resolution, then effects, if this device can't keep up.
    if (raw < 0.25 && document.hasFocus()) { this.acc += raw; if (++this.frames === 45) { const avg = this.acc / 45; this.frames = this.acc = 0; if (avg > 1 / 42) this.slow++; else this.slow = Math.max(0, this.slow - 1); if (this.slow >= 2) { this.slow = 0; if (this.dprCap > 1) { this.dprCap = Math.max(1, this.dprCap - 0.35); this.resize(); this.jump = false; } else if (this.composer) { this.composer.dispose(); this.composer = null; this.renderer.toneMapping = THREE.NeutralToneMapping; this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) m.needsUpdate = true; }); } else if (this.dprCap > 0.75) { this.dprCap = 0.75; this.resize(); } } } }
    const V = this.val, W = this.want, d = (a: number, b: number, k: number) => (j ? b : damp(a, b, k, dt));
    V.level = d(V.level, W.level, 2.6); V.cut = d(V.cut, W.cut, 3.4); V.droop = d(V.droop, W.droop, 1.6); V.spin = d(V.spin, W.spin, 5); V.pour = d(V.pour, W.pour, 3.2); V.fade = d(V.fade, 1, 4);
    const P = this.pose, G = this.goal; for (const k of ["az", "el", "dist", "ty", "sx", "sy"] as const) P[k] = d(P[k] ?? 0, G[k] ?? 0, 3.6); this.jump = false;
    this.sway.x = damp(this.sway.x, this.still ? 0 : this.mx, 2.5, dt); this.sway.y = damp(this.sway.y, this.still ? 0 : this.my, 2.5, dt);
    const w = innerWidth, h = this.canvas.clientHeight || innerHeight, az = P.az + this.sway.x * 0.06, el = clamp(P.el + this.sway.y * 0.025 + this.lift, 0.03, 1.1), dist = P.dist * (w < 900 ? Math.max(1, 0.72 / this.camera.aspect) ** 0.5 : Math.max(1, 1.62 / this.camera.aspect));
    this.camera.position.set(Math.sin(az) * Math.cos(el) * dist, P.ty + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist); this.camera.lookAt(0, P.ty, 0);
    this.camera.setViewOffset(w, h, -(P.sx ?? 0) * w, -(P.sy ?? 0) * h, w, h);
    const b = this.current, s = this.spec;
    if (b && s) {
      this.spin.rotation.y = V.spin; const grow = 0.965 + 0.035 * ease(clamp(V.fade, 0, 1)); this.spin.scale.setScalar(this.still ? 1 : grow);
      const rmax = Math.max(...s.profile), z = lerp(rmax + 0.02, 0, ease(clamp(V.cut, 0, 1))), open = V.cut > 0.004;
      this.clip.constant = open ? z : 9; this.secUni.uZ.value = z; this.secUni.uLevel.value = V.level; this.section.visible = open; this.section.position.z = z + 0.0006; b.roots.visible = V.cut > 0.985; 
      b.uni.uZ.value = open ? z : 9; b.uni.uDroop.value = V.droop; b.uni.uTime.value = t;
      const damped = lerp(1, 0.42, clamp(V.level * 1.6 - 0.6, 0, 1)); b.soilMat?.color.setScalar(damped);
      this.water(t, V.pour, s);
    }
    this.dust.rotation.y = t * 0.012; this.dust.position.y = Math.sin(t * 0.2) * 0.04; this.dust.visible = !this.still;
    if (this.warm && b) {
      // Draw everything once, hidden under this frame, so the first cut and the first pour are ready.
      const list = [this.section, b.roots, this.canPivot, this.drops] as THREE.Object3D[], was = list.map((o) => o.visible); list.forEach((o) => (o.visible = true)); if (this.can) this.can.traverse((o) => (o.frustumCulled = false)); this.secUni.uZ.value = 0;
      this.paint(dt); list.forEach((o, i) => (o.visible = was[i])); this.secUni.uZ.value = 9; this.warm = false; this.warmed = true;
    }
    this.paint(dt);
    if (s) for (const [el2, at] of this.labels) {
      const y = at === "top" ? s.soil - 0.03 : lerp(s.bottom, s.soil, h < 760 && w < 900 ? 0.5 : 0.26); const r = s.profile[Math.round((y / s.rim) * 63)]; this.v.set(w < 1180 ? -r * 0.62 : r * 1.04, y, w < 1180 ? 0.02 : 0).project(this.camera);
      el2.style.transform = `translate(${((this.v.x + 1) / 2) * w}px, ${((1 - this.v.y) / 2) * h}px)`;
    }
  };

  private paint(dt: number) { if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera); }
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private sc = new THREE.Vector3(); private tip = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  private water(t: number, k: number, s: Spec) {
    const show = k > 0.01 && !!this.can; this.canPivot.visible = show; const flow = show && k > 0.72; this.drops.visible = flow; if (!show) return;
    const e = ease(clamp(k, 0, 1)), top = s.rim + 0.27; this.canPivot.position.set(lerp(1.1, 0.1 + s.profile[63] * 0.3, e), lerp(top + 0.35, top, e), 0.24); this.canPivot.rotation.set(0, 0.35, lerp(0, 0.52, clamp((k - 0.45) / 0.5, 0, 1))); this.canPivot.updateMatrixWorld();
    if (!flow) return; this.tip.set(-0.012, 0.0, 0).applyMatrix4(this.canPivot.matrixWorld);
    const y1 = s.soil, fall = this.tip.y - y1, T = Math.sqrt((2 * fall) / 2.6);
    for (let i = 0; i < this.dropT.length; i++) {
      const a = (this.dropT[i] + t / T) % 1, sec = a * T, g1 = Math.sin(i * 12.9898) * 0.5, g2 = Math.cos(i * 78.233) * 0.5; const y = this.tip.y - 1.3 * sec * sec;
      this.v.set(this.tip.x - 0.16 * sec + g1 * (0.03 + sec * 0.05), y, this.tip.z - (this.tip.z - 0.06) * a + g2 * (0.03 + sec * 0.05)); const st = 1.5 + sec * 22; this.sc.set(1, st, 1); this.q.setFromUnitVectors(this.up, this.up); this.m4.compose(this.v, this.q, this.sc); this.drops.setMatrixAt(i, this.m4);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); removeEventListener("resize", this.resize); document.removeEventListener("visibilitychange", this.vis); this.renderer.dispose(); }
}
