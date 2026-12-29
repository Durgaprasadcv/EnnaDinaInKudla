# Plan Comparison: Antigravity vs Codex vs Claude

Sources: `antigravity_plan.md`, `codex_plan.md`, `claude_plan.md`.

## Side by side

| Topic | Antigravity | Codex | Claude |
|---|---|---|---|
| **What exists** | Detailed plan, no code | Short plan, no code | Plan + **working demo** (`claude_demo.html`) |
| **Tech stack** | Vite + TypeScript + Three.js (compared vs R3F, Godot, Unity) | Not named ("browser build") | Single HTML + Three.js now → Vite + TS when splitting |
| **Opening** | Seated, first-person at desk | Seated at computer | Seated, camera over your shoulder at desk |
| **Walking camera** | First-person + mouse look (pointer lock) | Third-person + mouse look | Third-person from above, no mouse, house has no roof |
| **Driving camera** | Chase cam, `C` toggles first-person | Third-person | Chase cam only |
| **Key location** | Open: desk or hook by door | Key rack at entryway | Hook inside front door |
| **Swap keys** | Yes | Yes (switch without reload) | Yes, taking one hangs the other back |
| **Sit back down** | Yes (E near chair) | No | No |
| **Car vs bike feel** | Detailed table (accel, speed, turning, lean, cam) | Car wider turns, bike tighter | Car steadier, bike faster + leans, closer cam |
| **Exit vehicle** | E or F when slow | E | E when slow (under ~15 km/h) |
| **World** | Kudla-inspired road loop | Short neighbourhood loop | 9×9-block random city with minimap |
| **Real house later** | `houseLayout.ts` data spec, fully typed, plus a filming tip | "Replaceable layout" | Adopts Antigravity's `houseLayout.ts` idea |
| **Real neighbourhood** | Not covered | Not covered | OpenStreetMap (Google Street View can't legally be used) |
| **Multi-agent split** | 5 agents, folder ownership, conflict rules | 4 workstreams | One agent splits the demo into modules, then parallel |
| **When to split** | After contracts are locked in `src/core` | After scale, inputs, handoff are agreed | After you've played the demo and fixed the feel |
| **Testing** | Milestone M2 playtest | **Clear acceptance check** (both vehicles first, no reload) | Played in a browser |
| **Kudla flavour** | Open question (palms, laterite, tiled roofs) | Only in the name | Planned for M3 |

## Each plan's best part
- **Antigravity:** project structure, agent ownership rules, and the `houseLayout.ts` spec. It's the strongest blueprint for multi-agent work.
- **Codex:** the acceptance check. It's the clearest "done" test of the three.
- **Claude:** you can play it today, and it has the OpenStreetMap route to your real neighbourhood.

## Decisions for you
1. **Walking camera:** first-person (more immersive, needs mouse) or third-person from above (simpler, see the whole house)?
2. **World for V1:** small road loop, or the bigger city grid already in the demo?
3. **Starting code:** build fresh from the Antigravity structure, or split `claude_demo.html` into that structure?
4. **Keep "sit back down at the desk"?** Only Antigravity has it.
