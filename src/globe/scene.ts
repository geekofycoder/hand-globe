import {
  AmbientLight,
  BackSide,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  OrthographicCamera,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { makeEarthTextures } from './earth.ts';

/** The accent colour of the page, which the globe's glow shares. */
const GLOW = new Color('#46c2b4');
const HALO = new Color('#4f86d8');

/** Where the globe is, how big, and how it is turned, in picture heights and radians. */
export interface GlobeView {
  visible: boolean;
  center: { x: number; y: number };
  diameter: number;
  yaw: number;
  tilt: number;
}

export interface SceneOptions {
  /** Width of the Earth picture, in pixels. Bigger is sharper and costs memory: see `textureWidthFor`. */
  textureWidth?: number;
  /** Draw into this canvas (for compositing into video) rather than one in the page. */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
}

/**
 * The widest Earth picture worth having: at the largest the globe can be, half the picture's width is spread across the
 * globe's face, so it needs twice the globe's diameter in pixels. Rounded up to a power of two between 2048 and 4096.
 */
export function textureWidthFor(maxDiameterPx: number): number {
  const need = 2 * maxDiameterPx;
  return need <= 2048 ? 2048 : 4096;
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
  private readonly orbit = new Group();
  private readonly ring: Mesh;
  private readonly satellite: Mesh;
  private readonly bodyMaterial: MeshStandardMaterial;
  private readonly glowMaterial: ShaderMaterial;
  private readonly limbMaterial: ShaderMaterial;
  private readonly orbitMaterial: MeshBasicMaterial;
  private aspect = 16 / 9;
  /** 0 when hidden to 1 when shown: eased, so the globe fades and settles in. */
  private appear = 0;
  private lastT: number | null = null;
  private cleared = false;
  /** How many frames have been drawn: the number to look at when asking whether a still globe costs anything. */
  renders = 0;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, options: SceneOptions = {}) {
    // Throws if the browser cannot make a WebGL context; the caller shows that as an error.
    this.renderer = new WebGLRenderer({ canvas: canvas as HTMLCanvasElement, alpha: true, antialias: true, premultipliedAlpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new OrthographicCamera(0, this.aspect, 0, -1, 0.1, 10);
    this.camera.position.z = 5;

    performance.mark('hg:gl');
    const pictures = makeEarthTextures(options.textureWidth ?? 4096);
    const texture = new CanvasTexture(pictures.earth);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    texture.minFilter = LinearMipmapLinearFilter;
    const gloss = new CanvasTexture(pictures.gloss);
    // The same picture also glows faintly, so the side facing away from the light is dim but not black. The sea is smooth
    // and catches the light as a soft glint; the land does not.
    this.bodyMaterial = new MeshStandardMaterial({
      map: texture,
      emissiveMap: texture,
      emissive: new Color(0x3a4650),
      emissiveIntensity: 0.5,
      roughness: 1,
      roughnessMap: gloss,
      metalness: 0,
      transparent: true,
    });
    const body = new Mesh(new SphereGeometry(1, 96, 64), this.bodyMaterial);
    this.spin.add(body);
    this.group.add(this.spin);

    // A thin bright edge on the globe itself, brightest at the limb, which makes it read as a ball and not a disc.
    this.limbMaterial = new ShaderMaterial({
      uniforms: { glow: { value: GLOW }, strength: { value: 0 } },
      vertexShader: 'varying vec3 vN; void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Colour and alpha are written premultiplied, so the rim is a translucent tint over whatever is behind it, light or dark.
      fragmentShader: 'uniform vec3 glow; uniform float strength; varying vec3 vN; void main() { float a = pow(1.0 - clamp(vN.z, 0.0, 1.0), 3.2) * 0.9 * strength; gl_FragColor = vec4(glow * a, a); }',
      side: FrontSide,
      blending: NormalBlending,
      premultipliedAlpha: true,
      transparent: true,
      depthWrite: false,
    });
    this.group.add(new Mesh(new SphereGeometry(1.004, 64, 48), this.limbMaterial));

    // A haze round the edge, from a slightly larger sphere seen from behind: teal where it meets the planet, blue further out.
    this.glowMaterial = new ShaderMaterial({
      uniforms: { glow: { value: GLOW }, halo: { value: HALO }, strength: { value: 0 } },
      vertexShader: 'varying vec3 vN; void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        // Seen from behind, the surface faces away from the viewer, so vN.z is negative: strongest where the haze meets the planet, and nothing at its outer edge.
        'uniform vec3 glow; uniform vec3 halo; uniform float strength; varying vec3 vN; void main() { float k = max(0.0, -vN.z); float a = clamp(pow(k, 1.7) * 1.5, 0.0, 0.7) * strength; gl_FragColor = vec4(mix(halo, glow, pow(k, 0.8)) * a, a); }',
      side: BackSide,
      blending: NormalBlending,
      premultipliedAlpha: true,
      transparent: true,
      depthWrite: false,
    });
    this.group.add(new Mesh(new SphereGeometry(1.14, 64, 48), this.glowMaterial));
    this.scene.add(this.group);

    // A thin ring round it with a small light travelling along it, which passes behind the globe and in front. It does not tip with the globe.
    this.orbitMaterial = new MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false });
    this.ring = new Mesh(new RingGeometry(1.4, 1.408, 160), this.orbitMaterial);
    this.ring.rotation.set(Math.PI / 2 - 0.5, 0, 0);
    this.orbit.add(this.ring);
    this.satellite = new Mesh(new SphereGeometry(0.024, 16, 12), new MeshBasicMaterial({ color: 0xdffaf5 }));
    this.orbit.add(this.satellite);
    this.orbit.rotation.set(0, 0, -0.35);
    this.scene.add(this.orbit);

    const key = new DirectionalLight(0xfff4e0, 2.0);
    key.position.set(-1.2, 1.1, 2);
    this.scene.add(key);
    this.scene.add(new AmbientLight(0x8fa8c8, 1.2));
  }

  /** Sizes the canvas, and the picture it draws, to its box. `aspect` is the box's width over its height. */
  resize(widthPx: number, heightPx: number, dpr: number): void {
    this.aspect = widthPx / heightPx;
    this.renderer.setPixelRatio(Math.min(2, dpr));
    this.renderer.setSize(widthPx, heightPx, false);
    this.camera.right = this.aspect;
    this.camera.updateProjectionMatrix();
    this.cleared = false;
  }

  /** True while the globe is still fading in or out, so it has to be drawn even if it has not moved. */
  isFading(visible: boolean): boolean {
    const target = visible ? 1 : 0;
    return Math.abs(target - this.appear) > 0.002;
  }

  /** True if there is anything on the canvas to draw or to wipe: not when the globe is hidden and the canvas is already clear. */
  needsFrame(visible: boolean): boolean {
    return visible || this.appear > 0.003 || !this.cleared;
  }

  /** Draws one frame. `nowMs` times the fade and the light on the ring. */
  render(view: GlobeView, nowMs: number): void {
    const dt = this.lastT === null ? 0 : Math.min(0.1, (nowMs - this.lastT) / 1000);
    this.lastT = nowMs;
    const target = view.visible ? 1 : 0;
    // Fades in a little quicker than it goes, and settles from slightly smaller, never from nothing.
    const tau = target > this.appear ? 0.11 : 0.07;
    this.appear += (target - this.appear) * (1 - Math.exp(-dt / tau));
    if (Math.abs(target - this.appear) < 0.002 || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) this.appear = target;

    const shown = this.appear > 0.003;
    this.group.visible = shown;
    this.orbit.visible = shown;
    if (shown) {
      const radius = (view.diameter / 2) * (0.9 + 0.1 * this.appear);
      this.group.position.set(view.center.x, -view.center.y, 0);
      this.group.scale.setScalar(radius);
      this.orbit.position.copy(this.group.position);
      this.orbit.scale.setScalar(radius);
      // Tipped toward the viewer by `tilt`, then turned about its own axis by `yaw`.
      this.group.rotation.set(view.tilt, 0, 0);
      this.spin.rotation.set(0, view.yaw, 0);
      this.bodyMaterial.opacity = this.appear;
      this.glowMaterial.uniforms.strength.value = this.appear;
      this.limbMaterial.uniforms.strength.value = this.appear;
      this.orbitMaterial.opacity = 0.34 * this.appear;
      // The light goes round once in about 14 seconds.
      const a = (nowMs / 14000) * Math.PI * 2;
      this.satellite.position.set(Math.cos(a) * 1.404, Math.sin(a) * 1.404, 0).applyEuler(this.ring.rotation);
    }
    this.renderer.render(this.scene, this.camera);
    this.renders++;
    this.cleared = !shown;
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
