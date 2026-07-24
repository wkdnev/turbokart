# TURBO KART GP

A neo-retro kart racer in the spirit of classic Mode-7 racing games — SNES-style
gameplay rendered with crisp, modern high-resolution graphics. All-original
characters, courses, art and music. There are no dependencies or build step:
most art is generated in code, with optional authored PNG landmarks loaded by
the same fallback-safe sprite system.

## Run it

Open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari).
That's it. Requires WebGL (used for the Mode-7 ground renderer). The game fills
your window with a widescreen (16:9) picture at up to 2560px, DPR-aware.

## Course Designer

A separate graphical Course Designer is available at
[`course-designer/index.html`](course-designer/index.html). It builds closed
courses from editable route nodes and reusable straight/curve/hairpin/S-bend
pieces; supports widened road plazas, ellipse or polygon green islands, merged
islands, water, item rows, boosts and ice; and places built-in or imported
PNG/WebP billboard scenery.

Validated courses can be test-driven directly, submitted to the game's local
IndexedDB-backed catalogue, exported as portable `.tkcourse` files, or imported
through **IMPORT COURSE** on the main game menu. The editor is not part of the
game runtime: the only shared boundary is the versioned, data-only format in
`course-format/`. See [`course-designer/README.md`](course-designer/README.md)
for the complete workflow and limitations.

## Game modes

- **GRAND PRIX** — all 6 courses in order, points after each race, podium at the end
- **CHAMPIONSHIP** — skill-first 5-race series with no rubber-banding and a reduced item pool
- **VS RACE** — single race on any course against 17 CPU racers
- **TIME TRIAL** — solo 3-lap run with 3 turbo shrooms, sectors and a per-racer ghost

Leave the title screen idle for 10 seconds to watch an attract-mode demo race.

## The cast (18 racers)

CHERKY, CALLIE, NOVA, TRIX, GROM, PENNY, ZED, MOCHI, BOLT, FANG, LUNA, REX, JAZZ,
ORBIT, PIP, VEX, FROST and PERCY — each with their own speed / acceleration /
handling profile. Every racer uses the same 15-point budget, so no character is
a strict statistical upgrade over another. The selection bars are generated
from measured terminal speed, 0–90% acceleration and stable corner radius.

### Modular authored racers

All 18 racers use the layered authored-racer system. Nine unique kart
and driver views cover a 180-degree half-turn in 22.5-degree steps; the
opposite side is mirrored to provide 16 full-circle viewing directions. Driver
and kart assets are loaded independently through `js/kart-modules.js`. Percy's
pose order and steering progression are the canonical reference used by Cherky,
Callie, NOVA, TRIX, GROM, PENNY, ZED, MOCHI, BOLT, FANG, LUNA, REX, JAZZ, ORBIT, PIP, VEX and FROST. The kart
owns wheel, exhaust and power-effect sockets, so its body, boosts and future
attachments can change without redrawing its driver. Per-frame tyre-contact anchors
keep the kart grounded, while the chase camera blends through the 22.5-degree
views during firm steering and can reach 45 degrees during a hard drift. Minor
lane corrections keep the rear kart view fixed and move only the driver's head.
Pick one; the other seventeen race against you.
CHERKY is the signature racer: a super chicken (chicken × turkey) with a jagged
red comb crest and a gold-trimmed midnight-blue kart.
NOVA is a small energetic Cosmic Fox with luminous galaxy-patterned fur and a
deep-indigo kart accented by cyan trim, magenta light and a nova-star emblem.
TRIX is a mischievous raccoon shortcut hunter with oversized amber racing
goggles and a gadget-packed backpack, driving a copper, graphite and teal kart.
GROM is a family-friendly evil T-Rex villain with a wicked grin, dark-green
scales and an armored charcoal kart with toxic-lime trim.
PENNY is a cheerful living gold coin with a ridged edge, expressive embossed
face and star-and-laurel reverse, driving a burnished-bronze and burgundy kart
with polished gold trim and matching coin-relief emblems.
ZED is a charismatic human rockstar with a swept electric-purple fauxhawk,
studded black racing leathers and bold stage makeup, driving a graphite and
metallic-purple kart with hot-pink trim and guitar-pick sound-wave emblems.
MOCHI is an adorable silver-grey koala with enormous fluffy ears, a charcoal
nose and a pearl-white racing suit, driving a graphite and pearl kart with
icy-blue trim and eucalyptus-leaf emblems.
BOLT is a scheming lightning wizard with an indigo hat, glowing blue eyes,
silver beard and crystal-tipped wand, driving an electric-yellow and violet
kart fitted with conductive copper coils and lightning emblems.
FANG is an evil cobra villain with a flared hood, scheming yellow eyes and one
oversized ivory fang, driving a dark-crimson kart with gold trim.
LUNA is a cheerful baby elephant with enormous pink-lined ears, bright blue
eyes and a short curled trunk, driving a pearlescent pale-blue and lavender
kart decorated with silver crescent-moon emblems.
REX is a cute copper-orange baby dragon with bright teal eyes, tiny horns,
folded wings and a curled tail, driving a deep-crimson and hammered-copper kart
with antique-gold wing-and-flame crests.
JAZZ is a cheerful trumpet player with short curls, a plum beret and a
gold-trimmed navy-and-burgundy band jacket, driving a brass-trimmed kart while
her polished trumpet stays secured in a compact shoulder holster.
ORBIT is a friendly astronaut in a compact white EVA suit and clear cyan visor,
driving a pearl-white and titanium lunar-rover kart with navy panels, orange
safety accents and planet-with-ring emblems.
PIP is a fluffy light-blue chick with enormous amber racing goggles and tiny
wings held in an excited flapping pose, driving a sunny yellow and cobalt kart.
VEX is an evil scorpion villain with obsidian-purple armour, glowing red-orange
eyes, crushing pincers and a curled crimson-tipped stinger, driving a matte-black
and violet kart.
FROST is a naughty snowman with a crooked grin, battered winter cap and red
scarf, driving an icy cyan kart with a rear basket packed full of snowballs.

## The courses (6)

1. **PETAL PLAINS** — easy grassland loop
2. **CORAL COVE** — beach track with water hazards
3. **FROSTBYTE FIELDS** — hairpins and slippery ice patches
4. **DUST DEVIL DUNES** — fast desert sweepers
5. **NEON NEBULA WAY** — space track, boost pads everywhere, and nothing off the
   road but void
6. **MOO MOO MEADOWS** — a substantially longer golden-dirt farm circuit with
   rolling pasture, timber fences, a detailed farmstead, muddy cattle pen and
   moving cows crossing the racing line

## Controls

| Action | Keyboard | Gamepad (standard mapping) |
|---|---|---|
| Accelerate | ↑ / W | A / RT |
| Brake / reverse | ↓ / S | B / LT |
| Steer | ← → / A D | Left stick (**analog**) |
| Use item | Space / X | X / Y |
| Hop / drift | Z / Shift | LB / RB |
| Pause | Esc / P | Start / Back |
| Confirm | Enter | A |
| Mute | M | — |

Menus work with the d-pad or the left stick (auto-repeat). Controllers with a
vibration actuator rumble on crashes, spins, falls and drift boosts. A toast
appears when a controller connects or disconnects. During a race, only
Start/Plus or Back/Minus opens the pause menu; face buttons never pause.

## How to play

- **Items**: drive through item boxes. Your position decides what you roll —
  leaders get bananas and shells, backmarkers get stars and storm bolts. A
  storm bolt spins victims in place, reduces their speed, then temporarily
  shrinks them without throwing them away from their racing line.
- **Drift boost**: hold drift while steering to hop, keep it held to drift.
  Maintain speed, controlled slip and countersteer to build blue → pink sparks;
  release for a mini-turbo. Dirt or a poor slide loses the charge.
- **Slipstream**: sit right behind another kart to charge a speed boost.
- **Rocket start**: press accelerate when "1" appears — too early and you bog down.
- **Boost pads**: orange chevrons = free speed.
- Falling in water or the void costs you a rescue reset.
- Smooth steering preserves speed. Exceeding the tyres' grip creates slip and
  scrubs momentum, so braking points, apexes and clean exits matter.

Items: TURBO SHROOM (boost), STRAIGHT SHELL, HOMING SHELL, SLIP PEEL,
POWER STAR (invincible), STORM BOLT (shrinks everyone else).

## Tech notes

- Widescreen 16:9 canvas fitted to the window, device-pixel-ratio aware (≤2560px)
- WebGL fragment-shader Mode-7 ground plane with mipmapped, smoothly-filtered
  2048² track textures — crisp near field, shimmer-free far field
- All sprites drawn procedurally as smooth vector-style art (gradients, rounded
  shapes) at 4× logical size; detailed authored raster landmarks can replace
  procedural fallbacks; screens use a 640×360 virtual grid
- Karts include tyre tread, suspension, fasteners, body seams, cockpit controls,
  hands and visor reflections; every course has a unique large landmark and a
  secondary themed prop family
- CHERKY uses a consistent authored four-view AI-generated character-and-kart
  turntable in selection and races, with the procedural version retained as a
  loading/error fallback
- Track textures include alternating kerbs, polished racing grooves, repairs,
  cracks, skid wear and course-specific ground materials
- Four tyre probes read a per-pixel surface grid (road / offroad / ice / water /
  boost / void), producing partial edge grip and ordered anti-cut checkpoints
- Arcade dynamics track forward/lateral velocity, grip, slip angle, cornering
  loss, analog steering/throttle/brake and rating-derived mass
- AI anticipates corners using its real grip envelope, guards road edges, uses
  items and dodges hazards; rubber-banding is limited to casual modes
- WebAudio chiptune sequencer (square lead, triangle bass, noise drums) + synthesized SFX
- Music files: `music/title.mp3` loops on the title/selection screens; a course
  can get its own mp3 via a `music:` entry in its track definition (currently
  `music/petal-plains.mp3` for Petal Plains) — everything else falls back to the
  built-in chiptune themes

## Tests

Run the dependency-free vehicle benchmarks and generated-track race tests:

```sh
node tests/physics.test.js
node tests/race-smoke.test.js
node tests/graphics-smoke.test.js
```

The browser build also retains the end-to-end `?shot=selftest` checks.
