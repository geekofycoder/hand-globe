import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { makeEarthCanvas } from './earth.ts';

/** The accent colour of the page, which the globe's glow shares. */
const GLOW = new Color('#46c2b4');

/** Where the globe is, how big, and how it is turned, in picture heights and radians. */
export interface GlobeView {
  visible: boolean;
  center: { x: number; y: number };
  diameter: number;
  yaw: number;
  tilt: number;
}

/**
 * The globe, drawn with three.js onto a transparent canvas, so what is behind it (a camera picture, a web page) shows
 * round it. The picture's units are its height, with y down, so the globe sits exactly where the hands are.
 */
export class GlobeScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: OrthographicCamera;
  private readonly group = new Group();
  private readonly spin = new Group();
  private readonly body: Mesh;
  private readonly glow: Mesh;
  private readonly bodyMaterial: MeshStandardMaterial;
  private readonly glowMaterial: ShaderMaterial;
  private aspect = 16 / 9;
  /** 0 when hidden to 1 when shown: eased, so the globe fades and settles in. */
  private appear = 0;
  private lastT: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    // Throws if the browser cannot make a WebGL context; the caller shows that as an error.
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new OrthographicCamera(0, this.aspect, 0, -1, 0.1, 10);
    this.camera.position.z = 5;

    const texture = new CanvasTexture(makeEarthCanvas(4096));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    texture.minFilter = LinearMipmapLinearFilter;
    // The same picture also glows faintly, so the side facing away from the light is dim but not black.
    this.bodyMaterial = new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: new Color(0x3a4650), emissiveIntensity: 0.55, roughness: 0.85, metalness: 0, transparent: true });
    this.body = new Mesh(new SphereGeometry(1, 96, 64), this.bodyMaterial);
    this.spin.add(this.body);
    this.group.add(this.spin);

    // A rim of light round the edge, from a slightly larger sphere seen from behind.
    this.glowMaterial = new ShaderMaterial({
      uniforms: { glow: { value: GLOW }, strength: { value: 0 } },
      vertexShader: 'varying vec3 vN; void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        // Seen from behind, the surface faces away from the viewer, so vN.z is negative: strongest where the glow meets the planet, and nothing at its outer edge.
        'uniform vec3 glow; uniform float strength; varying vec3 vN; void main() { float i = pow(max(0.0, -vN.z), 1.7) * 2.0; gl_FragColor = vec4(glow, 1.0) * i * strength; }',
      side: BackSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.glow = new Mesh(new SphereGeometry(1.12, 64, 48), this.glowMaterial);
    this.group.add(this.glow);
    this.scene.add(this.group);

    const key = new DirectionalLight(0xfff4e0, 2.2);
    key.position.set(-1.2, 1.1, 2);
    this.scene.add(key);
    this.scene.add(new AmbientLight(0x8fa8c8, 1.3));
  }

  /** Sizes the canvas, and the picture it draws, to its box. `aspect` is the box's width over its height. */
  resize(widthPx: number, heightPx: number, dpr: number): void {
    this.aspect = widthPx / heightPx;
    this.renderer.setPixelRatio(Math.min(2, dpr));
    this.renderer.setSize(widthPx, heightPx, false);
    this.camera.right = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Draws one frame. `nowMs` times the fade. */
  render(view: GlobeView, nowMs: number): void {
    const dt = this.lastT === null ? 0 : Math.min(0.1, (nowMs - this.lastT) / 1000);
    this.lastT = nowMs;
    const target = view.visible ? 1 : 0;
    // Fades in a little quicker than it goes, and settles from slightly smaller, never from nothing.
    const tau = target > this.appear ? 0.11 : 0.07;
    this.appear += (target - this.appear) * (1 - Math.exp(-dt / tau));
    if (Math.abs(target - this.appear) < 0.002 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.appear = target;

    const shown = this.appear > 0.003;
    this.group.visible = shown;
    if (shown) {
      const radius = (view.diameter / 2) * (0.9 + 0.1 * this.appear);
      this.group.position.set(view.center.x, -view.center.y, 0);
      this.group.scale.setScalar(radius);
      // Tipped toward the viewer by `tilt`, then turned about its own axis by `yaw`. The offset puts Africa and the Atlantic in view first.
      this.group.rotation.set(view.tilt, 0, 0);
      this.spin.rotation.set(0, view.yaw + YAW_OFFSET, 0);
      this.bodyMaterial.opacity = this.appear;
      this.glowMaterial.uniforms.strength.value = this.appear;
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}

/** Turns the texture so longitude 0 faces the viewer at yaw 0. Checked against a screenshot, not worked out from three's texture layout. */
export const YAW_OFFSET = 0;
