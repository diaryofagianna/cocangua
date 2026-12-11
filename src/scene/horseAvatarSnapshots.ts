import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SeatIndex } from '../game/boardGeometry.ts';
import { CHARACTER_IDS, type CharacterId } from '../game/characters.ts';
import { createSceneMaterials } from './materials.ts';
import { createHorseSharedGeometries } from './horseModel.ts';
import { createCharacterPiece } from './zodiacModels.ts';

const avatarCache = new Map<string, string>();
let renderDisabled = false;

function makeKey(seat: SeatIndex, character: CharacterId): string {
  return `${seat}:${character}`;
}

/**
 * Render crisp transparent PNG portraits for requested (seat, character) pairs
 * using a single short-lived WebGL context and clean disposal.
 */
function renderBatch(entries: { seat: SeatIndex; character: CharacterId }[]): void {
  if (renderDisabled || typeof document === 'undefined') return;
  const pending = entries.filter((e) => !avatarCache.has(makeKey(e.seat, e.character)));
  if (pending.length === 0) return;

  try {
    const size = 160;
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
    camera.position.set(0.52, 0.34, 2.25);
    camera.lookAt(0.0, 0.06, 0.04);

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

    pending.forEach(({ seat, character }) => {
      const piece = createCharacterPiece(character, seat, 0, mats, geos, false);
      piece.shadowMesh.visible = false;
      piece.haloMesh.visible = false;
      piece.group.position.set(0, -0.58, 0);
      piece.group.rotation.y = 0.68;
      scene.add(piece.group);

      renderer.render(scene, camera);
      avatarCache.set(makeKey(seat, character), renderer.domElement.toDataURL('image/png'));

      scene.remove(piece.group);
      piece.dispose();
    });

    geos.dispose();
    mats.dispose();
    envTex.dispose();
    const gl = renderer.getContext();
    renderer.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    renderDisabled = true;
  }
}

export function getCharacterAvatar3D(
  seat: SeatIndex,
  character: CharacterId = 'classic'
): string | null {
  const k = makeKey(seat, character);
  if (!avatarCache.has(k) && !renderDisabled) {
    // Batch-render all 4 seats for this character or classic to minimize WebGL contexts
    renderBatch(([0, 1, 2, 3] as SeatIndex[]).map((s) => ({ seat: s, character })));
  }
  return avatarCache.get(k) ?? null;
}

export function getSeatCharacterGallery3D(
  seat: SeatIndex
): Record<CharacterId, string> | null {
  if (renderDisabled) return null;
  renderBatch(CHARACTER_IDS.map((character) => ({ seat, character })));
  if (renderDisabled) return null;
  const out = {} as Record<CharacterId, string>;
  for (const ch of CHARACTER_IDS) {
    const url = avatarCache.get(makeKey(seat, ch));
    if (!url) return null;
    out[ch] = url;
  }
  return out;
}

export function getHorseAvatar3DMap(): Record<SeatIndex, string> | null {
  if (renderDisabled) return null;
  renderBatch(([0, 1, 2, 3] as SeatIndex[]).map((seat) => ({ seat, character: 'classic' })));
  if (renderDisabled) return null;
  const result = {} as Record<SeatIndex, string>;
  ([0, 1, 2, 3] as SeatIndex[]).forEach((seat) => {
    result[seat] = avatarCache.get(makeKey(seat, 'classic')) ?? '';
  });
  return result;
}
