import type { GameMode, HudSnapshot, Vec3 } from '../core/types';
import { CONFIG } from '../core/config';

const MODE_LABELS: Record<GameMode, string> = {
  SEATED_AT_DESK: 'At Computer Desk',
  WALKING: 'On Foot',
  DRIVING_CAR: 'Driving Car',
  RIDING_BIKE: 'Riding Bike',
};

const CONTROL_HINTS: Record<GameMode, string> = {
  SEATED_AT_DESK: 'E / Space: Stand up  •  Click: Lock mouse  •  R: Reset',
  WALKING: 'WASD: Move  •  Shift: Sprint  •  Mouse: Orbit (click)  •  E: Interact  •  R: Reset',
  DRIVING_CAR: 'W/S: Gas/Brake  •  A/D: Steer  •  Space: Handbrake  •  C: Camera  •  E/F: Exit',
  RIDING_BIKE: 'W/S: Gas/Brake  •  A/D: Steer  •  Space: Handbrake  •  C: Camera  •  E/F: Exit',
};

export interface MinimapData {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  carPos: Vec3;
  bikePos: Vec3;
}

export class Hud {
  private modeEl: HTMLElement;
  private keyDotEl: HTMLElement;
  private keyTextEl: HTMLElement;
  private crosshairEl: HTMLElement;
  private lookHintEl: HTMLElement;
  private promptEl: HTMLElement;
  private noticeEl: HTMLElement;
  private controlsEl: HTMLElement;
  private speedCardEl: HTMLElement;
  private speedValueEl: HTMLElement;
  private camLabelEl: HTMLElement;
  private minimapCtx: CanvasRenderingContext2D;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-card">
          <div class="hud-title">EnnaDinaInKudla</div>
          <div class="hud-row">
            <span class="badge" id="hud-mode">At Computer Desk</span>
            <span class="badge">
              <span class="key-dot" id="hud-key-dot"></span>
              <span id="hud-key-text">No Keys</span>
            </span>
          </div>
        </div>
      </div>

      <div class="hud-top-right">
        <div class="minimap-wrap">
          <canvas id="minimap-canvas" width="140" height="140"></canvas>
        </div>
      </div>

      <div class="crosshair hidden" id="hud-crosshair"></div>
      <div class="look-hint hidden" id="hud-look-hint">Click to capture mouse for orbit (Esc to release)</div>

      <div class="hud-center-bottom">
        <div class="notice-toast hidden" id="hud-notice"></div>
        <div class="prompt-pill hidden" id="hud-prompt"></div>
      </div>

      <div class="hud-bottom-left hud-card" id="hud-controls"></div>

      <div class="hud-bottom-right hud-card hidden" id="hud-speed-card">
        <div>
          <span class="speed-value" id="hud-speed">0</span>
          <span class="speed-unit">km/h</span>
        </div>
        <div class="cam-label" id="hud-cam-label">Chase Cam [C]</div>
      </div>
    `;

    this.modeEl = root.querySelector('#hud-mode')!;
    this.keyDotEl = root.querySelector('#hud-key-dot')!;
    this.keyTextEl = root.querySelector('#hud-key-text')!;
    this.crosshairEl = root.querySelector('#hud-crosshair')!;
    this.lookHintEl = root.querySelector('#hud-look-hint')!;
    this.promptEl = root.querySelector('#hud-prompt')!;
    this.noticeEl = root.querySelector('#hud-notice')!;
    this.controlsEl = root.querySelector('#hud-controls')!;
    this.speedCardEl = root.querySelector('#hud-speed-card')!;
    this.speedValueEl = root.querySelector('#hud-speed')!;
    this.camLabelEl = root.querySelector('#hud-cam-label')!;
    const mini = root.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = mini.getContext('2d')!;
  }

  update(snapshot: HudSnapshot, minimap: MinimapData): void {
    this.modeEl.textContent = MODE_LABELS[snapshot.mode];
    this.controlsEl.textContent = CONTROL_HINTS[snapshot.mode];

    this.keyDotEl.className = 'key-dot';
    if (snapshot.heldKey === 'car') {
      this.keyDotEl.classList.add('car');
      this.keyTextEl.textContent = 'Car Keys';
    } else if (snapshot.heldKey === 'bike') {
      this.keyDotEl.classList.add('bike');
      this.keyTextEl.textContent = 'Bike Keys';
    } else {
      this.keyTextEl.textContent = 'No Keys';
    }

    const walking = snapshot.mode === 'WALKING';
    // Third-person walking keeps center uncluttered; show subtle hint only when unlocked.
    this.crosshairEl.classList.add('hidden');
    this.lookHintEl.classList.toggle('hidden', !walking || snapshot.pointerLocked);

    if (snapshot.prompt) {
      this.promptEl.textContent = snapshot.prompt;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }

    if (snapshot.notice) {
      this.noticeEl.textContent = snapshot.notice;
      this.noticeEl.classList.remove('hidden');
    } else {
      this.noticeEl.classList.add('hidden');
    }

    const driving = snapshot.mode === 'DRIVING_CAR' || snapshot.mode === 'RIDING_BIKE';
    this.speedCardEl.classList.toggle('hidden', !driving);
    if (driving) {
      this.speedValueEl.textContent = String(Math.round(snapshot.speedKmh));
      this.camLabelEl.textContent =
        snapshot.cameraView === 'chase' ? 'Chase Cam [C]' : 'First-Person [C]';
    }

    this.drawMinimap(minimap);
  }

  private drawMinimap(data: MinimapData): void {
    const ctx = this.minimapCtx;
    const w = 140;
    const h = 140;
    const worldSpan = 165;
    const toX = (wx: number) => w / 2 + (wx / worldSpan) * w;
    const toY = (wz: number) => h / 2 + 12 + (wz / worldSpan) * h;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#537e47';
    ctx.fillRect(0, 0, w, h);

    // Coastal sea edge on west
    ctx.fillStyle = '#2b82a8';
    ctx.fillRect(0, 0, Math.max(0, toX(-72)), h);

    // Road loop
    const { roadCenterSouthZ, roadCenterNorthZ, roadCenterEastX, roadCenterWestX, roadWidth } =
      CONFIG.neighborhood;
    const rw = (roadWidth / worldSpan) * w;
    ctx.strokeStyle = '#3c424a';
    ctx.lineWidth = rw;
    ctx.strokeRect(
      toX(roadCenterWestX),
      toY(roadCenterNorthZ),
      toX(roadCenterEastX) - toX(roadCenterWestX),
      toY(roadCenterSouthZ) - toY(roadCenterNorthZ)
    );

    // Driveway
    ctx.fillStyle = '#a9a296';
    ctx.fillRect(toX(-5.3), toY(2.5), toX(5.3) - toX(-5.3), toY(18) - toY(2.5));

    // House footprint
    ctx.fillStyle = '#b34b32';
    ctx.fillRect(toX(-5.5), toY(-5.5), toX(5.5) - toX(-5.5), toY(2.5) - toY(-5.5));

    // Car dot (red)
    ctx.fillStyle = '#ef473a';
    ctx.beginPath();
    ctx.arc(toX(data.carPos.x), toY(data.carPos.z), 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Bike dot (blue)
    ctx.fillStyle = '#3b9eff';
    ctx.beginPath();
    ctx.arc(toX(data.bikePos.x), toY(data.bikePos.z), 3.3, 0, Math.PI * 2);
    ctx.fill();

    // Player chevron
    const px = toX(data.playerX);
    const py = toY(data.playerZ);
    // Forward vector is (-sin(yaw), -cos(yaw))
    const angle = Math.atan2(-Math.cos(data.playerYaw), -Math.sin(data.playerYaw));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-4, -3.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
