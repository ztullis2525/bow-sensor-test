# bow-sensor-test

Archery with a phone mounted on a training bow. The phone's motion sensors do the aiming, and the jolt of the release fires the arrow.

- `index.html`: sensor test page
- `range/`: **Full Draw**, the game
  - Indoor 3-spot: 20 yards, ends of 3 arrows, 2 minutes per end, 300 or 900 round. X counts as 10. Two arrows in one spot: the higher one is lost.
  - Mountain 3D course: 5, 10 or 25 foam animals at 15 to 40, 30 to 70 or 40 to 100 yards. Scores 12, 10, 8, 5.
  - My sight: pin layout, pin size, pin colors, housing, peep and lens, drawn to true scale

The page must be opened over https for the phone to share its sensors. Only release a training bow that is made for it. Never dry fire a real bow.

## Code

| File | What it does |
|---|---|
| `range/core.js` | Arrow flight, scoring, phone direction, release detection |
| `range/sight.js` | Pin math and sight drawing |
| `range/animals.js`, `range/worlds.js` | 3D targets and places |
| `range/app.js` | Screens, input, game flow |
| `range/vendor/` | three.js 0.188 (MIT) |

Run the tests with `npm test` (Node 22, nothing to install).
