# AGENTS.md

## Project and working agreements

Enna Dina In Kudla is a 3D browser game about starting at your computer, choosing a vehicle, and exploring your neighborhood. The current demo uses a placeholder house and a road loop. See [FINAL_PLAN.md](FINAL_PLAN.md) for the agreed gameplay rules, shared TypeScript contracts, and browser acceptance checks.

This backlog is a review draft. Track each item as **verified**, **needs review**, **waiting for assets**, or **later** as evidence and owner decisions come in. The letters are reference IDs. Work in milestone order and use the owner’s feedback to prioritize within a milestone. Work already present in the tree stays in place while it is reviewed.

- **Codex agent 1 · UI & Storyboard** drafts the scenes with the project owner and owns `src/ui/*`, including the HUD, prompts, minimap presentation, and pause screens. Coordinate new state or input needs with Core.
- **Claude agent 2 · Core Gameplay** owns gameplay wiring, shared contracts, the player, items, vehicles, world simulation, and scaffold configuration. Coordinate shared interface changes with UI and QA before implementing them.
- **Claude agent 1 · World & Assets** owns the house and neighborhood layouts, physical scenery, and reference-based visual assets.
- **Codex agent 2 · QA** owns browser playthroughs, reproduction steps, regression checks, and release verification. Route gameplay and UI fixes to the respective owner. Keep automated checks separate from feature code when practical.
- Coordinate overlapping edits before taking a task. Before handing off, run `npm run build` and `git diff --check`, then report the browser path tested and any remaining issues.
- Run `npm run dev` for local review.

## A–Z worklist

| ID | Work item | Lead | Milestone and completion check |
| --- | --- | --- | --- |
| A | Record the owner’s demo feedback | QA | M2. Capture what felt good, what needs adjustment, and whether the owner completed the swap. |
| B | Verify the browser build | Core Gameplay | M2. Production build succeeds and the game opens in a fresh Chrome or Edge session. |
| C | Refine third-person camera feel | Core Gameplay | M2. Check mouse direction, speed, pitch, and wall clearance at the desk, hallway, doorway, and driveway. |
| D | Verify the seated opening | Core Gameplay | M2. Play starts at the monitor and E or Space transitions cleanly to walking. |
| E | Verify keyboard and mouse behavior | Core Gameplay | M2. Walking follows camera heading. Pointer lock and click-and-drag both work. Pause, focus loss, and reset clear held inputs. |
| F | Review the placeholder house route | World & Assets | M2. The path from the desk to the key rack, front door, and driveway is readable and unobstructed. |
| G | Verify key selection and swapping | Core Gameplay | M2. Red car and blue bike keys have distinct prompts. Taking one returns the other to its hook. |
| H | Review HUD and interaction prompts | UI | M2. Players can identify the held key, next action, speed, and available camera controls. |
| I | Verify vehicle entry and exit | Core Gameplay | M2. Matching keys allow mounting. Speed and clearance rules prevent unsafe exits and show actionable prompts. |
| J | Tune car handling from feedback | Core Gameplay | M2. Acceleration, braking, reverse, and turning feel controllable around the full loop and driveway. |
| K | Tune scooter handling from feedback | Core Gameplay | M2. The scooter (the `bike` id) steers more tightly than the car, leans only gently, and stays controllable at low speed. |
| L | Verify the neighborhood loop | Core Gameplay | M2. Both vehicles can complete a lap and reach the driveway without catching on scenery or leaving the playable ground. |
| M | Verify the minimap and HOME marker | UI | M2. The map makes the road loop and return route easy to follow in either vehicle. |
| N | Test return home and swap | QA | M2. Start with each vehicle in a fresh run, complete the loop, return home, switch keys, and drive the other vehicle without reloading. |
| O | Review existing atmosphere and street activity | Core Gameplay + UI + QA | M2 review. Check the contributors’ current lighting, sound, and street-life work. Confirm what belongs in the reviewed demo before expanding it. |
| P | Review performance and supported devices | Core Gameplay | M2. Record the target browsers and devices and check for browser errors, input lag, and noticeable frame drops. |
| Q | Sign off on the placeholder demo | Project owner | M2. Review the fixes and approve the demo scope before the real-house milestone. |
| R | Gather house references | Project owner | M3. Supply a desk-to-parking walkthrough and identify rooms, entrances, and details to include. |
| S | Rebuild the house layout from references | World & Assets | M3. Model the approved route and rooms, with usable collisions and doors. |
| T | Retest the house swap | Core Gameplay + QA | M3. Verify the desk, hook, doorway, driveway, and camera using the new layout. |
| U | Gather vehicle and character references | Project owner | M4 planning. Agree on how closely the player, car, and bike should resemble their real counterparts and gather approved reference photos. |
| V | Define the first real neighborhood loop | Project owner + Core Gameplay | M4. Choose an area, route, map boundary, and recognizable landmarks. |
| W | Build the real neighborhood and Kudla details | World & Assets | M4. Integrate the planned road data and model approved landmarks and local visual details. |
| X | Personalize the character and vehicles | Core Gameplay | M4 planning. Build the approved look and verify character and vehicle animations after the asset swap. |
| Y | Add the friend’s house and borrowed car | Core Gameplay | M4. Implement the approved visit and borrowing flow, then verify that the borrowed car is drivable. |
| Z | Review and share the next playable version | Project owner + QA | After the chosen milestone. Agree on who can play the build, where it will run, and what is ready to share. |

## Storyboard and real-world resemblance

Use the local storyboard and QA notes for the route, dimensions, and acceptance checks. Both keys stay on the desk for this pass. Claude owns the world blockout and gameplay integration. Codex owns the storyboard, UI, and QA for this route.

**First assignment:** Capture the real route from the seated desk view to the parking spot. UI & Storyboard turns the walkthrough into scene beats. World & Assets maps room connections, doorways, and parking from the same reference. Core Gameplay identifies the existing interactions that fit those beats. QA verifies the route against the approved storyboard.

**Storyboard owner:** The project owner directs the scenes and approves their resemblance to real life. UI drafts the storyboard and player-facing cues. Core Gameplay implements the sequence and triggers. QA compares the playable version with the approved storyboard and reference footage.

Storyboard beats to review together:

1. At the computer. Match the room, desk setup, character, and the view when the game opens.
2. Stand up and leave. Match the walk through the house, key location, front door, and parking layout.
3. Drive or ride. Recreate the vehicle silhouettes, familiar turns, and recognizable neighborhood landmarks.
4. Return home or visit a friend. Confirm the arrival, parking, and borrowed-car sequence. The friend visit and borrowing stay in M4.

**Living world owner:** Core Gameplay owns traffic, pedestrians, time of day, and other runtime systems. The **World & Assets** agent owns environment layouts, landmarks, and modeled assets. Core integrates the world systems, UI communicates what the player can do, and QA checks that the environment behaves as expected.

**Reference checklist:** Gather a desk-to-parking walkthrough, a rough floor plan or key measurements, approved player and vehicle references, and a short route sketch or street video. For a real street segment, mark the distinctive turns and buildings and describe the traffic, people, sounds, and time of day you want it to feel like. Use a single representative street to agree on the level of resemblance and activity before building out the rest of the neighborhood. The existing street-life work is available for review under item O.

## Owner answers (29 Dec 2026)

The owner played the demo and answered the questions below. These decisions set the targets for M2 polish.

**Next build: polish the current demo first** (house placeholder and road loop), keep the street life, then do the real house (M3). Audience for the next build: **only the owner and the agents**, private.

**Devices:** Windows PC in Chrome or Edge with keyboard and mouse, **and iPhone / iPad in Safari**. The iPhone/iPad target needs touch controls; see the new item below.

**What feels off, and the fix direction:**

| Area | Owner said | Fix direction | Item | Lead |
| --- | --- | --- | --- | --- |
| Mouse look | Too fast | Lower walking and seated look sensitivity; keep pointer lock and drag fallback. | C, E | Core Gameplay |
| Walking camera | Too close | Pull the follow camera further back, keeping wall clearance. | C | Core Gameplay |
| Car and scooter chase camera | Not right | Steadier chase camera with less swing; recheck height and distance for the Jimny and the scooter. | C | Core Gameplay |
| Vehicle speed | Too fast | Lower top speed and acceleration for both vehicles to suit the small loop. | J, K | Core Gameplay |
| Turning | Too twitchy | Slower steering response and less turn rate at speed for both vehicles. | J, K | Core Gameplay |
| Scooter lean | Leans too much | Reduce the lean; it is a family scooter, not a racing bike. | K | Core Gameplay |
| Keys | Hard to find and pick | Make the hook easier to spot and target; clearer prompt for each key. | G, H | Core Gameplay + UI |
| Way out of the house | Unclear | Make the route from the desk to the front door and driveway obvious (lighting, open path, a cue). | F, H | World & Assets + UI |
| Getting in and out | Unclear | Clearer enter and exit prompts, including why an exit is refused. | I, H | Core Gameplay + UI |
| Way home | Hard to find | Make HOME and the route back easy to follow on the minimap. | M | UI |

**New item: touch controls (M2, UI + Core Gameplay).** On iPhone and iPad, show an on-screen joystick, look by dragging, and buttons for interact, exit, handbrake, camera and horn. Done when the whole V1 acceptance run can be played in iPad Safari.

**Look and resemblance (U, X):** **stylized but recognisable.** Keep the low-poly style and match the owner's real skin tone, hair, beard, glasses, height and usual clothes from a photo. Vehicles are already decided: the owner's **Ather Rizta scooter in red and white**, and a **Suzuki Jimny 5-door in kinetic yellow** with a black roof. Use the owner's real vehicles' shapes and colours, but no brand logos.

**Real house (R–T):** Work from the owner-provided walkthrough and stills in the local-only `reference/` folder. Keep the raw references, identifying imagery, and exact home location out of the public repository. Both vehicle keys are on the desk for this pass. Use the local storyboard and QA notes for the detailed route and acceptance checks.

**Real neighbourhood (V, W):** map **the owner's street and nearby area** from OpenStreetMap, 10 km radius in phases, with buildings, real elevation, owner-named landmarks and a soft wall at the edge. See [MAP_PLAN.md](MAP_PLAN.md). The map data and centre point stay local and gitignored; the location is in the local-only `reference/README.md`.

**Friend's car (Y):** walk up to the friend and press E, and **the friend hands over the car keys**. This is M4 and needs a friend character and a third key and vehicle.

**Still open:** which browser and device to test the iPad build on, and the photos for the character look.

## Questions for the project owner

1. **A, C, J, K, N.** How did the camera, car, and bike feel? Did you complete the same-session swap? For any issue, what were you doing and what did you expect to happen?
2. **D–I, M.** Was any part of the opening unclear or frustrating? Consider standing up, navigating the house, targeting a key, finding the vehicle, exiting, and finding home.
3. **O–Q.** What should the next demo prioritize? Should traffic, pedestrians, day/night, and ambient sound be in that build or wait until after the real house? Which browsers and devices matter first?
4. **R–T.** Which rooms and details should the real house include? Where are the desk, keys, front door, and parking in relation to each other? Are there areas you want represented generically?
5. **U, X.** Should the character, car, and bike closely match you and your vehicles or use stylized versions? Which features should be recognizable?
6. **V, W.** Which area and first driving loop should we map? Which turns, landmarks, and Kudla details matter most? A rough sketch or area name works for planning.
7. **Y.** How should borrowing work when you arrive at your friend’s house? Should the friend hand over the keys, or should the game use another interaction? Which house and car details can we use?
8. **Z.** Is the next playable build for you and the agents, a private group, or public release? Is there a target date or another priority we should plan around?
