# Codex plan for Enna Dina in Kudla

## Playable demo

Start seated at a computer in a furnished placeholder house. Stand up, walk to the entryway and pick up the car or motorcycle keys. Both vehicles are parked outside. Walk to the matching vehicle, get in or mount it, and drive a short neighborhood loop. Return home, exit, and try the other vehicle in the same session.

Use a third-person 3D view, WASD to walk or drive, mouse to look, and E to interact. Show context-sensitive prompts at the chair, key rack, and vehicles. Give the car wider turns and the motorcycle tighter turns. Build the placeholder house and road loop so their layouts can be replaced when the reference footage arrives.

## Multi-agent workstreams

| Workstream | Scope |
|---|---|
| Player and interactions | Seated opening, walking, camera, key selection, and prompts |
| House and neighborhood | Interior, driveway, road loop, and collision geometry |
| Vehicles | Car and motorcycle handling, mounting and exiting, and driving camera |
| Integration and testing | Shared interfaces, browser build, and playthroughs with both vehicles |

Agree on scene scale, input bindings, and the handoff between walking and driving before splitting implementation. Begin coding after the concept is finalized.

## Acceptance check

From a fresh browser session, stand up from the computer, choose either vehicle, drive the loop, return home, and switch vehicles without reloading. Repeat with the other vehicle as the first choice.
