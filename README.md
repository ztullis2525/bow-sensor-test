# bow-sensor-test

Archery with a phone mounted on a training bow. The phone's motion sensors do the aiming, and the jolt of the release fires the arrow.

- `index.html`: sensor test page
- `range/`: **Full Draw**, the game
  - Indoor 3-spot: 20 yards, ends of 3 arrows, 2 minutes per end, 300 or 900 round. X counts as 10. Two arrows in one spot: the higher one is lost.
  - Mountain 3D: ten courses of 5, 10 or 25 targets, 4 to 150 yards. Scores 12, 10, 8, 5 (Western Trail scores 11, 10, 8, 5). Distances and shot types follow what the big outdoor 3D shoots publish; names are our own.
    - Foothills, Ridge, Summit, Night Shoot (rope lights), Western Trail (elk at 88, moose at 101), Texas Exotics, Safari & Dinos, Backcountry (steep, to 150), Predators, World Tour
    - Meadow, ski slope, timber, lake, canyon and cliff shots, with steel buck and long-bomb novelty shots
  - A course always runs over the same ground, but the animals, distances and angles are new every round. Every animal lives where you shoot it.
  - Each place has its own trees, plants, ground and skyline: Rockies, Texas Hill Country, African savanna, Sahara, Arctic tundra, Alps, swamp, jungle and more. World Tour visits ten of them.
  - Scenery pictures are made by `tools/bake-scenery.cjs`; run it again after changing how a place looks.
  - The places of every course are photographs. They live in `range/photo/` and `range/spots.js`, both made by `tools/bake-photos.py` from 16K photographs (polyhaven.com). `range/photo.js` stands the target in them.
  - The bow sight is rendered by `tools/bake-sight.py` (Blender) into `range/sight/`; `range/sight.js` colors the parts and puts them together.  The ready made sights are our own models, made to match the sight picture of real ones; the menu names them "style". Before any store release, check those names with their makers.
  - Targets are 3D foam animals at the true size of a mature animal, with an insert and scoring rings. What an arrow hits is decided by the foam's real shape. Small animals are only set at short range.
  - Binoculars: zoom in on the scoring rings before the shot. Arrows cannot fire while they are up.
  - My sight: pin layout, pin size, pin colors, housing, peep and lens, drawn to true scale
  - View: Life size shows targets as big as real ones look at that distance (phone about 30 inches from the eye). Wide, the default, is 60% of that.
  - Indoor venues are modelled on photos of the Vegas Shoot: the ballroom, and the dark finals stage. No real logos are used.

The page must be opened over https for the phone to share its sensors. Only release a training bow that is made for it. Never dry fire a real bow.

## Code

| File | What it does |
|---|---|
| `range/core.js` | Arrow flight, scoring, phone direction, release detection |
| `range/sight.js` | Pin math and sight drawing |
| `range/herd.js`, `range/foam/` | Every target's size and rings, and its three pictures: paint, carving (`_n`) and shape (`_g`: how far each part sits toward you, and how thick it is) |
| `range/animals.js` | Builds the 3D targets from those pictures, plus the steel buck and long bomb |
| `range/mountain.js`, `range/worlds.js` | Outdoor courses, indoor venues |
| `range/app.js` | Screens, input, game flow |
| `range/vendor/` | three.js 0.188 (MIT) |

Run the tests with `npm test` (Node 22, nothing to install).

Most targets copy the poses and paint schemes of Rinehart and Delta McKenzie foam targets, worked from the makers' product pictures. No logos are used. Get the makers' permission, or swap the shapes, before any public or paid release.

Six animals (nilgai, axis, oryx, gemsbok, giraffe, rhino) are worked from iNaturalist photos under CC0 or CC BY 4.0. Keep `range/foam/credits.html` with them.
