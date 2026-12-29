import type { Anchor, FloorRect, GameMode, HudSnapshot } from '../core/types';
import { CONFIG } from '../core/config';
import { LANDMARKS } from '../world/streetLife';

const GAUGE_LEN = 2 * Math.PI * 34 * 0.75; // 270° arc of the r=34 speed ring

const MODE_LABELS: Record<GameMode, string> = {
  SEATED_AT_DESK: 'At Computer Desk',
  RESTING: 'Resting',
  WALKING: 'On Foot',
  DRIVING_CAR: 'Driving Jimny',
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
  private keyDotsEl: HTMLElement;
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
              <span id="hud-key-dots" aria-hidden="true">
                <span class="key-dot"></span>
                <span class="key-dot car hidden"></span>
                <span class="key-dot bike hidden"></span>
                <span class="key-dot friend hidden"></span>
              </span>
              <span id="hud-key-text" role="status">No Keys</span>
            </span>
            <span class="badge" id="hud-clock"></span>
          </div>
        </div>
        <div class="look-hint hidden" id="hud-look-hint">Drag to look (mouse unlocked)</div>
      </div>

      <div class="hud-top-center">
        <div class="notice-toast hidden" id="hud-notice" role="status"></div>
      </div>

      <div class="hud-top-right">
        <div class="minimap-wrap">
          <div class="minimap-heading"><span>Neighborhood</span><span aria-hidden="true">N ↑</span></div>
          <canvas id="minimap-canvas" width="140" height="140" aria-label="Minimap with Home and Friend landmarks"></canvas>
        </div>
      </div>

      <div class="aim-reticle hidden" id="hud-reticle" aria-hidden="true"></div>
      <div class="hud-center-bottom">
        <div class="opening-objective hidden" id="hud-objective" role="status"></div>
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

      <div class="pause-overlay" id="hud-pause-overlay" role="dialog" aria-modal="true" aria-labelledby="hud-pause-title">
        <div class="pause-card">
          <h1 class="pause-title" id="hud-pause-title">Enna Dina In Kudla</h1>
          <div class="pause-subtitle" id="hud-pause-subtitle">Start at your desk and take a drive around Kudla.</div>
          <button type="button" class="pause-cta" id="hud-pause-cta">Play</button>
          <div class="how-to">
            <ol class="how-to-steps">
              <li><strong>Get up</strong><span>Press <kbd>E</kbd> to stand from your desk.</span></li>
              <li><strong>Take your keys</strong><span>Aim and press <kbd>E</kbd> to pick up the <b class="car">Jimny</b> or <b class="bike">scooter</b> key. Take both to swap outside.</span></li>
              <li><strong>Head downstairs</strong><span>Follow the guide to the courtyard. Press <kbd>E</kbd> by a vehicle to get in.</span></li>
            </ol>
            <details class="pause-details">
              <summary>Controls</summary>
            <div class="key-grid">
              <kbd>W A S D</kbd><span>Walk / drive</span>
              <kbd>Mouse</kbd><span>Look around</span>
              <kbd>E</kbd><span>Interact / enter / exit</span>
              <kbd>Shift</kbd><span>Sprint</span>
              <kbd>Space</kbd><span>Handbrake</span>
              <kbd>C</kbd><span>Camera view</span>
              <kbd>H</kbd><span>Horn</span>
              <kbd>G</kbd><span>Friend in / out when stopped</span>
              <kbd>T</kbd><span>Time of day</span>
              <kbd>M</kbd><span>Sound on / off</span>
              <kbd>Esc</kbd><span>Pause</span>
              <kbd>R</kbd><span>Back to desk</span>
              </div>
            </details>
            <details class="pause-details">
              <summary>Visit a friend</summary>
              <p>Follow the green <b class="friend">Friend</b> marker. Park, get out, and press <kbd>E</kbd> at your friend to borrow the XEV 9S. Talk to your friend again to return the key.</p>
            </details>
          </div>
        </div>
      </div>
    `;

    this.modeEl = root.querySelector('#hud-mode')!;
    this.keyDotsEl = root.querySelector('#hud-key-dots')!;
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

    // Keep native keyboard controls on the button and expandable help.
    this.pauseOverlayEl.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.stopPropagation();
    });
    this.pauseCtaEl.addEventListener('click', (event) => {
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

    const hasJimnyKey = snapshot.heldKeys.includes('car');
    const hasScooterKey = snapshot.heldKeys.includes('bike');
    const hasBothKeys = hasJimnyKey && hasScooterKey;
    const hasFriendKey = snapshot.heldKeys.includes('friend');
    const names = [hasJimnyKey && 'Jimny', hasScooterKey && 'Scooter', hasFriendKey && 'XEV 9S'].filter(Boolean);
    const keyText = names.length ? `${names.join(' + ')} keys` : 'No Keys';
    if (this.keyTextEl.textContent !== keyText) {
      this.keyDotsEl.children[0].classList.toggle('hidden', names.length > 0);
      this.keyDotsEl.children[1].classList.toggle('hidden', !hasJimnyKey);
      this.keyDotsEl.children[2].classList.toggle('hidden', !hasScooterKey);
      this.keyDotsEl.children[3].classList.toggle('hidden', !hasFriendKey);
      this.keyTextEl.textContent = keyText;
    }

    // Pause / Click-to-play overlay
    const wasPaused = !this.pauseOverlayEl.classList.contains('hidden');
    this.pauseOverlayEl.classList.toggle('hidden', !snapshot.paused);
    if (snapshot.paused && !wasPaused) this.pauseCtaEl.focus({ preventScroll: true });
    if (snapshot.paused) {
      this.pauseSubtitleEl.textContent = hasStarted
        ? `Paused — ${MODE_LABELS[snapshot.mode]}`
        : 'Start at your desk and take a drive around Kudla.';
      this.pauseCtaEl.textContent = hasStarted ? 'Resume' : 'Play';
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
    const objective = this.objectiveText ?? (mounted
      ? atHome
        ? hasBothKeys ? 'Park and get out to switch vehicles' : 'Park and get out at home'
        : 'Follow the loop · Home is marked on the minimap'
      : snapshot.heldKeys.length ? 'Head down to the courtyard' : 'Choose a key on your desk');
    if (this.objectiveEl.textContent !== objective) this.objectiveEl.textContent = objective;

    if (!snapshot.paused && snapshot.prompt) {
      if (this.promptEl.textContent !== snapshot.prompt) this.promptEl.textContent = snapshot.prompt;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }

    if (!snapshot.paused && snapshot.notice) {
      if (this.noticeEl.textContent !== snapshot.notice) this.noticeEl.textContent = snapshot.notice;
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
    ctx.fillStyle = '#41594a';
    ctx.fillRect(0, 0, w, h);

    // Coastal sea edge on west
    ctx.fillStyle = '#285765';
    ctx.fillRect(0, 0, Math.max(0, toX(CONFIG.world.oceanEdgeX)), h);

    // Road loop
    const { roadCenterSouthZ, roadCenterNorthZ, roadCenterEastX, roadCenterWestX, roadWidth } =
      CONFIG.neighborhood;
    const rw = Math.max(2, (roadWidth / worldSpan) * w);
    ctx.strokeStyle = '#26343a';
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
    ctx.fillStyle = '#b57454';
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
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(20, 30, 28, 0.85)';
      for (const l of LANDMARKS) {
        const isFriend = l.label === 'Friend';
        ctx.font = isFriend ? 'bold 9px system-ui' : '600 8px system-ui';
        ctx.fillStyle = isFriend ? '#9af3a0' : '#f7f1df';
        const lx = Math.min(w - 4, Math.max(4, toX(l.x)));
        const ly = toY(l.z);
        ctx.beginPath();
        ctx.arc(lx, ly, isFriend ? 4 : 2, 0, Math.PI * 2);
        if (isFriend) ctx.stroke();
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

    // Friend's car dot (white)
    ctx.fillStyle = '#f3f5f6';
    ctx.beginPath();
    ctx.arc(toX(data.friendCarPos.x), toY(data.friendCarPos.z), 3.6, 0, Math.PI * 2);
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
