import type { Anchor, FloorRect, GameMode, HudSnapshot } from '../core/types';
import { CONFIG } from '../core/config';
import { LANDMARKS } from '../world/streetLife';
import { tourDestination, type TourLeg } from '../world/driveTour';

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
  DRIVING_CAR: 'W/S: Gas/Brake  •  A/D: Steer  •  Space: Handbrake  •  C: Camera  •  H: Horn  •  Z/X: Indicators  •  E/F: Exit',
  RIDING_BIKE: 'W/S: Gas/Brake  •  A/D: Steer  •  Space: Handbrake  •  C: Camera  •  H: Horn  •  Z/X: Indicators  •  E/F: Exit',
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
  private readonly tourToggle: HTMLInputElement;
  private minimapCtx: CanvasRenderingContext2D;
  private northEl: HTMLElement;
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
          <div class="minimap-heading"><span>Neighborhood</span><span aria-hidden="true">N <span class="north-arrow" id="hud-north">↑</span></span></div>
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
            <label class="tour-toggle"><input id="kudla-tour-toggle" type="checkbox" checked> Show the Kudla drive guide</label>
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
              <kbd>Z X</kbd><span>Left / right indicator</span>
              <kbd>G</kbd><span>Friend in / out when stopped</span>
              <kbd>Enter</kbd><span>Chat</span>
              <kbd>T</kbd><span>Time of day</span>
              <kbd>M</kbd><span data-sound>Sound: </span>
              <kbd>Esc</kbd><span>Pause</span>
              <kbd>R</kbd><span>Start over at your desk</span>
              </div>
            </details>
            <details class="pause-details">
              <summary>Visit a friend</summary>
              <p>Turn off the Kudla drive guide, then follow the green <b class="friend">Friend</b> marker. Park, get out, and press <kbd>E</kbd> at your friend to borrow the XEV 9S. Talk to your friend again to return the key.</p>
            </details>
            <details class="pause-details together" id="together" hidden>
              <summary>Play together</summary>
              <p id="together-text" role="status"></p>
              <div class="together-row">
                <select id="together-who" aria-label="Who you are inviting">
                  <option value="xev">Friend with the XEV 9S</option>
                  <option value="venue">Friend with the Venue</option>
                </select>
              </div>
              <div class="together-row">
                <input id="together-name" type="text" maxlength="16" autocomplete="off" aria-label="Your name, shown to your friend" placeholder="Your name">
                <button type="button" id="together-go"></button>
              </div>
              <input id="together-link" type="text" readonly aria-label="Invite link" hidden>
              <p>Your friend starts at their own house, with their own car. Only someone with your link can join, one friend at a time, and you see each other walk and drive. Walk up to their stopped car or scooter and press <kbd>E</kbd> to ride with them. You share the time of day and the rain, and hear each other's horn. Press <kbd>Enter</kbd> to type to each other; on a phone, tap <b>Chat</b>. Your name, messages and place in the game are passed on, not kept.</p>
            </details>
            <details class="pause-details teach-help">
              <summary>Teach Tulu</summary>
              <p>When you chat with someone, type a Tulu sentence with its meaning in square brackets:<br><b>Doora povondullar [where are you going]</b></p>
              <p>They answer, and everyone in your game remembers it. Next time, type it without the meaning.</p>
              <p>Did they say it wrong? Tap <b>Fix</b> under their answer, correct it and send.</p>
              <p>Type <b>teach:</b> to see what you taught. Teach a sentence again to correct it or to add another meaning, or type <b>forget: Doora povondullar</b> to remove it. Your sentences stay in this browser and are sent with your chat messages.</p>
              <p>Tap <b>Share with everyone</b> to offer a sentence to all players. It is checked first, without your name. Leave out names and private details. Bad words are not accepted.</p>
              <p>Mistake in a shared sentence? Until it is approved, any player can remove it with <b>forget:</b> and share it again. Approved ones stay.</p>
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
    this.tourToggle = root.querySelector('#kudla-tour-toggle')!;
    const mini = root.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = mini.getContext('2d')!;
    this.northEl = root.querySelector('#hud-north')!;

    // Keep native keyboard controls on the button and expandable help.
    this.pauseOverlayEl.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.stopPropagation();
    });
    this.pauseCtaEl.addEventListener('click', (event) => {
      event.stopPropagation();
      onResumeClick();
    });
  }

  private other: { x: number; z: number; name: string } | null = null;
  /** The other player on the small map, when playing together. */
  setOther(other: { x: number; z: number; name: string } | null): void {
    this.other = other;
  }

  private tour: TourLeg | null = null;

  get tourEnabled(): boolean {
    return this.tourToggle.checked;
  }

  setTour(leg: TourLeg | null): void {
    this.tour = leg;
  }

  private realMap: { roads: ReadonlyArray<{ w: number; p: number[] }>; route: readonly number[]; friend: readonly number[] } | null = null;
  /** Draw the owner's real streets on the minimap instead of the practice loop. */
  setRealMap(roads: ReadonlyArray<{ w: number; p: number[] }>, route: readonly number[], friend: readonly number[], yawDeg = 0,
    sea?: { cell: number; n: number; bits: string }): void {
    this.realMap = { roads, route, friend };
    this.sea = sea ? { picture: seaPicture(sea), half: (sea.n * sea.cell) / 2 } : null;
    this.nearRoads = null;
    this.northEl.style.transform = `rotate(${yawDeg}deg)`;
    const credit = document.createElement('div');
    credit.className = 'map-credit';
    credit.textContent = 'Map data © OpenStreetMap contributors. Buildings: VIDA, Google, Microsoft (ODbL)';
    this.pauseOverlayEl.querySelector('.pause-card')?.append(credit); // required by the map licence
  }

  private nearRoads: { x: number; z: number; roads: ReadonlyArray<{ w: number; p: number[] }> } | null = null;
  /** The real map's sea, drawn once into a small picture; `half` is half its width in metres, centred on home. */
  private sea: { picture: HTMLCanvasElement; half: number } | null = null;

  private drawRealRoads(ctx: CanvasRenderingContext2D, toX: (x: number) => number, toY: (z: number) => number, size: number, at: HudSnapshot): void {
    // The map holds thousands of roads: keep a short list of those around, and renew it every 150 m
    if (!this.nearRoads || Math.hypot(this.nearRoads.x - at.playerX, this.nearRoads.z - at.playerZ) > 150) {
      const close = (p: number[]): boolean => {
        for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i] - at.playerX) < 600 && Math.abs(p[i + 1] - at.playerZ) < 600) return true;
        return false;
      };
      this.nearRoads = { x: at.playerX, z: at.playerZ, roads: this.realMap!.roads.filter((road) => close(road.p)) };
    }
    const line = (p: readonly number[], step: number, width: number, color: string): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let drawing = false;
      for (let i = 0; i + step <= p.length; i += step) {
        const x = toX(p[i]), y = toY(p[i + step - 1]);
        if (x < -size || x > size * 2 || y < -size || y > size * 2) { drawing = false; continue; }
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
      ctx.stroke();
    };
    for (const r of this.nearRoads.roads) line(r.p, 2, r.w >= 7 ? 2.6 : 1.5, '#1f2c32');
    if (!this.tour) line(this.realMap!.route, 3, 2, '#9af3a0');
  }

  private clockEl?: HTMLElement;
  private objectiveText: string | null = null;
  /** Next-step line chosen by the game (it follows the guide marker); null falls back to the default. */
  setObjective(text: string | null): void {
    this.objectiveText = text;
  }

  /** Say in the menu which voice speaks Tulu, and how to get a better one. */
  setTuluVoice(voice: 'Kannada' | 'Hindi' | null): void {
    let note = document.getElementById('voice-note');
    if (!note) {
      note = document.createElement('div');
      note.id = 'voice-note';
      note.className = 'map-credit';
      this.pauseOverlayEl.querySelector('.pause-card')?.append(note);
    }
    const windows = /Windows/.test(navigator.userAgent);
    note.textContent = voice === 'Kannada' ? 'Tulu voice: Kannada'
      : `Tulu voice: ${voice ?? 'English only'}. ${windows ? 'Microsoft Edge has better Kannada voices' : 'It sounds better if your device has a Kannada voice'}`;
  }

  /** A saved game was picked up: the first screen says so. */
  welcomeBack = false;

  setClock(text: string, sky: '☀' | '☾' | '☂'): void {
    const label = `${sky} ${text}`;
    const el = (this.clockEl ??= document.getElementById('hud-clock')!);
    if (el.textContent !== label) el.textContent = label;
  }

  update(snapshot: HudSnapshot, hasStarted: boolean): void {
    const mode = snapshot.activity ?? MODE_LABELS[snapshot.mode];
    if (this.modeEl.textContent !== mode) this.modeEl.textContent = mode;
    const controls = CONTROL_HINTS[snapshot.mode];
    if (this.controlsEl.textContent !== controls) this.controlsEl.textContent = controls;

    const hasJimnyKey = snapshot.heldKeys.includes('car');
    const hasScooterKey = snapshot.heldKeys.includes('bike');
    const hasBothKeys = hasJimnyKey && hasScooterKey;
    const hasFriendKey = snapshot.heldKeys.includes('friend');
    const names = [hasJimnyKey && 'Jimny', hasScooterKey && 'Scooter', hasFriendKey && 'XEV 9S', snapshot.heldKeys.includes('venue') && 'Venue'].filter(Boolean);
    const keyText = names.length ? `${names.join(' + ')} keys` : 'No Keys';
    if (this.keyTextEl.textContent !== keyText) {
      this.keyDotsEl.children[0].classList.toggle('hidden', names.length > 0);
      this.keyDotsEl.children[1].classList.toggle('hidden', !hasJimnyKey);
      this.keyDotsEl.children[2].classList.toggle('hidden', !hasScooterKey);
      this.keyDotsEl.children[3].classList.toggle('hidden', !hasFriendKey && !snapshot.heldKeys.includes('venue'));
      this.keyTextEl.textContent = keyText;
    }

    // Pause / Click-to-play overlay
    const wasPaused = !this.pauseOverlayEl.classList.contains('hidden');
    this.pauseOverlayEl.classList.toggle('hidden', !snapshot.paused);
    if (snapshot.paused && !wasPaused) this.pauseCtaEl.focus({ preventScroll: true });
    if (snapshot.paused) {
      this.pauseSubtitleEl.textContent = hasStarted
        ? `Paused — ${MODE_LABELS[snapshot.mode]}`
        : this.welcomeBack ? 'Welcome back! Carry on where you left off.' : 'Start at your desk and take a drive around Kudla.';
      this.pauseCtaEl.textContent = hasStarted ? 'Resume' : this.welcomeBack ? 'Continue' : 'Play';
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
        : 'Drive around · Home is marked on the minimap'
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
    const real = this.realMap;
    const targetSpan = indoors ? 42 : real ? 520 : 165;
    this.minimapSpan += (targetSpan - this.minimapSpan) * 0.14;
    const worldSpan = this.minimapSpan;

    const hMinX = Math.min(...rects.map((r) => r.minX));
    const hMaxX = Math.max(...rects.map((r) => r.maxX));
    const hMinZ = Math.min(...rects.map((r) => r.minZ));
    const hMaxZ = Math.max(...rects.map((r) => r.maxZ));

    // Indoors: centre on the house. Outdoors: the whole road loop, or around you on the real map.
    const focusX = indoors ? (hMinX + hMaxX) / 2 : real ? data.playerX : 0;
    const focusZ = indoors ? (hMinZ + hMaxZ) / 2 : real ? data.playerZ : -12;
    const toX = (wx: number) => w / 2 + ((wx - focusX) / worldSpan) * w;
    const toY = (wz: number) => h / 2 + ((wz - focusZ) / worldSpan) * h;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#41594a';
    ctx.fillRect(0, 0, w, h);

    if (real && this.sea) {
      ctx.imageSmoothingEnabled = true; // soft coastline when scaled up
      ctx.drawImage(this.sea.picture, toX(-this.sea.half), toY(-this.sea.half), toX(this.sea.half) - toX(-this.sea.half), toY(this.sea.half) - toY(-this.sea.half));
    }
    if (real) this.drawRealRoads(ctx, toX, toY, w, data);
    else {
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
    }

    if (this.tour) {
      const { points } = this.tour;
      ctx.strokeStyle = '#f5cc7c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 3) {
        const x = toX(points[i]), z = toY(points[i + 2]);
        if (i === 0) ctx.moveTo(x, z);
        else ctx.lineTo(x, z);
      }
      ctx.stroke();
    }

    // House footprint, one rectangle per room (and porch)
    ctx.fillStyle = '#b57454';
    for (const r of rects) {
      ctx.fillRect(toX(r.minX), toY(r.minZ), toX(r.maxX) - toX(r.minX), toY(r.maxZ) - toY(r.minZ));
    }

    // Mark the entrance so both vehicles can find the same driveway.
    // Far from home on the real map, the marker waits at the edge in home's direction
    const homeX = Math.min(w - 6, Math.max(6, toX(this.home.pos[0])));
    const homeY = Math.min(h - 6, Math.max(6, toY(this.home.pos[2])));
    const homeLabelX = Math.min(w - 34, homeX + 7);
    const homeLabelY = Math.min(h - 4, homeY + (homeX + 7 > w - 34 ? 12 : 3));
    ctx.fillStyle = '#ffe4a1';
    ctx.strokeStyle = '#293530';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(homeX, homeY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold 9px system-ui';
    ctx.strokeText('HOME', homeLabelX, homeLabelY);
    ctx.fillText('HOME', homeLabelX, homeLabelY);

    // Landmark labels (outdoors only; indoors the map zooms to the house)
    if (!indoors) {
      const tour = this.tour;
      const places: Array<{ label: string; x: number; z: number; color?: string }> = (real ? [{ label: 'Friend', x: real.friend[0], z: real.friend[2] }] : LANDMARKS)
        .filter((l) => !tour?.name.startsWith(l.label)) // the drive's own marker replaces it
        .map((l) => (l.label === 'Friend' ? { ...l, color: '#9af3a0' } : l));
      if (tour && tour.name !== 'Home') places.push({ label: tour.name, ...tourDestination(tour), color: '#f5cc7c' });
      if (this.other) places.push({ label: this.other.name, x: this.other.x, z: this.other.z, color: '#ffb45e' });
      const taken = [{ x: homeLabelX, y: homeLabelY, w: 32 }]; // main labels never cover each other, even waiting at the same edge
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(20, 30, 28, 0.85)';
      for (const l of places) {
        ctx.font = l.color ? 'bold 9px system-ui' : '600 8px system-ui';
        ctx.fillStyle = l.color ?? '#f7f1df';
        const lx = Math.min(w - 4, Math.max(4, toX(l.x)));
        const ly = Math.min(h - 4, Math.max(10, toY(l.z)));
        ctx.beginPath();
        ctx.arc(lx, ly, l.color ? 4 : 2, 0, Math.PI * 2);
        if (l.color) ctx.stroke();
        ctx.fill();
        const tw = ctx.measureText(l.label).width;
        const tx = Math.min(w - tw - 2, Math.max(2, lx - tw / 2));
        let ty = Math.max(10, ly - 4);
        if (l.color) {
          const step = ly > h / 2 ? -11 : 11;
          while (taken.some((t) => Math.abs(t.y - ty) < 10 && tx < t.x + t.w + 2 && t.x < tx + tw + 2)) ty += step;
          taken.push({ x: tx, y: ty, w: tw });
        }
        ctx.strokeText(l.label, tx, ty);
        ctx.fillText(l.label, tx, ty);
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

/** The sea bits as a picture: one pixel per cell, sea blue, land see-through. */
function seaPicture(sea: { n: number; bits: string }): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = sea.n;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(sea.n, sea.n);
  const bits = Uint8Array.from(atob(sea.bits), (c) => c.charCodeAt(0));
  for (let i = 0; i < sea.n * sea.n; i++) {
    if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
    img.data.set([40, 87, 101, 255], i * 4); // the same blue as the practice loop's sea
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
