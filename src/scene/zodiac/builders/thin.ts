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
  const goldMat = mats.bridleGold;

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

  const spikeGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.14, 10));
  [0, 1, 2, 3].forEach((idx) => {
    const spike = new THREE.Mesh(spikeGeo, goldMat);
    spike.position.set(0, 1.05 - idx * 0.15, -0.14 - idx * 0.02);
    spike.rotation.x = -Math.PI / 2.4;
    bodyGroup.add(spike);
  });

  setEyeLayout({ distX: 0.135, posZ: 0.23 });
};
