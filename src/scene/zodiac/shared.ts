import * as THREE from 'three';
import type { SeatIndex } from '../../game/boardGeometry.ts';
import type { CharacterId } from '../../game/characters.ts';
import type { SceneMaterialLibrary } from '../materials.ts';
import type { HorseMeshHandle, HorseSharedGeometries } from '../horseModel.ts';

export interface EarGroupEntry {
  mesh: THREE.Object3D;
  baseRotZ: number;
  side: number;
}

export interface EyeLayout {
  centerY: number;
  distX: number;
  posZ: number;
  scale: number;
}

export interface ZodiacSculptContext {
  bodyGroup: THREE.Group;
  head: THREE.Mesh;
  plasticMat: THREE.Material;
  mats: SceneMaterialLibrary;
  geos: HorseSharedGeometries;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  earGroups: EarGroupEntry[];
  setEyeLayout: (layout: Partial<EyeLayout>) => void;
}

export type ZodiacSculptFn = (ctx: ZodiacSculptContext) => void;

function addCartoonEyes(
  bodyGroup: THREE.Group,
  mats: SceneMaterialLibrary,
  geos: HorseSharedGeometries,
  xDist: number,
  yPos: number,
  zPos: number,
  scale = 1.0
): {
  eyeGroups: THREE.Group[];
  pupilMeshes: { mesh: THREE.Mesh; baseX: number; baseZ: number }[];
} {
  const eyeGroups: THREE.Group[] = [];
  const pupilMeshes: { mesh: THREE.Mesh; baseX: number; baseZ: number }[] = [];

  [-1, 1].forEach((side) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * xDist, yPos, zPos);
    eyeSocket.scale.setScalar(scale);
    bodyGroup.add(eyeSocket);
    eyeGroups.push(eyeSocket);

    const eye = new THREE.Mesh(geos.eyeGeo, mats.eyeWhite);
    eye.scale.set(0.88, 1.08, 0.85);
    eyeSocket.add(eye);

    const pupil = new THREE.Mesh(geos.pupilGeo, mats.eyePupil);
    const baseX = side * 0.02;
    const baseZ = 0.036;
    pupil.position.set(baseX, 0.004, baseZ);
    eyeSocket.add(pupil);
    pupilMeshes.push({ mesh: pupil, baseX, baseZ });

    const catchlight = new THREE.Mesh(geos.catchlightGeo, mats.eyeWhite);
    catchlight.position.set(side * 0.038, 0.025, 0.056);
    eyeSocket.add(catchlight);
  });

  return { eyeGroups, pupilMeshes };
}

export function buildZodiacPiece(
  character: CharacterId,
  seat: SeatIndex,
  horseId: number,
  mats: SceneMaterialLibrary,
  geos: HorseSharedGeometries,
  castShadows: boolean,
  sculptFn: ZodiacSculptFn
): HorseMeshHandle {
  const group = new THREE.Group();
  group.name = `piece-${character}-${seat}-${horseId}`;

  const localGeos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMats.push(m);
    return m;
  };

  // Ground contact shadow
  const shadowMesh = new THREE.Mesh(geos.shadowGeo, mats.contactShadow);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  group.add(shadowMesh);

  // Selection halo ring on ground
  const haloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#FFF6C8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    })
  );
  const haloMesh = new THREE.Mesh(geos.haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.022;
  haloMesh.visible = false;
  group.add(haloMesh);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const plasticMat = mats.seatPlastic[seat];
  const goldMat = mats.bridleGold;

  // Shared turned pedestal + golden collar base for cohesive chess-toy family
  const pedestal = new THREE.Mesh(geos.bodyPedestalGeo, plasticMat);
  pedestal.castShadow = castShadows;
  pedestal.receiveShadow = true;
  bodyGroup.add(pedestal);

  const collarAccent = new THREE.Mesh(geos.muzzleBridleGeo, goldMat);
  collarAccent.position.set(0, 0.44, 0.02);
  collarAccent.scale.set(1.52, 1.52, 1.0);
  collarAccent.rotation.x = Math.PI / 2 + 0.1;
  bodyGroup.add(collarAccent);

  const neckBridge = new THREE.Mesh(geos.neckBridgeGeo, plasticMat);
  neckBridge.position.set(0, 0.66, 0.02);
  neckBridge.scale.set(0.92, 1.08, 0.98);
  neckBridge.castShadow = castShadows;
  bodyGroup.add(neckBridge);

  const head = new THREE.Mesh(geos.headGeo, plasticMat);
  head.position.set(0, 0.88, 0.05);
  head.scale.set(1.06, 0.98, 1.04);
  head.castShadow = castShadows;
  bodyGroup.add(head);

  const earGroups: EarGroupEntry[] = [];
  const eyeLayout: EyeLayout = {
    centerY: 0.92,
    distX: 0.135,
    posZ: 0.235,
    scale: 0.98,
  };

  sculptFn({
    bodyGroup,
    head,
    plasticMat,
    mats,
    geos,
    castShadows,
    trackGeo,
    trackMat,
    earGroups,
    setEyeLayout: (patch) => {
      Object.assign(eyeLayout, patch);
    },
  });

  const { eyeGroups, pupilMeshes } = addCartoonEyes(
    bodyGroup,
    mats,
    geos,
    eyeLayout.distX,
    eyeLayout.centerY,
    eyeLayout.posZ,
    eyeLayout.scale
  );

  // Invisible hit mesh for raycasting
  const hitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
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
      const blinkCycle = (elapsed + phaseOffset) % 3.9;
      const blinkY =
        blinkCycle > 3.74
          ? Math.max(0.14, Math.abs(Math.cos(((blinkCycle - 3.74) / 0.16) * Math.PI)))
          : 1;
      eyeGroups.forEach((eg) => {
        eg.scale.y = blinkY * eyeLayout.scale;
      });

      const glance =
        Math.sin(elapsed * 1.35 + phaseOffset) > 0.72
          ? Math.sin(elapsed * 2.7 + phaseOffset) * 0.012
          : 0;
      pupilMeshes.forEach(({ mesh, baseX, baseZ }) => {
        mesh.position.x = baseX + glance * 0.45;
        mesh.position.z = baseZ + glance;
      });

      const activeFactor = isSelected ? 1.55 : isHovered ? 1.3 : isSelectable ? 1.05 : 0.42;
      const wiggle =
        Math.sin(elapsed * (isSelected || isHovered ? 8.0 : isSelectable ? 6.2 : 2.3) + phaseOffset) *
        (0.06 * activeFactor);
      earGroups.forEach(({ mesh, baseRotZ, side }) => {
        mesh.rotation.z = baseRotZ + side * wiggle;
      });

      const amp = isSelected ? 1.65 : isHovered ? 1.3 : isSelectable ? 1.12 : 0.72;
      let rotX = 0;
      let rotZ = 0;
      if (isSelected) {
        rotZ = Math.sin(elapsed * 5.2 + phaseOffset) * 0.16;
        rotX = Math.cos(elapsed * 4.4 + phaseOffset) * 0.09;
      } else if (seat === 3) {
        const curiosity = Math.sin(elapsed * 1.4 + phaseOffset);
        rotZ = Math.sign(curiosity) * Math.pow(Math.abs(curiosity), 0.7) * 0.095 * amp;
        rotX = Math.sin(elapsed * 2.1 + phaseOffset) * 0.03 * amp;
      } else if (seat === 2) {
        rotX = Math.max(0, Math.sin(elapsed * 2.6 + phaseOffset)) * 0.095 * amp;
        rotZ = Math.sin(elapsed * 1.3 + phaseOffset) * 0.025 * amp;
      } else if (seat === 0) {
        rotZ = Math.sin(elapsed * 4.4 + phaseOffset) * 0.075 * amp;
        rotX = Math.cos(elapsed * 3.8 + phaseOffset) * 0.05 * amp;
      } else {
        rotZ = Math.sin(elapsed * 1.9 + phaseOffset) * 0.08 * amp;
        rotX = Math.sin(elapsed * 0.95 + phaseOffset) * 0.035 * amp;
      }

      bodyGroup.rotation.x = rotX;
      bodyGroup.rotation.z = rotZ;
    },
    dispose: () => {
      localGeos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
    },
  };
}
