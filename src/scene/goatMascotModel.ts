import * as THREE from 'three';
import type { SceneMaterialLibrary } from './materials.ts';
import type { HorseSharedGeometries } from './horseModel.ts';

export type GoatMood = 'sleepy' | 'nervous';

export interface GoatMascotHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  setHovered: (hovered: boolean) => void;
  triggerInteraction: () => void;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Mint Goat Mascot ("Mùi Đá Ngọ" character).
 * Supports two moods with interactive hover & tap/click reactions:
 *  - 'sleepy': drooping half-closed eyelids, gentle breathing sway, relaxed head nod;
 *              clicking wakes the goat up with a hop, wide eyes, head tilt & ear wiggles!
 *  - 'nervous': wide alert eyes with darting pupils, celebratory hops & tilts;
 *              clicking triggers a joyful double-jump spin & ear flutter!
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
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Contact shadow disc
  const shadowMesh = new THREE.Mesh(horseGeos.shadowGeo, mats.contactShadow);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  group.add(shadowMesh);

  // Subtle hover/tap ring beneath mascot
  const ringGeo = trackGeo(new THREE.RingGeometry(0.42, 0.52, 32));
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#FAD282',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
  });
  materials.push(ringMat);
  const interactionRing = new THREE.Mesh(ringGeo, ringMat);
  interactionRing.rotation.x = -Math.PI / 2;
  interactionRing.position.y = 0.018;
  group.add(interactionRing);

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

  // Generous invisible hit cylinder for hover & tap/click wake-up
  const hitGeo = trackGeo(new THREE.CylinderGeometry(0.78, 0.78, 1.55, 14));
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  materials.push(hitMat);
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = 0.65;
  hitMesh.userData = { kind: 'mascot', mood };
  group.add(hitMesh);

  const phaseOffset = mood === 'sleepy' ? 0.4 : 2.3;
  let hovered = false;
  let reactionTimer = 0; // seconds remaining of excited wake-up / celebration burst
  const reactionDuration = mood === 'sleepy' ? 2.6 : 1.5;

  const setHovered = (val: boolean) => {
    hovered = val;
  };

  const triggerInteraction = () => {
    reactionTimer = reactionDuration;
  };

  const update = (elapsed: number, dt: number) => {
    if (reactionTimer > 0) {
      reactionTimer = Math.max(0, reactionTimer - dt);
    }
    const reactT = reactionTimer / reactionDuration; // 1 -> 0
    const isReacting = reactionTimer > 0;

    // Hover / active ring glow
    const targetRingOpacity = isReacting ? 0.78 : hovered ? 0.48 : 0;
    ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, targetRingOpacity, 12, dt);
    const ringScale = 1 + (hovered ? 0.08 : 0) + (isReacting ? Math.sin(elapsed * 14) * 0.08 : 0);
    interactionRing.scale.setScalar(ringScale);

    if (mood === 'sleepy') {
      if (isReacting) {
        // Woken up! Hop lightly, tilt head attentively, wiggle ears, blink lively, lift eyelids
        const burst = Math.sin((1 - reactT) * Math.PI * 3);
        const hop = Math.max(0, burst) * 0.24 * Math.min(1, reactT * 2);
        bodyGroup.position.y = 0.04 + hop;
        bodyGroup.rotation.z = Math.sin(elapsed * 7.5) * 0.16 * reactT;
        bodyGroup.rotation.x = -0.06 + Math.sin(elapsed * 5.0) * 0.06;
        bodyGroup.rotation.y = Math.sin(elapsed * 4.5) * 0.22 * reactT;
        bodyGroup.scale.setScalar(1 + Math.max(0, burst) * 0.04);

        // Eyelids open wide, then slowly droop back as reaction fades
        const openAmount = Math.min(1, reactT * 2.2);
        lidMeshes.forEach((lid) => {
          lid.rotation.x = THREE.MathUtils.lerp(0.22, -0.78, openAmount);
          lid.scale.y = THREE.MathUtils.lerp(1.0, 0.35, openAmount);
        });
        pupilMeshes.forEach((p) => {
          p.position.y = THREE.MathUtils.lerp(-0.012, 0.005, openAmount);
          p.position.x = Math.sin(elapsed * 6.0) * 0.012;
        });

        const happyBlink = (elapsed % 1.4) > 1.26 ? 0.18 : 1.0;
        eyeGroups.forEach((eg) => {
          eg.scale.y = happyBlink;
        });

        earMeshes[0].rotation.z = -0.25 + Math.sin(elapsed * 14) * 0.22;
        earMeshes[1].rotation.z = 0.25 - Math.sin(elapsed * 14) * 0.22;
      } else {
        // Gentle float, rhythmic breathing & cozy side-to-side lean
        const breath = Math.sin(elapsed * 1.8 + phaseOffset);
        const hoverBoost = hovered ? 0.05 : 0;
        bodyGroup.position.y = 0.03 + breath * 0.035 + hoverBoost;
        bodyGroup.rotation.z = Math.sin(elapsed * 1.1) * (hovered ? 0.12 : 0.08);
        bodyGroup.rotation.x = 0.06 + Math.sin(elapsed * 1.45) * 0.05;
        bodyGroup.rotation.y = THREE.MathUtils.damp(bodyGroup.rotation.y, hovered ? 0.12 : 0, 8, dt);
        const breathScale = 1 + breath * 0.02;
        bodyGroup.scale.set(breathScale, 1 - breath * 0.015, breathScale);

        lidMeshes.forEach((lid) => {
          lid.rotation.x = THREE.MathUtils.damp(lid.rotation.x, hovered ? -0.15 : 0.22, 8, dt);
          lid.scale.y = THREE.MathUtils.damp(lid.scale.y, hovered ? 0.72 : 1.0, 8, dt);
        });
        pupilMeshes.forEach((p) => {
          p.position.x = THREE.MathUtils.damp(p.position.x, 0, 8, dt);
          p.position.y = THREE.MathUtils.damp(p.position.y, -0.012, 8, dt);
        });

        const drowsyBlink = (elapsed % 4.0) > 3.55 ? 0.22 : 1.0;
        eyeGroups.forEach((eg) => {
          eg.scale.y = drowsyBlink;
        });
        earMeshes[0].rotation.z = -0.38 + Math.sin(elapsed * (hovered ? 4.5 : 1.3)) * (hovered ? 0.14 : 0.06);
        earMeshes[1].rotation.z = 0.38 - Math.sin(elapsed * (hovered ? 4.5 : 1.3)) * (hovered ? 0.14 : 0.06);
      }
    } else {
      // Nervous / celebratory goat: energetic hops, cheerful leans & darting eyes
      const baseHop = Math.abs(Math.sin(elapsed * 5.2)) * 0.14;
      const burstHop = isReacting ? Math.abs(Math.sin((1 - reactT) * Math.PI * 2)) * 0.42 : 0;
      const spinAngle = isReacting ? (1 - reactT) * Math.PI * 2 : 0;

      bodyGroup.position.y = baseHop + burstHop;
      bodyGroup.rotation.z = Math.sin(elapsed * 5.2) * (isReacting ? 0.18 : 0.11);
      bodyGroup.rotation.y = Math.sin(elapsed * 2.5) * 0.18 + spinAngle;

      const dartX = Math.sin(elapsed * (isReacting ? 9.0 : 3.6)) * 0.022;
      const eyeScale = isReacting ? 1.15 : hovered ? 1.08 : 1.0;
      eyeGroups.forEach((eg) => {
        eg.scale.setScalar(eyeScale);
      });
      pupilMeshes.forEach((p) => {
        p.position.x = dartX;
      });

      const earTwitch =
        isReacting
          ? Math.sin(elapsed * 20.0) * 0.24
          : Math.sin(elapsed * 11.0) > (hovered ? 0.2 : 0.65)
            ? 0.18
            : 0;
      earMeshes[0].rotation.z = -0.24 - earTwitch;
      earMeshes[1].rotation.z = 0.24 + earTwitch;
    }
  };

  return {
    group,
    bodyGroup,
    hitMesh,
    setHovered,
    triggerInteraction,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
