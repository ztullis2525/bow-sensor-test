// How the game's coordinates sit on tarkov.dev's map drawings. Worked out by lining up every locked door, loot spot
// and spawn with the drawn buildings and ground, then checked by eye. Maps left out here have no drawing that lined up for certain,
// so they are shown as dots instead.
// size is the drawing's own width and height. x = game axis * scale + shift.
const URL = (n) => `https://assets.tarkov.dev/maps/svg/${n}.svg`;
const south = (name, size, kx, ky, tx, ty) => ({ image: URL(name), size, to: (p) => [-p.x * kx + tx, p.z * ky + ty] });

const FITS = {
  customs: south('Customs', [1062.4827, 535.17401], 0.9906, 0.9892, 691.93, 301.68),
  woods: south('Woods', [1472.7926, 1420.5995], 1.055, 1.055, 673.96, 955.97),
  lighthouse: south('Lighthouse', [1059.3752, 1722.9499], 1.001, 1.0033, 514.42, 999.8),
  shoreline: south('Shoreline', [1559.5717, 1032.4935], 0.9959, 0.9959, 504.9, 413.52),
  reserve: south('Reserve', [827.28742, 761.16437], 1.392, 1.392, 404.83, 382.59),
  interchange: south('Interchange', [1127.6852, 947.02582], 1.0927, 1.091, 653.4, 482.2),
  'streets-of-tarkov': south('StreetsOfTarkov', [605.32395, 831.57753], 1.005, 1.0064, 324.03, 297.01),
  'ground-zero': south('GroundZero', [348.92543, 488.44792], 0.995, 0.995, 249.26, 125.17),
  factory: { image: URL('Factory'), size: [130.81831, 141.23242], to: (p) => [-p.z * 0.992 + 66.8, -p.x * 0.97 + 76.7] },
};
module.exports = { FITS };
