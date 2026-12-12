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
  const blushMat = mats.goatMuzzlePeach;
  const inkMat = mats.eyePupil;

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

  setEyeLayout({ centerY: 0.94, distX: 0.145, posZ: 0.235, scale: 0.92 });
};
