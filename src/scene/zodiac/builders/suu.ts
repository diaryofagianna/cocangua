import * as THREE from 'three';
import type { ZodiacSculptFn } from '../shared.ts';

export const sculptZodiac: ZodiacSculptFn = ({
  bodyGroup,
  head,
  plasticMat,
  mats,
  geos,
  castShadows,
  trackGeo,
  earGroups,
  setEyeLayout,
}) => {
  const creamMat = mats.goatBeardCream;
  const hornMat = mats.goatHornBrown;
  const goldMat = mats.bridleGold;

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
  setEyeLayout({ distX: 0.145, posZ: 0.23 });
};
