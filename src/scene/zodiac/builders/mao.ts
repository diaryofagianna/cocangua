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
  setEyeLayout({ distX: 0.125, posZ: 0.23 });
};
