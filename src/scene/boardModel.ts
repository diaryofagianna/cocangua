import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  BOARD_3D_SURFACE_Y,
  CLOCKWISE_SEATS,
  OUTER_TRACK_COORDS,
  SEAT_THEMES,
  gridToWorld3D,
  type SeatIndex,
} from '../game/boardGeometry.ts';
import type { SceneMaterialLibrary } from './materials.ts';

export interface BoardMeshHandle {
  group: THREE.Group;
  targetGroup: THREE.Group;
  dispose: () => void;
}

function createRoundedSquareShape(size: number, radius: number): THREE.Shape {
  const half = size / 2;
  const r = Math.min(radius, half);
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);
  return shape;
}

function createPetalShape(length: number, width: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(-width, length * 0.36, -width, length * 0.82, 0, length);
  shape.bezierCurveTo(width, length * 0.82, width, length * 0.36, 0, 0);
  return shape;
}

export function createToyBoard(
  mats: SceneMaterialLibrary,
  castShadows: boolean
): BoardMeshHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMaterials.push(m);
    return m;
  };

  // Tabletop studio floor disc beneath the board
  const tableGeo = trackGeo(new THREE.CylinderGeometry(28, 28, 0.2, 48));
  const tableMesh = new THREE.Mesh(tableGeo, mats.tabletop);
  tableMesh.position.y = -0.14;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);

  // Layer 1: Bevelled Terracotta Square Board Base (16.4 x 16.4)
  const boardShape = createRoundedSquareShape(16.4, 0.85);
  const baseGeo = trackGeo(
    new THREE.ExtrudeGeometry(boardShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.05,
      bevelSegments: 3,
    })
  );
  baseGeo.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, mats.terracottaBase);
  baseMesh.position.y = 0;
  baseMesh.castShadow = castShadows;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Layer 2: Seamless continuous rounded outer rim frame (no corner overlap seams)
  const rimOuter = createRoundedSquareShape(16.05, 0.72);
  const rimInner = createRoundedSquareShape(15.72, 0.56);
  rimOuter.holes.push(rimInner);
  const outerRimGeo = trackGeo(
    new THREE.ExtrudeGeometry(rimOuter, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    })
  );
  outerRimGeo.rotateX(-Math.PI / 2);
  const rimMesh = new THREE.Mesh(outerRimGeo, mats.terracottaRim);
  rimMesh.position.set(0, BOARD_3D_SURFACE_Y, 0);
  rimMesh.receiveShadow = true;
  group.add(rimMesh);

  // 4 Quadrant Yards (5.6 x 5.6 rounded cards) + 4-petal lotus inlay + 4 recessed pads
  const yardShape = createRoundedSquareShape(5.55, 0.52);
  const yardGeo = trackGeo(
    new THREE.ExtrudeGeometry(yardShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
  );
  yardGeo.rotateX(-Math.PI / 2);

  const yardPetalShape = createPetalShape(1.55, 0.56);
  const yardPetalGeo = trackGeo(
    new THREE.ExtrudeGeometry(yardPetalShape, { depth: 0.018, bevelEnabled: false })
  );
  yardPetalGeo.rotateX(-Math.PI / 2);

  const padGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.47, 0.03, 24));
  const padRimGeo = trackGeo(new THREE.TorusGeometry(0.45, 0.035, 8, 24));

  CLOCKWISE_SEATS.forEach((seat) => {
    const theme = SEAT_THEMES[seat];
    const center = gridToWorld3D(theme.yardOrigin.row + 2.5, theme.yardOrigin.col + 2.5);

    const yardMesh = new THREE.Mesh(yardGeo, mats.seatMatte[seat]);
    yardMesh.position.set(center.x, BOARD_3D_SURFACE_Y, center.z);
    yardMesh.receiveShadow = true;
    group.add(yardMesh);

    // 4-petal cream lotus motif inside each yard (subtle raised relief)
    const lotusMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FFF7E6',
        roughness: 0.45,
        metalness: 0.02,
        transparent: true,
        opacity: 0.34,
      })
    );
    [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].forEach((rot) => {
      const petal = new THREE.Mesh(yardPetalGeo, lotusMat);
      petal.position.set(center.x, BOARD_3D_SURFACE_Y + 0.048, center.z);
      petal.rotation.y = rot;
      group.add(petal);
    });

    // 4 circular stable pads
    theme.stablePads.forEach((pad) => {
      const p3d = gridToWorld3D(pad.row, pad.col);
      const padMesh = new THREE.Mesh(padGeo, mats.warmCreamTile);
      padMesh.position.set(p3d.x, BOARD_3D_SURFACE_Y + 0.052, p3d.z);
      padMesh.receiveShadow = true;
      group.add(padMesh);

      const rim = new THREE.Mesh(padRimGeo, mats.goldTrim);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(p3d.x, BOARD_3D_SURFACE_Y + 0.068, p3d.z);
      group.add(rim);
    });
  });

  // Layer 3: 52 Outer Track Stepping Discs (Smooth chamfered LatheGeometry toy medallions)
  const discProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.43, 0.0),
    new THREE.Vector2(0.42, 0.036),
    new THREE.Vector2(0.38, 0.056),
    new THREE.Vector2(0.0, 0.056),
  ];
  const discGeo = trackGeo(new THREE.LatheGeometry(discProfile, 24));

  const startProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.47, 0.0),
    new THREE.Vector2(0.46, 0.044),
    new THREE.Vector2(0.42, 0.066),
    new THREE.Vector2(0.0, 0.066),
  ];
  const startDiscGeo = trackGeo(new THREE.LatheGeometry(startProfile, 24));
  const gateDotGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.024, 18));
  const startStarGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));

  OUTER_TRACK_COORDS.forEach((coord, globalIdx) => {
    const pos = gridToWorld3D(coord.row, coord.col);
    const startSeat = CLOCKWISE_SEATS.find(
      (s) => SEAT_THEMES[s].startTrackIndex === globalIdx
    );
    const gateSeat = CLOCKWISE_SEATS.find(
      (s) => SEAT_THEMES[s].gateTrackIndex === globalIdx
    );

    if (startSeat !== undefined) {
      const tile = new THREE.Mesh(startDiscGeo, mats.seatMatte[startSeat]);
      tile.position.set(pos.x, BOARD_3D_SURFACE_Y, pos.z);
      tile.receiveShadow = true;
      group.add(tile);

      const star = new THREE.Mesh(startStarGeo, mats.warmCreamTile);
      star.scale.set(1, 0.35, 1);
      star.position.set(pos.x, BOARD_3D_SURFACE_Y + 0.072, pos.z);
      group.add(star);
    } else if (gateSeat !== undefined) {
      const tile = new THREE.Mesh(discGeo, mats.seatPad[gateSeat]);
      tile.position.set(pos.x, BOARD_3D_SURFACE_Y, pos.z);
      tile.receiveShadow = true;
      group.add(tile);

      const dot = new THREE.Mesh(gateDotGeo, mats.seatMatte[gateSeat]);
      dot.position.set(pos.x, BOARD_3D_SURFACE_Y + 0.056, pos.z);
      group.add(dot);
    } else {
      const tile = new THREE.Mesh(discGeo, mats.warmCreamTile);
      tile.position.set(pos.x, BOARD_3D_SURFACE_Y, pos.z);
      tile.receiveShadow = true;
      group.add(tile);
    }
  });

  // 4 Finish Lanes (Bevelled rounded-edge numbered 1..6 tiles)
  const finishTileGeo = trackGeo(new RoundedBoxGeometry(0.86, 0.064, 0.86, 2, 0.08));
  CLOCKWISE_SEATS.forEach((seat) => {
    const theme = SEAT_THEMES[seat];
    theme.finishCells.forEach((coord, idx) => {
      const pos = gridToWorld3D(coord.row, coord.col);
      const tile = new THREE.Mesh(finishTileGeo, mats.finishTileMaterials[seat][idx]);
      tile.position.set(pos.x, BOARD_3D_SURFACE_Y + 0.022, pos.z);
      tile.receiveShadow = true;
      group.add(tile);
    });
  });

  // Center Lotus Goal Emblem (sized cleanly inside the 4 inner '6' finish tiles)
  const centerPadShape = createRoundedSquareShape(1.12, 0.24);
  const centerPadGeo = trackGeo(
    new THREE.ExtrudeGeometry(centerPadShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
  );
  centerPadGeo.rotateX(-Math.PI / 2);
  const centerPad = new THREE.Mesh(centerPadGeo, mats.terracottaRim);
  centerPad.position.set(0, BOARD_3D_SURFACE_Y, 0);
  centerPad.receiveShadow = true;
  group.add(centerPad);

  const centerPetalShape = createPetalShape(0.52, 0.21);
  const centerPetalGeo = trackGeo(
    new THREE.ExtrudeGeometry(centerPetalShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  centerPetalGeo.rotateX(-Math.PI / 2);

  // Orient each petal toward its own lane:
  // Seat 0 (-X), Seat 1 (-Z), Seat 2 (+X), Seat 3 (+Z)
  const petalSpecs: [SeatIndex, number][] = [
    [0, -Math.PI / 2],
    [1, Math.PI],
    [2, Math.PI / 2],
    [3, 0],
  ];
  petalSpecs.forEach(([seat, rotY]) => {
    const petal = new THREE.Mesh(centerPetalGeo, mats.seatPlastic[seat]);
    petal.position.set(0, BOARD_3D_SURFACE_Y + 0.042, 0);
    petal.rotation.y = rotY;
    group.add(petal);
  });

  // Center glowing mint/gold pistil
  const pistilGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 24));
  const pistilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F3C75F',
      emissive: '#49BBA4',
      emissiveIntensity: 0.22,
      roughness: 0.28,
      metalness: 0.25,
    })
  );
  const pistil = new THREE.Mesh(pistilGeo, pistilMat);
  pistil.position.set(0, BOARD_3D_SURFACE_Y + 0.062, 0);
  group.add(pistil);

  // Target selection ring container (updated dynamically when human selects a horse)
  const targetGroup = new THREE.Group();
  group.add(targetGroup);

  return {
    group,
    targetGroup,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      extraMaterials.forEach((m) => m.dispose());
    },
  };
}
