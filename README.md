# bow-sensor-test

Archery with a phone mounted on a training bow. The phone's motion sensors do the aiming, and the jolt of the release fires the arrow.

- `index.html`: sensor test page
- `range/`: **Full Draw**, the game
  - Indoor 3-spot: 20 yards, ends of 3 arrows, 2 minutes per end, 300 or 900 round. X counts as 10. Two arrows in one spot: the higher one is lost.
  - Mountain 3D: eight courses of 5, 10 or 25 foam targets, 4 to 150 yards. Scores 12, 10, 8, 5 (Western Trail scores 11, 10, 8, 5). Distances and shot types follow what the big outdoor 3D shoots publish; names are our own.
    - Foothills, Ridge, Summit: meadow, ski slope, timber, lake, canyon and cliff shots, with steel buck and long-bomb novelty shots. Each ends on the moose.
    - Night Shoot (rope lights), Western Trail (elk at 88, Bigfoot at 101), Backcountry (steep, to 150), Texas Exotics, Safari & Dinos
  - Binoculars: zoom in on the scoring rings before the shot. Arrows cannot fire while they are up.
  - My sight: pin layout, pin size, pin colors, housing, peep and lens, drawn to true scale
  - View: Life size shows targets as big as real ones look at that distance (phone about 30 inches from the eye). Wide, the default, is 60% of that.
  - Targets are modelled on the Rinehart catalogue: outlines measured from its pictures, scaled to its published sizes. Buffalo, bighorn and Sasquatch sizes are estimates because none are published. The coyote and turkey are a little shorter nose to tail than published.
  - Fallow deer, stegosaurus, duckbill and alligator follow Rinehart pictures. Nilgai, axis, aoudad, blackbuck, oryx, giraffe, rhino and T. rex are modelled by eye, with estimated sizes.
  - Indoor venues are modelled on photos of the Vegas Shoot: the ballroom, and the dark finals stage. No real logos are used.

The page must be opened over https for the phone to share its sensors. Only release a training bow that is made for it. Never dry fire a real bow.

## Code

| File | What it does |
|---|---|
| `range/core.js` | Arrow flight, scoring, phone direction, release detection |
| `range/sight.js` | Pin math and sight drawing |
| `range/models.js`, `range/exotics.js`, `range/animals.js` | Target shapes, paint and carving |
| `range/mountain.js`, `range/worlds.js` | Outdoor courses, indoor venues |
| `range/app.js` | Screens, input, game flow |
| `range/vendor/` | three.js 0.188 (MIT) |

Run the tests with `npm test` (Node 22, nothing to install).
