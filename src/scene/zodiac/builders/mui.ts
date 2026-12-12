import * as THREE from 'three';
import type { ZodiacSculptFn } from '../shared.ts';

export const sculptZodiac: ZodiacSculptFn = ({
  bodyGroup,
  head,
  plasticMat,
  mats,
  castShadows,
  trackGeo,
  earGroups,
  setEyeLayout,
}) => {
  const blushMat = mats.goatMuzzlePeach;
  const creamMat = mats.goatBeardCream;
  const hornMat = mats.goatHornBrown;
  const coralMat = mats.seatMatte[2];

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

  setEyeLayout({ distX: 0.115, posZ: 0.245 });
};
