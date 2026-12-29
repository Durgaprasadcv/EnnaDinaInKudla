# Friends playtest and deployment plan

Deployment follows UI review, gameplay QA, and owner approval of the build to share. The first release is a keyboard-and-mouse desktop browser playtest. The owner can decide whether phone controls belong in a later release.

## What friends should recognize

Keep the desk opening, the courtyard arrival, the feel of the Jimny and scooter, the order of familiar turns, and recognizable neighborhood cues. Review the public version separately from the local reference build. Change the immediate home-to-road connection as needed so the familiar drive cannot be used to trace the exact home. Use generic house numbers, plates, personal names, and private interiors. Keep walkthrough footage, source photos, detailed local house documents, and exact location data out of the build and the public repository. Review the compiled output as well as what the game displays.

## Release sequence

| Step | Owner | Completion check |
| --- | --- | --- |
| Review the player experience | Codex UI | A first-time player can find both desk keys, reach parking, switch vehicles, and understand the optional friend interaction. |
| Review the scenes and assets for sharing | Project owner + Claude | Approve the details that make the drive recognizable. Review the house approach, labels, map data, and any third-party assets for what can be shared. |
| Choose a release commit | Project owner + Core Gameplay | Identify the exact commit and decide whether the friend-car feature is included. Keep the current local build available for comparison. |
| Verify the production build | Codex QA | Run `npm ci` from the release checkout, then `npm run build` and `npm run check:route`. Serve `dist/` locally and test the production build in Chrome or Edge. Verify both desk keys, stairs, a full loop with each vehicle, parking, and switching without reload. Test the friend flow if included. |
| Inspect the artifact | Codex QA + Core Gameplay | Review the files in `dist/` and the built JavaScript for reference media, addresses, exact home coordinates, identifying imagery, and detailed private notes. The current Vite configuration emits source maps. Omit them from the public artifact and verify the result. |
| Publish the approved artifact | Project owner + deployment owner | For a public link, use GitHub Pages with a manually triggered GitHub Actions workflow that builds the approved release and deploys only `dist/`. For an invite-only first round, use a host with access controls enabled and verify that a signed-out browser is denied. |
| Smoke-test the shared link | Codex QA | Check HTTPS, asset loading under the deployed path, the click-to-play screen, controls, and a complete desk-to-vehicle path from a fresh browser session. Record the deployed commit. Keep the last approved artifact available for rollback. |

Use the host-provided URL first. Add a custom domain later if the owner wants one. Publish after the owner approves the audience, visual masking, and release commit.

[Vite static deployment guide](https://vite.dev/guide/static-deploy)

## Invite-only full-map site (owner's choice, 29 Dec 2026)

The full 10 km map is centred on the owner's home, so it is published only behind a login. The public site keeps the
map-free build.

| Site | Build | Who can open it |
| --- | --- | --- |
| `enna-dina-in-kudla.pages.dev` | `npm run build` (no map) | Anyone with the link |
| `enna-dina-in-kudla-full.pages.dev` | `npm run build:full` (adds the baked map tiles, never the raw downloads) | Only emails on the Cloudflare Access list |

Rules:
- Set up the Access login before the full map is ever uploaded: first publish the map-free build to the `-full`
  project, protect it, check that a private browser window gets the login page, then publish `build:full`.
- Protect both `enna-dina-in-kudla-full.pages.dev` and `*.enna-dina-in-kudla-full.pages.dev` (every upload also gets its
  own preview address).
- `npm run build` always empties `dist/`, so run it right before publishing the public site; never publish a
  `build:full` output there.
