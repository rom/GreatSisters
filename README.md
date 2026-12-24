# GreatSisters

*Two sisters. One dream. A giant diamond to find.*

A side-scrolling platform adventure in the spirit of the late-1980s
home-computer platformers. Lova and Maja fall asleep over the Book of Dreams
and wake up in the dream world. To get home they run, jump and stomp
through 40 levels in eight worlds, beat a boss at the end of each, and find
the Giant Dream Diamond. Their signature move is the **punk
transformation**: a fire wheel turns the hair into a spiky punk crest, and
then a headbutt breaks bricks apart.

It runs in any modern browser, on phones, tablets, desktops and 4K TVs, for
one player or two playing together. A single hardened Go binary serves it,
and it fits straight into
[arcadelauncher](https://github.com/rom/arcadelauncher).

![Title screen](docs/images/title.jpg)

| | |
|---|---|
| ![First level, the Dream Meadow](docs/images/level1.jpg) | ![Punk transformation and dream balls](docs/images/punk.jpg) |
| ![Two players in the Candy Caverns](docs/images/coop.jpg) | ![Boss fight: the Thorn Witch](docs/images/boss.jpg) |
| ![Ember Dreams with the water-drop shield](docs/images/lava.jpg) | ![Level cleared: XP, stamina and strength](docs/images/cleared.jpg) |
| ![The intro film](docs/images/film.jpg) | ![Setup for two players, in Swedish](docs/images/setup-sv.jpg) |
| ![Built-in help, in Swedish](docs/images/help-sv.jpg) | ![Settings: key bindings](docs/images/settings.jpg) |
| ![Top 10](docs/images/top10.jpg) | <img src="docs/images/phone.jpg" alt="Phone, portrait, with touch controls" width="240"> |

## Features

- **Two sisters, one or two players.** Play Lova or Maja alone, or both at
  once in co-op on the same screen, with keyboard, two gamepads or touch.
- **Power-ups:** the fire wheel (punk hair, headbutt bricks apart), bouncing
  dream balls, homing stars, a clock that freezes every creature, a
  lightning bolt that clears the screen, and a water drop that protects
  against fire. Plus hearts, lollipops, springs, dream crystals (100 = an
  extra life) and three hidden moon shards in every level.
- **40 levels in eight worlds:** Dream Meadow, Candy Caverns, Clockwork
  Castle, Moonlit Woods, Crystal Lagoon, Cloud Kingdom, Ember Dreams and
  Nightmare Keep, each with its own look, creatures, hazards and music.
- **Eight bosses**, one at the end of every world, from the Pillow King to
  the Nightmare King, each with its own attacks.
- **Progression:** every level won gives XP and raises the sister's
  **stamina** (more hearts, more speed) and **strength** (harder hits).
- **Variants:** Dream journey, Time attack and One life.
- **Six difficulties:** super easy, easy, normal, hard, super hard and
  insane.
- **Detailed, animated characters**, drawn as vector art at any resolution:
  thirteen poses, swinging braids and hair, blinking, expressions,
  squash and stretch, and a punk crest that flickers like flame.
- **Film sequences:** an intro and an ending, with camera moves and
  subtitles.
- **Music and sound:** every level has its own synthesized tune in the style
  of its world, plus boss, title, film and ending themes and dozens of
  sound effects, all generated in the browser.
- **English and Swedish:** a flag click in the top right corner or in Settings.
- **Top 10** per variant and difficulty, kept by the server.
- **Demo mode:** a computer pilot plays after the title screen has been idle
  for a while, or on request.
- **Built-in help** describing the story, rules, controls, power-ups,
  creatures, bosses, variants, difficulties and tips.
- **Settings:** key bindings for both players, gamepads, touch buttons,
  menu themes, the sisters' colours, CRT scanlines, screen shake, reduced
  motion, volumes and more.
- **Responsive:** phones (portrait and landscape, with touch buttons),
  tablets, desktops and 4K TVs.
- **Server:** one static Go binary, configurable by flags, environment
  variables or a YAML/JSON file (port, address, TLS, defaults, …).
  Self-signed and Let's Encrypt certificate scripts, systemd units, Docker.
- **Hardened on Linux:** Landlock, seccomp, no_new_privs, no capabilities,
  a sandboxed systemd unit, an SELinux policy module and an AppArmor
  profile.

## Quick start

```sh
git clone https://github.com/rom/GreatSisters.git
cd GreatSisters
make run
```

Then open <http://127.0.0.1:8080/>. Other ports and addresses:

```sh
make run PORT=9000
./bin/greatsisters -addr 0.0.0.0 -port 8080 -default-language sv
./bin/greatsisters -config configs/greatsisters.example.yaml
```

Only Go 1.24 or newer is needed to build. The game itself is plain
JavaScript modules embedded in the binary, with no build step.

## Controls

| | Player 1 | Player 2 |
|---|---|---|
| Run | ← → | A D |
| Jump (hold for higher) | ↑ or Space | W or G |
| Throw (as a punk) | X or right Ctrl | E or left Shift |
| Crouch / drop through | ↓ | S |

P or Esc pauses, M mutes, F toggles full screen, H opens help. Gamepads and
on-screen touch buttons work too, and every key can be changed in Settings.

## Documentation

- [docs/USAGE.md](docs/USAGE.md): how to play, every rule, item,
  creature, world, variant, difficulty and setting.
- [docs/INSTALL.md](docs/INSTALL.md): building, installing, systemd,
  Docker, TLS, reverse proxies, the arcade launcher and the HTTP API.
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md): every option as a flag,
  environment variable and file key.
- [docs/SECURITY.md](docs/SECURITY.md): the threat model and the hardening.
- [docs/DESIGN.md](docs/DESIGN.md): the design and architecture of the
  server and the game.

## Arcade launcher

[`deploy/arcadelauncher/greatsisters.json`](deploy/arcadelauncher/greatsisters.json)
is the catalog entry for the Arcade launcher, with
[`greatsisters.jpg`](deploy/arcadelauncher/greatsisters.jpg) as its cover.
Inside the launcher, **Back to the arcade** (or holding Esc) returns to the
arcade, and scores go to its hall of fame. See
[INSTALL.md](docs/INSTALL.md#arcade-launcher-integration).

## Development

```sh
make dev            # serve web/public from disk: edit, reload the browser
make test           # go vet, Go tests, JavaScript syntax check
make screenshots    # regenerate docs/images (needs Node.js and Playwright)
make help           # all targets
```

`/dev/gallery.html` shows every sprite. All graphics are drawn in code and
all music is composed in code: the repository contains no image or sound
assets apart from the screenshots.

## Licence

GPL-3.0, see [LICENSE](LICENSE). The characters, worlds, art, levels and
music of GreatSisters are original works made for this project.
