import * as THREE from 'three';
import type { SeatIndex } from '../game/boardGeometry.ts';
import type { SceneMaterialLibrary } from './materials.ts';

export interface HorseMeshHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  shadowMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  seat: SeatIndex;
  horseId: number;
  setHighlighted: (selectable: boolean, selected: boolean, hovered?: boolean) => void;
  updateExpression: (
    elapsed: number,
    isSelectable: boolean,
    isSelected: boolean,
    isHovered?: boolean
  ) => void;
  dispose: () => void;
}

/**
 * Shared sculpted toy geometries for all 16 horses + cosmic victory horses.
 */
export interface HorseSharedGeometries {
  bodyPedestalGeo: THREE.LatheGeometry;
  neckBridgeGeo: THREE.SphereGeometry;
  headGeo: THREE.SphereGeometry;
  snoutGeo: THREE.SphereGeometry;
  nostrilGeo: THREE.SphereGeometry;
  muzzleBridleGeo: THREE.TorusGeometry;
  cheekStrapGeo: THREE.CylinderGeometry;
  earGeo: THREE.SphereGeometry;
  forelockGeo: THREE.SphereGeometry;
  maneTuftGeo: THREE.SphereGeometry;
  eyeGeo: THREE.SphereGeometry;
  pupilGeo: THREE.SphereGeometry;
  catchlightGeo: THREE.SphereGeometry;
  haloGeo: THREE.RingGeometry;
  shadowGeo: THREE.PlaneGeometry;
  hitGeo: THREE.CylinderGeometry;
  dispose: () => void;
}

export function createHorseSharedGeometries(): HorseSharedGeometries {
  // Continuous turned chess-knight silhouette matching the Behance video (00:01, 00:06):
  // Double-tier flared foot ring -> concave waist -> tall smooth tapered bell torso up to neck
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.365, 0.0),
    new THREE.Vector2(0.375, 0.045),
    new THREE.Vector2(0.35, 0.095),
    new THREE.Vector2(0.295, 0.13),
    new THREE.Vector2(0.325, 0.165),
    new THREE.Vector2(0.285, 0.21),
    new THREE.Vector2(0.255, 0.34),
    new THREE.Vector2(0.215, 0.52),
    new THREE.Vector2(0.175, 0.68),
    new THREE.Vector2(0.14, 0.78),
    new THREE.Vector2(0.0, 0.79),
  ];
  const bodyPedestalGeo = new THREE.LatheGeometry(pts, 28);
  const neckBridgeGeo = new THREE.SphereGeometry(0.195, 18, 14);
  const headGeo = new THREE.SphereGeometry(0.235, 22, 18);
  const snoutGeo = new THREE.SphereGeometry(0.155, 20, 16);
  const nostrilGeo = new THREE.SphereGeometry(0.022, 10, 8);
  const muzzleBridleGeo = new THREE.TorusGeometry(0.135, 0.021, 10, 24);
  const cheekStrapGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.26, 10);
  const earGeo = new THREE.SphereGeometry(0.085, 14, 12);
  const forelockGeo = new THREE.SphereGeometry(0.088, 14, 12);
  const maneTuftGeo = new THREE.SphereGeometry(0.096, 16, 12);
  const eyeGeo = new THREE.SphereGeometry(0.072, 16, 14);
  const pupilGeo = new THREE.SphereGeometry(0.044, 14, 12);
  const catchlightGeo = new THREE.SphereGeometry(0.016, 8, 8);
  const haloGeo = new THREE.RingGeometry(0.38, 0.5, 32);
  const shadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
  const hitGeo = new THREE.CylinderGeometry(0.43, 0.43, 1.24, 12);

  return {
    bodyPedestalGeo,
    neckBridgeGeo,
    headGeo,
    snoutGeo,
    nostrilGeo,
    muzzleBridleGeo,
    cheekStrapGeo,
    earGeo,
    forelockGeo,
    maneTuftGeo,
    eyeGeo,
    pupilGeo,
    catchlightGeo,
    haloGeo,
    shadowGeo,
    hitGeo,
    dispose: () => {
      bodyPedestalGeo.dispose();
      neckBridgeGeo.dispose();
      headGeo.dispose();
      snoutGeo.dispose();
      nostrilGeo.dispose();
      muzzleBridleGeo.dispose();
      cheekStrapGeo.dispose();
      earGeo.dispose();
      forelockGeo.dispose();
      maneTuftGeo.dispose();
      eyeGeo.dispose();
      pupilGeo.dispose();
      catchlightGeo.dispose();
      haloGeo.dispose();
      shadowGeo.dispose();
      hitGeo.dispose();
    },
  };
}

/**
 * Assemble a sculpted 3D Toy Horse figurine matching the Behance video (00:01 & 00:06):
 * smooth double-tier chess-knight pedestal torso, chubby snout with nostrils & wrapped bridle,
 * big glossy cartoon eyes with catchlights, rounded teardrop ears, forelock curl & 5-wave mane.
 */
export function createToyHorse(
  seat: SeatIndex,
  horseId: number,
  mats: SceneMaterialLibrary,
  geos: HorseSharedGeometries,
  castShadows: boolean
): HorseMeshHandle {
  const group = new THREE.Group();
  group.name = `horse-${seat}-${horseId}`;

  // Ground contact shadow plane
  const shadowMesh = new THREE.Mesh(geos.shadowGeo, mats.contactShadow);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  group.add(shadowMesh);

  // Selection halo ring on ground
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#FFF6C8',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const haloMesh = new THREE.Mesh(geos.haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.022;
  haloMesh.visible = false;
  group.add(haloMesh);

  // Articulated body group (hops/bobs independently of ground shadow)
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const plasticMat = mats.seatPlastic[seat];

  // 1. Continuous turned chess-knight pedestal torso
  const pedestal = new THREE.Mesh(geos.bodyPedestalGeo, plasticMat);
  pedestal.castShadow = castShadows;
  pedestal.receiveShadow = true;
  bodyGroup.add(pedestal);

  // 2. Smooth chest/neck transition curve
  const neckBridge = new THREE.Mesh(geos.neckBridgeGeo, plasticMat);
  neckBridge.position.set(0, 0.66, 0.04);
  neckBridge.scale.set(0.92, 1.15, 1.05);
  neckBridge.castShadow = castShadows;
  bodyGroup.add(neckBridge);

  // 3. Big cute rounded head
  const head = new THREE.Mesh(geos.headGeo, plasticMat);
  head.position.set(0, 0.87, 0.09);
  head.scale.set(0.94, 1.02, 1.06);
  head.castShadow = castShadows;
  bodyGroup.add(head);

  // 4. Chubby rounded snout / muzzle facing +Z
  const snout = new THREE.Mesh(geos.snoutGeo, plasticMat);
  snout.position.set(0, 0.81, 0.27);
  snout.scale.set(1.02, 0.88, 1.18);
  snout.castShadow = castShadows;
  bodyGroup.add(snout);

  // 5. Cute paired nostrils on tip of snout
  [-1, 1].forEach((side) => {
    const nostril = new THREE.Mesh(geos.nostrilGeo, mats.eyePupil);
    nostril.position.set(side * 0.052, 0.835, 0.425);
    nostril.scale.set(0.9, 1.1, 0.6);
    bodyGroup.add(nostril);
  });

  // 6. Sculpted bridle ring wrapping around the snout + cheek straps (matching video 00:01)
  const muzzleBridle = new THREE.Mesh(geos.muzzleBridleGeo, plasticMat);
  muzzleBridle.position.set(0, 0.815, 0.285);
  muzzleBridle.rotation.x = 0.22;
  bodyGroup.add(muzzleBridle);

  const collarAccent = new THREE.Mesh(geos.muzzleBridleGeo, mats.bridleGold);
  collarAccent.position.set(0, 0.44, 0.02);
  collarAccent.scale.set(1.55, 1.55, 1.0);
  collarAccent.rotation.x = Math.PI / 2 + 0.14;
  bodyGroup.add(collarAccent);

  [-1, 1].forEach((side) => {
    const strap = new THREE.Mesh(geos.cheekStrapGeo, mats.bridleGold);
    strap.position.set(side * 0.145, 0.72, 0.18);
    strap.rotation.x = -0.62;
    strap.rotation.z = side * 0.16;
    bodyGroup.add(strap);
  });

  // 7. Soft rounded teardrop toy ears
  const earMeshes: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(geos.earGeo, plasticMat);
    ear.position.set(side * 0.125, 1.1, 0.02);
    ear.scale.set(0.62, 1.25, 0.48);
    ear.rotation.z = -side * 0.34;
    ear.rotation.x = -0.18;
    ear.castShadow = castShadows;
    bodyGroup.add(ear);
    earMeshes.push(ear);
  });

  // 8. Plump forelock curl + 5 sculpted mane waves down the neck
  const forelock = new THREE.Mesh(geos.forelockGeo, plasticMat);
  forelock.position.set(0, 1.07, 0.14);
  forelock.scale.set(0.95, 0.9, 1.12);
  forelock.castShadow = castShadows;
  bodyGroup.add(forelock);

  const manePositions: [number, number, number, number][] = [
    [0, 1.03, -0.08, 1.05],
    [0, 0.91, -0.15, 1.12],
    [0, 0.77, -0.16, 1.06],
    [0, 0.63, -0.15, 0.98],
    [0, 0.50, -0.14, 0.88],
  ];
  manePositions.forEach(([mx, my, mz, ms]) => {
    const tuft = new THREE.Mesh(geos.maneTuftGeo, plasticMat);
    tuft.position.set(mx, my, mz);
    tuft.scale.set(0.86 * ms, 1.08 * ms, 1.08 * ms);
    tuft.castShadow = castShadows;
    bodyGroup.add(tuft);
  });

  // 9. Big glossy cartoon eyes with dark iris, glancing pupils & bright white catchlight
  const eyeGroups: THREE.Group[] = [];
  const pupilMeshes: { mesh: THREE.Mesh; baseX: number; baseZ: number }[] = [];
  [-1, 1].forEach((side) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.165, 0.925, 0.185);
    bodyGroup.add(eyeSocket);
    eyeGroups.push(eyeSocket);

    const eye = new THREE.Mesh(geos.eyeGeo, mats.eyeWhite);
    eye.scale.set(0.85, 1.08, 0.95);
    eyeSocket.add(eye);

    const pupil = new THREE.Mesh(geos.pupilGeo, mats.eyePupil);
    const baseX = side * 0.033;
    const baseZ = 0.03;
    pupil.position.set(baseX, 0.005, baseZ);
    eyeSocket.add(pupil);
    pupilMeshes.push({ mesh: pupil, baseX, baseZ });

    const catchlight = new THREE.Mesh(geos.catchlightGeo, mats.eyeWhite);
    catchlight.position.set(side * 0.053, 0.027, 0.053);
    eyeSocket.add(catchlight);
  });

  // Invisible hit mesh for crisp raycasting
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(geos.hitGeo, hitMat);
  hitMesh.position.y = 0.6;
  hitMesh.userData = { kind: 'horse', seat, horseId };
  group.add(hitMesh);

  const phaseOffset = seat * 1.45 + horseId * 0.85;

  return {
    group,
    bodyGroup,
    shadowMesh,
    hitMesh,
    haloMesh,
    seat,
    horseId,
    setHighlighted: (selectable: boolean, selected: boolean, hovered = false) => {
      haloMesh.visible = selectable || selected || hovered;
      haloMat.color.set(selected ? '#F15F57' : hovered ? '#FAD282' : '#FAF0DC');
      haloMat.opacity = selected ? 0.98 : hovered ? 0.94 : 0.82;
    },
    updateExpression: (
      elapsed: number,
      isSelectable: boolean,
      isSelected: boolean,
      isHovered = false
    ) => {
      // Staggered natural blink every ~3.9s
      const blinkCycle = (elapsed + phaseOffset) % 3.9;
      const blinkY =
        blinkCycle > 3.74
          ? Math.max(0.14, Math.abs(Math.cos(((blinkCycle - 3.74) / 0.16) * Math.PI)))
          : 1;
      eyeGroups.forEach((eg) => {
        eg.scale.y = blinkY;
      });

      // Subtle curious eye glances left & right
      const glance =
        Math.sin(elapsed * 1.35 + phaseOffset) > 0.72
          ? Math.sin(elapsed * 2.7 + phaseOffset) * 0.012
          : 0;
      pupilMeshes.forEach(({ mesh, baseX, baseZ }) => {
        mesh.position.x = baseX + glance * 0.45;
        mesh.position.z = baseZ + glance;
      });

      // Ear wiggles boosted when hovered/selectable/selected
      const activeFactor = isSelected ? 1.4 : isHovered ? 1.25 : isSelectable ? 1.0 : 0.4;
      const earWiggle =
        Math.sin(elapsed * (isSelectable || isHovered ? 7.5 : 2.3) + phaseOffset) *
        (0.055 * activeFactor);
      earMeshes[0].rotation.z = 0.34 + earWiggle;
      earMeshes[1].rotation.z = -0.34 - earWiggle;

      // Distinct per-character personality animations:
      // 3 (Mint): Curious head tilt
      // 2 (Coral): Confident nod
      // 0 (Orange): Playful mischievous bounce/tilt
      // 1 (Purple): Graceful sway
      let rotX = 0;
      let rotZ = 0;
      const amp = isSelected ? 1.45 : isHovered ? 1.25 : isSelectable ? 1.1 : 0.75;

      if (seat === 3) {
        // Mint: curious head/body tilt with occasional inquisitive hold
        const curiosity = Math.sin(elapsed * 1.4 + phaseOffset);
        rotZ = Math.sign(curiosity) * Math.pow(Math.abs(curiosity), 0.7) * 0.095 * amp;
        rotX = Math.sin(elapsed * 2.1 + phaseOffset) * 0.03 * amp;
      } else if (seat === 2) {
        // Coral: confident upright forward nod
        rotX = Math.max(0, Math.sin(elapsed * 2.6 + phaseOffset)) * 0.095 * amp;
        rotZ = Math.sin(elapsed * 1.3 + phaseOffset) * 0.025 * amp;
      } else if (seat === 0) {
        // Orange: playful mischievous wiggle
        rotZ = Math.sin(elapsed * 4.4 + phaseOffset) * 0.075 * amp;
        rotX = Math.cos(elapsed * 3.8 + phaseOffset) * 0.05 * amp;
      } else {
        // Purple: graceful rhythmic sway
        rotZ = Math.sin(elapsed * 1.9 + phaseOffset) * 0.08 * amp;
        rotX = Math.sin(elapsed * 0.95 + phaseOffset) * 0.035 * amp;
      }

      bodyGroup.rotation.x = rotX;
      bodyGroup.rotation.z = rotZ;
    },
    dispose: () => {
      haloMat.dispose();
      hitMat.dispose();
    },
  };
}
