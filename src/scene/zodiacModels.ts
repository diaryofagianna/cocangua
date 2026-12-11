import * as THREE from 'three';
import type { SeatIndex } from '../game/boardGeometry.ts';
import type { CharacterId } from '../game/characters.ts';
import type { SceneMaterialLibrary } from './materials.ts';
import {
  createToyHorse,
  type HorseMeshHandle,
  type HorseSharedGeometries,
} from './horseModel.ts';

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

/**
 * Create any of the 12 Chinese/Vietnamese Zodiac toy figurines or the Classic Toy Horse,
 * matching the turned glossy plastic chess-pawn style with distinct silhouettes and
 * idle / hover / select tilt-and-bounce expressions.
 */
export function createCharacterPiece(
  character: CharacterId,
  seat: SeatIndex,
  horseId: number,
  mats: SceneMaterialLibrary,
  geos: HorseSharedGeometries,
  castShadows: boolean
): HorseMeshHandle {
  if (character === 'classic') {
    return createToyHorse(seat, horseId, mats, geos, castShadows);
  }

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
  const blushMat = mats.goatMuzzlePeach;
  const creamMat = mats.goatBeardCream;
  const hornMat = mats.goatHornBrown;
  const goldMat = mats.bridleGold;
  const inkMat = mats.eyePupil;
  const coralMat = mats.seatMatte[2];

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

  const earGroups: { mesh: THREE.Object3D; baseRotZ: number; side: number }[] = [];
  let eyeCenterY = 0.92;
  let eyeDistX = 0.135;
  let eyePosZ = 0.235;
  let eyeScale = 0.98;

  // Sculpt unique zodiac anatomy atop the turned toy body
  switch (character) {
    case 'ty': {
      // Rat / Mouse: huge round saucer ears with blush inner pads, pointed snout, curled tail
      head.scale.set(0.98, 0.94, 1.08);
      const snout = new THREE.Mesh(geos.snoutGeo, plasticMat);
      snout.position.set(0, 0.82, 0.25);
      snout.scale.set(0.75, 0.68, 1.18);
      bodyGroup.add(snout);

      const noseTip = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.042, 12, 10)),
        blushMat
      );
      noseTip.position.set(0, 0.835, 0.42);
      bodyGroup.add(noseTip);

      const discGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.045, 20));
      const innerDiscGeo = trackGeo(new THREE.CylinderGeometry(0.092, 0.092, 0.048, 18));
      [-1, 1].forEach((side) => {
        const earWrap = new THREE.Group();
        earWrap.position.set(side * 0.21, 1.11, -0.02);
        earWrap.rotation.z = side * 0.22;
        const outer = new THREE.Mesh(discGeo, plasticMat);
        outer.rotation.x = Math.PI / 2;
        outer.castShadow = castShadows;
        const inner = new THREE.Mesh(innerDiscGeo, blushMat);
        inner.rotation.x = Math.PI / 2;
        inner.position.z = 0.008;
        earWrap.add(outer, inner);
        bodyGroup.add(earWrap);
        earGroups.push({ mesh: earWrap, baseRotZ: side * 0.22, side });
      });

      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.18, -0.27),
        new THREE.Vector3(0.2, 0.14, -0.36),
        new THREE.Vector3(0.35, 0.19, -0.18),
      ]);
      const tail = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(tailCurve, 14, 0.025, 8, false)),
        blushMat
      );
      bodyGroup.add(tail);
      eyeDistX = 0.12;
      eyePosZ = 0.24;
      break;
    }

    case 'suu': {
      // Ox / Water Buffalo: broad cream muzzle with golden nose ring, wide curved ox horns
      head.scale.set(1.12, 0.96, 1.06);
      const muzzle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.165, 18, 14)),
        creamMat
      );
      muzzle.position.set(0, 0.79, 0.245);
      muzzle.scale.set(1.18, 0.76, 0.78);
      bodyGroup.add(muzzle);

      const noseRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.055, 0.014, 10, 20)),
        goldMat
      );
      noseRing.position.set(0, 0.75, 0.365);
      noseRing.rotation.x = 0.25;
      bodyGroup.add(noseRing);

      [-1, 1].forEach((side) => {
        const hornCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.15, 1.03, 0.02),
          new THREE.Vector3(side * 0.31, 1.12, 0.07),
          new THREE.Vector3(side * 0.28, 1.24, 0.16),
        ]);
        const horn = new THREE.Mesh(
          trackGeo(new THREE.TubeGeometry(hornCurve, 14, 0.042, 10, false)),
          hornMat
        );
        horn.castShadow = castShadows;
        bodyGroup.add(horn);

        const ear = new THREE.Mesh(geos.earGeo, plasticMat);
        ear.position.set(side * 0.26, 0.95, -0.02);
        ear.scale.set(1.2, 0.55, 0.5);
        ear.rotation.z = side * 0.35;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: side * 0.35, side });
      });
      eyeDistX = 0.145;
      eyePosZ = 0.23;
      break;
    }

    case 'dan': {
      // Tiger: chubby feline muzzle, round tiger ears, dark forehead stripe & cheek tufts
      head.scale.set(1.12, 0.96, 1.04);
      const muzzle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.13, 18, 14)),
        creamMat
      );
      muzzle.position.set(0, 0.81, 0.24);
      muzzle.scale.set(1.16, 0.78, 0.75);
      bodyGroup.add(muzzle);

      const nose = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.036, 12, 10)),
        coralMat
      );
      nose.position.set(0, 0.84, 0.34);
      bodyGroup.add(nose);

      // Iconic tiger forehead crown stripes
      const stripeGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.02, 0.025));
      [0, 1, 2].forEach((idx) => {
        const bar = new THREE.Mesh(stripeGeo, inkMat);
        bar.position.set(0, 1.01 + idx * 0.035, 0.22 - idx * 0.025);
        bar.scale.x = idx === 1 ? 1.15 : 0.85;
        bodyGroup.add(bar);
      });
      const vBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.022, 0.1, 0.025)),
        inkMat
      );
      vBar.position.set(0, 1.045, 0.2);
      bodyGroup.add(vBar);

      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(geos.earGeo, plasticMat);
        ear.position.set(side * 0.18, 1.1, 0.02);
        ear.scale.set(0.95, 0.95, 0.55);
        ear.rotation.z = side * 0.28;
        ear.castShadow = castShadows;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: side * 0.28, side });
      });

      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.22, -0.26),
        new THREE.Vector3(0.14, 0.36, -0.34),
        new THREE.Vector3(0.18, 0.55, -0.25),
      ]);
      const tail = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(tailCurve, 12, 0.036, 10, false)),
        plasticMat
      );
      bodyGroup.add(tail);
      eyeDistX = 0.135;
      eyePosZ = 0.235;
      break;
    }

    case 'mao': {
      // Cat (Mão): pointed triangular ears with blush pads, dainty pink nose, whisker puffs, curled tail
      head.scale.set(1.05, 0.94, 1.0);
      const earGeo = trackGeo(new THREE.ConeGeometry(0.095, 0.2, 16));
      const innerEarGeo = trackGeo(new THREE.ConeGeometry(0.056, 0.13, 14));
      [-1, 1].forEach((side) => {
        const earWrap = new THREE.Group();
        earWrap.position.set(side * 0.165, 1.12, 0.03);
        earWrap.rotation.z = -side * 0.24;
        const outer = new THREE.Mesh(earGeo, plasticMat);
        outer.castShadow = castShadows;
        const inner = new THREE.Mesh(innerEarGeo, blushMat);
        inner.position.set(0, -0.01, 0.032);
        earWrap.add(outer, inner);
        bodyGroup.add(earWrap);
        earGroups.push({ mesh: earWrap, baseRotZ: -side * 0.24, side });

        const cheek = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.065, 12, 10)),
          creamMat
        );
        cheek.position.set(side * 0.065, 0.805, 0.25);
        cheek.scale.set(1.15, 0.85, 0.7);
        bodyGroup.add(cheek);
      });

      const nose = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.03, 10, 8)),
        blushMat
      );
      nose.position.set(0, 0.835, 0.295);
      bodyGroup.add(nose);

      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.2, -0.26),
        new THREE.Vector3(0.22, 0.35, -0.32),
        new THREE.Vector3(0.24, 0.62, -0.2),
      ]);
      const tail = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(tailCurve, 14, 0.034, 10, false)),
        plasticMat
      );
      bodyGroup.add(tail);
      eyeDistX = 0.125;
      eyePosZ = 0.23;
      break;
    }

    case 'thin': {
      // Dragon: sculpted snout, golden antler horns, dorsal flame crest, flowing whiskers
      head.scale.set(0.98, 0.96, 1.12);
      const snout = new THREE.Mesh(geos.snoutGeo, plasticMat);
      snout.position.set(0, 0.82, 0.26);
      snout.scale.set(1.04, 0.86, 1.18);
      snout.castShadow = castShadows;
      bodyGroup.add(snout);

      [-1, 1].forEach((side) => {
        const antlerCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.1, 1.05, 0.01),
          new THREE.Vector3(side * 0.19, 1.24, -0.05),
          new THREE.Vector3(side * 0.24, 1.38, -0.14),
        ]);
        const antler = new THREE.Mesh(
          trackGeo(new THREE.TubeGeometry(antlerCurve, 12, 0.034, 10, false)),
          goldMat
        );
        antler.castShadow = castShadows;
        bodyGroup.add(antler);

        const spur = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(0.026, 0.12, 8)),
          goldMat
        );
        spur.position.set(side * 0.22, 1.28, 0.01);
        spur.rotation.z = -side * 0.5;
        spur.rotation.x = 0.35;
        bodyGroup.add(spur);

        const ear = new THREE.Mesh(geos.earGeo, plasticMat);
        ear.position.set(side * 0.21, 0.97, 0.02);
        ear.scale.set(1.1, 0.55, 0.45);
        ear.rotation.z = side * 0.2;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: side * 0.2, side });
      });

      // Dorsal spine spikes down back of neck
      const spikeGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.14, 10));
      [0, 1, 2, 3].forEach((idx) => {
        const spike = new THREE.Mesh(spikeGeo, goldMat);
        spike.position.set(0, 1.05 - idx * 0.15, -0.14 - idx * 0.02);
        spike.rotation.x = -Math.PI / 2.4;
        bodyGroup.add(spike);
      });

      eyeDistX = 0.135;
      eyePosZ = 0.23;
      break;
    }

    case 'ty_snake': {
      // Snake: sleek cobra hood flare, cute rounded viper nose, twin cute red forked tongue
      head.scale.set(1.08, 0.86, 1.18);
      const hoodGeo = trackGeo(new THREE.SphereGeometry(0.24, 18, 14));
      const hood = new THREE.Mesh(hoodGeo, plasticMat);
      hood.position.set(0, 0.72, -0.02);
      hood.scale.set(1.38, 1.25, 0.42);
      hood.castShadow = castShadows;
      bodyGroup.add(hood);

      const hoodCream = new THREE.Mesh(hoodGeo, creamMat);
      hoodCream.position.set(0, 0.7, 0.05);
      hoodCream.scale.set(1.08, 1.12, 0.35);
      bodyGroup.add(hoodCream);

      const tongue = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.015, 0.13)),
        coralMat
      );
      tongue.position.set(0, 0.77, 0.31);
      tongue.rotation.x = 0.25;
      bodyGroup.add(tongue);

      // Cute twin brow crests that wiggle on expressiveness
      [-1, 1].forEach((side) => {
        const crest = new THREE.Mesh(geos.earGeo, goldMat);
        crest.position.set(side * 0.12, 1.04, 0.05);
        crest.scale.set(0.6, 0.5, 0.6);
        bodyGroup.add(crest);
        earGroups.push({ mesh: crest, baseRotZ: side * 0.1, side });
      });

      eyeCenterY = 0.91;
      eyeDistX = 0.13;
      eyePosZ = 0.25;
      break;
    }

    case 'ngo': {
      // Zodiac Horse (Ngọ): distinct festive crowned horse with golden star crest & flowing white-gold mane
      head.position.set(0, 0.87, 0.09);
      head.scale.set(0.95, 1.02, 1.08);
      const snout = new THREE.Mesh(geos.snoutGeo, plasticMat);
      snout.position.set(0, 0.81, 0.28);
      snout.scale.set(1.0, 0.88, 1.18);
      bodyGroup.add(snout);

      const bridle = new THREE.Mesh(geos.muzzleBridleGeo, goldMat);
      bridle.position.set(0, 0.815, 0.295);
      bridle.rotation.x = 0.22;
      bodyGroup.add(bridle);

      const crest = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.065, 0.18, 12)),
        goldMat
      );
      crest.position.set(0, 1.16, 0.11);
      crest.rotation.x = 0.22;
      bodyGroup.add(crest);

      [0, 1, 2, 3].forEach((idx) => {
        const tuft = new THREE.Mesh(geos.maneTuftGeo, creamMat);
        tuft.position.set(0, 1.02 - idx * 0.13, -0.09 - idx * 0.03);
        tuft.scale.setScalar(0.95 - idx * 0.08);
        bodyGroup.add(tuft);
      });

      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(geos.earGeo, plasticMat);
        ear.position.set(side * 0.13, 1.11, 0.02);
        ear.scale.set(0.62, 1.28, 0.48);
        ear.rotation.z = -side * 0.34;
        ear.castShadow = castShadows;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: -side * 0.34, side });
      });

      eyeCenterY = 0.925;
      eyeDistX = 0.165;
      eyePosZ = 0.19;
      break;
    }

    case 'mui': {
      // Goat (Mùi): curved caramel horns, floppy side ears, peach snout & twin goatee tufts
      head.scale.set(1.06, 0.96, 1.02);
      const muzzle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.13, 18, 14)),
        blushMat
      );
      muzzle.position.set(0, 0.82, 0.245);
      muzzle.scale.set(1.12, 0.82, 0.78);
      bodyGroup.add(muzzle);

      const nose = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.036, 12, 10)),
        coralMat
      );
      nose.position.set(0, 0.845, 0.34);
      bodyGroup.add(nose);

      const beardGeo = trackGeo(new THREE.SphereGeometry(0.055, 12, 10));
      [-1, 1].forEach((side) => {
        const tuft = new THREE.Mesh(beardGeo, creamMat);
        tuft.position.set(side * 0.042, 0.695, 0.22);
        tuft.scale.set(0.85, 1.35, 0.85);
        bodyGroup.add(tuft);

        const hornCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.08, 1.04, 0.02),
          new THREE.Vector3(side * 0.16, 1.18, -0.02),
          new THREE.Vector3(side * 0.22, 1.24, -0.1),
        ]);
        const horn = new THREE.Mesh(
          trackGeo(new THREE.TubeGeometry(hornCurve, 12, 0.038, 10, false)),
          hornMat
        );
        horn.castShadow = castShadows;
        bodyGroup.add(horn);

        const ear = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.11, 14, 12)),
          plasticMat
        );
        ear.position.set(side * 0.27, 0.94, 0.02);
        ear.scale.set(1.35, 0.55, 0.58);
        ear.rotation.z = side * 0.35;
        ear.castShadow = castShadows;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: side * 0.35, side });
      });

      eyeDistX = 0.115;
      eyePosZ = 0.245;
      break;
    }

    case 'than': {
      // Monkey (Thân): wide saucer ears with peach interior, peach heart face mask, playful looped tail
      head.scale.set(1.06, 1.0, 1.0);
      const mask = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.185, 18, 14)),
        creamMat
      );
      mask.position.set(0, 0.84, 0.14);
      mask.scale.set(1.04, 0.92, 0.72);
      bodyGroup.add(mask);

      const topTuft = new THREE.Mesh(geos.forelockGeo, plasticMat);
      topTuft.position.set(0, 1.13, 0.05);
      topTuft.scale.set(0.8, 1.2, 0.8);
      bodyGroup.add(topTuft);

      const earGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.045, 18));
      const innerGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.048, 16));
      [-1, 1].forEach((side) => {
        const earWrap = new THREE.Group();
        earWrap.position.set(side * 0.255, 0.91, 0.03);
        const outer = new THREE.Mesh(earGeo, plasticMat);
        outer.rotation.x = Math.PI / 2;
        const inner = new THREE.Mesh(innerGeo, blushMat);
        inner.rotation.x = Math.PI / 2;
        inner.position.z = 0.008;
        earWrap.add(outer, inner);
        bodyGroup.add(earWrap);
        earGroups.push({ mesh: earWrap, baseRotZ: 0, side });
      });

      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.22, -0.25),
        new THREE.Vector3(-0.22, 0.44, -0.34),
        new THREE.Vector3(-0.18, 0.72, -0.22),
      ]);
      const tail = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(tailCurve, 14, 0.03, 8, false)),
        plasticMat
      );
      bodyGroup.add(tail);

      eyeCenterY = 0.93;
      eyeDistX = 0.105;
      eyePosZ = 0.245;
      break;
    }

    case 'dau': {
      // Rooster (Dậu): bright golden beak, coral triple-lobed comb crest, chin wattle, fanned tail plumes
      head.scale.set(0.98, 1.0, 1.0);
      const beak = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.075, 0.19, 12)),
        goldMat
      );
      beak.position.set(0, 0.83, 0.31);
      beak.rotation.x = Math.PI / 2;
      bodyGroup.add(beak);

      const wattle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.052, 12, 10)),
        coralMat
      );
      wattle.position.set(0, 0.73, 0.27);
      wattle.scale.set(0.95, 1.3, 0.75);
      bodyGroup.add(wattle);

      // Triple-lobed rooster comb
      const lobeGeo = trackGeo(new THREE.SphereGeometry(0.062, 12, 10));
      [
        [0, 1.15, 0.1, 1.0],
        [0, 1.18, 0.02, 1.15],
        [0, 1.12, -0.06, 0.92],
      ].forEach(([cx, cy, cz, cs]) => {
        const lobe = new THREE.Mesh(lobeGeo, coralMat);
        lobe.position.set(cx, cy, cz);
        lobe.scale.set(0.6, 1.25 * cs, 1.0);
        bodyGroup.add(lobe);
      });

      // Fanned tail feathers
      const plumeGeo = trackGeo(new THREE.SphereGeometry(0.11, 12, 10));
      [-0.35, 0, 0.35].forEach((ang, idx) => {
        const plume = new THREE.Mesh(plumeGeo, idx === 1 ? goldMat : plasticMat);
        plume.position.set(Math.sin(ang) * 0.14, 0.56, -0.26);
        plume.scale.set(0.45, 1.65, 0.75);
        plume.rotation.x = -0.52;
        plume.rotation.z = -ang;
        bodyGroup.add(plume);
      });

      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(geos.earGeo, plasticMat);
        wing.position.set(side * 0.26, 0.52, -0.02);
        wing.scale.set(0.45, 1.35, 1.1);
        wing.rotation.z = side * 0.18;
        bodyGroup.add(wing);
        earGroups.push({ mesh: wing, baseRotZ: side * 0.18, side });
      });

      eyeDistX = 0.145;
      eyePosZ = 0.22;
      break;
    }

    case 'tuat': {
      // Dog (Tuất): floppy drooping hound ears, cute round muzzle & black nose, golden collar bell
      head.scale.set(1.06, 0.96, 1.05);
      const snout = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.135, 18, 14)),
        creamMat
      );
      snout.position.set(0, 0.81, 0.25);
      snout.scale.set(1.08, 0.85, 0.86);
      bodyGroup.add(snout);

      const nose = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.044, 12, 10)),
        inkMat
      );
      nose.position.set(0, 0.855, 0.365);
      nose.scale.set(1.15, 0.85, 0.8);
      bodyGroup.add(nose);

      const bell = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.055, 12, 10)),
        goldMat
      );
      bell.position.set(0, 0.42, 0.24);
      bodyGroup.add(bell);

      const earGeo = trackGeo(new THREE.SphereGeometry(0.115, 14, 12));
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(earGeo, hornMat);
        ear.position.set(side * 0.245, 0.88, 0.02);
        ear.scale.set(0.55, 1.48, 0.72);
        ear.rotation.z = side * 0.24;
        ear.castShadow = castShadows;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: side * 0.24, side });
      });

      const tail = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.09, 12, 10)),
        plasticMat
      );
      tail.position.set(0, 0.28, -0.3);
      tail.scale.set(0.65, 1.35, 0.7);
      tail.rotation.x = -0.55;
      bodyGroup.add(tail);

      eyeDistX = 0.135;
      eyePosZ = 0.23;
      break;
    }

    case 'hoi': {
      // Pig (Hợi): chubby round head, flat oval blush snout disc with 2 nostrils, folded pig ears, curly tail
      head.scale.set(1.15, 1.0, 1.06);
      const snoutDisc = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.115, 0.12, 0.08, 22)),
        blushMat
      );
      snoutDisc.position.set(0, 0.82, 0.265);
      snoutDisc.rotation.x = Math.PI / 2;
      snoutDisc.scale.set(1.22, 1.0, 0.88);
      bodyGroup.add(snoutDisc);

      [-1, 1].forEach((side) => {
        const nostril = new THREE.Mesh(geos.nostrilGeo, inkMat);
        nostril.position.set(side * 0.044, 0.825, 0.308);
        nostril.scale.set(0.95, 1.35, 0.55);
        bodyGroup.add(nostril);

        const ear = new THREE.Mesh(geos.earGeo, plasticMat);
        ear.position.set(side * 0.21, 1.06, 0.08);
        ear.scale.set(0.85, 1.05, 0.45);
        ear.rotation.z = side * 0.48;
        ear.rotation.x = 0.52;
        ear.castShadow = castShadows;
        bodyGroup.add(ear);
        earGroups.push({ mesh: ear, baseRotZ: side * 0.48, side });
      });

      const curlyCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.24, -0.26),
        new THREE.Vector3(0.09, 0.29, -0.34),
        new THREE.Vector3(-0.04, 0.34, -0.34),
        new THREE.Vector3(0.06, 0.39, -0.29),
      ]);
      const curlyTail = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(curlyCurve, 14, 0.022, 8, false)),
        blushMat
      );
      bodyGroup.add(curlyTail);

      eyeCenterY = 0.94;
      eyeDistX = 0.145;
      eyePosZ = 0.235;
      eyeScale = 0.92;
      break;
    }
  }

  const { eyeGroups, pupilMeshes } = addCartoonEyes(
    bodyGroup,
    mats,
    geos,
    eyeDistX,
    eyeCenterY,
    eyePosZ,
    eyeScale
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
      // Natural blink
      const blinkCycle = (elapsed + phaseOffset) % 3.9;
      const blinkY =
        blinkCycle > 3.74
          ? Math.max(0.14, Math.abs(Math.cos(((blinkCycle - 3.74) / 0.16) * Math.PI)))
          : 1;
      eyeGroups.forEach((eg) => {
        eg.scale.y = blinkY * eyeScale;
      });

      // Eye glances
      const glance =
        Math.sin(elapsed * 1.35 + phaseOffset) > 0.72
          ? Math.sin(elapsed * 2.7 + phaseOffset) * 0.012
          : 0;
      pupilMeshes.forEach(({ mesh, baseX, baseZ }) => {
        mesh.position.x = baseX + glance * 0.45;
        mesh.position.z = baseZ + glance;
      });

      // Ear / wing / crest wiggle boosted when selected or hovered
      const activeFactor = isSelected ? 1.55 : isHovered ? 1.3 : isSelectable ? 1.05 : 0.42;
      const wiggle =
        Math.sin(elapsed * (isSelected || isHovered ? 8.0 : isSelectable ? 6.2 : 2.3) + phaseOffset) *
        (0.06 * activeFactor);
      earGroups.forEach(({ mesh, baseRotZ, side }) => {
        mesh.rotation.z = baseRotZ + side * wiggle;
      });

      // Idle personality tilt + selected tilt & bounce ("nghiêng và nhún khi được chọn")
      const amp = isSelected ? 1.65 : isHovered ? 1.3 : isSelectable ? 1.12 : 0.72;
      let rotX = 0;
      let rotZ = 0;
      if (isSelected) {
        // Pronounced joyful tilt & bounce when actively selected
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
