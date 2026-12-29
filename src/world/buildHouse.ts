import * as THREE from 'three';
import type { AABBCollider, FloorRect, HouseLayoutSpec, WallOpening } from '../core/types';
import { CONFIG } from '../core/config';

export interface HouseBuildResult {
  group: THREE.Group;
  colliders: AABBCollider[];
  cameraBlockers: AABBCollider[];
  roomRects: FloorRect[];
  ceilingRects: FloorRect[];
  keyHookBoardPosition: THREE.Vector3;
  chairStandPosition: THREE.Vector3;
  update: (time: number) => void;
}

function createMonitorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 320);
  grad.addColorStop(0, '#0f2027');
  grad.addColorStop(0.5, '#203a43');
  grad.addColorStop(1, '#2c5364');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  // Subtle window bar
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(24, 24, 464, 30);
  ctx.fillStyle = '#ff6b6b';
  ctx.beginPath();
  ctx.arc(42, 39, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(58, 39, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#06d6a0';
  ctx.beginPath();
  ctx.arc(74, 39, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e6f4f1';
  ctx.font = 'bold 30px Segoe UI, sans-serif';
  ctx.fillText('EnnaDinaInKudla', 44, 108);

  ctx.fillStyle = '#7ce0c3';
  ctx.font = '18px Consolas, monospace';
  ctx.fillText('> status: demo ready', 44, 152);
  ctx.fillText('> keys: entryway hook (car / bike)', 44, 184);
  ctx.fillText('> press [E] or [Space] to get up', 44, 224);

  // Accent card
  ctx.fillStyle = 'rgba(255, 196, 107, 0.16)';
  ctx.fillRect(42, 248, 428, 38);
  ctx.fillStyle = '#ffd27d';
  ctx.font = 'bold 16px Segoe UI, sans-serif';
  ctx.fillText('Red Key = Car  |  Blue Key = Scooter', 60, 273);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: string,
  opts?: { castShadow?: boolean; receiveShadow?: boolean; roughness?: number; metalness?: number }
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.8,
    metalness: opts?.metalness ?? 0.04,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts?.castShadow ?? true;
  mesh.receiveShadow = opts?.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function pushColliderFromBox(
  colliders: AABBCollider[],
  id: string,
  cx: number,
  cz: number,
  sizeX: number,
  sizeZ: number,
  maxY?: number
): void {
  colliders.push({
    id,
    minX: cx - sizeX / 2,
    maxX: cx + sizeX / 2,
    minZ: cz - sizeZ / 2,
    maxZ: cz + sizeZ / 2,
    maxY,
  });
}

function buildWallWithOpenings(
  group: THREE.Group,
  colliders: AABBCollider[],
  wall: HouseLayoutSpec['walls'][number]
): void {
  const [sx, sz] = wall.start;
  const [ex, ez] = wall.end;
  const dx = ex - sx;
  const dz = ez - sz;
  const length = Math.hypot(dx, dz);
  const ux = dx / length;
  const uz = dz / length;
  const yaw = Math.atan2(ux, uz); // aligns local Z along wall direction
  const color = wall.color ?? '#f4ede0';
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#9ad1f5',
    transparent: true,
    opacity: 0.32,
    roughness: 0.1,
    metalness: 0.1,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#5c3f28', roughness: 0.65 });

  const openings: WallOpening[] = [...(wall.openings ?? [])].sort((a, b) => a.offset - b.offset);

  const addSegment = (
    segId: string,
    startDist: number,
    endDist: number,
    yBottom: number,
    yTop: number,
    withCollider: boolean
  ): void => {
    const segLen = endDist - startDist;
    const segH = yTop - yBottom;
    if (segLen <= 0.01 || segH <= 0.01) return;
    const mid = (startDist + endDist) / 2;
    const cx = sx + ux * mid;
    const cz = sz + uz * mid;
    const cy = (yBottom + yTop) / 2 + CONFIG.world.floorY;

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(wall.thickness, segH, segLen),
      new THREE.MeshStandardMaterial({ color, roughness: 0.88 })
    );
    mesh.position.set(cx, cy, cz);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (withCollider) {
      const halfThick = wall.thickness / 2;
      const halfLen = segLen / 2;
      const isAlongX = Math.abs(ux) >= Math.abs(uz);
      const minX = cx - (isAlongX ? halfLen : halfThick);
      const maxX = cx + (isAlongX ? halfLen : halfThick);
      const minZ = cz - (isAlongX ? halfThick : halfLen);
      const maxZ = cz + (isAlongX ? halfThick : halfLen);
      colliders.push({ id: segId, minX, maxX, minZ, maxZ });
    }
  };

  let cursor = 0;
  openings.forEach((op, idx) => {
    const opStart = Math.max(0, op.offset - op.width / 2);
    const opEnd = Math.min(length, op.offset + op.width / 2);
    const opBottom = op.bottom ?? 0;
    const opTop = Math.min(wall.height, opBottom + op.height);

    // Solid section before opening
    addSegment(`${wall.id}_seg_${idx}`, cursor, opStart, 0, wall.height, true);

    // Below opening (window sill)
    if (opBottom > 0.01) {
      addSegment(`${wall.id}_sill_${idx}`, opStart, opEnd, 0, opBottom, true);
    }

    // Above opening (lintel)
    if (opTop < wall.height - 0.01) {
      addSegment(`${wall.id}_lintel_${idx}`, opStart, opEnd, opTop, wall.height, false);
    }

    // Window pane or doorway trim
    const mid = (opStart + opEnd) / 2;
    const cx = sx + ux * mid;
    const cz = sz + uz * mid;
    const cy = (opBottom + opTop) / 2 + CONFIG.world.floorY;

    if (op.isWindow) {
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, opTop - opBottom, opEnd - opStart),
        glassMat
      );
      pane.position.set(cx, cy, cz);
      pane.rotation.y = yaw;
      pane.name = 'window'; // glows at night (core/timeOfDay.ts)
      group.add(pane);

      // Center mullion
      const mullionV = new THREE.Mesh(
        new THREE.BoxGeometry(wall.thickness + 0.03, opTop - opBottom, 0.06),
        frameMat
      );
      mullionV.position.set(cx, cy, cz);
      mullionV.rotation.y = yaw;
      group.add(mullionV);

      const sillBar = new THREE.Mesh(
        new THREE.BoxGeometry(wall.thickness + 0.08, 0.06, opEnd - opStart + 0.12),
        frameMat
      );
      sillBar.position.set(cx, opBottom + CONFIG.world.floorY, cz);
      sillBar.rotation.y = yaw;
      group.add(sillBar);
    } else {
      // Door jambs
      const jambOffset = (opEnd - opStart) / 2;
      for (const side of [-1, 1]) {
        const jx = cx + ux * side * jambOffset;
        const jz = cz + uz * side * jambOffset;
        const jamb = new THREE.Mesh(
          new THREE.BoxGeometry(wall.thickness + 0.05, opTop - opBottom, 0.08),
          frameMat
        );
        jamb.position.set(jx, cy, jz);
        jamb.rotation.y = yaw;
        group.add(jamb);
      }
      const header = new THREE.Mesh(
        new THREE.BoxGeometry(wall.thickness + 0.06, 0.09, opEnd - opStart + 0.16),
        frameMat
      );
      header.position.set(cx, opTop + CONFIG.world.floorY, cz);
      header.rotation.y = yaw;
      group.add(header);
    }

    cursor = opEnd;
  });

  // Trailing solid section
  addSegment(`${wall.id}_tail`, cursor, length, 0, wall.height, true);
}

export function buildHouse(layout: HouseLayoutSpec): HouseBuildResult {
  const group = new THREE.Group();
  group.name = 'house';
  const colliders: AABBCollider[] = [];
  const floorY = CONFIG.world.floorY;

  // Raised floor slabs per room
  for (const room of layout.rooms) {
    const w = room.max[0] - room.min[0];
    const d = room.max[1] - room.min[1];
    const cx = (room.min[0] + room.max[0]) / 2;
    const cz = (room.min[1] + room.max[1]) / 2;
    const slab = addBox(group, w, floorY + 0.04, d, cx, floorY / 2 - 0.02, cz, room.floorColor, {
      castShadow: false,
      receiveShadow: true,
      roughness: 0.72,
    });
    slab.name = `room_${room.id}`;
  }

  // Derive house footprint bounds from layout.rooms so M3 swaps resize ceiling & roof automatically
  const roomRects: FloorRect[] = layout.rooms.map((r) => ({
    minX: Math.min(r.min[0], r.max[0]),
    maxX: Math.max(r.min[0], r.max[0]),
    minZ: Math.min(r.min[1], r.max[1]),
    maxZ: Math.max(r.min[1], r.max[1]),
  }));
  const boundsMinX = Math.min(...roomRects.map((r) => r.minX));
  const boundsMaxX = Math.max(...roomRects.map((r) => r.maxX));
  const boundsMinZ = Math.min(...roomRects.map((r) => r.minZ));
  const boundsMaxZ = Math.max(...roomRects.map((r) => r.maxZ));
  const houseW = boundsMaxX - boundsMinX;
  const houseD = boundsMaxZ - boundsMinZ;
  const houseCX = (boundsMinX + boundsMaxX) / 2;
  const houseCZ = (boundsMinZ + boundsMaxZ) / 2;

  const ceilingRects: FloorRect[] = [
    ...roomRects,
    // Front porch canopy footprint extending slightly past the south edge
    { minX: boundsMinX - 0.1, maxX: boundsMaxX + 0.1, minZ: boundsMaxZ, maxZ: boundsMaxZ + 1.45 },
  ];

  // Soft baseboard / porch slab out front
  addBox(group, houseW + 0.4, 0.06, 1.55, houseCX, 0.03, boundsMaxZ + 0.75, '#c9b79f', {
    castShadow: false,
    receiveShadow: true,
  });

  // Build walls & colliders
  for (const wall of layout.walls) {
    buildWallWithOpenings(group, colliders, wall);
  }

  // Front wooden door propped open inward (to the right side of doorway so walkway is wide open)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0.92, floorY, 2.38);
  doorPivot.rotation.y = -Math.PI * 0.58;
  const doorLeaf = addBox(doorPivot, 1.05, 2.26, 0.06, -0.52, 1.13, 0, '#6e472b', { roughness: 0.65 });
  doorLeaf.castShadow = true;
  addBox(doorPivot, 0.06, 0.06, 0.14, -0.92, 1.05, 0.05, '#d4af37', { metalness: 0.8, roughness: 0.25 });
  group.add(doorPivot);

  // Subtle Mangalore-tile sloped roof overhang derived from room bounds
  const roofMat = new THREE.MeshStandardMaterial({ color: '#b34b32', roughness: 0.78 });
  const roofNorth = new THREE.Mesh(new THREE.BoxGeometry(houseW + 1.2, 0.18, houseD * 0.68), roofMat);
  roofNorth.position.set(houseCX, 3.92, houseCZ - houseD * 0.25);
  roofNorth.rotation.x = 0.26;
  roofNorth.castShadow = true;
  roofNorth.receiveShadow = true;
  group.add(roofNorth);

  const roofSouth = new THREE.Mesh(new THREE.BoxGeometry(houseW + 1.2, 0.18, houseD * 0.78), roofMat);
  roofSouth.position.set(houseCX, 3.8, houseCZ + houseD * 0.28);
  roofSouth.rotation.x = -0.26;
  roofSouth.castShadow = true;
  roofSouth.receiveShadow = true;
  group.add(roofSouth);

  // Ceiling slab (keeps indoor lighting cozy & avoids harsh sky glare inside)
  addBox(group, houseW + 0.2, 0.12, houseD + 0.2, houseCX, 3.2, houseCZ, '#f2ece1', {
    castShadow: false,
    receiveShadow: true,
  });

  // Porch pillars (left & right outside front door, clear of driveway path)
  const porchZ = boundsMaxZ + 1.4;
  for (const px of [houseCX - 2.4, houseCX + 2.4, boundsMinX + 0.4, boundsMaxX - 0.4]) {
    addBox(group, 0.26, 3.1, 0.26, px, 1.55, porchZ, '#e7dcc8');
    pushColliderFromBox(colliders, `porch_pillar_${px}`, px, porchZ, 0.3, 0.3);
  }
  // Porch canopy extension
  addBox(group, houseW + 0.4, 0.18, 1.7, houseCX, 3.12, boundsMaxZ + 0.8, '#b34b32');

  // --- Computer Desk & Setup ---
  const deskPos = layout.anchors.computerDesk.pos;
  const deskGroup = new THREE.Group();
  deskGroup.position.set(deskPos[0], deskPos[1], deskPos[2]);
  deskGroup.rotation.y = layout.anchors.computerDesk.yaw;

  // Tabletop & legs
  addBox(deskGroup, 1.75, 0.06, 0.8, 0, 0.74, 0, '#6d4c33', { roughness: 0.55 });
  for (const lx of [-0.78, 0.78]) {
    for (const lz of [-0.32, 0.32]) {
      addBox(deskGroup, 0.06, 0.74, 0.06, lx, 0.37, lz, '#2f3437', { metalness: 0.4, roughness: 0.5 });
    }
  }

  // Monitor stand + glowing screen
  addBox(deskGroup, 0.26, 0.025, 0.2, 0, 0.78, -0.18, '#22262a', { metalness: 0.5, roughness: 0.4 });
  addBox(deskGroup, 0.07, 0.2, 0.06, 0, 0.88, -0.22, '#22262a', { metalness: 0.5, roughness: 0.4 });
  addBox(deskGroup, 0.78, 0.48, 0.04, 0, 1.12, -0.2, '#1a1e22', { metalness: 0.4, roughness: 0.3 });

  const screenTex = createMonitorTexture();
  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.42),
    new THREE.MeshBasicMaterial({ map: screenTex })
  );
  screenMesh.position.set(0, 1.12, -0.175);
  deskGroup.add(screenMesh);

  // Subtle screen glow
  const screenLight = new THREE.PointLight('#6ce5c8', 0.9, 3.2);
  screenLight.position.set(0, 1.15, 0.15);
  deskGroup.add(screenLight);

  // Keyboard, mouse & coffee mug
  addBox(deskGroup, 0.42, 0.02, 0.14, -0.04, 0.78, 0.12, '#2c3035', { roughness: 0.5 });
  addBox(deskGroup, 0.06, 0.022, 0.1, 0.28, 0.78, 0.13, '#383d44', { roughness: 0.4 });
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.038, 0.095, 16),
    new THREE.MeshStandardMaterial({ color: '#e76f51', roughness: 0.4 })
  );
  mug.position.set(-0.56, 0.818, 0.1);
  deskGroup.add(mug);

  // Desk lamp
  addBox(deskGroup, 0.14, 0.03, 0.14, 0.62, 0.785, -0.16, '#3a3f44', { metalness: 0.5 });
  addBox(deskGroup, 0.03, 0.36, 0.03, 0.62, 0.97, -0.16, '#3a3f44', { metalness: 0.5 });
  addBox(deskGroup, 0.16, 0.08, 0.16, 0.56, 1.15, -0.12, '#f4a261', { roughness: 0.35 });
  const lampLight = new THREE.PointLight('#ffd6a5', 1.4, 5.5);
  lampLight.position.set(0.55, 1.08, -0.05);
  deskGroup.add(lampLight);

  group.add(deskGroup);
  pushColliderFromBox(colliders, 'computer_desk', deskPos[0], deskPos[2], 1.78, 0.84, 0.9);

  // --- Office Chair ---
  const chairPos = layout.anchors.chairSeat.pos;
  const chairGroup = new THREE.Group();
  chairGroup.position.set(chairPos[0], chairPos[1], chairPos[2]);
  chairGroup.rotation.y = layout.anchors.chairSeat.yaw;

  const baseStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.46, 12),
    new THREE.MeshStandardMaterial({ color: '#2b2f33', metalness: 0.6, roughness: 0.35 })
  );
  baseStem.position.set(0, 0.25, 0);
  chairGroup.add(baseStem);
  addBox(chairGroup, 0.56, 0.04, 0.56, 0, 0.05, 0, '#2b2f33', { metalness: 0.5, roughness: 0.4 });
  addBox(chairGroup, 0.52, 0.08, 0.5, 0, 0.49, 0, '#2d3a45', { roughness: 0.75 });
  addBox(chairGroup, 0.5, 0.58, 0.08, 0, 0.8, 0.22, '#2d3a45', { roughness: 0.75 });
  addBox(chairGroup, 0.06, 0.24, 0.42, -0.27, 0.62, 0.02, '#24292e', { roughness: 0.5 });
  addBox(chairGroup, 0.06, 0.24, 0.42, 0.27, 0.62, 0.02, '#24292e', { roughness: 0.5 });
  group.add(chairGroup);

  // --- Entryway Key Hook Board ---
  const hookPos = layout.anchors.keyHook.pos;
  const board = addBox(group, 0.86, 0.36, 0.05, hookPos[0], hookPos[1] + 0.04, hookPos[2] + 0.03, '#4f3320', {
    roughness: 0.6,
  });
  board.name = 'key_hook_board';

  // Brass pegs (left from inside looking toward +Z = bike side? Wait: from inside looking toward +Z, +X is LEFT and -X is RIGHT!)
  for (const hx of [-CONFIG.world.keyHookOffsetX, CONFIG.world.keyHookOffsetX]) {
    const peg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: '#e2bd56', metalness: 0.85, roughness: 0.2 })
    );
    peg.rotation.x = Math.PI / 2;
    peg.position.set(hookPos[0] + hx, hookPos[1] + 0.05, hookPos[2] - 0.02);
    group.add(peg);
  }

  // Painted label strip above hook (plane faces -Z into the house, so left on canvas = +X world!)
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 256;
  labelCanvas.height = 64;
  const lctx = labelCanvas.getContext('2d')!;
  lctx.fillStyle = '#3b2416';
  lctx.fillRect(0, 0, 256, 64);
  lctx.fillStyle = '#4ea8de';
  lctx.font = 'bold 24px Segoe UI, sans-serif';
  lctx.fillText('BIKE', 34, 40);
  lctx.fillStyle = '#f5efe3';
  lctx.fillText('|', 124, 40);
  lctx.fillStyle = '#ff6b6b';
  lctx.font = 'bold 24px Segoe UI, sans-serif';
  lctx.fillText('CAR', 168, 40);
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 0.15),
    new THREE.MeshBasicMaterial({ map: labelTex })
  );
  labelPlane.position.set(hookPos[0], hookPos[1] + 0.27, hookPos[2] - 0.004);
  labelPlane.rotation.y = Math.PI; // facing -Z (into the house)
  group.add(labelPlane);

  // Subtle warm light on the key hook so it draws the eye
  const hookLight = new THREE.PointLight('#ffe5b4', 1.1, 4.0);
  hookLight.position.set(hookPos[0], hookPos[1] + 0.25, hookPos[2] - 0.55);
  group.add(hookLight);

  // --- Interior Props ---
  for (const prop of layout.props) {
    const [sx, sy, sz] = prop.size;
    const [px, py, pz] = prop.pos;
    const color = prop.color ?? '#9b7653';
    const propGroup = new THREE.Group();
    propGroup.position.set(px, py, pz);
    propGroup.rotation.y = prop.yaw ?? 0;

    if (prop.kind === 'sofa') {
      addBox(propGroup, sx, 0.42, sz, 0, 0.21, 0, color);
      addBox(propGroup, 0.22, 0.48, sz, -sx / 2 + 0.11, 0.62, 0, color);
      addBox(propGroup, sx, 0.34, 0.18, 0, 0.55, -sz / 2 + 0.09, color);
      addBox(propGroup, sx, 0.34, 0.18, 0, 0.55, sz / 2 - 0.09, color);
    } else if (prop.kind === 'bed') {
      addBox(propGroup, sx, 0.36, sz, 0, 0.18, 0, '#6e4c30');
      addBox(propGroup, sx - 0.12, 0.22, sz - 0.12, 0, 0.46, 0, '#f4f1ea');
      addBox(propGroup, sx - 0.1, 0.16, sz * 0.56, 0, 0.51, sz * 0.18, color);
      addBox(propGroup, 0.62, 0.12, 0.42, -0.45, 0.6, -sz * 0.32, '#fffcf2');
      addBox(propGroup, 0.62, 0.12, 0.42, 0.45, 0.6, -sz * 0.32, '#fffcf2');
    } else if (prop.kind === 'plant') {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(sx * 0.35, sx * 0.26, 0.38, 12),
        new THREE.MeshStandardMaterial({ color: '#b56547', roughness: 0.8 })
      );
      pot.position.set(0, 0.19, 0);
      pot.castShadow = true;
      propGroup.add(pot);
      const foliage = new THREE.Mesh(
        new THREE.DodecahedronGeometry(sx * 0.52, 0),
        new THREE.MeshStandardMaterial({ color, roughness: 0.78 })
      );
      foliage.position.set(0, 0.65, 0);
      foliage.scale.set(1, 1.25, 1);
      foliage.castShadow = true;
      propGroup.add(foliage);
    } else if (prop.kind === 'rug') {
      addBox(propGroup, sx, sy, sz, 0, sy / 2, 0, color, { castShadow: false, receiveShadow: true });
    } else {
      addBox(propGroup, sx, sy, sz, 0, sy / 2, 0, color);
    }

    group.add(propGroup);

    if (prop.kind !== 'rug') {
      const yaw = prop.yaw ?? 0;
      const rotated = Math.abs(Math.sin(yaw)) > 0.7;
      pushColliderFromBox(
        colliders,
        `prop_${prop.id}`,
        px,
        pz,
        rotated ? sz : sx,
        rotated ? sx : sz,
        py + sy
      );
    }
  }

  // Spinning ceiling fan in living area
  const fanGroup = new THREE.Group();
  fanGroup.position.set(-1.6, 3.0, -1.3);
  const fanHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.14, 16),
    new THREE.MeshStandardMaterial({ color: '#3b3f44', metalness: 0.6, roughness: 0.3 })
  );
  fanGroup.add(fanHub);
  for (let i = 0; i < 3; i++) {
    const bladeWrap = new THREE.Group();
    bladeWrap.rotation.y = (i * Math.PI * 2) / 3;
    addBox(bladeWrap, 1.05, 0.025, 0.14, 0.58, 0, 0, '#5a4634', { castShadow: false });
    fanGroup.add(bladeWrap);
  }
  group.add(fanGroup);

  // Soft interior lights
  const livingLight = new THREE.PointLight('#fff1d6', 2.4, 13);
  livingLight.position.set(-1.6, 2.75, -1.2);
  group.add(livingLight);

  const bedroomLight = new THREE.PointLight('#ffe8c8', 1.8, 10);
  bedroomLight.position.set(3.4, 2.7, -2.9);
  group.add(bedroomLight);

  // Standing position slightly behind the chair so the player never spawns inside the chair
  const chairStandPosition = new THREE.Vector3(chairPos[0] + 0.95, floorY, chairPos[2] + 0.45);

  // Camera blockers include walls, porch pillars & tall props (>= 1.0 m) with explicit minY/maxY
  const cameraBlockers: AABBCollider[] = colliders
    .filter((c) => c.maxY === undefined || c.maxY >= 1.0)
    .map((c) => ({
      ...c,
      minY: c.minY ?? 0,
      maxY: c.maxY ?? 3.2,
    }));

  return {
    group,
    colliders,
    cameraBlockers,
    roomRects,
    ceilingRects,
    keyHookBoardPosition: new THREE.Vector3(hookPos[0], hookPos[1], hookPos[2]),
    chairStandPosition,
    update: (time: number) => {
      fanGroup.rotation.y = time * 2.1;
    },
  };
}
