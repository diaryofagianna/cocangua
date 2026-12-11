import * as THREE from 'three';
import type { SceneMaterialLibrary } from './materials.ts';
import type { HorseSharedGeometries } from './horseModel.ts';

export type GoatMood = 'sleepy' | 'nervous';

export interface GoatMascotHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Mint Goat Mascot ("Mùi Đá Ngọ" character from the Behance video 00:06-00:09 & 00:18-00:20).
 * Supports two moods:
 *  - 'sleepy': drooping half-closed eyelids, gentle breathing sway, relaxed head nod
 *  - 'nervous': wide alert eyes with darting pupils, ear twitches, quick nervous jitter
 */
export function createGoatMascot(
  mood: GoatMood,
  mats: SceneMaterialLibrary,
  horseGeos: HorseSharedGeometries,
  castShadows: boolean
): GoatMascotHandle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Contact shadow disc
  const shadowMesh = new THREE.Mesh(horseGeos.shadowGeo, mats.contactShadow);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  group.add(shadowMesh);

  // Mint Teal plastic body matching Seat 3 & Behance "Mùi" mascot
  const mintPlastic = mats.seatPlastic[3];

  // 1. Turned chess-pawn pedestal base
  const pedestal = new THREE.Mesh(horseGeos.bodyPedestalGeo, mintPlastic);
  pedestal.castShadow = castShadows;
  pedestal.receiveShadow = true;
  bodyGroup.add(pedestal);

  // 2. Neck & Head
  const neckBridge = new THREE.Mesh(horseGeos.neckBridgeGeo, mintPlastic);
  neckBridge.position.set(0, 0.66, 0.02);
  neckBridge.scale.set(0.9, 1.08, 0.98);
  bodyGroup.add(neckBridge);

  const head = new THREE.Mesh(horseGeos.headGeo, mintPlastic);
  head.position.set(0, 0.87, 0.07);
  head.scale.set(1.06, 0.96, 1.02);
  head.castShadow = castShadows;
  bodyGroup.add(head);

  // 3. Peach/coral snout patch + cute pink nose + fluffy two-tuft goatee beard
  const muzzleGeo = trackGeo(new THREE.SphereGeometry(0.13, 18, 14));
  const muzzle = new THREE.Mesh(muzzleGeo, mats.goatMuzzlePeach);
  muzzle.position.set(0, 0.82, 0.245);
  muzzle.scale.set(1.12, 0.82, 0.78);
  bodyGroup.add(muzzle);

  const noseGeo = trackGeo(new THREE.SphereGeometry(0.036, 12, 10));
  const nose = new THREE.Mesh(noseGeo, mats.seatMatte[2]);
  nose.position.set(0, 0.845, 0.34);
  nose.scale.set(1.2, 0.85, 0.75);
  bodyGroup.add(nose);

  const beardTuftGeo = trackGeo(new THREE.SphereGeometry(0.055, 12, 10));
  [-1, 1].forEach((side) => {
    const tuft = new THREE.Mesh(beardTuftGeo, mats.goatBeardCream);
    tuft.position.set(side * 0.042, 0.695, 0.22);
    tuft.scale.set(0.85, 1.35, 0.85);
    tuft.rotation.z = side * 0.2;
    bodyGroup.add(tuft);
  });

  // 4. Curved caramel-brown goat horns
  const hornCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, 1.04, 0.02),
    new THREE.Vector3(-0.16, 1.18, -0.02),
    new THREE.Vector3(-0.22, 1.24, -0.10),
  ]);
  const hornCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.08, 1.04, 0.02),
    new THREE.Vector3(0.16, 1.18, -0.02),
    new THREE.Vector3(0.22, 1.24, -0.10),
  ]);
  [hornCurveLeft, hornCurveRight].forEach((curve) => {
    const hornGeo = trackGeo(new THREE.TubeGeometry(curve, 12, 0.038, 10, false));
    const horn = new THREE.Mesh(hornGeo, mats.goatHornBrown);
    horn.castShadow = castShadows;
    bodyGroup.add(horn);

    const tipPt = curve.getPoint(1);
    const tipGeo = trackGeo(new THREE.SphereGeometry(0.032, 10, 8));
    const tip = new THREE.Mesh(tipGeo, mats.goatHornBrown);
    tip.position.copy(tipPt);
    bodyGroup.add(tip);
  });

  // 5. Floppy rounded goat ears extending sideways
  const flopEarGeo = trackGeo(new THREE.SphereGeometry(0.11, 14, 12));
  const earMeshes: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(flopEarGeo, mintPlastic);
    ear.position.set(side * 0.27, 0.94, 0.02);
    ear.scale.set(1.35, 0.55, 0.58);
    ear.rotation.z = side * 0.35;
    ear.castShadow = castShadows;
    bodyGroup.add(ear);
    earMeshes.push(ear);
  });

  // 6. Expressive eyes (sleepy vs nervous)
  const eyeSocketGeo = trackGeo(new THREE.SphereGeometry(0.072, 16, 14));
  const pupilGeo = trackGeo(new THREE.SphereGeometry(mood === 'nervous' ? 0.028 : 0.038, 12, 10));
  const lidGeo = trackGeo(
    new THREE.SphereGeometry(0.076, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
  );

  const eyeGroups: THREE.Group[] = [];
  const pupilMeshes: THREE.Mesh[] = [];
  const lidMeshes: THREE.Mesh[] = [];

  [-1, 1].forEach((side) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.11, 0.92, 0.245);
    bodyGroup.add(eyeSocket);
    eyeGroups.push(eyeSocket);

    const white = new THREE.Mesh(eyeSocketGeo, mats.eyeWhite);
    white.scale.set(0.95, mood === 'nervous' ? 1.15 : 0.95, 0.65);
    eyeSocket.add(white);

    const pupil = new THREE.Mesh(pupilGeo, mats.eyePupil);
    pupil.position.set(0, mood === 'sleepy' ? -0.012 : 0, 0.044);
    eyeSocket.add(pupil);
    pupilMeshes.push(pupil);

    if (mood === 'sleepy') {
      const lid = new THREE.Mesh(lidGeo, mats.goatEyelidMint);
      lid.rotation.x = 0.22;
      lid.scale.set(1.02, 1.0, 0.72);
      eyeSocket.add(lid);
      lidMeshes.push(lid);
    }
  });

  const phaseOffset = mood === 'sleepy' ? 0.4 : 2.3;

  const update = (elapsed: number, _dt: number) => {
    if (mood === 'sleepy') {
      // Gentle float, rhythmic breathing & cozy side-to-side lean
      const breath = Math.sin(elapsed * 1.8 + phaseOffset);
      bodyGroup.position.y = 0.03 + breath * 0.035;
      bodyGroup.rotation.z = Math.sin(elapsed * 1.1) * 0.08;
      bodyGroup.rotation.x = 0.06 + Math.sin(elapsed * 1.45) * 0.05;
      const breathScale = 1 + breath * 0.02;
      bodyGroup.scale.set(breathScale, 1 - breath * 0.015, breathScale);

      const drowsyBlink = (elapsed % 4.0) > 3.55 ? 0.22 : 1.0;
      eyeGroups.forEach((eg) => {
        eg.scale.y = drowsyBlink;
      });
      earMeshes[0].rotation.z = -0.38 + Math.sin(elapsed * 1.3) * 0.06;
      earMeshes[1].rotation.z = 0.38 - Math.sin(elapsed * 1.3) * 0.06;
    } else {
      // Nervous / celebratory goat: energetic hops, cheerful leans & darting eyes
      const hop = Math.abs(Math.sin(elapsed * 5.2)) * 0.14;
      bodyGroup.position.y = hop;
      bodyGroup.rotation.z = Math.sin(elapsed * 5.2) * 0.11;
      bodyGroup.rotation.y = Math.sin(elapsed * 2.5) * 0.18;

      const dartX = Math.sin(elapsed * 3.6) * 0.02;
      pupilMeshes.forEach((p) => {
        p.position.x = dartX;
      });

      const earTwitch = Math.sin(elapsed * 11.0) > 0.65 ? 0.18 : 0;
      earMeshes[0].rotation.z = -0.24 - earTwitch;
      earMeshes[1].rotation.z = 0.24 + earTwitch;
    }
  };

  return {
    group,
    bodyGroup,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
    },
  };
}
