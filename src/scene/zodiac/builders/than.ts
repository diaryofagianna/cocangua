import * as THREE from 'three';
import type { ZodiacSculptFn } from '../shared.ts';

export const sculptZodiac: ZodiacSculptFn = ({
  bodyGroup,
  head,
  plasticMat,
  mats,
  geos,
  trackGeo,
  earGroups,
  setEyeLayout,
}) => {
  const blushMat = mats.goatMuzzlePeach;
  const creamMat = mats.goatBeardCream;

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

  setEyeLayout({ centerY: 0.93, distX: 0.105, posZ: 0.245 });
};
