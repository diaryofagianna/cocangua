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
  const goldMat = mats.bridleGold;
  const coralMat = mats.seatMatte[2];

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

  setEyeLayout({ distX: 0.145, posZ: 0.22 });
};
