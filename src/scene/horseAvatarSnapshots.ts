import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SeatIndex } from '../game/boardGeometry.ts';
import { createSceneMaterials } from './materials.ts';
import { createHorseSharedGeometries, createToyHorse } from './horseModel.ts';

let cachedAvatars: Record<SeatIndex, string> | null = null;
let attempted = false;

/**
 * Render high-resolution transparent PNG portraits of all 4 team 3D toy horses
 * using the actual Three.js sculpted horse model + PBR glossy clearcoat materials.
 * Runs once on demand using a single short-lived WebGL context and disposes cleanly.
 */
export function getHorseAvatar3DMap(): Record<SeatIndex, string> | null {
  if (cachedAvatars) return cachedAvatars;
  if (attempted || typeof document === 'undefined') return null;
  attempted = true;

  try {
    const size = 256;
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(size, size);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    camera.position.set(0.55, 0.32, 2.12);
    camera.lookAt(0.02, 0.04, 0.05);

    const hemi = new THREE.HemisphereLight(0xfff4e2, 0x54291b, 0.68);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe5c2, 1.48);
    key.position.set(2.8, 4.0, 3.2);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xd9ecff, 0.68);
    rim.position.set(-3.0, 2.5, -2.5);
    scene.add(rim);

    const mats = createSceneMaterials(renderer);
    const geos = createHorseSharedGeometries();
    const result = {} as Record<SeatIndex, string>;

    ([0, 1, 2, 3] as SeatIndex[]).forEach((seat) => {
      const horse = createToyHorse(seat, 0, mats, geos, false);
      horse.shadowMesh.visible = false;
      horse.haloMesh.visible = false;
      horse.group.position.set(0, -0.58, 0);
      horse.group.rotation.y = 0.85;
      scene.add(horse.group);

      renderer.render(scene, camera);
      result[seat] = renderer.domElement.toDataURL('image/png');

      scene.remove(horse.group);
      horse.dispose();
    });

    geos.dispose();
    mats.dispose();
    envTex.dispose();
    const gl = renderer.getContext();
    renderer.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    cachedAvatars = result;
    return cachedAvatars;
  } catch {
    return null;
  }
}
