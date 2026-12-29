import type { Anchor, FloorRect, GameMode, HudSnapshot } from '../core/types';
import { CONFIG } from '../core/config';
import { LANDMARKS } from '../world/streetLife';

const GAUGE_LEN = 2 * Math.PI * 34 * 0.75; // 270° arc of the r=34 speed ring

const MODE_LABELS: Record<GameMode, string> = {
  SEATED_AT_DESK: 'At Computer Desk',
  RESTING: 'Resting',
  WALKING: 'On Foot',
  DRIVING_CAR: 'Driving Car',
  RIDING_BIKE: 'Riding Scooter',
};

const CONTROL_HINTS: Record<GameMode, string> = {
  SEATED_AT_DESK: 'E / Space: Stand up  •  Esc: Pause  •  R: Reset',
  RESTING: 'E / Space: Get up  •  Esc: Pause  •  R: Reset',
  WALKING: 'WASD: Move  •  Shift: Sprint  •  E: Interact  •  Esc: Pause (all keys)',
  DRIVING_CAR: 'W/S: Gas/Brake  •  A/D: Steer  •  Space: Handbrake  •  C: Camera  •  H: Horn  •  E/F: Exit',
  RIDING_BIKE: 'W/S: Gas/Brake  •  A/D: Steer  •  Space: Handbrake  •  C: Camera  •  H: Horn  •  E/F: Exit',
};

export class Hud {
  private modeEl: HTMLElement;
  private keyDotEl: HTMLElement;
  private keyTextEl: HTMLElement;
  private lookHintEl: HTMLElement;
  private promptEl: HTMLElement;
  private objectiveEl: HTMLElement;
  private reticleEl: HTMLElement;
  private noticeEl: HTMLElement;
  private controlsEl: HTMLElement;
  private speedCardEl: HTMLElement;
  private speedValueEl: HTMLElement;
  private gaugeEl: SVGCircleElement;
  private camLabelEl: HTMLElement;
  private pauseOverlayEl: HTMLElement;
  private pauseSubtitleEl: HTMLElement;
  private pauseCtaEl: HTMLElement;
  private minimapCtx: CanvasRenderingContext2D;
  private minimapSpan = 165;

  constructor(
    root: HTMLElement,
    onResumeClick: () => void,
    private readonly houseRects: readonly FloorRect[],
    private readonly home: Anchor
  ) {
    root.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-card">
          <div class="hud-title">Enna Dina In Kudla</div>
          <div class="hud-row">
            <span class="badge" id="hud-mode">At Computer Desk</span>
            <span class="badge">
              <span class="key-dot" id="hud-key-dot"></span>
              <span id="hud-key-text">No Keys</span>
            </span>
            <span class="badge" id="hud-clock"></span>
          </div>
        </div>
        <div class="look-hint hidden" id="hud-look-hint">Drag to look (mouse unlocked)</div>
      </div>

      <div class="hud-top-center">
        <div class="notice-toast hidden" id="hud-notice"></div>
      </div>

      <div class="hud-top-right">
        <div class="minimap-wrap">
          <canvas id="minimap-canvas" width="140" height="140"></canvas>
        </div>
      </div>

      <div class="aim-reticle hidden" id="hud-reticle" aria-hidden="true"></div>
      <div class="hud-center-bottom">
        <div class="opening-objective hidden" id="hud-objective"></div>
        <div class="prompt-pill hidden" id="hud-prompt"></div>
      </div>

      <div class="hud-bottom-left hud-card" id="hud-controls"></div>

      <div class="hud-bottom-right hud-card hidden" id="hud-speed-card">
        <div class="gauge">
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <circle class="gauge-track" cx="40" cy="40" r="34" style="stroke-dasharray:${GAUGE_LEN} 999" />
            <circle class="gauge-fill" id="hud-gauge" cx="40" cy="40" r="34" style="stroke-dasharray:0 999" />
          </svg>
          <div class="gauge-text">
            <span class="speed-value" id="hud-speed">0</span>
            <span class="speed-unit">km/h</span>
          </div>
        </div>
        <div class="cam-label" id="hud-cam-label">Chase Cam [C]</div>
      </div>

      <div class="pause-overlay" id="hud-pause-overlay">
        <div class="pause-card">
          <div class="pause-title">Enna Dina In Kudla</div>
          <div class="pause-subtitle" id="hud-pause-subtitle">Click to start at your computer desk</div>
          <div class="pause-cta" id="hud-pause-cta">Click to Play</div>
          <div class="how-to">
            <div class="how-to-title">How to play</div>
            <ol class="how-to-steps">
              <li>Stand up from your computer</li>
              <li>Grab the <b class="car">car</b> or <b class="bike">scooter</b> keys from your desk</li>
              <li>Walk to that vehicle and ride around Kudla</li>
            </ol>
            <div class="key-grid">
              <kbd>W A S D</kbd><span>Walk / drive</span>
              <kbd>Mouse</kbd><span>Look around</span>
              <kbd>E</kbd><span>Stand, keys, enter, exit</span>
              <kbd>Shift</kbd><span>Sprint</span>
              <kbd>Space</kbd><span>Handbrake</span>
              <kbd>C</kbd><span>Camera view</span>
              <kbd>H</kbd><span>Horn</span>
              <kbd>T</kbd><span>Time of day</span>
              <kbd>M</kbd><span>Sound on / off</span>
              <kbd>Esc</kbd><span>Pause</span>
              <kbd>R</kbd><span>Back to desk</span>
            </div>
          </div>
        </div>
      </div>
    `;

    this.modeEl = root.querySelector('#hud-mode')!;
    this.keyDotEl = root.querySelector('#hud-key-dot')!;
    this.keyTextEl = root.querySelector('#hud-key-text')!;
    this.lookHintEl = root.querySelector('#hud-look-hint')!;
    this.promptEl = root.querySelector('#hud-prompt')!;
    this.objectiveEl = root.querySelector('#hud-objective')!;
    this.reticleEl = root.querySelector('#hud-reticle')!;
    this.noticeEl = root.querySelector('#hud-notice')!;
    this.controlsEl = root.querySelector('#hud-controls')!;
    this.speedCardEl = root.querySelector('#hud-speed-card')!;
    this.speedValueEl = root.querySelector('#hud-speed')!;
    this.gaugeEl = root.querySelector('#hud-gauge')!;
    this.camLabelEl = root.querySelector('#hud-cam-label')!;
    this.pauseOverlayEl = root.querySelector('#hud-pause-overlay')!;
    this.pauseSubtitleEl = root.querySelector('#hud-pause-subtitle')!;
    this.pauseCtaEl = root.querySelector('#hud-pause-cta')!;
    const mini = root.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = mini.getContext('2d')!;

    this.pauseOverlayEl.addEventListener('click', (event) => {
      event.stopPropagation();
      onResumeClick();
    });
  }

  private clockEl?: HTMLElement;
  private objectiveText: string | null = null;
  /** Next-step line chosen by the game (it follows the guide marker); null falls back to the default. */
  setObjective(text: string | null): void {
    this.objectiveText = text;
  }

  setClock(text: string, night: boolean): void {
    const label = `${night ? '☾' : '☀'} ${text}`;
    const el = (this.clockEl ??= document.getElementById('hud-clock')!);
    if (el.textContent !== label) el.textContent = label;
  }

  update(snapshot: HudSnapshot, hasStarted: boolean): void {
    this.modeEl.textContent = snapshot.activity ?? MODE_LABELS[snapshot.mode];
    this.controlsEl.textContent = CONTROL_HINTS[snapshot.mode];

    this.keyDotEl.className = 'key-dot';
    if (snapshot.heldKey === 'car') {
      this.keyDotEl.classList.add('car');
      this.keyTextEl.textContent = 'Car Keys';
    } else if (snapshot.heldKey === 'bike') {
      this.keyDotEl.classList.add('bike');
      this.keyTextEl.textContent = 'Scooter Keys';
    } else {
      this.keyTextEl.textContent = 'No Keys';
    }

    // Pause / Click-to-play overlay
    this.pauseOverlayEl.classList.toggle('hidden', !snapshot.paused);
    if (snapshot.paused) {
      this.pauseSubtitleEl.textContent = hasStarted
        ? `Paused — ${MODE_LABELS[snapshot.mode]}`
        : 'Click to start at your computer desk';
      this.pauseCtaEl.textContent = hasStarted ? 'Click to Resume' : 'Click to Play';
    }

    // Subtle drag-to-look hint tucked under top-left card (never over the character)
    const showDragHint =
      !snapshot.paused &&
      !snapshot.pointerLocked &&
      (snapshot.mode === 'WALKING' || snapshot.mode === 'SEATED_AT_DESK' || snapshot.mode === 'RESTING');
    this.lookHintEl.classList.toggle('hidden', !showDragHint);

    const walking = !snapshot.paused && snapshot.mode === 'WALKING';
    const mounted = !snapshot.paused &&
      (snapshot.mode === 'DRIVING_CAR' || snapshot.mode === 'RIDING_BIKE');
    const [homeX, , homeZ] = this.home.pos;
    const atHome = Math.hypot(snapshot.playerX - homeX, snapshot.playerZ - homeZ) < 10;
    this.reticleEl.classList.toggle('hidden', !walking);
    this.objectiveEl.classList.toggle('hidden', !mounted && !walking);
    this.objectiveEl.textContent = this.objectiveText ?? (mounted
      ? atHome ? 'Home driveway · Park and exit to swap vehicles' : 'Follow the loop · Home is marked on the minimap'
      : snapshot.heldKey
      ? snapshot.heldKey === 'car' ? 'Head outside to the car' : 'Head outside to the scooter'
      : 'Find the key rack by the front door');

    if (!snapshot.paused && snapshot.prompt) {
      this.promptEl.textContent = snapshot.prompt;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }

    if (!snapshot.paused && snapshot.notice) {
      this.noticeEl.textContent = snapshot.notice;
      this.noticeEl.classList.remove('hidden');
    } else {
      this.noticeEl.classList.add('hidden');
    }

    const driving = snapshot.mode === 'DRIVING_CAR' || snapshot.mode === 'RIDING_BIKE';
    this.speedCardEl.classList.toggle('hidden', !driving);
    if (driving) {
      this.speedValueEl.textContent = String(Math.round(snapshot.speedKmh));
      const topKmh = CONFIG[snapshot.mode === 'DRIVING_CAR' ? 'car' : 'bike'].maxSpeed * 3.6;
      const frac = Math.min(1, Math.abs(snapshot.speedKmh) / topKmh);
      this.gaugeEl.style.strokeDasharray = `${(frac * GAUGE_LEN).toFixed(1)} 999`;
      this.gaugeEl.classList.toggle('hot', frac > 0.85);
      this.camLabelEl.textContent =
        snapshot.cameraView === 'chase' ? 'Chase Cam [C]' : 'First-Person [C]';
    }

    this.drawMinimap(snapshot);
  }

  private drawMinimap(data: HudSnapshot): void {
    const ctx = this.minimapCtx;
    const w = 140;
    const h = 140;

    // Zoom in smoothly when indoors so desk, key hook & doorway markers stay readable
    const rects = this.houseRects;
    const onFoot = data.mode !== 'DRIVING_CAR' && data.mode !== 'RIDING_BIKE';
    const indoors = onFoot && rects.some(
      (rect) => data.playerX >= rect.minX && data.playerX <= rect.maxX &&
        data.playerZ >= rect.minZ && data.playerZ <= rect.maxZ
    );
    const targetSpan = indoors ? 42 : 165;
    this.minimapSpan += (targetSpan - this.minimapSpan) * 0.14;
    const worldSpan = this.minimapSpan;

    const hMinX = Math.min(...rects.map((r) => r.minX));
    const hMaxX = Math.max(...rects.map((r) => r.maxX));
    const hMinZ = Math.min(...rects.map((r) => r.minZ));
    const hMaxZ = Math.max(...rects.map((r) => r.maxZ));

    // Indoors: centre on the house. Outdoors: fixed view of the whole road loop.
    const focusX = indoors ? (hMinX + hMaxX) / 2 : 0;
    const focusZ = indoors ? (hMinZ + hMaxZ) / 2 : -12;
    const toX = (wx: number) => w / 2 + ((wx - focusX) / worldSpan) * w;
    const toY = (wz: number) => h / 2 + ((wz - focusZ) / worldSpan) * h;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#537e47';
    ctx.fillRect(0, 0, w, h);

    // Coastal sea edge on west
    ctx.fillStyle = '#2b82a8';
    ctx.fillRect(0, 0, Math.max(0, toX(CONFIG.world.oceanEdgeX)), h);

    // Road loop
    const { roadCenterSouthZ, roadCenterNorthZ, roadCenterEastX, roadCenterWestX, roadWidth } =
      CONFIG.neighborhood;
    const rw = Math.max(2, (roadWidth / worldSpan) * w);
    ctx.strokeStyle = '#3c424a';
    ctx.lineWidth = rw;
    ctx.strokeRect(
      toX(roadCenterWestX),
      toY(roadCenterNorthZ),
      toX(roadCenterEastX) - toX(roadCenterWestX),
      toY(roadCenterSouthZ) - toY(roadCenterNorthZ)
    );

    // Driveway: from the house front to the south road
    ctx.fillStyle = '#a9a296';
    ctx.fillRect(toX(hMinX + 0.2), toY(hMaxZ), toX(hMaxX - 0.2) - toX(hMinX + 0.2), toY(roadCenterSouthZ) - toY(hMaxZ));

    // House footprint, one rectangle per room (and porch)
    ctx.fillStyle = '#b34b32';
    for (const r of rects) {
      ctx.fillRect(toX(r.minX), toY(r.minZ), toX(r.maxX) - toX(r.minX), toY(r.maxZ) - toY(r.minZ));
    }

    // Mark the entrance so both vehicles can find the same driveway.
    const homeX = toX(this.home.pos[0]);
    const homeY = toY(this.home.pos[2]);
    ctx.fillStyle = '#ffe4a1';
    ctx.strokeStyle = '#293530';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(homeX, homeY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold 9px system-ui';
    ctx.strokeText('HOME', homeX + 7, homeY + 3);
    ctx.fillText('HOME', homeX + 7, homeY + 3);

    // Landmark labels (outdoors only; indoors the map zooms to the house)
    if (!indoors) {
      ctx.font = '600 8px system-ui';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(20, 30, 28, 0.85)';
      ctx.fillStyle = '#f7f1df';
      for (const l of LANDMARKS) {
        const lx = Math.min(w - 4, Math.max(4, toX(l.x)));
        const ly = toY(l.z);
        ctx.beginPath();
        ctx.arc(lx, ly, 2, 0, Math.PI * 2);
        ctx.fill();
        const tw = ctx.measureText(l.label).width;
        const tx = Math.min(w - tw - 2, Math.max(2, lx - tw / 2));
        ctx.strokeText(l.label, tx, ly - 4);
        ctx.fillText(l.label, tx, ly - 4);
      }
    }

    // Car dot (red)
    ctx.fillStyle = '#ef473a';
    ctx.beginPath();
    ctx.arc(toX(data.carPos.x), toY(data.carPos.z), 4.0, 0, Math.PI * 2);
    ctx.fill();

    // Bike dot (blue)
    ctx.fillStyle = '#3b9eff';
    ctx.beginPath();
    ctx.arc(toX(data.bikePos.x), toY(data.bikePos.z), 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Player directional chevron
    const px = toX(data.playerX);
    const py = toY(data.playerZ);
    const angle = Math.atan2(-Math.cos(data.playerYaw), -Math.sin(data.playerYaw));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -3.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
