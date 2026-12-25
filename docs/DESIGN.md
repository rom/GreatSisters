# GreatSisters – design and architecture

GreatSisters is a side-scrolling platform game for the browser with a small
Go server. This document describes how it is built: the parts, how they talk
to each other, and why they are made the way they are.

- [Goals](#goals)
- [Overview](#overview)
- [Repository layout](#repository-layout)
- [The server](#the-server)
- [The front-end](#the-front-end)
  - [Modules](#modules)
  - [Main loop and screens](#main-loop-and-screens)
  - [Game engine](#game-engine)
  - [Levels](#levels)
  - [Graphics](#graphics)
  - [The 3D view](#the-3d-view)
  - [Film sequences](#film-sequences)
  - [Music and sound](#music-and-sound)
  - [Input](#input)
  - [Languages](#languages)
  - [Settings and progress](#settings-and-progress)
  - [Demo mode](#demo-mode)
  - [Responsive layout](#responsive-layout)
- [Arcade launcher integration](#arcade-launcher-integration)
- [Testing](#testing)

## Goals

- **Looks and feel.** Detailed, smoothly animated characters, layered
  parallax worlds, particles and film sequences, sharp on a phone and on a
  4K TV alike, in real-time 3D or in classic 2D.
- **One small, safe program.** A single static binary with everything
  embedded, no database, and a server that confines itself on Linux
  (see [SECURITY.md](SECURITY.md)).
- **No build step.** The front-end is plain ES modules. Edit a file, reload
  the browser.
- **Original content.** Every picture and 3D model is built in code and
  every tune is composed in code, so there are no asset files. The only
  third-party code is three.js (MIT), vendored for the 3D view.

## Overview

```
 Browser                                           greatsisters (Go)
┌──────────────────────────────────────────┐      ┌───────────────────────────────┐
│ index.html + css/style.css               │ GET  │ static files (embedded         │
│ js/main.js  screens, loop, runs          │─────▶│ web/public, gzip, caching,     │
│  ├ game.js     engine (physics, AI, HUD) │      │ CSP & security headers)        │
│  ├ levels.js   40 generated levels       │      │                               │
│  ├ art/*.js    sisters, creatures, world │ JSON │ /api/config   client defaults │
│  ├ three3d/*.js 3D view (three.js, WebGL)│      │                               │
│  ├ cutscenes.js intro and ending films   │◀────▶│ /api/highscores GET + POST    │
│  ├ audio.js    composer + synthesizer    │      │ /api/health                   │
│  ├ demo.js     attract-mode pilot        │      │                               │
│  ├ input.js    keys, pads, touch         │      │ highscores.json (atomic write)│
│  ├ i18n.js     English / Swedish         │      │ Landlock · seccomp · caps     │
│  └ settings.js localStorage              │      └───────────────────────────────┘
└──────────────────────────────────────────┘
```

The game runs entirely in the browser. The server delivers the files,
hands out the configured defaults (language, difficulty, variant, view,
demo idle time, launcher URL) and keeps the top-10 tables. Without the server, for
example from `python3 -m http.server` in `web/public`, the game still runs;
only the shared top 10 is missing.

## Repository layout

| Path | Contents |
|------|----------|
| `cmd/greatsisters/` | `main`: flags, logging, hardening, start-up and shutdown |
| `internal/config/` | options table, defaults, YAML/JSON file, `GREATSISTERS_*` environment, flags, validation |
| `internal/server/` | HTTP handlers, middleware (headers, gzip, limits), TLS reload, HTTP→HTTPS redirect, ACME webroot |
| `internal/highscores/` | score validation, plausibility checks, tables, persistence |
| `internal/ratelimit/`, `internal/clientip/` | token bucket per client; client address behind trusted proxies |
| `internal/harden/` | Landlock, seccomp-bpf, no_new_privs, capability and root checks |
| `internal/static/` | static file server with precompressed `.gz` and cache headers |
| `web/embed.go` | `//go:embed all:public` |
| `web/public/` | the game: `index.html`, `css/`, `js/`, `img/`, `manifest.webmanifest`; `dev/gallery.html` shows every sprite |
| `configs/` | annotated example configuration |
| `deploy/` | systemd units, SELinux module, AppArmor profile, nginx site, arcade launcher entry and cover |
| `scripts/` | certificates (self-signed, Let's Encrypt), installer, README screenshots |
| `docs/` | this documentation and `images/` |

## The server

The Go server is deliberately boring. `cmd/greatsisters` loads the
configuration (defaults < file < environment < flags, every option in all
four places), sets up logging, opens the score store, applies the
self-hardening and serves:

| Endpoint | Purpose |
|----------|---------|
| `GET /` and static files | the embedded `web/public`, or a directory given with `-static` |
| `GET /api/config` | client defaults from the `game.*` options and the server version |
| `GET /api/highscores?variant=&difficulty=` | a top-N table; `all` merges variants or difficulties |
| `POST /api/highscores` | submit a score: validated, rate limited, same-origin only |
| `GET /api/health` | liveness for systemd, Docker and the arcade launcher |

Scores are kept per variant and difficulty in `highscores.json`, written
atomically (temporary file, `fsync`, rename). The client is not trusted:
names are cleaned (Unicode letters, digits and a little punctuation, no
control or bidi characters), and every submission must be plausible for
its level and playing time. See [SECURITY.md](SECURITY.md) for the limits.

## The front-end

### Modules

| Module | Responsibility |
|--------|----------------|
| `main.js` | start-up, canvas sizing, all DOM screens (title, setup, pause, level cleared, game over, top 10, settings, help), the run (lives, score, XP between levels), the frame loop, deep links |
| `game.js` | the `Game` class: one level of play: physics, collisions, blocks, items, creatures, bosses, shots, camera, particles, HUD and rendering |
| `levels.js` | the deterministic level generator and the tile legend |
| `art/sisters.js` | Lova and Maja: palettes, poses, animation state, portraits |
| `art/enemies.js` | ten creatures, eight bosses, all items, the exit gate |
| `art/world.js` | the eight worlds: colours, auto-tiled tile atlas, bonus blocks, liquids, parallax backgrounds, ambient particles |
| `three3d/renderer.js` | the 3D view: WebGL renderer, camera, lights, shadows, bloom, entity-to-model sync, particles, the 3D title backdrop |
| `three3d/world3d.js` | the 3D level: bevelled tiles, liquids, sky dome, fog, lights and the 3D scenery of each world |
| `three3d/sisters3d.js` | Lova and Maja as rigged 3D models |
| `three3d/creatures3d.js` | the creatures, bosses, items, enemy shots and the gate in 3D |
| `cutscenes.js` | the intro and ending films |
| `audio.js` | the procedural composer, the synthesizer and the sound effects |
| `demo.js` | the AI pilot that plays the attract-mode demo |
| `input.js` | keyboard, two gamepads and touch, mapped to per-player actions |
| `i18n.js`, `lang/en.js`, `lang/sv.js` | translations and the flag icons |
| `settings.js` | difficulty table, defaults, settings and progress in `localStorage` |
| `net.js`, `arcade.js` | the server API; arcade launcher detection and exit |
| `util.js` | maths, seeded random numbers, colour helpers, path shapes, a tiny DOM builder |

### Main loop and screens

One `requestAnimationFrame` loop in `main.js` drives everything. It
measures the frame time (clamped to 100 ms; together with the movement
sub-steps this keeps a slow frame from pushing a sister through the floor), reads the input, and then either
updates and renders the running `Game`, plays a film, or draws the
animated title scene.

Menus are DOM elements in `#ui` on top of the canvas: real buttons and
form fields are accessible, keyboard- and gamepad-navigable, and text
stays crisp. Every screen is built by a function (`titleScreen`,
`setupScreen`, `pauseGame`, `openSettings`, …) that is called again when
the language changes, so a flag click translates the screen in place.

A *run* is one game from the setup screen to game over: the chosen
sisters, difficulty and variant, lives, score, playing time and the level
reached. It is saved after every level, so **Continue** resumes on the
level where you stopped. *Progress* (unlocked levels, dream keys, moon
shards, XP, stamina and strength) lives longer than a run.

### Game engine

`Game` holds one level. Its world is a grid of one-character tiles (32
units square, 15 rows high), creatures, items, shots and particles. The
camera shows 480 units of height and as much width as the screen's aspect
ratio allows, so wide screens see further ahead and nothing is stretched.

- **Physics.** Fixed constants for gravity (lighter while the jump button
  is held, which gives the variable jump height), run speed and
  acceleration, air control, jump buffering and coyote time. Movement is
  split into sub-steps of at most 8 units against the tile grid, with
  one-way platforms (`-`) and head hits.
- **Blocks.** Bumping a `?` block gives, in order, the fire wheel, the
  dream ball, the homing star and then big crystals; some blocks hold a
  clock, a lightning bolt, a water drop or a heart. Dream bricks (`B`)
  break only under a punk's headbutt. Anything standing on a bumped
  block is knocked out.
- **Punk.** The fire wheel triggers a short transformation sequence: the
  game pauses, a burst of light, and the hair turns into the animated punk
  crest. A hit takes the punk power away before it takes a heart.
- **Creatures.** Each type has its own small behaviour (walk and turn at
  edges, flutter, hop, swoop, float, follow and drop rain, roll when
  bumped). Stomping works on all but the spiky burr and, without the water
  drop, the ember imp.
- **Bosses.** Every fifth level ends in an arena. When a sister enters, the
  wall closes behind her and the camera locks. Each boss has its own
  pattern with a visible warning (a flash, a glow or a shadow) before
  every attack, and gets angrier as its health drops. Hit points scale
  with the world and the difficulty; strength makes hits count more.
- **Effects.** Particles (dust, sparkles, debris, drops, feathers), screen
  shake, flashes, score pop-ups and banners are plain data in arrays,
  updated and drawn every frame.

The engine reports what happens to `main.js` through one `events`
callback (`clear`, `gameover`, `death`, `power`, `shard`, `boss`,
`bossDown`, `hurry`), which drives music changes and the screens between
levels.

### Levels

The 40 levels are generated, not stored, by `generateLevel(n)` from a
seed derived from the level number, so every player gets the same 40
levels and they cost no download. Level *n* belongs to world
`floor((n-1)/5)`; every fifth level is a boss level.

A level is a sequence of hand-designed **chunks** (flat ground, gaps,
steps, brick rows with bonus blocks, floating platforms, pillars, spike
pits, pyramids, a bonus room with a spring, creature gauntlets, tunnels)
picked with weights that change with the world and the level, and
parameterised by the seeded random generator. Gaps and heights are kept
within the jump the sisters can actually make. Each level also gets a
checkpoint in the middle, three hidden moon shards and an exit gate.

All 40 levels are checked by playing them: `demo.js` plays each level in
headless Chromium on Normal, and every one of the 32 regular levels is
cleared (most without a single death).

### Graphics

Nothing is a bitmap file. All graphics are drawn with Canvas 2D paths,
which keeps them sharp at any size and lets one drawing serve many sizes,
colours and moods.

- **The sisters** (`art/sisters.js`) are built from about forty shapes:
  layered hair with highlights, eyes with iris gradient, two highlights
  and eyelashes, blush, freckles, outfit details, shoes with laces. Each
  of the thirteen poses (idle, walk, run, jump, fall, crouch, headbutt,
  throw, hurt, win, wave, sleep, dead) is a set of joint angles that is
  blended smoothly. Secondary motion makes it feel alive: braids and the
  bob swing on a spring that follows the movement, the dress flares,
  the body squashes when landing and stretches when jumping, the eyes
  blink at random. The
  expressions (smile, determined, surprised, hurt, sleeping, happy) change
  with the situation. Players can recolour the hair, the dress and the punk crest in the
  settings.
- **Creatures and bosses** (`art/enemies.js`) follow the same principles
  with their own animations (wings, squashy bodies, ticking gears,
  flickering flames) and states (frozen in ice, flattened, knocked out).
- **The worlds** (`art/world.js`): each of the eight worlds has its own
  sky gradient, two parallax layers (far and mid) with world-specific
  shapes (lollipop trees, clock towers, moonlit trees, coral, cloud
  castles, volcanoes, nightmare spires), ambient particles (petals,
  sparkles, bubbles, embers) and a tile palette. Tiles are pre-rendered
  once per world and size into an atlas with all sixteen neighbour
  variants (grass edges, corners, shadows), so drawing a level is fast
  enough for a 4K screen. Backgrounds are cached as canvases too.
- **The HUD** is drawn into the game canvas, scaled with the screen, and
  shrinks on narrow screens so that its panels never overlap.

`dev/gallery.html` shows every sister pose, creature, boss, item and tile
set side by side, which is handy while drawing.

### The 3D view

The game can also be drawn in real-time 3D with WebGL, through three.js
(r188, MIT licence, vendored unmodified under `web/public/vendor/three`;
the few add-ons used have their `three` import rewritten to a relative
path, because the page's Content Security Policy allows no import maps).
3D is the default view; V or **Settings → Look** switches between 3D and
2D at any time, even in the middle of a level, and `-default-view` sets
the default for new players. three.js is loaded only when the 3D view is
used, and a browser without WebGL falls back to 2D.

The 3D view is purely a different way of *drawing*: the engine, physics,
collisions and level data are the same as in 2D, so both views play
exactly alike and can be switched freely. `Renderer3D.render(game)` reads
the game state every frame:

- **Camera.** A perspective camera (30° field of view) looks slightly
  down on the play plane (z = 0) and shows the same 15 tiles of height as
  the 2D view, centred on the game's camera. Screen shake moves it.
- **Level.** `Level3D` turns the tile grid into instanced, bevelled blocks
  with depth: ground with a rounded grass, frosting or rock cap and grass
  tufts, stone, dream bricks, glossy bonus blocks that pulse with light,
  spent blocks, planks, metal spikes, translucent water with moving
  normals and glowing lava. Blocks hop when bumped, and the tiles are
  rebuilt when one breaks (`Game.tileVersion`).
- **Worlds.** Each world has a sky dome with its gradient, exponential
  fog, its own light colours, and 3D scenery behind the play plane placed
  from the level's seed: lollipop trees and floating islands, candy canes
  and gumdrop hills, clock towers with ticking hands and turning gears,
  pines under the moon, corals and swaying seaweed, cloud castles under a
  rainbow, volcanoes with glowing lava, nightmare spires with glowing
  gems. Ambient motes (petals, sprinkles, fireflies, bubbles, embers, …)
  drift around the camera.
- **Characters.** The sisters (`sisters3d.js`) are rigged models with
  physically based materials: skin with sheen, hair with a strand texture
  and sheen, a lathed dress with its printed pattern and lace frill,
  glossy shoes, striped socks, eyes with sclera, textured irises and lash
  lines, eyebrows, blush and freckles, and the expressions of the 2D art.
  They are driven by the same joint angles (`sisterPose`), spring sway,
  squash and blinking as the 2D drawings, so they move identically. The
  braids are bead chains that swing with the spring; the bob sways; the
  punk crest is a row of flickering flame-coloured spikes; the water drop
  is an iridescent bubble. Creatures, bosses and items
  (`creatures3d.js`) follow the same approach.
- **Light and effects.** A hemisphere light, a sun with shadows that
  follow the camera, a rim light for bright edges and a soft fill;
  ACES tone mapping; an UnrealBloom pass that makes emissive things
  (crystals, dream balls, fire, lava, lightning, the diamond) glow.
  Particles are GPU point sprites (additive for sparks, normal for smoke);
  debris is an instanced mesh.
- **HUD.** The HUD, banners, score pop-ups, P1/P2 labels and screen tints
  stay 2D: `Game.renderOverlay()` draws them on the transparent 2D canvas
  above the WebGL canvas, using the 3D camera to place labels.
- **Pooling.** Every game object is matched to a 3D model from a pool
  keyed by its kind, so models are reused instead of rebuilt.
- **Quality.** *Fast* turns off shadows and bloom, renders at a pixel
  ratio of 1 and places less scenery.

The title screen uses the same machinery for its backdrop: a strip of the
current world with both sisters and the floating Giant Dream Diamond. The
films stay 2D. `dev/sisters3d.html` and `dev/gallery3d.html` show the 3D
models on their own.

### Film sequences

`cutscenes.js` plays the **intro** (five shots: reading the Book of Dreams
in the bedroom, the page with the diamond, falling asleep under falling
stars, falling through the dream swirl, waking up in the Dream Meadow) and
the **ending** (the diamond, waking up at home, the tiny diamond on the
nightstand). Shots are functions of time drawn on a 960×540 stage with a
moving camera (zoom and pan), fades, letterboxing and subtitles in the
current language. The intro plays before the first game; both can be
watched from the title menu and skipped with Esc.

### Music and sound

`audio.js` composes the music. Every level has its own tune: a song is
generated from the level's seed in the style of its world (scale, chord
progression, tempo, instruments and groove), so the Candy Caverns bounce
and the Nightmare Keep broods. Bosses, the title, the intro and the ending
have their own styles. A look-ahead scheduler plays the notes on Web Audio
oscillators (pulse waves with several duty cycles, triangle bass, noise
drums) through a compressor and a light echo, in the spirit of the
classic home-computer chips.

Sound effects (jump, stomp, bump, break, crystal, power-up, transform,
throw, freeze, thunder, hurt, 1UP, checkpoint, boss hit, …) are synthesised
the same way. Music and effects have separate volumes; music ducks under
the pause menu.

### Input

`input.js` maps physical inputs to per-player actions (`left`, `right`,
`down`, `jump`, `fire`), with two keys per action, rebindable in the
settings. Gamepad 1 controls player 1 and gamepad 2 player 2 (standard
mapping: stick or D-pad, A or Y jump, B or X throw, Start pause). On touch
screens, on-screen buttons appear. In one-player mode both key sets and
both pads control the single sister. Menus can be driven by keyboard,
gamepad and touch alike.

### Languages

All visible text, including the 40 level names, the help pages and the
film subtitles, comes from `lang/en.js` and `lang/sv.js` through `t(key,
params)`. Both files have the same keys. The flags in the top right
corner and in the settings switch the language instantly and save the
choice; until then the browser's language decides, and the server default
(`-default-language`) counts only when it is neither English nor Swedish.
`?lang=sv` in the URL picks a language for one visit. Adding a language is
a matter of a new file in `lang/` and an entry in `i18n.js`.

### Settings and progress

Settings (language, default difficulty and variant, key bindings, gamepads,
touch buttons, colours of each sister, theme, CRT effect, quality, screen
shake, reduced motion, volumes, demo idle time, FPS display, player name) and progress are stored in
`localStorage` under `greatsisters.settings.v1` and
`greatsisters.progress.v1`. Themes are CSS custom properties on the root
element (`data-theme`), so they restyle all menus at once.

### Demo mode

After a period without input on the title screen (30 s by default) or
from the menu, the demo plays one of ten showcase levels (one or two per
world) with `DemoPilot` at the controls. The pilot plans each jump by simulating the arc with the
engine's own collision code: it tries several jump heights and steers in
the air towards the furthest safe landing, avoiding pits, spikes, liquids
and creatures. It bumps bonus blocks, throws dream balls when it has
them and fights bosses. Any key returns to the title.

### Responsive layout

The canvas fills the window at the device pixel ratio, capped at 4K. On
landscape screens the game uses the full window, on portrait screens it
is letterboxed with the touch buttons below. Menu sizes follow a
`clamp()`-based unit, so the same layout works from a 360-pixel phone to a
TV across the room. Safe-area insets keep buttons away from notches.

## Arcade launcher integration

GreatSisters is also a game of the
[Arcade launcher](https://github.com/rom/arcadelauncher). The catalog
entry `deploy/arcadelauncher/greatsisters.json` tells the launcher how to
start it (`-addr {address} -port {port} -data-dir {data}
-trust-proxy=true`), where its health check and high scores are, and which
keys the cabinet buttons map to.

Inside the launcher's frame (`arcade.js` detects it), **Quit** sends the
launcher's "hold Escape" exit gesture instead of following a link, so the
player returns to the arcade. Score submissions go to `/api/highscores`,
which the launcher also watches to know that a round is over. When the
launcher hides the game, the page's visibility handler pauses it.
Stand-alone, **Quit** is shown only when `-launcher-url` (or `?return=`)
says where to go.

## Testing

- `make test-go`: `go vet` and the Go unit tests: configuration
  precedence and validation, every API handler (headers, limits, origin
  checks, rate limits behind proxies), score validation and persistence,
  the static file server and the hardening.
- `make test-web`: a syntax check of every JavaScript module.
- `make screenshots`: drives the real game in headless Chromium through
  every screen (title, setup, levels, co-op, punk, boss, film, help,
  settings, top 10, phone) and fails on any console error.
- The level check described under [Levels](#levels) uses the same
  headless browser and `demo.js`.
