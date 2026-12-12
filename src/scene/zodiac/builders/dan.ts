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
  const inkMat = mats.eyePupil;
  const coralMat = mats.seatMatte[2];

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
  setEyeLayout({ distX: 0.135, posZ: 0.235 });
};
