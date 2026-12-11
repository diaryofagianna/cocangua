import * as THREE from 'three';
import { BOARD_PALETTE, SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';

export interface SceneMaterialLibrary {
  terracottaBase: THREE.MeshStandardMaterial;
  terracottaRim: THREE.MeshStandardMaterial;
  tabletop: THREE.MeshStandardMaterial;
  warmCreamTile: THREE.MeshStandardMaterial;
  ivoryDieMaterials: THREE.MeshStandardMaterial[];
  seatPlastic: Record<SeatIndex, THREE.MeshPhysicalMaterial>;
  seatMatte: Record<SeatIndex, THREE.MeshStandardMaterial>;
  seatPad: Record<SeatIndex, THREE.MeshStandardMaterial>;
  finishTileMaterials: Record<SeatIndex, THREE.MeshStandardMaterial[]>;
  goldTrim: THREE.MeshStandardMaterial;
  eyeWhite: THREE.MeshStandardMaterial;
  eyePupil: THREE.MeshStandardMaterial;
  bridleGold: THREE.MeshStandardMaterial;
  goatHornBrown: THREE.MeshPhysicalMaterial;
  goatMuzzlePeach: THREE.MeshStandardMaterial;
  goatBeardCream: THREE.MeshStandardMaterial;
  goatEyelidMint: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createDieFaceTexture(value: number, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Ivory rounded square background
  ctx.fillStyle = '#FFF9EE';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle recessed edge border
  ctx.strokeStyle = '#E6D6BC';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  const pips: Record<number, [number, number][]> = {
    1: [[128, 128]],
    2: [
      [68, 68],
      [188, 188],
    ],
    3: [
      [68, 68],
      [128, 128],
      [188, 188],
    ],
    4: [
      [68, 68],
      [188, 68],
      [68, 188],
      [188, 188],
    ],
    5: [
      [68, 68],
      [188, 68],
      [128, 128],
      [68, 188],
      [188, 188],
    ],
    6: [
      [68, 60],
      [188, 60],
      [68, 128],
      [188, 128],
      [68, 196],
      [188, 196],
    ],
  };

  ctx.fillStyle = value === 1 || value === 4 ? '#D63B35' : '#181E34';
  for (const [cx, cy] of pips[value] ?? pips[1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, value === 1 ? 30 : 22, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createFinishNumberTexture(
  num: number,
  bgColor: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle inner cream frame
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.72)';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 228, 228);

  // Crisp centered numeral
  ctx.fillStyle = '#FFFDF8';
  ctx.font = '800 132px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 128, 136);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(25, 12, 8, 0.55)');
  grad.addColorStop(0.55, 'rgba(25, 12, 8, 0.22)');
  grad.addColorStop(1, 'rgba(25, 12, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createSceneMaterials(renderer: THREE.WebGLRenderer): SceneMaterialLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const terracottaBase = trackMat(
    new THREE.MeshStandardMaterial({
      color: BOARD_PALETTE.terracotta,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.22,
    })
  );

  const terracottaRim = trackMat(
    new THREE.MeshStandardMaterial({
      color: BOARD_PALETTE.terracottaDark,
      roughness: 0.55,
      metalness: 0.04,
      envMapIntensity: 0.25,
    })
  );

  const tabletop = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8D4B37',
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.18,
    })
  );

  const warmCreamTile = trackMat(
    new THREE.MeshStandardMaterial({
      color: BOARD_PALETTE.warmCream,
      roughness: 0.45,
      metalness: 0.02,
      envMapIntensity: 0.25,
    })
  );

  // BoxGeometry face material order: +x (3), -x (4), +y (1), -y (6), +z (2), -z (5)
  const dieFaceOrder = [3, 4, 1, 6, 2, 5];
  const ivoryDieMaterials = dieFaceOrder.map((val) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: trackTex(createDieFaceTexture(val, maxAniso)),
        roughness: 0.34,
        metalness: 0.02,
        envMapIntensity: 0.35,
      })
    )
  );

  const seatPlastic = {} as Record<SeatIndex, THREE.MeshPhysicalMaterial>;
  const seatMatte = {} as Record<SeatIndex, THREE.MeshStandardMaterial>;
  const seatPad = {} as Record<SeatIndex, THREE.MeshStandardMaterial>;
  const finishTileMaterials = {} as Record<SeatIndex, THREE.MeshStandardMaterial[]>;

  ([0, 1, 2, 3] as SeatIndex[]).forEach((seat) => {
    const theme = SEAT_THEMES[seat];
    seatPlastic[seat] = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: theme.primary,
        roughness: 0.16,
        metalness: 0.04,
        clearcoat: 0.94,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.05,
      })
    );
    seatMatte[seat] = trackMat(
      new THREE.MeshStandardMaterial({
        color: theme.primary,
        roughness: 0.52,
        metalness: 0.02,
        envMapIntensity: 0.24,
      })
    );
    seatPad[seat] = trackMat(
      new THREE.MeshStandardMaterial({
        color: theme.light,
        roughness: 0.48,
        metalness: 0.02,
        envMapIntensity: 0.22,
      })
    );
    finishTileMaterials[seat] = [1, 2, 3, 4, 5, 6].map((num) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: trackTex(createFinishNumberTexture(num, theme.primary, maxAniso)),
          roughness: 0.42,
          metalness: 0.02,
          envMapIntensity: 0.24,
        })
      )
    );
  });

  const goldTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F3C75F',
      roughness: 0.28,
      metalness: 0.45,
    })
  );

  const eyeWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.18,
      metalness: 0.02,
    })
  );

  const eyePupil = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#11172C',
      roughness: 0.12,
      metalness: 0.05,
    })
  );

  const bridleGold = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F5D882',
      roughness: 0.42,
      metalness: 0.2,
    })
  );

  const goatHornBrown = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#984E28',
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
    })
  );

  const goatMuzzlePeach = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F39A82',
      roughness: 0.36,
      metalness: 0.02,
    })
  );

  const goatBeardCream = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFF5E4',
      roughness: 0.45,
      metalness: 0.02,
    })
  );

  const goatEyelidMint = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#399D88',
      roughness: 0.3,
      metalness: 0.02,
    })
  );

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(createContactShadowTexture()),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );

  return {
    terracottaBase,
    terracottaRim,
    tabletop,
    warmCreamTile,
    ivoryDieMaterials,
    seatPlastic,
    seatMatte,
    seatPad,
    finishTileMaterials,
    goldTrim,
    eyeWhite,
    eyePupil,
    bridleGold,
    goatHornBrown,
    goatMuzzlePeach,
    goatBeardCream,
    goatEyelidMint,
    contactShadow,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
