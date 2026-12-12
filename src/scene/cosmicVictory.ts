import * as THREE from 'three';
import { SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';
import { DEFAULT_SEAT_CHARACTERS, type CharacterId } from '../game/characters.ts';
import type { SceneMaterialLibrary } from './materials.ts';
import { type HorseMeshHandle, type HorseSharedGeometries } from './horseModel.ts';
import {
  createCharacterPiece,
  isCharacterModelReady,
} from './zodiacModels.ts';
import { createGoatMascot, type GoatMascotHandle } from './goatMascotModel.ts';

export interface CosmicVictoryHandle {
  group: THREE.Group;
  nervousGoat: GoatMascotHandle;
  setCharacters: (chars: Record<SeatIndex, CharacterId>) => void;
  update: (elapsed: number, dt: number, winnerSeat: SeatIndex | null) => void;
  updateBoot: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Screen 05 Cosmic Victory Diorama:
 * Midnight space backdrop, 3D Earth with continents & clouds, rotating tilted orbital rings,
 * winner-tinted celebration lighting, 4 orbiting toy horses with individual flight motion,
 * continuously falling confetti, and interactive celebrating Nervous Goat mascot.
 */
export function createCosmicVictoryDiorama(
  mats: SceneMaterialLibrary,
  horseGeos: HorseSharedGeometries
): CosmicVictoryHandle {
  const group = new THREE.Group();
  group.visible = false;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. 3D Planet Earth
  const earthGroup = new THREE.Group();
  group.add(earthGroup);

  const oceanGeo = new THREE.SphereGeometry(2.35, 32, 24);
  geometries.push(oceanGeo);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: '#2B83D6',
    roughness: 0.45,
    metalness: 0.05,
  });
  materials.push(oceanMat);
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  earthGroup.add(ocean);

  // Stylized toy-like green continents sculpted onto Earth
  const landGeo = new THREE.SphereGeometry(0.75, 16, 12);
  geometries.push(landGeo);
  const landMat = new THREE.MeshStandardMaterial({
    color: '#49BBA4',
    roughness: 0.65,
    metalness: 0.02,
  });
  materials.push(landMat);

  const continentCoords: [number, number, number, number][] = [
    [1.6, 0.9, 1.3, 1.1],
    [1.8, -0.3, 1.4, 0.85],
    [-1.4, 1.0, 1.5, 1.15],
    [-1.7, -0.7, -1.2, 0.95],
    [0.5, 1.4, -1.7, 1.05],
    [0.2, -1.6, 1.6, 0.9],
  ];
  continentCoords.forEach(([lx, ly, lz, scale]) => {
    const patch = new THREE.Mesh(landGeo, landMat);
    const v = new THREE.Vector3(lx, ly, lz).normalize().multiplyScalar(2.02);
    patch.position.copy(v);
    patch.scale.set(scale, scale * 0.65, scale);
    patch.lookAt(0, 0, 0);
    earthGroup.add(patch);
  });

  // Puffy white clouds around Earth
  const cloudGeo = new THREE.SphereGeometry(0.32, 12, 10);
  geometries.push(cloudGeo);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#FFFDF9',
    roughness: 0.7,
    metalness: 0,
  });
  materials.push(cloudMat);
  const cloudsGroup = new THREE.Group();
  earthGroup.add(cloudsGroup);

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const lat = Math.sin(i * 1.7) * 1.2;
    const cloud = new THREE.Mesh(cloudGeo, cloudMat);
    const radius = 2.62;
    cloud.position.set(
      Math.cos(angle) * radius,
      lat,
      Math.sin(angle) * radius
    );
    cloud.scale.set(1.3, 0.65, 0.9);
    cloudsGroup.add(cloud);
  }

  // 1b. Rotating Orbital Rings around Earth + Winner-Colored Celebration Lighting
  const orbitRingPrimaryGeo = new THREE.TorusGeometry(3.45, 0.036, 12, 72);
  const orbitRingSecondaryGeo = new THREE.TorusGeometry(4.15, 0.025, 12, 72);
  geometries.push(orbitRingPrimaryGeo, orbitRingSecondaryGeo);

  const orbitRingPrimaryMat = new THREE.MeshStandardMaterial({
    color: '#FAD282',
    emissive: '#FAD282',
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.35,
  });
  const orbitRingSecondaryMat = new THREE.MeshStandardMaterial({
    color: '#C3DCCA',
    emissive: '#C3DCCA',
    emissiveIntensity: 0.42,
    roughness: 0.3,
    metalness: 0.3,
  });
  materials.push(orbitRingPrimaryMat, orbitRingSecondaryMat);

  const orbitRingPrimary = new THREE.Mesh(orbitRingPrimaryGeo, orbitRingPrimaryMat);
  orbitRingPrimary.rotation.set(Math.PI / 2 - 0.36, 0.24, 0);
  group.add(orbitRingPrimary);

  const orbitRingSecondary = new THREE.Mesh(orbitRingSecondaryGeo, orbitRingSecondaryMat);
  orbitRingSecondary.rotation.set(Math.PI / 2 + 0.42, -0.3, 0);
  group.add(orbitRingSecondary);

  const victoryGlowLight = new THREE.PointLight('#FAD282', 3.4, 20, 1.5);
  victoryGlowLight.position.set(0, 3.6, 4.8);
  group.add(victoryGlowLight);

  // 2. Twinkling Starfield
  const starCount = 260;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = 12 + Math.random() * 18;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  geometries.push(starGeo);
  const starMat = new THREE.PointsMaterial({
    color: '#FFF6D6',
    size: 0.16,
    sizeAttenuation: true,
  });
  materials.push(starMat);
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // 3. All 4 Cute Team Figurines flying around Earth + Hero Nervous Goat mascot celebrating!
  const orbitSeats: SeatIndex[] = [3, 0, 1, 2];
  const currentChars: Record<SeatIndex, CharacterId> = { ...DEFAULT_SEAT_CHARACTERS };
  const builtReady: Record<SeatIndex, boolean> = {
    0: isCharacterModelReady(currentChars[0]),
    1: isCharacterModelReady(currentChars[1]),
    2: isCharacterModelReady(currentChars[2]),
    3: isCharacterModelReady(currentChars[3]),
  };
  let orbitHorses: HorseMeshHandle[] = orbitSeats.map((seat, idx) => {
    const h = createCharacterPiece(currentChars[seat], seat, idx, mats, horseGeos, false);
    h.shadowMesh.visible = false;
    group.add(h.group);
    return h;
  });

  const setCharacters = (nextChars: Record<SeatIndex, CharacterId>) => {
    orbitSeats.forEach((seat, idx) => {
      const targetChar = nextChars[seat] ?? 'classic';
      const targetReady = isCharacterModelReady(targetChar);
      if (currentChars[seat] === targetChar && builtReady[seat] === targetReady) return;
      currentChars[seat] = targetChar;
      builtReady[seat] = targetReady;
      const old = orbitHorses[idx];
      group.remove(old.group);
      old.dispose();
      const fresh = createCharacterPiece(targetChar, seat, idx, mats, horseGeos, false);
      fresh.shadowMesh.visible = false;
      group.add(fresh.group);
      orbitHorses[idx] = fresh;
    });
  };

  const nervousGoat: GoatMascotHandle = createGoatMascot('nervous', mats, horseGeos, false);
  group.add(nervousGoat.group);

  // 4. Continuously Falling Celebration Confetti Chips (InstancedMesh)
  const confettiCount = 90;
  const confettiGeo = new THREE.BoxGeometry(0.14, 0.03, 0.22);
  geometries.push(confettiGeo);
  const confettiMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.35,
    metalness: 0.15,
  });
  materials.push(confettiMat);
  const confettiInstanced = new THREE.InstancedMesh(confettiGeo, confettiMat, confettiCount);
  confettiInstanced.frustumCulled = false;

  const confettiData = Array.from({ length: confettiCount }, (_, i) => ({
    x: (Math.random() - 0.5) * 14,
    z: (Math.random() - 0.5) * 9 + 1.2,
    yStart: -4.5 + (i / confettiCount) * 10.5,
    fallSpeed: 1.05 + Math.random() * 1.15,
    swayAmp: 0.35 + Math.random() * 0.45,
    swaySpeed: 1.2 + Math.random() * 1.4,
    spinX: (Math.random() - 0.5) * 5,
    spinY: (Math.random() - 0.5) * 5,
    phase: Math.random() * Math.PI * 2,
  }));

  const confettiPalette = [
    new THREE.Color('#49BBA4'),
    new THREE.Color('#EF5751'),
    new THREE.Color('#F1A044'),
    new THREE.Color('#7741B8'),
    new THREE.Color('#FAD282'),
    new THREE.Color('#F5CAD9'),
  ];
  for (let i = 0; i < confettiCount; i++) {
    confettiInstanced.setColorAt(i, confettiPalette[i % confettiPalette.length]);
  }
  if (confettiInstanced.instanceColor) {
    confettiInstanced.instanceColor.needsUpdate = true;
  }
  group.add(confettiInstanced);

  const _dummy = new THREE.Object3D();
  const _winnerColor = new THREE.Color('#FAD282');

  const update = (elapsed: number, dt: number, winnerSeat: SeatIndex | null) => {
    earthGroup.visible = true;
    nervousGoat.group.visible = true;
    confettiInstanced.visible = true;

    earthGroup.rotation.y += dt * 0.22;
    cloudsGroup.rotation.y += dt * 0.14;
    stars.rotation.y += dt * 0.02;

    // Tint victory celebration light and primary orbital ring by winning player's color
    const themeColor =
      winnerSeat !== null ? SEAT_THEMES[winnerSeat].primary : '#FAD282';
    _winnerColor.set(themeColor);
    victoryGlowLight.color.lerp(_winnerColor, 1 - Math.exp(-5 * dt));
    orbitRingPrimaryMat.color.lerp(_winnerColor, 1 - Math.exp(-5 * dt));
    orbitRingPrimaryMat.emissive.lerp(_winnerColor, 1 - Math.exp(-5 * dt));

    // Rotate tilted orbital rings smoothly around Earth
    orbitRingPrimary.rotation.z = elapsed * 0.38;
    orbitRingSecondary.rotation.z = -elapsed * 0.26;

    // 4 Toy horses flying with distinct orbital speeds & playful vertical weaves
    orbitHorses.forEach((h, i) => {
      const isWinner = winnerSeat === h.seat;
      const speed = isWinner ? 0.72 : 0.55 + i * 0.04;
      const angle = elapsed * speed + (i * Math.PI) / 2;
      const radius = isWinner ? 3.45 : 4.25;
      const yOffset =
        Math.sin(elapsed * (1.3 + i * 0.25) + i) * 0.7 + (isWinner ? 0.55 : -0.1);
      h.group.position.set(
        Math.cos(angle) * radius,
        yOffset,
        Math.sin(angle) * radius
      );
      h.group.rotation.y = -angle;
      h.group.rotation.z = -0.18 + Math.sin(elapsed * 2.1 + i) * 0.08;
      const scale = isWinner ? 1.32 : 0.94;
      h.group.scale.setScalar(scale);
      h.setHighlighted(isWinner, isWinner);
      h.updateExpression(elapsed, isWinner, isWinner);
    });

    // Hero Nervous Goat mascot celebrating with excited hops & tilts in front of Earth
    nervousGoat.group.position.set(
      Math.sin(elapsed * 0.9) * 0.65,
      -2.25 + Math.abs(Math.sin(elapsed * 3.8)) * 0.22,
      4.35
    );
    nervousGoat.group.rotation.y = Math.sin(elapsed * 1.8) * 0.28;
    nervousGoat.group.rotation.z = Math.sin(elapsed * 3.8) * 0.08;
    nervousGoat.group.scale.setScalar(1.38);
    nervousGoat.update(elapsed, dt);

    // Continuous falling confetti loop (top y = +6.0 down to y = -4.5)
    const span = 10.5;
    confettiData.forEach((c, i) => {
      const yProgress = ((c.yStart - elapsed * c.fallSpeed + 4.5) % span + span) % span;
      const y = yProgress - 4.5;
      const swayX = Math.sin(elapsed * c.swaySpeed + c.phase) * c.swayAmp;
      const swayZ = Math.cos(elapsed * c.swaySpeed * 0.8 + c.phase) * c.swayAmp * 0.5;

      _dummy.position.set(c.x + swayX, y, c.z + swayZ);
      _dummy.rotation.set(
        elapsed * c.spinX + c.phase,
        elapsed * c.spinY,
        elapsed * 1.6 + i
      );
      _dummy.updateMatrix();
      confettiInstanced.setMatrixAt(i, _dummy.matrix);
    });
    confettiInstanced.instanceMatrix.needsUpdate = true;
  };

  const updateBoot = (elapsed: number, dt: number) => {
    earthGroup.visible = false;
    nervousGoat.group.visible = false;
    confettiInstanced.visible = false;

    stars.rotation.y += dt * 0.045;
    stars.rotation.x = Math.sin(elapsed * 0.18) * 0.08;

    _winnerColor.set('#FAD282');
    victoryGlowLight.color.lerp(_winnerColor, 1 - Math.exp(-5 * dt));
    orbitRingPrimaryMat.color.lerp(_winnerColor, 1 - Math.exp(-5 * dt));
    orbitRingPrimaryMat.emissive.lerp(_winnerColor, 1 - Math.exp(-5 * dt));

    orbitRingPrimary.rotation.z = elapsed * 0.42;
    orbitRingSecondary.rotation.z = -elapsed * 0.3;

    orbitHorses.forEach((h, i) => {
      const speed = 0.62 + i * 0.07;
      const angle = elapsed * speed + (i * Math.PI) / 2 + 0.4;
      const rx = 5.2 + (i % 2) * 0.85;
      const rz = 4.3 + ((i + 1) % 2) * 0.75;
      const yOffset = Math.sin(elapsed * (1.25 + i * 0.22) + i * 1.4) * 1.35 + 0.15;
      h.group.position.set(
        Math.cos(angle) * rx,
        yOffset,
        Math.sin(angle) * rz
      );
      h.group.rotation.y = -angle + Math.sin(elapsed * 1.1 + i) * 0.22;
      h.group.rotation.z = -0.2 + Math.sin(elapsed * 2.0 + i) * 0.12;
      h.group.rotation.x = Math.cos(elapsed * 1.6 + i) * 0.1;
      h.group.scale.setScalar(1.06);
      h.setHighlighted(true, false, false);
      h.updateExpression(elapsed, true, false, false);
    });
  };

  return {
    group,
    nervousGoat,
    setCharacters,
    update,
    updateBoot,
    dispose: () => {
      orbitHorses.forEach((h) => h.dispose());
      nervousGoat.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
