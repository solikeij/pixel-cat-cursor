#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CURSORS_DIR = path.join(ROOT, 'cursors');
const PREVIEW_DIR = path.join(ROOT, 'preview');

fs.mkdirSync(CURSORS_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 3D Voxel Pixel Palette (Crisp Flat-Shaded 3D Planes + Dark Pixel Outline)
// ---------------------------------------------------------------------------
const PALETTE = {
  '.': [0, 0, 0, 0],         // transparent
  'K': [20, 22, 28, 255],    // crisp outer dark outline (#14161C)
  'k': [58, 66, 82, 255],    // subtle inner crease shadow (#3A4252)

  // 3D White Cat Voxel Shades (Crisp 3-Plane Voxel Lighting: Top -> Front -> 3D Side -> Deep Shadow)
  'W': [255, 255, 255, 255], // +Y top face (pure bright white)
  'F': [232, 238, 246, 255], // lit front face (clean reference off-white)
  'S': [182, 195, 215, 255], // 3D side bevel face (unmistakable cool voxel blue-gray)
  'D': [136, 152, 178, 255], // deep shadow / far legs / back plane
  'U': [96, 112, 138, 255],  // underside / deep AO crease

  // Eyes (pure black with subtle highlight/dark bevel)
  'E': [12, 13, 18, 255],

  // 3D Sky Blue Accent (Loading cubes, Zzz, ?)
  'B': [147, 197, 253, 255], // top bright blue
  'b': [59, 130, 246, 255],  // front blue
  'c': [37, 99, 235, 255],   // side shadow blue

  // 3D Gold Accent (Dizzy stars, slap sparks, pencil)
  'Y': [254, 240, 138, 255], // top bright gold
  'y': [250, 204, 21, 255],  // front gold
  'o': [202, 138, 4, 255],   // side shadow gold

  // 3D Red Accent (Unavailable X & Glowing Red Laser Dot)
  'R': [252, 165, 165, 255], // top bright red
  'r': [239, 68, 68, 255],   // front red
  'm': [185, 28, 28, 255],   // side shadow red
  'L': [255, 240, 242, 255], // laser dot white-hot core (#FFF0F2)
  'l': [255, 28, 56, 255],   // vivid neon laser red (#FF1C38)
  'g': [255, 105, 125, 255], // soft laser glow pink-red (#FF697D)
  'd': [140, 18, 36, 255],   // deep laser rim / dimmed sleep laser (#8C1224)

  // Dust puff / motion swoosh
  'P': [224, 242, 254, 255],
  'A': [255, 255, 255, 255], // pointer pure white
};

const SIZE = 32;

// ---------------------------------------------------------------------------
// 2D Pixel Grid Helpers
// ---------------------------------------------------------------------------
function createGrid(w = SIZE, h = SIZE) {
  return Array.from({ length: h }, () => Array(w).fill('.'));
}
function cloneGrid(g) { return g.map((r) => r.slice()); }
function setPx(g, x, y, ch) {
  if (x >= 0 && x < g[0].length && y >= 0 && y < g.length && ch !== '.') g[y][x] = ch;
}
function blit(g, lines, ox = 0, oy = 0) {
  for (let r = 0; r < lines.length; r++) {
    for (let c = 0; c < lines[r].length; c++) {
      const ch = lines[r][c];
      if (ch !== '.' && ch !== ' ') setPx(g, ox + c, oy + r, ch);
    }
  }
}
function fillRect(g, x, y, w, h, ch) {
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) setPx(g, x + dx, y + dy, ch);
}
function outlineLayer(layer, outlineChar = 'K') {
  const h = layer.length, w = layer[0].length;
  const out = cloneGrid(layer);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = layer[y][x];
      if (ch === '.' || ch === outlineChar) continue;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && layer[ny][nx] === '.') {
          out[ny][nx] = outlineChar;
        }
      }
    }
  }
  return out;
}
function mergeLayers(...layers) {
  const out = createGrid();
  for (const layer of layers) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (layer[y][x] !== '.') out[y][x] = layer[y][x];
      }
    }
  }
  return out;
}
function flipGridX(g) {
  return g.map((row) => row.slice().reverse());
}

// Glowing round pixel red laser dot centered at exact click hotspot (cx=3, cy=3)!
// Single white-hot pinpoint center + neon laser red ring + crisp dark rim so it looks
// unmistakably like a glowing red laser dot (not a plus/cross) on white, dark, and red screens.
function drawLaserDot(cx = 3, cy = 3, mode = 'bright') {
  const g = createGrid();
  if (mode === 'dim') {
    const pat = [
      '.dd.',
      'dlld',
      'dlld',
      '.dd.',
    ];
    blit(g, pat, cx - 2, cy - 2);
    return outlineLayer(g);
  }
  if (mode === 'pulse') {
    const pat = [
      '.glg.',
      'glllg',
      'llLll',
      'glllg',
      '.glg.',
    ];
    blit(g, pat, cx - 2, cy - 2);
    return outlineLayer(g);
  }
  // Crisp round vivid red laser dot with subtle pinpoint hot center
  const pat = [
    '.lll.',
    'lllll',
    'llLll',
    'lllll',
    '.lll.',
  ];
  blit(g, pat, cx - 2, cy - 2);
  return outlineLayer(g);
}

// ---------------------------------------------------------------------------
// True 3D Voxel Engine (Orthographic 3D DDA Raycaster + Voxel Ambient Occlusion)
// ---------------------------------------------------------------------------
// Coordinate system:
//   +X = right (cat's forward direction when facing right)
//   +Y = up
//   +Z = toward viewer (front)
class VoxelScene {
  constructor() {
    this.map = new Map();
    this.minX = Infinity; this.maxX = -Infinity;
    this.minY = Infinity; this.maxY = -Infinity;
    this.minZ = Infinity; this.maxZ = -Infinity;
  }

  key(x, y, z) { return `${x},${y},${z}`; }

  set(x, y, z, mat) {
    const ix = Math.round(x), iy = Math.round(y), iz = Math.round(z);
    if (mat === null || mat === '.') {
      this.map.delete(this.key(ix, iy, iz));
      return;
    }
    this.map.set(this.key(ix, iy, iz), mat);
    if (ix < this.minX) this.minX = ix; if (ix > this.maxX) this.maxX = ix;
    if (iy < this.minY) this.minY = iy; if (iy > this.maxY) this.maxY = iy;
    if (iz < this.minZ) this.minZ = iz; if (iz > this.maxZ) this.maxZ = iz;
  }

  get(x, y, z) {
    return this.map.get(this.key(x, y, z)) || null;
  }

  box(x0, y0, z0, x1, y1, z1, mat = 'cat') {
    const ax = Math.round(Math.min(x0, x1)), bx = Math.round(Math.max(x0, x1));
    const ay = Math.round(Math.min(y0, y1)), by = Math.round(Math.max(y0, y1));
    const az = Math.round(Math.min(z0, z1)), bz = Math.round(Math.max(z0, z1));
    for (let x = ax; x <= bx; x++) {
      for (let y = ay; y <= by; y++) {
        for (let z = az; z <= bz; z++) {
          this.set(x, y, z, mat);
        }
      }
    }
  }

  // Draws a thick 3D voxel line segment (great for angled legs, swinging tail, leaping body)
  segment(x0, y0, z0, x1, y1, z1, rX = 0, rY = 0, rZ = 0, mat = 'cat') {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 2.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const cz = z0 + (z1 - z0) * t;
      this.box(cx - rX, cy - rY, cz - rZ, cx + rX, cy + rY, cz + rZ, mat);
    }
  }

  // Mirror entire voxel scene along X (for facing left while keeping studio lighting consistent!)
  mirrorX() {
    const flipped = new VoxelScene();
    for (const [k, mat] of this.map.entries()) {
      const [x, y, z] = k.split(',').map(Number);
      flipped.set(-x, y, z, mat);
    }
    return flipped;
  }
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function shadeVoxel(mat, normal, aoCount, lightDir) {
  if (mat === 'eye') return 'E';

  const nl = dot3(normal, lightDir);
  if (mat === 'blue') {
    if (normal[1] > 0.5) return 'B';
    return nl > 0.2 ? 'b' : 'c';
  }
  if (mat === 'gold') {
    if (normal[1] > 0.5) return 'Y';
    return nl > 0.2 ? 'y' : 'o';
  }
  if (mat === 'red') {
    if (normal[1] > 0.5) return 'R';
    return nl > 0.2 ? 'r' : 'm';
  }

  // Main white 3D voxel cat material ('cat' or 'catDark' for subtle far-limb depth)
  // Always guarantee 3 distinct 3D planes: Top (+Y) = W, Lit Front/Side = F, Cross-Axis Side = S, Back/Bottom = D/U
  let level = 1;
  if (normal[1] > 0.5) {
    level = 0; // +Y top plane -> crisp pure white
  } else if (normal[1] < -0.5) {
    level = 4; // -Y underside -> deep cool shadow
  } else if (nl >= 0.28) {
    level = 1; // primary lit face -> bright off-white
  } else if (nl >= -0.22) {
    level = 2; // perpendicular 3D side plane -> crisp silver-blue 3D depth!
  } else {
    level = 3; // unlit far side plane -> slate shadow
  }

  if (mat === 'catDark') level = Math.min(4, level + 1);
  if (aoCount >= 2) level = Math.min(4, level + 1);
  else if (aoCount === 1 && level === 0) level = 1;

  const ramp = ['W', 'F', 'S', 'D', 'U'];
  return ramp[level];
}

/**
 * Orthographic 3D DDA voxel renderer onto a 32x32 pixel grid.
 * Produces crisp, zero-AA, razor-sharp 3D pixelized art with real face shading & AO!
 */
function renderVoxels(scene, opts = {}) {
  const {
    yawDeg = -32,        // camera azimuth (negative = camera at front-left-ish looking toward +X/+Z or vice versa)
    pitchDeg = 22,       // camera elevation above horizon
    scale = 1.0,         // screen pixels per voxel unit
    centerX = 16,        // target screen X for scene origin (or bbox center if autoCenter)
    centerY = 16,        // target screen Y
    autoCenter = true,   // auto-center voxel bounding box at (centerX, centerY)
    lightDir = norm3([-0.38, 0.82, 0.42]), // top-front-left studio light
    outline = true,
  } = opts;

  const grid = createGrid();
  if (scene.map.size === 0) return grid;

  // Target center in voxel space
  const tx = autoCenter ? (scene.minX + scene.maxX + 1) * 0.5 : 0;
  const ty = autoCenter ? (scene.minY + scene.maxY + 1) * 0.5 : 0;
  const tz = autoCenter ? (scene.minZ + scene.maxZ + 1) * 0.5 : 0;

  // Camera position direction (from origin toward camera)
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const camFrom = [
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ];
  // Ray direction (from camera into scene)
  const rayDir = [-camFrom[0], -camFrom[1], -camFrom[2]];
  const right = norm3(cross3(rayDir, [0, 1, 0]));
  const up = norm3(cross3(right, rayDir));

  // Bounding box slab bounds (expanded slightly)
  const bMin = [scene.minX - 0.001, scene.minY - 0.001, scene.minZ - 0.001];
  const bMax = [scene.maxX + 1.001, scene.maxY + 1.001, scene.maxZ + 1.001];

  const invD = [
    Math.abs(rayDir[0]) > 1e-8 ? 1 / rayDir[0] : 1e12,
    Math.abs(rayDir[1]) > 1e-8 ? 1 / rayDir[1] : 1e12,
    Math.abs(rayDir[2]) > 1e-8 ? 1 / rayDir[2] : 1e12,
  ];
  const stepX = rayDir[0] >= 0 ? 1 : -1;
  const stepY = rayDir[1] >= 0 ? 1 : -1;
  const stepZ = rayDir[2] >= 0 ? 1 : -1;
  const tDeltaX = Math.abs(invD[0]);
  const tDeltaY = Math.abs(invD[1]);
  const tDeltaZ = Math.abs(invD[2]);

  const depthBuf = Array.from({ length: SIZE }, () => Array(SIZE).fill(Infinity));

  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      // Pixel offset in voxel space
      const u = (px + 0.5 - centerX) / scale;
      const v = (centerY - (py + 0.5)) / scale;

      // Start ray well behind camera
      const distBack = 60;
      const ox = tx + camFrom[0] * distBack + right[0] * u + up[0] * v;
      const oy = ty + camFrom[1] * distBack + right[1] * u + up[1] * v;
      const oz = tz + camFrom[2] * distBack + right[2] * u + up[2] * v;

      // Ray-AABB intersection to jump straight to voxel volume entry
      let tmin = -Infinity, tmax = Infinity;
      let hitAxis = 2;
      const orig = [ox, oy, oz];
      for (let a = 0; a < 3; a++) {
        const t1 = (bMin[a] - orig[a]) * invD[a];
        const t2 = (bMax[a] - orig[a]) * invD[a];
        const tNear = Math.min(t1, t2);
        const tFar = Math.max(t1, t2);
        if (tNear > tmin) { tmin = tNear; hitAxis = a; }
        if (tFar < tmax) tmax = tFar;
      }
      if (tmax < tmin || tmax < 0) continue;

      const tStart = Math.max(0, tmin + 1e-4);
      let sx = ox + rayDir[0] * tStart;
      let sy = oy + rayDir[1] * tStart;
      let sz = oz + rayDir[2] * tStart;

      let ix = Math.floor(sx);
      let iy = Math.floor(sy);
      let iz = Math.floor(sz);

      let tMaxX = ((stepX > 0 ? ix + 1 : ix) - sx) * invD[0];
      let tMaxY = ((stepY > 0 ? iy + 1 : iy) - sy) * invD[1];
      let tMaxZ = ((stepZ > 0 ? iz + 1 : iz) - sz) * invD[2];

      let lastAxis = hitAxis;
      let hitMat = null;
      let hitNormal = [0, 0, 1];

      for (let iter = 0; iter < 120; iter++) {
        if (ix >= scene.minX && ix <= scene.maxX &&
            iy >= scene.minY && iy <= scene.maxY &&
            iz >= scene.minZ && iz <= scene.maxZ) {
          const mat = scene.get(ix, iy, iz);
          if (mat) {
            hitMat = mat;
            hitNormal = [0, 0, 0];
            hitNormal[lastAxis] = rayDir[lastAxis] > 0 ? -1 : 1;
            break;
          }
        }
        if (tMaxX < tMaxY) {
          if (tMaxX < tMaxZ) {
            ix += stepX; tMaxX += tDeltaX; lastAxis = 0;
          } else {
            iz += stepZ; tMaxZ += tDeltaZ; lastAxis = 2;
          }
        } else {
          if (tMaxY < tMaxZ) {
            iy += stepY; tMaxY += tDeltaY; lastAxis = 1;
          } else {
            iz += stepZ; tMaxZ += tDeltaZ; lastAxis = 2;
          }
        }
        if (ix < scene.minX - 2 || ix > scene.maxX + 2 ||
            iy < scene.minY - 2 || iy > scene.maxY + 2 ||
            iz < scene.minZ - 2 || iz > scene.maxZ + 2) break;
      }

      if (hitMat) {
        // Compute subtle voxel Ambient Occlusion on the hit face
        const nx = ix + hitNormal[0];
        const ny = iy + hitNormal[1];
        const nz = iz + hitNormal[2];
        let ao = 0;
        const tangentOffsets = lastAxis === 0
          ? [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
          : lastAxis === 1
          ? [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
          : [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
        for (const [dx, dy, dz] of tangentOffsets) {
          if (scene.get(nx + dx, ny + dy, nz + dz)) ao++;
        }

        grid[py][px] = shadeVoxel(hitMat, hitNormal, ao, lightDir);
        depthBuf[py][px] = Math.min(tMaxX, tMaxY, tMaxZ);
      }
    }
  }

  return outline ? outlineLayer(grid) : grid;
}

// ---------------------------------------------------------------------------
// Reusable 3D Voxel Cat Builders (Faithful to Reference Cat Proportions!)
// ---------------------------------------------------------------------------

/**
 * Adds a chunky 3D pixel cat head centered at (cx, cy, cz) facing +Z (or +X if facingX=true).
 * Matches reference cat: boxy cute head, pointy triangular ears, vertical 1x2 black eyes (or `-- --` blink).
 */
function addCatHead3D(sc, opts = {}) {
  const {
    cx = 0, cy = 0, cz = 0,
    facing = 'front', // 'front' (+Z) | 'right' (+X)
    eyes = 'open',    // 'open'|'blink'|'lookUp'|'lookLeft'|'lookRight'|'x'|'dizzy1'|'dizzy2'|'dizzy3'|'dizzy4'
    earLeftDy = 0,
    earRightDy = 0,
    big = false,
  } = opts;

  if (facing === 'front') {
    const hw = big ? 5 : 4; // half width (total 11 or 9)
    const hh = big ? 3 : 3; // height spans cy-3..cy+3 (7)
    const hd = big ? 3 : 3; // depth spans cz-3..cz+3 (7)
    // Rounded-corner chunky 3D head cube
    sc.box(cx - hw, cy - hh + 1, cz - hd, cx + hw, cy + hh, cz + hd, 'cat');
    sc.box(cx - hw + 1, cy - hh, cz - hd + 1, cx + hw - 1, cy - hh, cz + hd - 1, 'cat');

    // Pointy 3D stepped ears (left & right)
    const earX = hw - 1;
    // Left ear
    sc.box(cx - hw, cy + hh + 1 + earLeftDy, cz - 1, cx - earX + 1, cy + hh + 2 + earLeftDy, cz + 1, 'cat');
    sc.box(cx - hw, cy + hh + 3 + earLeftDy, cz - 1, cx - hw + 1, cy + hh + 3 + earLeftDy, cz + 1, 'cat');
    // Right ear
    sc.box(cx + earX - 1, cy + hh + 1 + earRightDy, cz - 1, cx + hw, cy + hh + 2 + earRightDy, cz + 1, 'cat');
    sc.box(cx + hw - 1, cy + hh + 3 + earRightDy, cz - 1, cx + hw, cy + hh + 3 + earRightDy, cz + 1, 'cat');

    // Front face eyes on cz + hd
    const fz = cz + hd;
    const eyeLX = big ? cx - 3 : cx - 2;
    const eyeRX = big ? cx + 2 : cx + 2;
    const eyeY = cy;

    if (eyes === 'open') {
      sc.box(eyeLX, eyeY - 1, fz, eyeLX + (big ? 1 : 0), eyeY + 1, fz, 'eye');
      sc.box(eyeRX, eyeY - 1, fz, eyeRX + (big ? 1 : 0), eyeY + 1, fz, 'eye');
    } else if (eyes === 'lookUp') {
      sc.box(eyeLX, eyeY, fz, eyeLX + (big ? 1 : 0), eyeY + 2, fz, 'eye');
      sc.box(eyeRX, eyeY, fz, eyeRX + (big ? 1 : 0), eyeY + 2, fz, 'eye');
    } else if (eyes === 'lookLeft') {
      sc.box(eyeLX - 1, eyeY - 1, fz, eyeLX - 1 + (big ? 1 : 0), eyeY + 1, fz, 'eye');
      sc.box(eyeRX - 1, eyeY - 1, fz, eyeRX - 1 + (big ? 1 : 0), eyeY + 1, fz, 'eye');
    } else if (eyes === 'lookRight') {
      sc.box(eyeLX + 1, eyeY - 1, fz, eyeLX + 1 + (big ? 1 : 0), eyeY + 1, fz, 'eye');
      sc.box(eyeRX + 1, eyeY - 1, fz, eyeRX + 1 + (big ? 1 : 0), eyeY + 1, fz, 'eye');
    } else if (eyes === 'blink') {
      sc.box(eyeLX - 1, eyeY, fz, eyeLX + 1, eyeY, fz, 'eye');
      sc.box(eyeRX, eyeY, fz, eyeRX + 2, eyeY, fz, 'eye');
    } else if (eyes === 'x') {
      // Crisp X X eyes on big head
      const drawX = (ex) => {
        sc.set(ex - 1, eyeY + 1, fz, 'eye'); sc.set(ex + 1, eyeY + 1, fz, 'eye');
        sc.set(ex, eyeY, fz, 'eye');
        sc.set(ex - 1, eyeY - 1, fz, 'eye'); sc.set(ex + 1, eyeY - 1, fz, 'eye');
      };
      drawX(cx - 3); drawX(cx + 3);
    } else if (eyes.startsWith('dizzy')) {
      const p = Number(eyes.slice(5)) || 1;
      const drawSwirl = (ex, phase) => {
        if (phase === 1) {
          sc.set(ex, eyeY + 1, fz, 'eye'); sc.set(ex + 1, eyeY + 1, fz, 'eye');
          sc.set(ex - 1, eyeY, fz, 'eye'); sc.set(ex + 1, eyeY, fz, 'eye');
          sc.set(ex - 1, eyeY - 1, fz, 'eye'); sc.set(ex, eyeY - 1, fz, 'eye');
        } else if (phase === 2) {
          sc.set(ex - 1, eyeY + 1, fz, 'eye'); sc.set(ex, eyeY + 1, fz, 'eye');
          sc.set(ex - 1, eyeY, fz, 'eye'); sc.set(ex + 1, eyeY, fz, 'eye');
          sc.set(ex, eyeY - 1, fz, 'eye'); sc.set(ex + 1, eyeY - 1, fz, 'eye');
        } else if (phase === 3) {
          sc.set(ex - 1, eyeY + 1, fz, 'eye'); sc.set(ex + 1, eyeY + 1, fz, 'eye');
          sc.set(ex, eyeY, fz, 'eye');
          sc.set(ex - 1, eyeY - 1, fz, 'eye'); sc.set(ex + 1, eyeY - 1, fz, 'eye');
        } else {
          sc.set(ex, eyeY + 1, fz, 'eye');
          sc.set(ex - 1, eyeY, fz, 'eye'); sc.set(ex + 1, eyeY, fz, 'eye');
          sc.set(ex, eyeY - 1, fz, 'eye');
        }
      };
      drawSwirl(cx - 3, p);
      drawSwirl(cx + 3, ((p + 1) % 4) + 1);
    }
  } else {
    // Facing +X (3/4 side-front view — for Walking, Running, Jumping, Sleeping Loaf!)
    // Camera sits at (+X, +Y, +Z) so +X face (front) & +Z face (side) & +Y face (top) are ALL clearly visible!
    sc.box(cx - 3, cy - 3, cz - 4, cx + 3, cy + 3, cz + 4, 'cat');
    // Two pointy 3D ears spaced across Z (near ear +Z, far ear -Z)
    // Near ear (+Z)
    sc.box(cx - 1, cy + 4 + earLeftDy, cz + 2, cx + 1, cy + 5 + earLeftDy, cz + 4, 'cat');
    sc.box(cx - 1, cy + 6 + earLeftDy, cz + 3, cx + 1, cy + 6 + earLeftDy, cz + 4, 'cat');
    // Far ear (-Z)
    sc.box(cx - 1, cy + 4 + earRightDy, cz - 4, cx + 1, cy + 5 + earRightDy, cz - 2, 'cat');
    sc.box(cx - 1, cy + 6 + earRightDy, cz - 4, cx + 1, cy + 6 + earRightDy, cz - 3, 'cat');

    // Eyes on +X front face (2-voxel thick Z footprint guarantees crisp visibility in every walk/run frame!)
    const fx = cx + 3;
    if (eyes === 'blink') {
      sc.box(fx, cy, cz + 1, fx, cy, cz + 3, 'eye');
      sc.box(fx, cy, cz - 3, fx, cy, cz - 1, 'eye');
    } else if (eyes === 'x' || eyes.startsWith('dizzy')) {
      // Crisp alternating dizzy X / o eyes on side-facing head
      const p = Number(eyes.slice(5)) || 1;
      sc.set(fx, cy + (p % 2 === 0 ? 1 : -1), cz + 2, 'eye');
      sc.set(fx, cy, cz + 3, 'eye');
      sc.set(fx, cy + (p % 2 === 0 ? -1 : 1), cz - 1, 'eye');
      sc.set(fx, cy, cz - 2, 'eye');
    } else {
      sc.box(fx, cy - 1, cz + 2, fx, cy + 1, cz + 3, 'eye');
      sc.box(fx, cy - 1, cz - 2, fx, cy + 1, cz - 1, 'eye');
    }
  }
}

// ---------------------------------------------------------------------------
// 3D Voxel Poses (Larger, Chunkier, Unmistakably 3D Pixel Art!)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 3D Voxel Poses (Bidirectional Dynamic Laser Chasing: Left & Right Facings!)
// ---------------------------------------------------------------------------
// Facing LEFT  (cat on right, chasing/watching LEFT):  laser dot at hotspot (3, 10)
// Facing RIGHT (cat on left,  chasing/watching RIGHT): laser dot at hotspot (28, 10)
// Because Windows pins (hx, hy) to the exact mouse coordinate, the red laser dot NEVER
// jumps when the cat switches between heading left and heading right!

// 1. Normal Select (Left & Right): LARGE 3D sitting cat watching the glowing red laser dot!
function buildNormalFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;

  const makeSitting = (eyes, earTwitch = false, tailDir = 0, laserMode = 'bright') => {
    let sc = new VoxelScene();
    // Chunky sitting body facing front-left toward laser at (3, 10) before optional mirror
    sc.box(-4, -8, -4, 4, -2, 3, 'cat');       // plump lower body
    sc.box(-3, -8, -5, 5, -5, 2, 'cat');       // curved back/haunches
    sc.box(-3, -2, -3, 3, 1, 3, 'cat');        // upper chest
    sc.box(-3, -8, 3, -1, -6, 4, 'cat');       // tucked front paws
    sc.box(1, -8, 3, 3, -6, 4, 'cat');
    sc.segment(4, -7, -3, 6 + tailDir, -4, -4, 1, 1, 1, 'cat');
    sc.segment(6 + tailDir, -4, -4, 6 + tailDir, -1, -3, 1, 1, 1, 'cat');

    // Look toward the laser dot (left when facing left; mirrored to right when facing right!)
    const headEyes = eyes === 'lookLaser' ? 'lookLeft' : eyes;
    addCatHead3D(sc, {
      cx: 0, cy: 4, cz: 1,
      facing: 'front',
      eyes: headEyes,
      earLeftDy: earTwitch ? 1 : 0,
      earRightDy: 0,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -26 : 26,
      pitchDeg: 24,
      scale: 1.22,
      centerX: faceRight ? 12 : 19,
      centerY: 18,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });
    return mergeLayers(catGrid, drawLaserDot(lx, ly, laserMode));
  };

  const fOpen   = makeSitting('lookLaser', false, 0, 'bright');
  const fPulse  = makeSitting('lookLaser', false, 0, 'pulse');
  const fBlink  = makeSitting('blink',     false, 0, 'bright');
  const fTwitch = makeSitting('lookLaser', true,  1, 'pulse');
  const fTail   = makeSitting('lookUp',    false, -1, 'bright');

  return {
    name: faceRight ? 'Pixel Cat 3D Laser Normal Right' : 'Pixel Cat 3D Laser Normal Left',
    file: faceRight ? 'cat_normal_r.ani' : 'cat_normal.ani',
    hx: lx, hy: ly,
    frames: [fOpen, fPulse, fBlink, fTwitch, fTail],
    seq:   [0,  1,  0,  2,  0,  3,  1,  0,  4,  1],
    rates: [28, 22, 24, 7, 26, 10, 22, 28, 16, 20],
  };
}

// 2. Smooth 8-Frame 3D Walking Cat (Left & Right) chasing the laser dot directly ahead!
function buildWalkFrames(faceLeft = false) {
  const lx = faceLeft ? 3 : 28;
  const ly = 10;
  const frames = [];
  const N = 8;

  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const pFL = theta;
    const pBR = theta + Math.PI * 0.5;
    const pFR = theta + Math.PI;
    const pBL = theta + Math.PI * 1.5;

    const pawStep = (p) => ({
      dx: Math.round(Math.cos(p) * 3.3),
      lift: Math.sin(p) > 0 ? Math.round(Math.sin(p) * 2.4) : 0,
    });

    const fl = pawStep(pFL);
    const fr = pawStep(pFR);
    const bl = pawStep(pBL);
    const br = pawStep(pBR);

    const bob = Math.sin(theta * 2) > 0.35 ? 1 : 0;
    const headNod = Math.sin(theta * 2 - 0.5) > 0.45 ? 1 : 0;
    const tailMidX = Math.round(Math.sin(theta) * 1.0);
    const tailTipX = Math.round(Math.sin(theta - 0.9) * 1.8);

    let sc = new VoxelScene();
    sc.box(-6, -2 + bob, -3, 4, 2 + bob, 3, 'cat');
    sc.segment(3, -1 + bob, 2, 3 + fl.dx, -7 + fl.lift, 2, 1, 1, 1, 'cat');
    sc.segment(3, -1 + bob, -2, 3 + fr.dx, -7 + fr.lift, -2, 1, 1, 1, 'catDark');
    sc.segment(-5, -1 + bob, 2, -5 + bl.dx, -7 + bl.lift, 2, 1, 1, 1, 'cat');
    sc.segment(-5, -1 + bob, -2, -5 + br.dx, -7 + br.lift, -2, 1, 1, 1, 'catDark');
    sc.segment(-6, 2 + bob, 0, -8 + tailMidX, 6 + bob, 0, 1, 1, 1, 'cat');
    sc.segment(-8 + tailMidX, 6 + bob, 0, -9 + tailTipX, 9 + bob, 0, 1, 1, 1, 'cat');

    addCatHead3D(sc, {
      cx: 6,
      cy: 5 + headNod,
      cz: 0,
      facing: 'right',
      eyes: 'open',
      earLeftDy: bob,
      earRightDy: 0,
    });

    if (faceLeft) sc = sc.mirrorX();

    // Cat stays cleanly behind the laser dot: x=12 when heading right (dot at 28), x=19 when heading left (dot at 3)!
    const catGrid = renderVoxels(sc, {
      yawDeg: faceLeft ? -38 : 38,
      pitchDeg: 22,
      scale: 1.04,
      centerX: faceLeft ? 20 : 11,
      centerY: 19,
      autoCenter: false,
      lightDir: faceLeft ? norm3([-0.55, 0.78, 0.30]) : norm3([0.55, 0.78, 0.30]),
    });

    const laser = drawLaserDot(lx, ly, i % 4 === 0 ? 'pulse' : 'bright');
    frames.push(mergeLayers(catGrid, laser));
  }

  return {
    name: faceLeft ? 'Pixel Cat 3D Walk Left' : 'Pixel Cat 3D Walk Right',
    file: faceLeft ? 'cat_walk_l.ani' : 'cat_walk_r.ani',
    hx: lx, hy: ly,
    frames,
    rates: frames.map(() => 4),
  };
}

// 3. Smooth 8-Frame 3D Running / Galloping Cat (Left & Right) chasing the laser dot directly ahead!
function buildRunFrames(faceLeft = false) {
  const lx = faceLeft ? 3 : 28;
  const ly = 10;
  const frames = [];
  const N = 8;

  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const lift = Math.round((Math.sin(theta) + 1) * 1.6);
    const stride = Math.cos(theta);
    const fReach = Math.round(stride * 4.5 + 1.0);
    const bKick  = Math.round(-stride * 4.5 - 0.8);
    const tilt   = Math.round(Math.sin(theta + 0.6) * 1.1);
    const tailY  = Math.round(3.2 - Math.sin(theta - 0.5) * 1.8);

    let sc = new VoxelScene();
    sc.segment(-6, -1 + lift - tilt, 0, 4, 1 + lift + tilt, 0, 2, 2, 3, 'cat');
    sc.segment(4, 0 + lift, 2, 5 + fReach, -4 + lift + Math.max(0, tilt), 2, 1, 1, 1, 'cat');
    sc.segment(4, 0 + lift, -2, 3 + fReach, -5 + lift, -2, 1, 1, 1, 'catDark');
    sc.segment(-5, -1 + lift, 2, -6 + bKick, -5 + lift - Math.max(0, tilt), 2, 1, 1, 1, 'cat');
    sc.segment(-5, -1 + lift, -2, -4 + bKick, -6 + lift, -2, 1, 1, 1, 'catDark');
    sc.segment(-6, 1 + lift, 0, -10, tailY + lift, 0, 1, 1, 1, 'cat');
    addCatHead3D(sc, { cx: 7, cy: 4 + lift + tilt, cz: 0, facing: 'right', eyes: 'open' });

    if (faceLeft) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceLeft ? -38 : 38,
      pitchDeg: 20,
      scale: 0.94,
      centerX: faceLeft ? 20 : 11,
      centerY: 19,
      autoCenter: false,
      lightDir: faceLeft ? norm3([-0.55, 0.78, 0.30]) : norm3([0.55, 0.78, 0.30]),
    });

    const fx = createGrid();
    const dustPhase = i % 4;
    if (dustPhase === 0) {
      fillRect(fx, faceLeft ? 28 : 2, 25, 2, 2, 'P');
    } else if (dustPhase === 1) {
      fillRect(fx, faceLeft ? 29 : 1, 24, 2, 2, 'P');
      setPx(fx, faceLeft ? 30 : 1, 27, 'S');
    } else if (dustPhase === 2) {
      setPx(fx, faceLeft ? 29 : 2, 25, 'P');
    }

    const laser = drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright');
    frames.push(mergeLayers(catGrid, outlineLayer(fx), laser));
  }

  return {
    name: faceLeft ? 'Pixel Cat 3D Run Left' : 'Pixel Cat 3D Run Right',
    file: faceLeft ? 'cat_run_l.ani' : 'cat_run_r.ani',
    hx: lx, hy: ly,
    frames,
    rates: frames.map(() => 3),
  };
}

// 4A. Sleep Enter Transition (Left & Right, 4 frames): Full 3D sitting cat drowsily crouching & curling down!
function buildSleepEnterFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];

  for (let i = 0; i < 4; i++) {
    let sc = new VoxelScene();

    if (i === 0) {
      // Stage 0: Drowsy sitting cat, eyes closing, ears drooping slightly
      sc.box(-4, -8, -4, 4, -2, 3, 'cat');
      sc.box(-3, -8, -5, 5, -5, 2, 'cat');
      sc.box(-3, -2, -3, 3, 1, 3, 'cat');
      sc.box(-3, -8, 3, -1, -6, 4, 'cat');
      sc.box(1, -8, 3, 3, -6, 4, 'cat');
      sc.segment(4, -7, -3, 6, -5, -3, 1, 1, 1, 'cat');
      sc.segment(6, -5, -3, 5, -3, -2, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: 0, cy: 3, cz: 1, facing: 'front', eyes: 'blink', earLeftDy: -1, earRightDy: -1 });
      if (faceRight) sc = sc.mirrorX();
    } else if (i === 1) {
      // Stage 1: Crouching lower, shifting into horizontal loaf posture
      sc.box(-5, -8, -4, 4, -3, 4, 'cat');
      sc.box(-4, -3, -3, 3, -1, 3, 'cat');
      sc.box(2, -8, 3, 4, -6, 4, 'cat');
      sc.box(-2, -8, 3, 0, -6, 4, 'cat');
      sc.segment(-5, -7, -2, -7, -5, 0, 1, 1, 1, 'cat');
      sc.segment(-7, -5, 0, -6, -4, 2, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: 4, cy: 1, cz: 1, facing: 'right', eyes: 'blink', earLeftDy: -1, earRightDy: -1 });
      if (!faceRight) sc = sc.mirrorX();
    } else if (i === 2) {
      // Stage 2: Settling down onto belly, arched back forming, tail wrapping around +Z side
      sc.box(-6, -8, -4, 3, -4, 4, 'cat');
      sc.box(-5, -4, -3, 2, -2, 3, 'cat');
      sc.box(3, -8, 1, 5, -7, 3, 'cat');
      sc.segment(-6, -7, 0, -7, -7, 3, 1, 1, 1, 'cat');
      sc.segment(-7, -7, 3, -3, -7, 5, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: 5, cy: -2, cz: 0, facing: 'right', eyes: 'blink', earLeftDy: -1, earRightDy: 0 });
      if (!faceRight) sc = sc.mirrorX();
    } else {
      // Stage 3: Tucked nearly into cozy sleeping curl (bridges smoothly to cat_sleep frame 0)
      sc.box(-7, -8, -4, 3, -5, 4, 'cat');
      sc.box(-6, -5, -3, 2, -3, 3, 'cat');
      sc.box(-4, -3, -2, 1, -2, 2, 'cat');
      sc.box(3, -8, 0, 6, -7, 3, 'cat');
      sc.segment(-7, -7, 0, -7, -7, 4, 1, 1, 1, 'cat');
      sc.segment(-7, -7, 4, -2, -7, 5, 1, 1, 1, 'cat');
      sc.segment(-2, -7, 5, 2, -7, 4, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: 5, cy: -4, cz: 0, facing: 'right', eyes: 'blink', earLeftDy: -1, earRightDy: -1 });
      if (!faceRight) sc = sc.mirrorX();
    }

    const yaw = i === 0 ? (faceRight ? -24 : 24) : (faceRight ? 34 : -34);
    const catGrid = renderVoxels(sc, {
      yawDeg: yaw,
      pitchDeg: 24,
      scale: i === 0 ? 1.14 : 1.04,
      centerX: faceRight ? 12 : 19,
      centerY: i === 0 ? 19 : 21,
      autoCenter: false,
      lightDir: faceRight ? norm3([0.55, 0.78, 0.30]) : norm3([-0.55, 0.78, 0.30]),
    });

    const laserMode = i === 0 ? 'bright' : 'dim';
    frames.push(mergeLayers(catGrid, drawLaserDot(lx, ly, laserMode)));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Sleep Enter Right' : 'Pixel Cat 3D Sleep Enter Left',
    file: faceRight ? 'cat_sleep_enter_r.ani' : 'cat_sleep_enter.ani',
    hx: lx, hy: ly,
    frames,
    rates: [6, 6, 7, 7],
  };
}

// 4B. Curled-Up 3D Sleeping Cat (Left & Right, 8 smooth frames) + dimmed laser dot + drifting 3D Zzz
function buildSleepFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const laser = drawLaserDot(lx, ly, 'dim');
  const frames = [];

  const zSpecs = faceRight
    ? [
        { breathe: 0, tailTip: 0, ear: 0, z1: [16, 11], z2: null,     z3: null },
        { breathe: 0, tailTip: 0, ear: 0, z1: [17, 9],  z2: null,     z3: null },
        { breathe: 1, tailTip: 1, ear: 0, z1: [18, 7],  z2: [12, 13], z3: null },
        { breathe: 1, tailTip: 1, ear: 1, z1: [19, 5],  z2: [13, 11], z3: null },
        { breathe: 1, tailTip: 0, ear: 0, z1: [20, 3],  z2: [14, 9],  z3: [10, 14] },
        { breathe: 1, tailTip: 0, ear: 0, z1: null,     z2: [15, 7],  z3: [11, 12] },
        { breathe: 0, tailTip: -1, ear: 0, z1: null,    z2: [16, 5],  z3: [12, 10] },
        { breathe: 0, tailTip: 0, ear: 0, z1: null,     z2: [17, 3],  z3: [13, 8] },
      ]
    : [
        { breathe: 0, tailTip: 0, ear: 0, z1: [12, 11], z2: null,     z3: null },
        { breathe: 0, tailTip: 0, ear: 0, z1: [11, 9],  z2: null,     z3: null },
        { breathe: 1, tailTip: 1, ear: 0, z1: [10, 7],  z2: [17, 13], z3: null },
        { breathe: 1, tailTip: 1, ear: 1, z1: [9, 5],   z2: [16, 11], z3: null },
        { breathe: 1, tailTip: 0, ear: 0, z1: [8, 3],   z2: [15, 9],  z3: [19, 14] },
        { breathe: 1, tailTip: 0, ear: 0, z1: null,     z2: [14, 7],  z3: [18, 12] },
        { breathe: 0, tailTip: -1, ear: 0, z1: null,    z2: [13, 5],  z3: [17, 10] },
        { breathe: 0, tailTip: 0, ear: 0, z1: null,     z2: [12, 3],  z3: [16, 8] },
      ];

  const GLYPH_Z = ['BBBB', '..bB', '.bB.', 'bBBc'];
  const GLYPH_z = ['BBB', '.bB', 'bBc'];
  const GLYPH_s = ['BB', 'bc'];

  for (const s of zSpecs) {
    let sc = new VoxelScene();
    const b = s.breathe;

    // Sculpted rounded curled-up sleeping body (layered dome, NOT a flat brick!)
    sc.box(-7, -8, -4, 3, -5, 4, 'cat');                 // wide cozy base resting on floor
    sc.box(-6, -5, -3, 2, -3 + b, 3, 'cat');             // rounded mid-back
    sc.box(-4, -3 + b, -2, 1, -2 + b, 2, 'cat');         // arched upper back ridge (rises gently on breath)
    sc.box(-8, -8, -3, -6, -6, 2, 'cat');                // rounded haunch curve behind

    // Tucked front paws resting neatly under the chin
    sc.box(3, -8, 1, 6, -7, 3, 'cat');
    sc.box(3, -8, -3, 6, -7, -1, 'catDark');

    // Cozy curled 3D tail wrapping around the near side (+Z) toward the front paws with subtle tip twitch!
    sc.segment(-7, -7, 0, -7, -7, 4, 1, 1, 1, 'cat');
    sc.segment(-7, -7, 4, -2, -7, 5, 1, 1, 1, 'cat');
    sc.segment(-2, -7, 5, 3, -7 + s.tailTip, 4, 1, 1, 1, 'cat');

    // Resting low tilted head with closed sleeping eyes & gentle dream ear twitch
    addCatHead3D(sc, {
      cx: 5,
      cy: -4 + b,
      cz: 0,
      facing: 'right',
      eyes: 'blink',
      earLeftDy: s.ear ? 0 : -1,
      earRightDy: -1,
    });

    if (!faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? 36 : -36,
      pitchDeg: 26,
      scale: 1.04,
      centerX: faceRight ? 12 : 19,
      centerY: 21,
      autoCenter: false,
      lightDir: faceRight ? norm3([0.55, 0.78, 0.30]) : norm3([-0.55, 0.78, 0.30]),
    });

    const zLayer = createGrid();
    if (s.z1) blit(zLayer, GLYPH_Z, s.z1[0], s.z1[1]);
    if (s.z2) blit(zLayer, GLYPH_z, s.z2[0], s.z2[1]);
    if (s.z3) blit(zLayer, GLYPH_s, s.z3[0], s.z3[1]);
    frames.push(mergeLayers(catGrid, outlineLayer(zLayer), laser));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Sleeping Right' : 'Pixel Cat 3D Sleeping Left',
    file: faceRight ? 'cat_sleep_r.ani' : 'cat_sleep.ani',
    hx: lx, hy: ly,
    frames,
    rates: frames.map(() => 14),
  };
}

// 5A. Dizzy Collapse (6 smooth frames): Whole 3D cat wobbles, tips over, and FLOPS onto the floor!
function buildDizzyFallFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];

  // Progressive 6-stage wobble -> tip -> splat onto the floor!
  const stages = [
    { tilt: 0,  drop: 0, yaw: -22, eyes: 'dizzy1', dust: 0, stars: 1 },
    { tilt: 1,  drop: 1, yaw:  22, eyes: 'dizzy2', dust: 0, stars: 1 },
    { tilt: 2,  drop: 2, yaw: -28, eyes: 'dizzy3', dust: 0, stars: 2 },
    { tilt: 3,  drop: 4, yaw:  18, eyes: 'dizzy4', dust: 0, stars: 2 },
    { tilt: 4,  drop: 5, yaw:  34, eyes: 'dizzy1', dust: 1, stars: 3 }, // PLOP! lands flat
    { tilt: 4,  drop: 6, yaw:  38, eyes: 'dizzy2', dust: 2, stars: 3 }, // settled sprawled on floor
  ];

  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    let sc = new VoxelScene();

    if (st.tilt <= 1) {
      // Standing/sitting upright wobbling heavily
      const lean = st.tilt === 0 ? -1 : 1;
      sc.box(-4 + lean, -7, -3, 4 + lean, -2, 3, 'cat');
      sc.box(-3 + lean, -2, -3, 3 + lean, 1, 3, 'cat');
      sc.segment(-5, -7, -2, -7 + lean, -3, -3, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: lean * 2, cy: 4, cz: 1, facing: 'front', eyes: st.eyes });
    } else if (st.tilt === 2) {
      // Tipping sideways off balance, paws flailing up!
      sc.segment(-5, -6, 0, 3, -1, 0, 2, 2, 3, 'cat');
      sc.segment(2, 0, 2, 5, 2, 3, 1, 1, 1, 'cat');      // flailing front paw
      sc.segment(-4, -5, 2, -7, -3, 2, 1, 1, 1, 'cat');  // back paw tipping
      sc.segment(-5, -5, -1, -9, -2, -1, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: 5, cy: 2, cz: 0, facing: 'right', eyes: st.eyes });
    } else if (st.tilt === 3) {
      // Falling flat toward floor
      sc.box(-6, -6, -3, 3, -2, 3, 'cat');
      sc.segment(3, -5, 2, 7, -6, 2, 1, 1, 1, 'cat');
      sc.segment(-6, -5, 2, -9, -4, 2, 1, 1, 1, 'cat');
      sc.segment(-6, -3, 0, -10, -1, 0, 1, 1, 1, 'cat');
      addCatHead3D(sc, { cx: 6, cy: -1, cz: 0, facing: 'right', eyes: st.eyes });
    } else {
      // SPLAT! Whole 3D cat sprawled flat on the floor (belly/side down, paws stretched limp!)
      sc.box(-7, -8, -4, 3, -4, 4, 'cat');                // flattened body on floor
      sc.box(-8, -8, -3, 4, -5, 3, 'cat');                // wider soft splat
      // Stretched limp front paws on floor
      sc.segment(2, -7, 3, 8, -8, 3, 1, 1, 1, 'cat');
      sc.segment(2, -7, -3, 7, -8, -3, 1, 1, 1, 'catDark');
      // Splayed limp back legs behind on floor
      sc.segment(-6, -7, 3, -10, -8, 3, 1, 1, 1, 'cat');
      sc.segment(-6, -7, -3, -9, -8, -3, 1, 1, 1, 'catDark');
      // Tail lying floppy behind
      sc.segment(-7, -6, 0, -11, -5, -1, 1, 1, 1, 'cat');
      // Dizzy head resting low on the floor facing forward-front
      addCatHead3D(sc, { cx: 5, cy: -3, cz: 0, facing: 'right', eyes: st.eyes });
    }

    // Popping 3D gold stars cleanly ABOVE the cat's ears (clear air gap!)
    for (let k = 0; k < st.stars; k++) {
      const ang = ((i / 6) + k / 3) * Math.PI * 2;
      const sx = Math.round((st.tilt >= 3 ? 4 : 0) + Math.cos(ang) * 5.2);
      const sz = Math.round(Math.sin(ang) * 4.0);
      const sy = (st.tilt >= 4 ? 6 : 10) + (k % 2);
      sc.box(sx, sy, sz, sx + 1, sy + 1, sz + 1, 'gold');
    }

    if (!faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? st.yaw : -st.yaw,
      pitchDeg: 24,
      scale: 0.96,
      centerX: faceRight ? 12 : 19,
      centerY: 20,
      autoCenter: false,
      lightDir: faceRight ? norm3([0.55, 0.78, 0.30]) : norm3([-0.55, 0.78, 0.30]),
    });

    // Cute impact dust puffs when flopping onto the floor!
    const fx = createGrid();
    const dx = (x) => (faceRight ? x : 31 - x);
    if (st.dust === 1) {
      fillRect(fx, dx(3), 27, 2, 2, 'P');
      fillRect(fx, dx(20), 27, 2, 2, 'P');
    } else if (st.dust === 2) {
      setPx(fx, dx(2), 26, 'P');
      setPx(fx, dx(21), 26, 'P');
    }

    frames.push(mergeLayers(catGrid, outlineLayer(fx), drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright')));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Dizzy Collapse Right' : 'Pixel Cat 3D Dizzy Collapse Left',
    file: faceRight ? 'cat_dizzy_fall_r.ani' : 'cat_dizzy_fall.ani',
    hx: lx, hy: ly,
    frames,
    rates: [4, 4, 4, 4, 5, 5],
  };
}

// 5B. Dizzy Lying Flat on Floor (8 smooth looping frames): Whole 3D cat sprawled on the floor with orbiting 3D stars!
function buildDizzyFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];
  const eyeCycle = ['x', 'dizzy3', 'x', 'dizzy4'];

  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2;
    const wobbleY = Math.sin(theta * 2) > 0.3 ? 1 : 0;
    const tailTwitch = Math.round(Math.sin(theta) * 1.4);
    const pawTwitch = (i === 2 || i === 6) ? 1 : 0;
    const headYaw = 36 + Math.round(Math.sin(theta) * 8);

    let sc = new VoxelScene();

    // Whole 3D cat lying completely sprawled/splatted on the floor!
    sc.box(-7, -8, -4, 3, -4 + wobbleY, 4, 'cat');          // flattened loaf/splat torso
    sc.box(-8, -8, -3, 4, -5 + wobbleY, 3, 'cat');          // wide belly on floor
    // Limp stretched front paws resting on floor (slight dizzy twitch!)
    sc.segment(2, -7, 3, 8, -8 + pawTwitch, 3, 1, 1, 1, 'cat');
    sc.segment(2, -7, -3, 7, -8, -3, 1, 1, 1, 'catDark');
    // Splayed back legs out behind on floor
    sc.segment(-6, -7, 3, -10, -8, 3, 1, 1, 1, 'cat');
    sc.segment(-6, -7, -3, -9, -8, -3, 1, 1, 1, 'catDark');
    // Limp floppy tail twitching weakly on floor
    sc.segment(-7, -6, 0, -11, -5 + tailTwitch, -1, 1, 1, 1, 'cat');

    // Whole dizzy head resting low near the floor with clear X / dizzy eyes!
    addCatHead3D(sc, {
      cx: 4, cy: -3 + wobbleY, cz: 0,
      facing: 'front',
      eyes: eyeCycle[i % 4],
      earLeftDy: i % 2 === 0 ? 0 : 1,
      earRightDy: i % 2 === 0 ? 1 : 0,
      big: true,
    });

    // 3 Real 3D Orbiting Gold Voxel Stars floating cleanly ABOVE the knocked-out cat's ears!
    for (let k = 0; k < 3; k++) {
      const ang = theta + (k / 3) * Math.PI * 2;
      const sx = Math.round(4 + Math.cos(ang) * 6.0);
      const sz = Math.round(Math.sin(ang) * 4.5);
      const sy = 7 + (k === 1 ? 1 : 0);
      sc.box(sx, sy, sz, sx + 1, sy + 1, sz + 1, 'gold');
    }

    if (!faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? headYaw - 56 : -(headYaw - 56),
      pitchDeg: 24,
      scale: 0.94,
      centerX: faceRight ? 12 : 19,
      centerY: 20,
      autoCenter: false,
      lightDir: faceRight ? norm3([0.55, 0.78, 0.30]) : norm3([-0.55, 0.78, 0.30]),
    });

    frames.push(mergeLayers(catGrid, drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright')));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Dizzy Floor Right' : 'Pixel Cat 3D Dizzy Floor Left',
    file: faceRight ? 'cat_dizzy_r.ani' : 'cat_dizzy.ani',
    hx: lx, hy: ly,
    frames,
    rates: frames.map(() => 5),
  };
}

// 5C. Fluid 5-Frame 3D Turn-Around Transition (.cur frames 0..4) for Left <-> Right Laser Switching!
// Laser dot glides across top (y=10) with matching hotspot while chunky 3D cat smoothly rotates
// cleanly underneath it (ZERO face overlap!) looking up at the laser dot!
function buildTurnTransitionSpecs() {
  const steps = [
    { idx: 0, lx: 26, catX: 12, yaw: -30, hop: 0, stride:  2, tailX: -1 },
    { idx: 1, lx: 21, catX: 14, yaw: -16, hop: 1, stride:  1, tailX: -2 },
    { idx: 2, lx: 16, catX: 16, yaw:   0, hop: 1, stride:  0, tailX:  0 },
    { idx: 3, lx: 11, catX: 18, yaw:  16, hop: 1, stride: -1, tailX:  2 },
    { idx: 4, lx:  6, catX: 20, yaw:  30, hop: 0, stride: -2, tailX:  1 },
  ];

  return steps.map((st) => {
    const sc = new VoxelScene();
    const ly = st.hop;

    // Plump chunky 3D cat body (wider -5..5 so yaw=0 front view looks super cute & proportionate!)
    sc.box(-5, -4 + ly, -4, 5, 1 + ly, 4, 'cat');
    // 4 cute agile pivoting legs
    sc.segment(-4, -3 + ly,  3, -4 + st.stride, -7,  3, 1, 1, 1, 'cat');
    sc.segment( 4, -3 + ly,  3,  4 + st.stride, -7,  3, 1, 1, 1, 'cat');
    sc.segment(-4, -3 + ly, -3, -4 - st.stride, -7, -3, 1, 1, 1, 'catDark');
    sc.segment( 4, -3 + ly, -3,  4 - st.stride, -7, -3, 1, 1, 1, 'catDark');
    // Expressive tail curving behind (-Z) following the turn
    sc.segment(0, 0 + ly, -4, st.tailX * 2, 4 + ly, -6, 1, 1, 1, 'cat');
    sc.segment(st.tailX * 2, 4 + ly, -6, st.tailX * 3, 7 + ly, -5, 1, 1, 1, 'cat');

    // Big cute chunky 3D head cleanly BELOW the laser dot (y=10) looking up/tracking it!
    const eyes = st.idx <= 1 ? 'lookRight' : st.idx >= 3 ? 'lookLeft' : 'lookUp';
    addCatHead3D(sc, {
      cx: 0, cy: 3 + ly, cz: 2,
      facing: 'front',
      eyes,
      earLeftDy: st.hop > 0 ? 1 : 0,
      earRightDy: st.hop > 0 ? 1 : 0,
      big: true,
    });

    const catGrid = renderVoxels(sc, {
      yawDeg: st.yaw,
      pitchDeg: 22,
      scale: 0.96,
      centerX: st.catX,
      centerY: 23,
      autoCenter: false,
      lightDir: norm3([st.yaw >= 0 ? 0.45 : -0.45, 0.80, 0.35]),
    });

    const laser = drawLaserDot(st.lx, 10, st.idx === 2 ? 'pulse' : 'bright');
    const grid = mergeLayers(catGrid, laser);

    return {
      role: `Turn${st.idx}*`,
      label: `3D Turn Frame ${st.idx}`,
      name: `Pixel Cat 3D Turn ${st.idx}`,
      file: `cat_turn_${st.idx}.cur`,
      hx: st.lx,
      hy: 10,
      frames: [grid],
      staticOnly: true,
    };
  });
}

// 6. Link Select (Hand — Left & Right!): Eager Ready-to-Pounce Pointing Pose at exact (3,10)/(28,10) hotspot!
function buildLinkSelectFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];
  const stages = [
    { pawY: 2,  lean: 0, tailX: -1, tailZ: -3, ear: 0, pip: 0 },
    { pawY: 3,  lean: 1, tailX:  1, tailZ: -5, ear: 1, pip: 1 },
    { pawY: 3,  lean: 1, tailX:  2, tailZ: -4, ear: 1, pip: 2 },
    { pawY: 2,  lean: 0, tailX:  0, tailZ: -3, ear: 0, pip: 1 },
    { pawY: 1,  lean: 0, tailX: -2, tailZ: -4, ear: 0, pip: 0 },
    { pawY: 2,  lean: 1, tailX: -1, tailZ: -5, ear: 1, pip: 2 },
  ];

  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    let sc = new VoxelScene();

    // Eager forward-leaning sitting/pounce-ready 3D body
    sc.box(-4 - st.lean, -8, -4, 4, -2, 3, 'cat');
    sc.box(-2, -8, -5, 5, -4, 2, 'cat');               // raised hind haunches ready to spring
    sc.box(-4 - st.lean, -2, -3, 2, 1, 3, 'cat');      // forward-leaning chest
    sc.box(1, -8, 3, 3, -6, 4, 'cat');                 // planted support front paw

    // Lifted front paw pointing & hovering gently just behind the laser dot (NOT smacking!)
    sc.segment(-3 - st.lean, -1, 2, -8 - st.lean, st.pawY, 3, 1, 1, 1, 'cat');
    sc.box(-9 - st.lean, st.pawY - 1, 2, -8 - st.lean, st.pawY + 1, 4, 'cat');

    // Excitedly wiggling upright tail behind
    sc.segment(4, -5, -3, 6 + st.tailX, -1, st.tailZ, 1, 1, 1, 'cat');
    sc.segment(6 + st.tailX, -1, st.tailZ, 5 + st.tailX * 2, 3, st.tailZ, 1, 1, 1, 'cat');

    // Perked-up eager head looking intently at the laser dot
    addCatHead3D(sc, {
      cx: -1 - st.lean,
      cy: 4,
      cz: 1,
      facing: 'front',
      eyes: 'lookLeft',
      earLeftDy: st.ear,
      earRightDy: st.ear,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -24 : 24,
      pitchDeg: 22,
      scale: 1.16,
      centerX: faceRight ? 12 : 19,
      centerY: 18,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    // Subtle twinkling sky-blue/white selection highlight pips around the laser dot
    const fx = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    if (st.pip === 1) {
      setPx(fx, sx(3), 5, 'B');
      setPx(fx, sx(7), 7, 'W');
      setPx(fx, sx(3), 15, 'B');
    } else if (st.pip === 2) {
      setPx(fx, sx(1), 6, 'W');
      setPx(fx, sx(7), 12, 'B');
      setPx(fx, sx(6), 6, 'B');
    } else {
      setPx(fx, sx(2), 6, 'B');
      setPx(fx, sx(7), 9, 'W');
    }

    const laser = drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright');
    frames.push(mergeLayers(catGrid, outlineLayer(fx), laser));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Link Select Right' : 'Pixel Cat 3D Link Select Left',
    file: faceRight ? 'cat_link_r.ani' : 'cat_link.ani',
    hx: lx, hy: ly,
    frames,
    rates: [7, 7, 7, 7, 7, 7],
  };
}

// 7A. Left Click — Click-Slap (Left & Right): Swats straight at the red laser dot with GOLD impact sparks!
function buildClickSlapFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];
  const stages = [
    { paw: 'high',   eyes: 'lookLeft', spark: 0 },
    { paw: 'smack',  eyes: 'blink',    spark: 1 },
    { paw: 'smack2', eyes: 'blink',    spark: 2 },
    { paw: 'recoil', eyes: 'lookLeft', spark: 0 },
  ];

  for (const st of stages) {
    let sc = new VoxelScene();
    sc.box(-4, -8, -4, 4, -2, 3, 'cat');
    sc.box(-3, -8, -5, 5, -5, 2, 'cat');
    sc.box(-3, -2, -3, 3, 1, 3, 'cat');
    sc.box(1, -8, 3, 3, -6, 4, 'cat');
    sc.segment(4, -7, -3, 6, -4, -4, 1, 1, 1, 'cat');
    addCatHead3D(sc, { cx: 0, cy: 4, cz: 1, facing: 'front', eyes: st.eyes });

    if (st.paw === 'high') {
      sc.segment(-3, -1, 2, -8, 5, 3, 1, 1, 1, 'cat');
    } else if (st.paw === 'smack') {
      // Reaching straight out to swat the laser dot at y=10!
      sc.segment(-3, -1, 2, -12, 3, 3, 1, 1, 1, 'cat');
      sc.box(-13, 2, 2, -11, 4, 4, 'cat');
    } else if (st.paw === 'smack2') {
      sc.segment(-3, -1, 2, -11, 1, 3, 1, 1, 1, 'cat');
      sc.box(-12, 0, 2, -10, 2, 4, 'cat');
    } else {
      sc.segment(-3, -3, 2, -7, 0, 3, 1, 1, 1, 'cat');
    }

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -18 : 18,
      pitchDeg: 22,
      scale: 1.20,
      centerX: faceRight ? 12 : 19,
      centerY: 18,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    const fx = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    if (st.spark === 1) {
      setPx(fx, sx(1), 6, 'Y');  setPx(fx, sx(2), 7, 'y');
      setPx(fx, sx(6), 6, 'Y');  setPx(fx, sx(5), 7, 'y');
      setPx(fx, sx(1), 14, 'Y'); setPx(fx, sx(2), 13, 'y');
      setPx(fx, sx(6), 15, 'Y');
    } else if (st.spark === 2) {
      setPx(fx, sx(0), 5, 'y');  setPx(fx, sx(7), 5, 'y');
      setPx(fx, sx(0), 15, 'y'); setPx(fx, sx(7), 16, 'y');
    }

    const laser = drawLaserDot(lx, ly, st.spark === 1 ? 'pulse' : 'bright');
    frames.push(mergeLayers(laser, catGrid, outlineLayer(fx)));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Laser Click Slap Right' : 'Pixel Cat 3D Laser Click Slap Left',
    file: faceRight ? 'cat_slap_r.ani' : 'cat_slap.ani',
    hx: lx, hy: ly,
    frames,
    rates: [3, 6, 5, 4],
  };
}

// 7B. Right Click — Curious Rear-Up / Opposite-Paw Bop (Left & Right) with SKY-BLUE context sparkles!
function buildRightClickFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];
  const stages = [
    { rise: 1, bop: 'windup', earL: 1, earR: 0, yaw: 10, spark: 0 },
    { rise: 2, bop: 'bop',    earL: 1, earR: 0, yaw: 4,  spark: 1 },
    { rise: 2, bop: 'hold',   earL: 1, earR: 0, yaw: 8,  spark: 2 },
    { rise: 0, bop: 'settle', earL: 0, earR: 0, yaw: 18, spark: 0 },
  ];

  for (const st of stages) {
    let sc = new VoxelScene();

    // Tall reared-up upright silhouette (distinct from crouching/leaning left-click slap!)
    sc.box(-3, -8, -3, 4, -3, 3, 'cat');                       // planted hind base
    sc.box(-2, -3, -3, 3, 2 + st.rise, 2, 'cat');              // tall upright torso
    sc.segment(4, -7, -2, 7, -5, -3, 1, 1, 1, 'cat');          // braced balance tail behind
    sc.segment(7, -5, -3, 8, -2, -2, 1, 1, 1, 'cat');

    // Near lower paw tucked politely against chest
    sc.segment(-2, -1 + st.rise, 3, -4, -2 + st.rise, 4, 1, 1, 1, 'cat');

    // Elevated opposite paw reaching OVER and bopping down onto the laser dot!
    if (st.bop === 'windup') {
      sc.segment(2, 1 + st.rise, 2, -4, 6 + st.rise, 3, 1, 1, 1, 'cat');
    } else if (st.bop === 'bop') {
      sc.segment(2, 1 + st.rise, 2, -10, 4 + st.rise, 3, 1, 1, 1, 'cat');
      sc.box(-12, 3 + st.rise, 2, -10, 5 + st.rise, 4, 'cat');
    } else if (st.bop === 'hold') {
      sc.segment(2, 1 + st.rise, 2, -9, 3 + st.rise, 3, 1, 1, 1, 'cat');
      sc.box(-11, 2 + st.rise, 2, -9, 4 + st.rise, 4, 'cat');
    } else {
      sc.segment(2, 0, 2, -3, 2, 3, 1, 1, 1, 'cat');
    }

    // Curious tilted head (high perked ear, looking intently at the laser dot)
    addCatHead3D(sc, {
      cx: 1,
      cy: 5 + st.rise,
      cz: 0,
      facing: 'front',
      eyes: st.bop === 'bop' ? 'lookUp' : 'lookLeft',
      earLeftDy: st.earL,
      earRightDy: st.earR,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -st.yaw : st.yaw,
      pitchDeg: 20,
      scale: 1.08,
      centerX: faceRight ? 12 : 19,
      centerY: 19,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    // Sky-blue context-menu sparkles around the laser dot
    const fx = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    if (st.spark === 1) {
      setPx(fx, sx(3), 5, 'B');  setPx(fx, sx(3), 6, 'b');
      setPx(fx, sx(7), 7, 'B');  setPx(fx, sx(6), 8, 'b');
      setPx(fx, sx(1), 14, 'B'); setPx(fx, sx(2), 14, 'b');
      setPx(fx, sx(6), 14, 'B'); setPx(fx, sx(7), 15, 'b');
      setPx(fx, sx(0), 9, 'B');
    } else if (st.spark === 2) {
      setPx(fx, sx(3), 4, 'b');  setPx(fx, sx(8), 6, 'B');
      setPx(fx, sx(0), 15, 'b'); setPx(fx, sx(8), 16, 'b');
      setPx(fx, sx(1), 5, 'B');
    }

    const laser = drawLaserDot(lx, ly, st.spark === 1 ? 'pulse' : 'bright');
    frames.push(mergeLayers(laser, catGrid, outlineLayer(fx)));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Right Click Bop Right' : 'Pixel Cat 3D Right Click Bop Left',
    file: faceRight ? 'cat_rclick_r.ani' : 'cat_rclick.ani',
    hx: lx, hy: ly,
    frames,
    rates: [3, 6, 5, 4],
  };
}

// 7C. Middle Click — Joyful Double-Paw Pounce / Boing Jump (Left & Right) with RED/WHITE/GOLD ring burst!
function buildMiddleClickFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];
  const stages = [
    { hop: 2, lunge: 1, eyes: 'open',  spark: 0 },
    { hop: 4, lunge: 3, eyes: 'blink', spark: 1 },
    { hop: 2, lunge: 2, eyes: 'blink', spark: 2 },
    { hop: 0, lunge: 0, eyes: 'lookLeft', spark: 0 },
  ];

  for (const st of stages) {
    let sc = new VoxelScene();
    const hy = st.hop;
    const lxOff = -st.lunge;

    // Airy joyful leaping torso
    sc.segment(-2 + lxOff, -4 + hy, 0, 5 + lxOff, -6 + hy, 0, 2, 2, 3, 'cat');

    // BOTH front paws pouncing forward together toward the laser dot!
    sc.segment(-2 + lxOff, -2 + hy, 2, -9 + lxOff, 1 + hy, 3, 1, 1, 1, 'cat');
    sc.segment(-2 + lxOff, -2 + hy, -2, -9 + lxOff, 2 + hy, -2, 1, 1, 1, 'catDark');

    // Hind legs kicking out joyfully behind in mid-air
    sc.segment(4 + lxOff, -6 + hy, 2, 7 + lxOff, -9 + hy, 2, 1, 1, 1, 'cat');
    sc.segment(4 + lxOff, -6 + hy, -2, 7 + lxOff, -9 + hy, -2, 1, 1, 1, 'catDark');

    // Happy curved tail arcing high behind
    sc.segment(5 + lxOff, -4 + hy, 0, 8 + lxOff, 0 + hy, -1, 1, 1, 1, 'cat');
    sc.segment(8 + lxOff, 0 + hy, -1, 7 + lxOff, 3 + hy, -1, 1, 1, 1, 'cat');

    // Joyful blinking head lunging forward
    addCatHead3D(sc, {
      cx: -1 + lxOff,
      cy: 2 + hy,
      cz: 0,
      facing: 'front',
      eyes: st.eyes,
      earLeftDy: hy >= 2 ? 1 : 0,
      earRightDy: hy >= 2 ? 1 : 0,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -22 : 22,
      pitchDeg: 20,
      scale: 1.06,
      centerX: faceRight ? 12 : 19,
      centerY: 19,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    // Red / White / Gold ring burst around the laser dot
    const fx = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    if (st.spark === 1) {
      setPx(fx, sx(3), 5, 'L');  setPx(fx, sx(6), 6, 'Y');
      setPx(fx, sx(7), 10, 'r'); setPx(fx, sx(6), 14, 'L');
      setPx(fx, sx(3), 15, 'Y'); setPx(fx, sx(0), 13, 'r');
      setPx(fx, sx(0), 7, 'Y');  setPx(fx, sx(1), 6, 'r');
    } else if (st.spark === 2) {
      setPx(fx, sx(3), 4, 'Y');  setPx(fx, sx(7), 5, 'r');
      setPx(fx, sx(8), 10, 'L'); setPx(fx, sx(7), 15, 'Y');
      setPx(fx, sx(3), 16, 'r'); setPx(fx, sx(0), 14, 'L');
      setPx(fx, sx(0), 6, 'r');
    }

    const laser = drawLaserDot(lx, ly, st.spark === 1 ? 'pulse' : 'bright');
    frames.push(mergeLayers(laser, catGrid, outlineLayer(fx)));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Middle Click Pounce Right' : 'Pixel Cat 3D Middle Click Pounce Left',
    file: faceRight ? 'cat_mclick_r.ani' : 'cat_mclick.ani',
    hx: lx, hy: ly,
    frames,
    rates: [3, 6, 5, 4],
  };
}

// 7D. Dragging Animation (Left & Right, 6 smooth looping frames): Cute 3D cat clutching the laser dot with both paws & trotting/pulling!
function buildDragFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];

  const stages = [
    { pull: 0, stepA: -1, stepB:  2, bob: 0, tailX:  0, dust: 0 },
    { pull: 1, stepA:  1, stepB:  0, bob: 1, tailX:  1, dust: 1 },
    { pull: 1, stepA:  2, stepB: -1, bob: 0, tailX:  1, dust: 2 },
    { pull: 1, stepA:  1, stepB:  0, bob: 0, tailX:  0, dust: 1 },
    { pull: 0, stepA: -1, stepB:  2, bob: 1, tailX: -1, dust: 0 },
    { pull: 0, stepA: -2, stepB:  1, bob: 0, tailX: -1, dust: 1 },
  ];

  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    let sc = new VoxelScene();
    const p = st.pull; // subtle 1-voxel tugging sway (keeps clean, adorable cat proportions!)
    const b = st.bob;

    // Compact, cute upright-crouched 3D cat torso (cleanly separated from head & arms!)
    sc.box(-2 + p, -6 + b, -3, 4 + p, -1 + b, 3, 'cat');       // plump lower body
    sc.box(-1 + p, -1 + b, -3, 3 + p, 1 + b, 3, 'cat');        // tidy upper chest/shoulders

    // Two distinct, cute stepping hind legs trotting/pulling smoothly underneath
    sc.segment(0 + p, -5 + b,  2, 0 + p + st.stepA, -8,  2, 1, 1, 1, 'cat');
    sc.segment(3 + p, -5 + b, -2, 3 + p + st.stepB, -8, -2, 1, 1, 1, 'catDark');

    // BOTH cute front paws reaching forward from chest (cleanly below face!) & clutching the laser dot!
    sc.segment(-2 + p, -1 + b,  2, -10, 4,  3, 1, 0, 1, 'cat');
    sc.box(-11, 3, 2, -9, 5, 4, 'cat');                        // near paw gripping dot
    sc.segment(-2 + p, -1 + b, -2, -10, 4, -2, 1, 0, 1, 'catDark');
    sc.box(-11, 3, -3, -9, 5, -1, 'catDark');                  // far paw gripping dot

    // Expressive curled tail wagging smoothly behind for counterweight
    sc.segment(4 + p, -4 + b, -2, 7 + p + st.tailX, -1 + b, -3, 1, 1, 1, 'cat');
    sc.segment(7 + p + st.tailX, -1 + b, -3, 7 + p + st.tailX, 2 + b, -2, 1, 1, 1, 'cat');

    // Adorable 3D cat head sitting cleanly above shoulders with FULL crisp pointy ears!
    addCatHead3D(sc, {
      cx: 1 + p,
      cy: 5 + b,
      cz: 0,
      facing: 'front',
      eyes: i === 2 ? 'blink' : 'lookLeft',
      earLeftDy: b,
      earRightDy: 0,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -24 : 24,
      pitchDeg: 22,
      scale: 1.02,
      centerX: faceRight ? 13 : 18,
      centerY: 19,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    // Subtle tiny grip shimmer & soft dust puff behind stepping hind paws
    const fx = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    if (st.dust === 1) {
      fillRect(fx, sx(25), 26, 2, 2, 'P');
    } else if (st.dust === 2) {
      fillRect(fx, sx(26), 25, 2, 2, 'P');
      setPx(fx, sx(24), 27, 'P');
    }
    // Tiny grip sparkle beside the clutched dot on peak pull frames
    if (i === 1 || i === 2) {
      setPx(fx, sx(3), 6, 'Y');
      setPx(fx, sx(2), 14, 'W');
    }

    const laser = drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright');
    frames.push(mergeLayers(catGrid, outlineLayer(fx), laser));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Dragging Right' : 'Pixel Cat 3D Dragging Left',
    file: faceRight ? 'cat_drag_r.ani' : 'cat_drag.ani',
    hx: lx, hy: ly,
    frames,
    rates: [4, 4, 4, 4, 4, 4],
  };
}

// 7E. Scroll Down — Falling Down (Left & Right, 6 smooth looping frames): Weightless skydiving cat + upward-rushing wind lines!
function buildScrollDownFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];

  for (let i = 0; i < 6; i++) {
    const theta = (i / 6) * Math.PI * 2;
    const bob = Math.round(Math.sin(theta) * 1.5);
    const padA = Math.round(Math.sin(theta) * 2.4);
    const padB = Math.round(-Math.sin(theta) * 2.4);
    const tailWhip = Math.round(Math.cos(theta) * 1.8);

    let sc = new VoxelScene();

    // Belly-down U-arched skydiving torso floating weightlessly in mid-air
    sc.segment(-4, -1 + bob, 0, -1, -3 + bob, 0, 2, 2, 2, 'cat');
    sc.box(-2, -3 + bob, -2, 2, -1 + bob, 2, 'cat'); // pronounced downward-arched belly
    sc.segment(1, -3 + bob, 0, 5, -1 + bob, 0, 2, 2, 2, 'cat');

    // All 4 legs clearly splayed & flailing/paddling UPWARD in mid-air (separated cleanly from head & tail!)
    sc.segment(-2, -1 + bob, 2, -4, 5 + bob + padA, 5, 1, 1, 1, 'cat');       // front-near paw flailing UP
    sc.segment(-3, -1 + bob, -2, -7, 5 + bob + padB, -4, 1, 1, 1, 'catDark'); // front-far paw flailing UP
    sc.segment(3, -1 + bob, 2, 5, 5 + bob + padB, 5, 1, 1, 1, 'cat');         // hind-near paw flailing UP
    sc.segment(4, -1 + bob, -2, 8, 4 + bob + padA, -4, 1, 1, 1, 'catDark');   // hind-far paw flailing UP

    // Tail whipping straight UP high behind the falling cat!
    sc.segment(5, 0 + bob, -1, 7 + tailWhip, 5 + bob, -2, 1, 1, 1, 'cat');
    sc.segment(7 + tailWhip, 5 + bob, -2, 6 - tailWhip, 9 + bob, -2, 1, 1, 1, 'cat');

    // Wide-eyed surprised head with wind-blown upward ears
    addCatHead3D(sc, {
      cx: -6,
      cy: -2 + bob,
      cz: 1,
      facing: 'front',
      eyes: 'open',
      earLeftDy: i % 2 === 0 ? 1 : 0,
      earRightDy: i % 2 === 1 ? 1 : 0,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -24 : 24,
      pitchDeg: 16,
      scale: 0.94,
      centerX: faceRight ? 12 : 19,
      centerY: 17,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    // Crisp vertical UPWARD-rushing wind streaks sweeping smoothly from y=28 to y=2 on both sides!
    const wind = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    const drawUpStreak = (x, startY, len) => {
      for (let k = 0; k < len; k++) {
        const y = startY + k;
        if (y >= 2 && y <= 28) setPx(wind, sx(x), y, k === 0 ? 'W' : 'P');
      }
    };
    const y1 = 24 - ((i * 4) % 24);
    const y2 = 24 - (((i * 4) + 8) % 24);
    const y3 = 24 - (((i * 4) + 16) % 24);
    drawUpStreak(8,  y1, 5);
    drawUpStreak(29, y2, 6);
    drawUpStreak(19, y3, 4);

    const laser = drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright');
    frames.push(mergeLayers(outlineLayer(wind), catGrid, laser));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Scroll Down (Falling) Right' : 'Pixel Cat 3D Scroll Down (Falling) Left',
    file: faceRight ? 'cat_scroll_down_r.ani' : 'cat_scroll_down.ani',
    hx: lx, hy: ly,
    frames,
    rates: [3, 3, 3, 3, 3, 3],
  };
}

// 7F. Scroll Up — Elevator Upping (Left & Right, 6 smooth looping frames): Cute compact 3D cat bracing gently against downward gravity!
function buildScrollUpFrames(faceRight = false) {
  const lx = faceRight ? 28 : 3;
  const ly = 10;
  const frames = [];
  // Subtle natural G-force sink (1 voxel max — keeps adorable cat proportions & crisp ears!)
  const sinkSeq = [0, 1, 1, 1, 0, 0];
  const tailSeq = [0, 0, 1, 1, 0, -1];

  for (let i = 0; i < 6; i++) {
    const sink = sinkSeq[i];
    const tailWag = tailSeq[i];

    let sc = new VoxelScene();

    // Cute compact crouched sitting torso (same charming proportions as Normal cat, gently settled down under G-force)
    sc.box(-4, -8, -4, 4, -3 - sink, 3, 'cat');              // steady low lower body
    sc.box(-3, -8, -5, 5, -5 - sink, 2, 'cat');              // rounded haunches settled down
    sc.box(-3, -3 - sink, -3, 3, 0 - sink, 3, 'cat');        // compact upper chest
    // Neat planted front paws pressing firmly down against gravity (tidy & cute, not splayed!)
    sc.box(-3, -8, 3, -1, -6, 5, 'cat');
    sc.box(1, -8, 3, 3, -6, 5, 'cat');
    // Cozy curved tail tucked low behind for balance
    sc.segment(4, -7, -3, 6 + tailWag, -6, -4, 1, 1, 1, 'cat');
    sc.segment(6 + tailWag, -6, -4, 7 + tailWag, -4 - sink, -3, 1, 1, 1, 'cat');

    // Adorable 3D head hunkered gently 1 voxel down with FULL crisp pointy ears, looking UP while riding the elevator!
    addCatHead3D(sc, {
      cx: 0,
      cy: 3 - sink,
      cz: 1,
      facing: 'front',
      eyes: i === 2 ? 'blink' : 'lookUp',
      earLeftDy: 0,
      earRightDy: 0,
    });

    if (faceRight) sc = sc.mirrorX();

    const catGrid = renderVoxels(sc, {
      yawDeg: faceRight ? -24 : 24,
      pitchDeg: 22,
      scale: 1.12,
      centerX: faceRight ? 12 : 19,
      centerY: 19 + sink,
      autoCenter: false,
      lightDir: faceRight ? norm3([-0.55, 0.78, 0.28]) : norm3([0.55, 0.78, 0.28]),
    });

    // Crisp vertical DOWNWARD-rushing elevator speed streaks sweeping cleanly past the cat (y=2..28)
    const fx = createGrid();
    const sx = (x) => (faceRight ? 31 - x : x);
    const drawDownStreak = (x, startY, len, blue) => {
      for (let k = 0; k < len; k++) {
        const y = startY + k;
        if (y >= 2 && y <= 28) {
          setPx(fx, sx(x), y, k === len - 1 ? 'W' : blue ? 'B' : 'P');
        }
      }
    };
    const y1 = 2 + ((i * 4) % 24);
    const y2 = 2 + (((i * 4) + 8) % 24);
    const y3 = 2 + (((i * 4) + 16) % 24);
    drawDownStreak(9,  y1, 5, true);
    drawDownStreak(29, y2, 6, false);
    drawDownStreak(18, y3, 4, true);

    const laser = drawLaserDot(lx, ly, i % 2 === 0 ? 'pulse' : 'bright');
    frames.push(mergeLayers(outlineLayer(fx), catGrid, laser));
  }

  return {
    name: faceRight ? 'Pixel Cat 3D Scroll Up (Elevator) Right' : 'Pixel Cat 3D Scroll Up (Elevator) Left',
    file: faceRight ? 'cat_scroll_up_r.ani' : 'cat_scroll_up.ani',
    hx: lx, hy: ly,
    frames,
    rates: [3, 3, 3, 3, 3, 3],
  };
}

// 8. Busy (Wait): Full 3D Voxel Sitting Cat Body gently turning under 3 bouncing sky-blue 3D cubes!
function buildBusyFrames() {
  const frames = [];
  const lookSeq = ['lookUp', 'lookUp', 'lookRight', 'lookRight', 'open', 'blink', 'lookLeft', 'lookLeft'];
  const yaws = [-18, -8, 12, 22, 10, 0, -16, -24];
  const tailSway = [-1, 0, 1, 2, 1, 0, -1, -2];

  for (let i = 0; i < 8; i++) {
    const sc = new VoxelScene();

    // Full 3D voxel sitting cat body: plump torso, haunches, chest, tucked front paws, curved swaying tail
    sc.box(-4, -8, -4, 4, -2, 3, 'cat');
    sc.box(-3, -8, -5, 4, -5, 2, 'cat');
    sc.box(-3, -2, -3, 3, 1, 3, 'cat');
    sc.box(-3, -8, 3, -1, -6, 4, 'cat');
    sc.box(1, -8, 3, 3, -6, 4, 'cat');
    sc.segment(4, -7, -3, 6 + tailSway[i], -4, -4, 1, 1, 1, 'cat');
    sc.segment(6 + tailSway[i], -4, -4, 5 + tailSway[i], -1, -3, 1, 1, 1, 'cat');

    // Head with ears looking up/left/right/blinking
    addCatHead3D(sc, {
      cx: 0, cy: 4, cz: 1,
      facing: 'front',
      eyes: lookSeq[i],
      earLeftDy: i === 2 ? 1 : 0,
      earRightDy: i === 6 ? 1 : 0,
    });

    // 3 bouncing 3D sky-blue voxel cubes floating cleanly ABOVE both ears (clear air gap!)
    const xs = [-4, 0, 4];
    for (let d = 0; d < 3; d++) {
      const phase = (i - d * 2 + 8) % 8;
      const lift = (phase === 0 || phase === 1) ? 2 : 0;
      sc.box(xs[d] - 1, 15 + lift, -1, xs[d] + 1, 17 + lift, 1, 'blue');
    }

    const catGrid = renderVoxels(sc, {
      yawDeg: yaws[i],
      pitchDeg: 22,
      scale: 0.92,
      centerX: 16,
      centerY: 22,
      autoCenter: false,
    });
    frames.push(catGrid);
  }

  return {
    name: 'Pixel Cat 3D Thinking Body (Busy)',
    file: 'cat_busy.ani',
    hx: 16, hy: 16,
    frames,
    rates: frames.map(() => 9),
  };
}

// 9. Working in Background (AppStarting): Glowing red laser dot at (3,3) + Full 3D Sitting Cat Body + 3 bouncing blue cubes!
function buildWorkingFrames() {
  const frames = [];
  const lookSeq = ['lookUp', 'lookRight', 'lookUp', 'lookLeft', 'open', 'blink'];
  const yaws = [22, 10, 18, 26, 16, 20];
  const tailSway = [0, 1, 2, 1, 0, -1];

  for (let i = 0; i < 6; i++) {
    const sc = new VoxelScene();

    // Full 3D voxel sitting cat body in lower-right area
    sc.box(-4, -8, -4, 4, -2, 3, 'cat');
    sc.box(-3, -8, -5, 4, -5, 2, 'cat');
    sc.box(-3, -2, -3, 3, 1, 3, 'cat');
    sc.box(-3, -8, 3, -1, -6, 4, 'cat');
    sc.box(1, -8, 3, 3, -6, 4, 'cat');
    sc.segment(4, -7, -3, 6 + tailSway[i], -4, -4, 1, 1, 1, 'cat');
    sc.segment(6 + tailSway[i], -4, -4, 6 + tailSway[i], -1, -3, 1, 1, 1, 'cat');

    addCatHead3D(sc, {
      cx: 0, cy: 4, cz: 1,
      facing: 'front',
      eyes: lookSeq[i],
      earLeftDy: i === 2 ? 1 : 0,
      earRightDy: 0,
    });

    // 3 bouncing 3D sky-blue loading cubes cleanly above the cat's ears (clear air gap!)
    const xs = [-4, 0, 4];
    for (let d = 0; d < 3; d++) {
      const active = (i % 3) === d;
      const lift = active ? 2 : 0;
      sc.box(xs[d] - 1, 15 + lift, -1, xs[d] + 1, 17 + lift, 1, 'blue');
    }

    const catGrid = renderVoxels(sc, {
      yawDeg: yaws[i],
      pitchDeg: 22,
      scale: 0.86,
      centerX: 19,
      centerY: 22,
      autoCenter: false,
      lightDir: norm3([0.55, 0.78, 0.28]),
    });
    frames.push(mergeLayers(catGrid, drawLaserDot(3, 3, i % 2 === 0 ? 'pulse' : 'bright')));
  }

  return {
    name: 'Pixel Cat 3D Laser Working Body',
    file: 'cat_working.ani',
    hx: 3, hy: 3,
    frames,
    rates: frames.map(() => 9),
  };
}

// 10. Text Select (IBeam): Compact, sleek I-beam (y=13..24) + cute compact 3D pixel cat head sitting neatly on top!
function buildTextFrames() {
  const makeFrame = (blink) => {
    // Slim crisp I-beam: y=13..24 (12 grid px), 2px stem (x=15 'W', x=16 'S'), tidy 4px serifs (x=14..17)
    const beam = createGrid();
    fillRect(beam, 14, 13, 3, 1, 'W'); setPx(beam, 17, 13, 'S');
    fillRect(beam, 15, 14, 1, 10, 'W'); fillRect(beam, 16, 14, 1, 10, 'S');
    fillRect(beam, 14, 24, 3, 1, 'W'); setPx(beam, 17, 24, 'S');

    // Compact hand-polished 3D voxel cat head (9px wide x 6px tall interior: x=12..20, y=7..12)
    // Crisp W top, F lit front, S 3D right side bevel, pointy ears, unmistakable E eyes!
    const head = createGrid();
    const openArt = [
      'W....W.S.',
      'WW..WWSS.',
      'FWWWWWWSS',
      'FEFFEFSS.',
      'FEFFEFSS.',
      'FFFFFFSS.',
    ];
    const blinkArt = [
      'W....W.S.',
      'WW..WWSS.',
      'FWWWWWWSS',
      'FFFFFFSS.',
      'FEEFEESS.',
      'FFFFFFSS.',
    ];
    blit(head, blink ? blinkArt : openArt, 12, 7);

    return mergeLayers(outlineLayer(beam), outlineLayer(head));
  };

  return {
    name: 'Pixel Cat 3D Compact Text Select',
    file: 'cat_text.ani',
    hx: 15, hy: 19,
    frames: [makeFrame(false), makeFrame(true)],
    seq: [0, 1],
    rates: [140, 8],
  };
}

// 11. Precision Select (Crosshair): Crisp 3D-beveled crosshair with cat-ear notches
function buildPrecisionFrame() {
  const g = createGrid();
  fillRect(g, 15, 3, 1, 10, 'W'); fillRect(g, 16, 3, 1, 10, 'S');
  fillRect(g, 15, 19, 1, 10, 'W'); fillRect(g, 16, 19, 1, 10, 'S');
  fillRect(g, 3, 15, 10, 1, 'W'); fillRect(g, 3, 16, 10, 1, 'S');
  fillRect(g, 19, 15, 10, 1, 'W'); fillRect(g, 19, 16, 10, 1, 'S');
  // 3D cat ear notches
  setPx(g, 11, 8, 'W'); setPx(g, 11, 9, 'W'); setPx(g, 12, 9, 'S');
  setPx(g, 20, 8, 'W'); setPx(g, 20, 9, 'W'); setPx(g, 19, 9, 'S');
  const out = outlineLayer(g);
  fillRect(out, 15, 15, 2, 2, 'b');

  return {
    name: 'Pixel Cat 3D Precision',
    file: 'cat_precision.cur',
    hx: 15, hy: 15,
    frames: [out],
    staticOnly: true,
  };
}

// 12. Help Select: Glowing red laser dot at (3,3) + 3D curious cat head + bobbing 3D blue `?`
function buildHelpFrames() {
  const frames = [];
  const GLYPH_Q = [
    '.BBB.',
    'B..bB',
    '...bB',
    '..bB.',
    '.....',
    '..bB.',
  ];
  for (let i = 0; i < 4; i++) {
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: 0, cz: 0, facing: 'front', eyes: i === 2 ? 'lookUp' : 'open' });
    const cat = renderVoxels(sc, { yawDeg: i === 1 ? -14 : -26, pitchDeg: 20, scale: 1.25, centerX: 16, centerY: 22 });
    const q = createGrid();
    blit(q, GLYPH_Q, 22, 8 + (i === 1 ? -1 : i === 3 ? 1 : 0));
    frames.push(mergeLayers(cat, outlineLayer(q), drawLaserDot(3, 3, i % 2 === 0 ? 'pulse' : 'bright')));
  }
  return {
    name: 'Pixel Cat 3D Laser Help',
    file: 'cat_help.ani',
    hx: 3, hy: 3,
    frames,
    rates: [14, 10, 14, 10],
  };
}

// 13. Unavailable (No): Big 3D Cat Head shaking left-right (`× ×` eyes) + 3D red `✕`
function buildUnavailableFrames() {
  const frames = [];
  const yaws = [-28, 0, 28, 0];
  for (let i = 0; i < 4; i++) {
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: -1, cz: 0, facing: 'front', eyes: 'x', big: true });
    const cat = renderVoxels(sc, { yawDeg: yaws[i], pitchDeg: 20, scale: 1.55, centerX: 14, centerY: 18 });
    const badge = createGrid();
    blit(badge, [
      'RR...RR',
      '.rr.rr.',
      '..rrm..',
      '.rr.rm.',
      'rm...rm',
    ], 22, 3);
    frames.push(mergeLayers(cat, outlineLayer(badge)));
  }
  return {
    name: 'Pixel Cat 3D Unavailable',
    file: 'cat_unavailable.ani',
    hx: 15, hy: 15,
    frames,
    rates: [7, 7, 7, 22],
  };
}

// 14. Move (SizeAll): 3D Leaping Cat in center + 4 pulsing 3D pixel arrows!
function buildMoveFrames() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const push = (i === 1 || i === 2) ? 1 : 0;
    const sc = new VoxelScene();
    const ly = i % 2 === 1 ? 1 : 0;
    sc.segment(-5, -1 + ly, 0, 4, 1 + ly, 0, 2, 2, 2, 'cat');
    sc.segment(3, 0 + ly, 1, 7, -3 + ly, 1, 1, 1, 1, 'cat');
    sc.segment(-4, -1 + ly, 1, -8, -4 + ly, 1, 1, 1, 1, 'cat');
    sc.segment(-5, 1 + ly, 0, -9, 3 + ly, 0, 1, 1, 1, 'cat');
    addCatHead3D(sc, { cx: 5, cy: 3 + ly, cz: 0, facing: 'right', eyes: 'open' });
    const cat = renderVoxels(sc, {
      yawDeg: 34,
      pitchDeg: 20,
      scale: 0.90,
      centerX: 16,
      centerY: 16,
      lightDir: norm3([0.55, 0.78, 0.30]),
    });

    const arrows = createGrid();
    blit(arrows, ['..W..', '.WWS.', 'WWSSS'], 13, 2 - push);
    blit(arrows, ['WWSSS', '.WWS.', '..S..'], 13, 27 + push);
    blit(arrows, ['..W', '.WW', 'WWS', '.SS', '..S'], 2 - push, 13);
    blit(arrows, ['W..', 'WW.', 'WWS', 'SS.', 'S..'], 27 + push, 13);
    frames.push(mergeLayers(cat, outlineLayer(arrows)));
  }
  return {
    name: 'Pixel Cat 3D Move',
    file: 'cat_move.ani',
    hx: 15, hy: 15,
    frames,
    rates: [10, 9, 10, 9],
  };
}

// 15–18. Resizes (NS, WE, NWSE, NESW): Big cute 3D cat head looking in resize direction + pulsing 3D arrows!
function buildResizeNSFrames() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const push = (i === 1 || i === 2) ? 1 : 0;
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: 0, cz: 0, facing: 'front', eyes: i === 1 ? 'lookUp' : 'open' });
    const cat = renderVoxels(sc, { yawDeg: -20, pitchDeg: i === 1 ? 12 : 24, scale: 1.25, centerX: 16, centerY: 16 });
    const arrows = createGrid();
    blit(arrows, ['...W...', '..WWS..', '.WWWSS.', 'WWWWSSS', '..WWS..'], 12, 2 - push);
    blit(arrows, ['..WWS..', 'WWWWSSS', '.WWWSS.', '..WWS..', '...S...'], 12, 25 + push);
    frames.push(mergeLayers(cat, outlineLayer(arrows)));
  }
  return {
    name: 'Pixel Cat 3D Vertical Resize',
    file: 'cat_ns.ani',
    hx: 15, hy: 15,
    frames,
    rates: [12, 10, 12, 10],
  };
}

function buildResizeEWFrames() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const push = (i === 1 || i === 2) ? 1 : 0;
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: 0, cz: 0, facing: 'front', eyes: i === 1 ? 'lookLeft' : i === 3 ? 'lookRight' : 'open' });
    const cat = renderVoxels(sc, { yawDeg: i === 1 ? -28 : i === 3 ? 28 : -16, pitchDeg: 20, scale: 1.22, centerX: 16, centerY: 16 });
    const arrows = createGrid();
    blit(arrows, ['...W..', '..WW..', '.WWWWW', 'WWSSSS', '.SSSSS', '..SS..', '...S..'], 2 - push, 12);
    blit(arrows, ['..W...', '..WW..', 'WWWWW.', 'WWSSSS', 'SSSSS.', '..SS..', '..S...'], 24 + push, 12);
    frames.push(mergeLayers(cat, outlineLayer(arrows)));
  }
  return {
    name: 'Pixel Cat 3D Horizontal Resize',
    file: 'cat_ew.ani',
    hx: 15, hy: 15,
    frames,
    rates: [12, 10, 12, 10],
  };
}

function buildResizeNWSEFrames() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const push = (i === 1 || i === 2) ? 1 : 0;
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: 0, cz: 0, facing: 'front', eyes: i === 1 ? 'lookLeft' : 'open' });
    const cat = renderVoxels(sc, { yawDeg: -22, pitchDeg: 20, scale: 1.25, centerX: 16, centerY: 16 });
    const arrows = createGrid();
    blit(arrows, ['WWWWW', 'WWWS.', 'WWS..', 'WS.S.', 'S...S'], 2 - push, 2 - push);
    blit(arrows, ['W...W', '.W.WS', '..WSS', '.WSSS', 'SSSSS'], 25 + push, 25 + push);
    frames.push(mergeLayers(cat, outlineLayer(arrows)));
  }
  return {
    name: 'Pixel Cat 3D Diagonal NWSE',
    file: 'cat_nwse.ani',
    hx: 15, hy: 15,
    frames,
    rates: [12, 10, 12, 10],
  };
}

function buildResizeNESWFrames() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const push = (i === 1 || i === 2) ? 1 : 0;
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: 0, cz: 0, facing: 'front', eyes: i === 1 ? 'lookRight' : 'open' });
    const cat = renderVoxels(sc, { yawDeg: 22, pitchDeg: 20, scale: 1.25, centerX: 16, centerY: 16 });
    const arrows = createGrid();
    blit(arrows, ['WWWWW', '.WWWS', '..WWS', '.S.WS', 'S...S'], 25 + push, 2 - push);
    blit(arrows, ['W...W', 'WS.W.', 'WSS..', 'WSSS.', 'SSSSS'], 2 - push, 25 + push);
    frames.push(mergeLayers(cat, outlineLayer(arrows)));
  }
  return {
    name: 'Pixel Cat 3D Diagonal NESW',
    file: 'cat_nesw.ani',
    hx: 15, hy: 15,
    frames,
    rates: [12, 10, 12, 10],
  };
}

// 19. Handwriting (NWPen): 3D Gold Pencil at hotspot (1,1) + 3D Cat Head watching it draw!
function buildPenFrames() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const wig = i === 1 ? 1 : 0;
    const pen = createGrid();
    blit(pen, [
      'A.........',
      'AA........',
      '.AYy......',
      '..Yyo.....',
      '...Yyo....',
      '....Yyo...',
      '.....Yyo..',
      '......YbB.',
      '.......bBc',
    ], 1, 1 + wig);
    const sc = new VoxelScene();
    addCatHead3D(sc, { cx: 0, cy: 0, cz: 0, facing: 'front', eyes: i === 3 ? 'blink' : 'lookLeft' });
    const cat = renderVoxels(sc, { yawDeg: -26, pitchDeg: 20, scale: 1.32, centerX: 19, centerY: 20 });
    frames.push(mergeLayers(cat, outlineLayer(pen)));
  }
  return {
    name: 'Pixel Cat 3D Handwriting',
    file: 'cat_pen.ani',
    hx: 1, hy: 1,
    frames,
    rates: [16, 10, 16, 8],
  };
}

// 20. Alternate Select (UpArrow): Crisp 3D Up Arrow at (15,2) + Big 3D Sitting Cat looking up!
function buildAltFrames() {
  const makeFrame = (eyes) => {
    const sc = new VoxelScene();
    sc.box(-4, -8, -4, 4, -2, 3, 'cat');
    sc.box(-3, -2, -3, 3, 1, 3, 'cat');
    addCatHead3D(sc, { cx: 0, cy: 4, cz: 1, facing: 'front', eyes });
    const cat = renderVoxels(sc, { yawDeg: -22, pitchDeg: 16, scale: 1.15, centerX: 16, centerY: 21 });
    const arrow = createGrid();
    blit(arrow, ['...W...', '..WWS..', '.WWWSS.', 'WWWWSSS', '..WWS..', '..WWS..'], 12, 2);
    return mergeLayers(cat, outlineLayer(arrow));
  };
  return {
    name: 'Pixel Cat 3D Alternate',
    file: 'cat_alt.ani',
    hx: 15, hy: 2,
    frames: [makeFrame('lookUp'), makeFrame('blink')],
    seq: [0, 1],
    rates: [120, 8],
  };
}

// ---------------------------------------------------------------------------
// Binary Encoders: Multi-Resolution .CUR (32/64/96/128) & RIFF ACON .ANI & PNG
// ---------------------------------------------------------------------------

function gridToRGBA(grid, scale = 1) {
  const srcH = grid.length, srcW = grid[0].length;
  const w = srcW * scale, h = srcH * scale;
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const col = PALETTE[grid[y][x]] || PALETTE['.'];
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const idx = ((y * scale + sy) * w + (x * scale + sx)) * 4;
          rgba[idx] = col[0]; rgba[idx + 1] = col[1]; rgba[idx + 2] = col[2]; rgba[idx + 3] = col[3];
        }
      }
    }
  }
  return { w, h, rgba };
}

function encodeBmpDibSize(grid, targetSize) {
  const srcH = grid.length, srcW = grid[0].length;
  const w = targetSize, h = targetSize;
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / w));
      const col = PALETTE[grid[sy][sx]] || PALETTE['.'];
      const idx = (y * w + x) * 4;
      rgba[idx] = col[0]; rgba[idx + 1] = col[1]; rgba[idx + 2] = col[2]; rgba[idx + 3] = col[3];
    }
  }
  const xorSize = w * h * 4;
  const andStride = ((w + 31) >> 5) * 4;
  const andSize = andStride * h;
  const buf = Buffer.alloc(40 + xorSize + andSize);

  buf.writeUInt32LE(40, 0);
  buf.writeInt32LE(w, 4);
  buf.writeInt32LE(h * 2, 8);
  buf.writeUInt16LE(1, 12);
  buf.writeUInt16LE(32, 14);
  buf.writeUInt32LE(0, 16);
  buf.writeUInt32LE(xorSize + andSize, 20);

  let off = 40;
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      const src = (y * w + x) * 4;
      const a = rgba[src + 3];
      buf[off++] = a ? rgba[src + 2] : 0;
      buf[off++] = a ? rgba[src + 1] : 0;
      buf[off++] = a ? rgba[src] : 0;
      buf[off++] = a;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    const rowStart = 40 + xorSize + (h - 1 - y) * andStride;
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] === 0) buf[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { w, h, dib: buf };
}

function encodeCur(grid, hx, hy, sizes = [32, 48, 64, 96]) {
  const images = sizes.map((sz) => ({ sz, ...encodeBmpDibSize(grid, sz) }));
  const count = images.length;
  const headerSize = 6 + count * 16;
  let dataOffset = headerSize;
  const totalSize = headerSize + images.reduce((sum, img) => sum + img.dib.length, 0);
  const out = Buffer.alloc(totalSize);

  out.writeUInt16LE(0, 0);
  out.writeUInt16LE(2, 2);
  out.writeUInt16LE(count, 4);

  images.forEach((img, idx) => {
    const dirOff = 6 + idx * 16;
    out[dirOff] = img.w >= 256 ? 0 : img.w;
    out[dirOff + 1] = img.h >= 256 ? 0 : img.h;
    out[dirOff + 2] = 0;
    out[dirOff + 3] = 0;
    out.writeUInt16LE(Math.round((hx * img.sz) / SIZE), dirOff + 4);
    out.writeUInt16LE(Math.round((hy * img.sz) / SIZE), dirOff + 6);
    out.writeUInt32LE(img.dib.length, dirOff + 8);
    out.writeUInt32LE(dataOffset, dirOff + 12);
    img.dib.copy(out, dataOffset);
    dataOffset += img.dib.length;
  });
  return out;
}

function makeChunk(fourcc, payload) {
  const pad = payload.length % 2;
  const buf = Buffer.alloc(8 + payload.length + pad);
  buf.write(fourcc, 0, 4, 'ascii');
  buf.writeUInt32LE(payload.length, 4);
  payload.copy(buf, 8);
  return buf;
}
function makeList(listType, children) {
  return makeChunk('LIST', Buffer.concat([Buffer.from(listType, 'ascii'), ...children]));
}

function encodeAni(spec) {
  const curFrames = spec.frames.map((grid) => encodeCur(grid, spec.hx, spec.hy, [32, 48, 64, 96]));
  const nFrames = curFrames.length;
  const seq = spec.seq || null;
  const nSteps = seq ? seq.length : nFrames;
  const rates = spec.rates || Array(nSteps).fill(10);

  const zstr = (s) => Buffer.from(s + '\0', 'ascii');
  const infoList = makeList('INFO', [
    makeChunk('INAM', zstr(spec.name)),
    makeChunk('IART', zstr('Pixel Cat 3D Cursor Pack')),
  ]);

  const anih = Buffer.alloc(36);
  anih.writeUInt32LE(36, 0);
  anih.writeUInt32LE(nFrames, 4);
  anih.writeUInt32LE(nSteps, 8);
  anih.writeUInt32LE(0, 12);
  anih.writeUInt32LE(0, 16);
  anih.writeUInt32LE(32, 20);
  anih.writeUInt32LE(1, 24);
  anih.writeUInt32LE(rates[0] || 10, 28);
  anih.writeUInt32LE(seq ? 3 : 1, 32);

  const chunks = [infoList, makeChunk('anih', anih)];
  if (rates && rates.length === nSteps) {
    const rateBuf = Buffer.alloc(nSteps * 4);
    rates.forEach((r, i) => rateBuf.writeUInt32LE(r, i * 4));
    chunks.push(makeChunk('rate', rateBuf));
  }
  if (seq) {
    const seqBuf = Buffer.alloc(nSteps * 4);
    seq.forEach((idx, i) => seqBuf.writeUInt32LE(idx, i * 4));
    chunks.push(makeChunk('seq ', seqBuf));
  }
  chunks.push(makeList('fram', curFrames.map((cur) => makeChunk('icon', cur))));
  return makeChunk('RIFF', Buffer.concat([Buffer.from('ACON', 'ascii'), ...chunks]));
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePng(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// Generate All 3D Voxel Pixel Cursors + Contact Sheets + Live Preview HTML
// ---------------------------------------------------------------------------
const SPECS = [
  { role: 'Arrow',        label: 'Normal Left (Laser L)',      ...buildNormalFrames(false) },
  { role: 'NormalR*',     label: 'Normal Right (Laser R)',     ...buildNormalFrames(true) },
  { role: 'WalkR*',       label: 'Walk Right (Laser R)',       ...buildWalkFrames(false) },
  { role: 'WalkL*',       label: 'Walk Left (Laser L)',        ...buildWalkFrames(true) },
  { role: 'RunR*',        label: 'Run Right (Laser R)',        ...buildRunFrames(false) },
  { role: 'RunL*',        label: 'Run Left (Laser L)',         ...buildRunFrames(true) },
  ...buildTurnTransitionSpecs(),
  { role: 'SleepEnter*',  label: 'Sleep Enter Left',           ...buildSleepEnterFrames(false) },
  { role: 'SleepEnterR*', label: 'Sleep Enter Right',          ...buildSleepEnterFrames(true) },
  { role: 'Sleep*',       label: 'Sleep Left (Curled)',        ...buildSleepFrames(false) },
  { role: 'SleepR*',      label: 'Sleep Right (Curled)',       ...buildSleepFrames(true) },
  { role: 'DizzyFall*',   label: 'Dizzy Collapse Left',        ...buildDizzyFallFrames(false) },
  { role: 'DizzyFallR*',  label: 'Dizzy Collapse Right',       ...buildDizzyFallFrames(true) },
  { role: 'Dizzy*',       label: 'Dizzy on Floor Left',        ...buildDizzyFrames(false) },
  { role: 'DizzyR*',      label: 'Dizzy on Floor Right',       ...buildDizzyFrames(true) },
  { role: 'Hand',         label: 'Link Select Left (Point)',   ...buildLinkSelectFrames(false) },
  { role: 'HandR*',       label: 'Link Select Right (Point)',  ...buildLinkSelectFrames(true) },
  { role: 'Slap*',        label: 'Left Click Slap Left',       ...buildClickSlapFrames(false) },
  { role: 'SlapR*',       label: 'Left Click Slap Right',      ...buildClickSlapFrames(true) },
  { role: 'RClick*',      label: 'Right Click Bop Left',       ...buildRightClickFrames(false) },
  { role: 'RClickR*',     label: 'Right Click Bop Right',      ...buildRightClickFrames(true) },
  { role: 'MClick*',      label: 'Middle Click Pounce Left',   ...buildMiddleClickFrames(false) },
  { role: 'MClickR*',     label: 'Middle Click Pounce Right',  ...buildMiddleClickFrames(true) },
  { role: 'Drag*',        label: 'Drag Haul Left',             ...buildDragFrames(false) },
  { role: 'DragR*',       label: 'Drag Haul Right',            ...buildDragFrames(true) },
  { role: 'ScrollDown*',  label: 'Scroll Down (Falling L)',    ...buildScrollDownFrames(false) },
  { role: 'ScrollDownR*', label: 'Scroll Down (Falling R)',    ...buildScrollDownFrames(true) },
  { role: 'ScrollUp*',    label: 'Scroll Up (Upping L)',       ...buildScrollUpFrames(false) },
  { role: 'ScrollUpR*',   label: 'Scroll Up (Upping R)',       ...buildScrollUpFrames(true) },
  { role: 'Wait',         label: 'Busy (3D Body Loading)',     ...buildBusyFrames() },
  { role: 'AppStarting',  label: 'Working in Background',      ...buildWorkingFrames() },
  { role: 'IBeam',        label: 'Text Select (Compact)',      ...buildTextFrames() },
  { role: 'Crosshair',    label: 'Precision Select',           ...buildPrecisionFrame() },
  { role: 'Help',         label: 'Help Select',                ...buildHelpFrames() },
  { role: 'No',           label: 'Unavailable',                ...buildUnavailableFrames() },
  { role: 'SizeAll',      label: 'Move (3D Leap)',             ...buildMoveFrames() },
  { role: 'SizeNS',       label: 'Vertical Resize',            ...buildResizeNSFrames() },
  { role: 'SizeWE',       label: 'Horizontal Resize',          ...buildResizeEWFrames() },
  { role: 'SizeNWSE',     label: 'Diagonal Resize 1',          ...buildResizeNWSEFrames() },
  { role: 'SizeNESW',     label: 'Diagonal Resize 2',          ...buildResizeNESWFrames() },
  { role: 'NWPen',        label: 'Handwriting',                ...buildPenFrames() },
  { role: 'UpArrow',      label: 'Alternate Select',           ...buildAltFrames() },
];

const previewMeta = [];
for (const spec of SPECS) {
  const outPath = path.join(CURSORS_DIR, spec.file);
  const bin = spec.staticOnly
    ? encodeCur(spec.frames[0], spec.hx, spec.hy, [32, 48, 64, 96])
    : encodeAni(spec);
  fs.writeFileSync(outPath, bin);

  const frameUrls = spec.frames.map((grid) => {
    const { w, h, rgba } = gridToRGBA(grid, 4);
    return 'data:image/png;base64,' + encodePng(w, h, rgba).toString('base64');
  });

  previewMeta.push({
    role: spec.role,
    label: spec.label,
    file: spec.file,
    hx: spec.hx,
    hy: spec.hy,
    frames: frameUrls,
    seq: spec.seq || spec.frames.map((_, i) => i),
    rates: spec.rates || [60],
    bytes: bin.length,
  });
}

// High-res Showcase Grid (6x4)
function renderShowcase(outFile, bgRGB = [33, 66, 114]) {
  const scale = 4; // 128x128 per icon
  const cell = SIZE * scale;
  const cols = 6;
  const rows = Math.ceil(SPECS.length / cols);
  const pad = 16;
  const sheetW = pad + cols * (cell + pad);
  const sheetH = pad + rows * (cell + pad);
  const rgba = Buffer.alloc(sheetW * sheetH * 4);
  for (let i = 0; i < sheetW * sheetH; i++) {
    rgba[i * 4] = bgRGB[0]; rgba[i * 4 + 1] = bgRGB[1]; rgba[i * 4 + 2] = bgRGB[2]; rgba[i * 4 + 3] = 255;
  }
  const pickFrame = (spec) => {
    if (spec.file.includes('link')) return spec.frames[2];
    if (spec.file.includes('slap')) return spec.frames[1];
    if (spec.file.includes('rclick')) return spec.frames[1];
    if (spec.file.includes('mclick')) return spec.frames[1];
    if (spec.file.includes('drag')) return spec.frames[2];
    if (spec.file.includes('scroll_down')) return spec.frames[1];
    if (spec.file.includes('scroll_up')) return spec.frames[1];
    if (spec.file.includes('sleep_enter')) return spec.frames[2];
    if (spec.file.includes('sleep')) return spec.frames[3];
    if (spec.file.includes('dizzy')) return spec.frames[1];
    if (spec.file.includes('busy')) return spec.frames[2];
    if (spec.file.includes('working')) return spec.frames[1];
    return spec.frames[0];
  };
  SPECS.forEach((spec, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const bx = pad + c * (cell + pad), by = pad + r * (cell + pad);
    const grid = pickFrame(spec);
    for (let gy = 0; gy < SIZE; gy++) {
      for (let gx = 0; gx < SIZE; gx++) {
        const col = PALETTE[grid[gy][gx]] || PALETTE['.'];
        if (col[3] === 0) continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const idx = ((by + gy * scale + sy) * sheetW + (bx + gx * scale + sx)) * 4;
            rgba[idx] = col[0]; rgba[idx + 1] = col[1]; rgba[idx + 2] = col[2]; rgba[idx + 3] = 255;
          }
        }
      }
    }
  });
  fs.writeFileSync(outFile, encodePng(sheetW, sheetH, rgba));
}

// Detailed 8-frame motion sheet showing Left & Right dynamic laser chasing!
function renderMotionSheet(outFile) {
  const focus = SPECS.filter((s) =>
    ['cat_normal.ani', 'cat_normal_r.ani', 'cat_walk_r.ani', 'cat_walk_l.ani', 'cat_run_r.ani', 'cat_run_l.ani', 'cat_slap.ani', 'cat_slap_r.ani', 'cat_sleep.ani', 'cat_sleep_r.ani'].includes(s.file)
  );
  const scale = 3;
  const cell = SIZE * scale;
  const pad = 10;
  const maxCols = 8;
  const sheetW = pad + maxCols * (cell + pad);
  const sheetH = pad + focus.length * (cell + pad);
  const rgba = Buffer.alloc(sheetW * sheetH * 4);
  for (let i = 0; i < sheetW * sheetH; i++) {
    rgba[i * 4] = 33; rgba[i * 4 + 1] = 66; rgba[i * 4 + 2] = 114; rgba[i * 4 + 3] = 255;
  }
  focus.forEach((spec, r) => {
    const by = pad + r * (cell + pad);
    spec.frames.slice(0, maxCols).forEach((grid, c) => {
      const bx = pad + c * (cell + pad);
      for (let gy = 0; gy < SIZE; gy++) {
        for (let gx = 0; gx < SIZE; gx++) {
          const col = PALETTE[grid[gy][gx]] || PALETTE['.'];
          if (col[3] === 0) continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const idx = ((by + gy * scale + sy) * sheetW + (bx + gx * scale + sx)) * 4;
              rgba[idx] = col[0]; rgba[idx + 1] = col[1]; rgba[idx + 2] = col[2]; rgba[idx + 3] = 255;
            }
          }
        }
      }
    });
  });
  fs.writeFileSync(outFile, encodePng(sheetW, sheetH, rgba));
}

// Detailed contact sheet for the new 3D Dizzy Collapse/Floor, 3D Turn Pivot, and Link Slap L/R!
function renderNewFeatureSheet(outFile) {
  const turnSpecs = SPECS.filter((s) => s.file.startsWith('cat_turn_'));
  const rows = [
    { frames: turnSpecs.map((s) => s.frames[0]) },
    SPECS.find((s) => s.file === 'cat_dizzy_fall.ani'),
    SPECS.find((s) => s.file === 'cat_dizzy.ani'),
    SPECS.find((s) => s.file === 'cat_dizzy_r.ani'),
    SPECS.find((s) => s.file === 'cat_link.ani'),
    SPECS.find((s) => s.file === 'cat_link_r.ani'),
  ].filter(Boolean);

  const scale = 3;
  const cell = SIZE * scale;
  const pad = 10;
  const maxCols = 8;
  const sheetW = pad + maxCols * (cell + pad);
  const sheetH = pad + rows.length * (cell + pad);
  const rgba = Buffer.alloc(sheetW * sheetH * 4);
  for (let i = 0; i < sheetW * sheetH; i++) {
    rgba[i * 4] = 33; rgba[i * 4 + 1] = 66; rgba[i * 4 + 2] = 114; rgba[i * 4 + 3] = 255;
  }
  rows.forEach((spec, r) => {
    const by = pad + r * (cell + pad);
    spec.frames.slice(0, maxCols).forEach((grid, c) => {
      const bx = pad + c * (cell + pad);
      for (let gy = 0; gy < SIZE; gy++) {
        for (let gx = 0; gx < SIZE; gx++) {
          const col = PALETTE[grid[gy][gx]] || PALETTE['.'];
          if (col[3] === 0) continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const idx = ((by + gy * scale + sy) * sheetW + (bx + gx * scale + sx)) * 4;
              rgba[idx] = col[0]; rgba[idx + 1] = col[1]; rgba[idx + 2] = col[2]; rgba[idx + 3] = 255;
            }
          }
        }
      }
    });
  });
  fs.writeFileSync(outFile, encodePng(sheetW, sheetH, rgba));
}

// Detailed contact sheet for all updated & new animations!
function renderNewAnimationsSheet(outFile) {
  const files = [
    'cat_text.ani',
    'cat_busy.ani',
    'cat_working.ani',
    'cat_sleep_enter.ani',
    'cat_sleep.ani',
    'cat_link.ani',
    'cat_slap.ani',
    'cat_rclick.ani',
    'cat_mclick.ani',
    'cat_drag.ani',
    'cat_scroll_down.ani',
    'cat_scroll_up.ani',
  ];
  const rows = files.map((f) => SPECS.find((s) => s.file === f)).filter(Boolean);
  const scale = 3;
  const cell = SIZE * scale;
  const pad = 10;
  const maxCols = 8;
  const sheetW = pad + maxCols * (cell + pad);
  const sheetH = pad + rows.length * (cell + pad);
  const rgba = Buffer.alloc(sheetW * sheetH * 4);
  for (let i = 0; i < sheetW * sheetH; i++) {
    rgba[i * 4] = 33; rgba[i * 4 + 1] = 66; rgba[i * 4 + 2] = 114; rgba[i * 4 + 3] = 255;
  }
  rows.forEach((spec, r) => {
    const by = pad + r * (cell + pad);
    spec.frames.slice(0, maxCols).forEach((grid, c) => {
      const bx = pad + c * (cell + pad);
      for (let gy = 0; gy < SIZE; gy++) {
        for (let gx = 0; gx < SIZE; gx++) {
          const col = PALETTE[grid[gy][gx]] || PALETTE['.'];
          if (col[3] === 0) continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const idx = ((by + gy * scale + sy) * sheetW + (bx + gx * scale + sx)) * 4;
              rgba[idx] = col[0]; rgba[idx + 1] = col[1]; rgba[idx + 2] = col[2]; rgba[idx + 3] = 255;
            }
          }
        }
      }
    });
  });
  fs.writeFileSync(outFile, encodePng(sheetW, sheetH, rgba));
}

renderShowcase(path.join(PREVIEW_DIR, 'showcase.png'), [33, 66, 114]);
renderShowcase(path.join(PREVIEW_DIR, 'showcase-light.png'), [241, 245, 249]);
renderMotionSheet(path.join(PREVIEW_DIR, 'motion-sheet.png'));
renderNewFeatureSheet(path.join(PREVIEW_DIR, 'dizzy-turn-sheet.png'));
renderNewAnimationsSheet(path.join(PREVIEW_DIR, 'new-animations-sheet.png'));

const previewHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Pixel Cat 3D Voxel Cursor Pack (${SPECS.length} Cursors)</title>
<style>
  :root { --bg: #214272; --card: rgba(255,255,255,0.08); --border: rgba(255,255,255,0.16); --text: #f8fafc; --muted: #cbd5e1; }
  body.light { --bg: #f1f5f9; --card: #ffffff; --border: #cbd5e1; --text: #0f172a; --muted: #475569; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: var(--bg); color: var(--text); padding: 24px; transition: background .2s, color .2s; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 20px; }
  .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
  button { background: var(--card); color: var(--text); border: 1px solid var(--border); padding: 8px 14px; border-radius: 8px; cursor: pointer; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 14px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .stage { width: 108px; height: 108px; display: grid; place-items: center; border-radius: 8px; background: rgba(0,0,0,0.14); }
  body.light .stage { background: #e2e8f0; }
  .stage img { width: 88px; height: 88px; image-rendering: pixelated; }
  .title { font-size: 13px; font-weight: 600; text-align: center; }
  .meta { font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }
</style>
</head>
<body>
<header>
  <div>
    <h1>Pixel Cat 3D Voxel Cursor Pack (${SPECS.length} Cursors)</h1>
    <div class="sub">Full 3D Voxel Cat · Walk/Run/Turn · Curled Sleep &amp; Transition · Pointing Select · L/R/M Clicks · Drag Haul · Falling/Upping Scroll · Compact I-Beam</div>
  </div>
  <button id="toggle">Toggle Light / Dark Background</button>
</header>
<div class="grid" id="grid"></div>
<script>
const ITEMS = ${JSON.stringify(previewMeta)};
const grid = document.getElementById('grid');
ITEMS.forEach((item) => {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = \`
    <div class="stage"><img alt="\${item.label}" /></div>
    <div class="title">\${item.label}</div>
    <div class="meta">\${item.file} · \${item.frames.length}f</div>
  \`;
  const img = card.querySelector('img');
  let step = 0;
  function tick() {
    const fIdx = item.seq[step % item.seq.length];
    img.src = item.frames[fIdx];
    const ms = Math.max(40, Math.round((item.rates[step % item.rates.length] || 10) * (1000 / 60)));
    step++;
    if (item.frames.length > 1) setTimeout(tick, ms);
  }
  tick();
  grid.appendChild(card);
});
document.getElementById('toggle').addEventListener('click', () => document.body.classList.toggle('light'));
</script>
</body>
</html>`;

fs.writeFileSync(path.join(ROOT, 'preview.html'), previewHtml);

console.log(`Generated ${SPECS.length} 3D voxel cursor files in ${CURSORS_DIR}:`);
for (const m of previewMeta) {
  console.log(`  - ${m.file.padEnd(20)} | ${m.role.padEnd(11)} | ${String(m.frames.length).padStart(2)}f | hotspot (${m.hx},${m.hy}) | ${(m.bytes / 1024).toFixed(1)} KB`);
}
