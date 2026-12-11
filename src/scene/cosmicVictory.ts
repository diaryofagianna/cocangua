import * as THREE from 'three';
import type { SeatIndex } from '../game/boardGeometry.ts';
import type { SceneMaterialLibrary } from './materials.ts';
import { createToyHorse, type HorseMeshHandle, type HorseSharedGeometries } from './horseModel.ts';
import { createGoatMascot, type GoatMascotHandle } from './goatMascotModel.ts';

export interface CosmicVictoryHandle {
  group: THREE.Group;
  update: (elapsed: number, dt: number, winnerSeat: SeatIndex | null) => void;
  dispose: () => void;
}

/**
 * Screen 05 Cosmic Victory Diorama directly inspired by the Behance video outro (00:10-00:16):
 * Midnight space backdrop, 3D Earth with continents & clouds, orbiting cute toy horses,
 * and twinkling stars + confetti.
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

  // 3. All 4 Cute Toy Horses flying around Earth + Hero Nervous Goat mascot celebrating!
  const orbitHorses: HorseMeshHandle[] = ([3, 0, 1, 2] as SeatIndex[]).map(
    (seat, idx) => {
      const h = createToyHorse(seat, idx, mats, horseGeos, false);
      group.add(h.group);
      return h;
    }
  );

  const nervousGoat: GoatMascotHandle = createGoatMascot('nervous', mats, horseGeos, false);
  group.add(nervousGoat.group);

  // 4. Floating Celebration Confetti Chips (InstancedMesh)
  const confettiCount = 60;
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

  const confettiData = Array.from({ length: confettiCount }, () => ({
    angle: Math.random() * Math.PI * 2,
    radius: 3.2 + Math.random() * 4.5,
    y: (Math.random() - 0.5) * 5.0,
    speed: 0.4 + Math.random() * 0.7,
    spin: Math.random() * 3,
  }));

  const confettiPalette = [
    new THREE.Color('#49BBA4'),
    new THREE.Color('#EF5751'),
    new THREE.Color('#F1A044'),
    new THREE.Color('#7741B8'),
    new THREE.Color('#F3C75F'),
  ];
  for (let i = 0; i < confettiCount; i++) {
    confettiInstanced.setColorAt(i, confettiPalette[i % confettiPalette.length]);
  }
  if (confettiInstanced.instanceColor) {
    confettiInstanced.instanceColor.needsUpdate = true;
  }
  group.add(confettiInstanced);

  const _dummy = new THREE.Object3D();

  const update = (elapsed: number, dt: number, winnerSeat: SeatIndex | null) => {
    earthGroup.rotation.y += dt * 0.22;
    cloudsGroup.rotation.y += dt * 0.14;
    stars.rotation.y += dt * 0.02;

    orbitHorses.forEach((h, i) => {
      const isWinner = winnerSeat === h.seat;
      const angle = elapsed * 0.65 + (i * Math.PI) / 2;
      const radius = isWinner ? 3.55 : 4.25;
      const yOffset = Math.sin(elapsed * 1.4 + i) * 0.65 + (isWinner ? 0.5 : -0.1);
      h.group.position.set(
        Math.cos(angle) * radius,
        yOffset,
        Math.sin(angle) * radius
      );
      h.group.rotation.y = -angle;
      h.group.rotation.z = -0.18;
      const scale = isWinner ? 1.32 : 0.92;
      h.group.scale.setScalar(scale);
      h.setHighlighted(isWinner, isWinner);
      h.updateExpression(elapsed, isWinner, isWinner);
    });

    // Hero Nervous Goat mascot celebrating with excited hops & tilts in front of Earth
    nervousGoat.group.position.set(
      Math.sin(elapsed * 0.9) * 0.65,
      -2.3 + Math.abs(Math.sin(elapsed * 3.8)) * 0.25,
      4.3
    );
    nervousGoat.group.rotation.y = Math.sin(elapsed * 1.8) * 0.28;
    nervousGoat.group.rotation.z = Math.sin(elapsed * 3.8) * 0.1;
    nervousGoat.group.scale.setScalar(1.38);
    nervousGoat.update(elapsed, dt);

    confettiData.forEach((c, i) => {
      const a = c.angle + elapsed * c.speed * 0.4;
      const y = c.y + Math.sin(elapsed * c.speed + i) * 0.6;
      _dummy.position.set(Math.cos(a) * c.radius, y, Math.sin(a) * c.radius);
      _dummy.rotation.set(elapsed * c.spin, elapsed * 1.4, i);
      _dummy.updateMatrix();
      confettiInstanced.setMatrixAt(i, _dummy.matrix);
    });
    confettiInstanced.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      orbitHorses.forEach((h) => h.dispose());
      nervousGoat.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
