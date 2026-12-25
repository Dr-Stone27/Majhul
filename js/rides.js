// The six rides as plain data. game.js reads the beats in order.
// A beat waits `after` seconds, does what it names, then waits for `until`.
//   cp: restart from here after a loss.  say: a line, kept up until `until` is met.
//   until: steer | shout | lean | north | raiders | pass | dodge | leg | cables
// Headings are radians; positive `turn` or `dir` means to the driver's right.
export const RIDES = [
  { mood: "dawn", at: [300, -120], beats: [
    { cp: true, after: 4, say: "steer", until: "steer" },
    { after: 6, say: "shout", until: "shout" },
    { after: 2.5, say: "lean", until: "lean" },
    { cp: true, after: 5, say: "other", until: "lean" },
    { cp: true, after: 6, say: "north", turn: 1.3, until: "north" },
    { after: 2.5 }
  ] },
  { mood: "morning", at: [1900, 400], beats: [
    { cp: true, after: 6, raiders: 2, say: "raiders", until: "raiders", limit: 55 },
    { cp: true, after: 7, raiders: 3, say: "raiders", until: "raiders", limit: 55 },
    { cp: true, after: 7, raiders: 4, say: "raiders", until: "raiders", limit: 55 },
    { after: 2.5 }
  ] },
  { mood: "noon", at: [-1700, 900], beats: [
    { cp: true, after: 6, pass: { lead: 160, radius: 88, angle: 1.1, dir: 1, out: 60, wall: 34 }, say: "rock", until: "pass" },
    { cp: true, after: 5, pass: { lead: 160, radius: 70, angle: 1.4, dir: -1, out: 60, wall: 32 }, say: "rock", until: "pass" },
    { cp: true, after: 5, pass: { lead: 160, radius: 62, angle: 1.5, dir: 1, out: 70, wall: 30 }, say: "rock", until: "pass" },
    { after: 2 }
  ] },
  { mood: "gold", at: [900, -1800], beats: [
    { cp: true, after: 5, rival: -1, say: "beside", until: "dodge", limit: 60 },
    { cp: true, after: 7, rival: 1, until: "dodge", limit: 60 },
    { cp: true, after: 8, rival: -1, until: "dodge", limit: 60 },
    { after: 2, norival: true },
    { after: 2 }
  ] },
  { mood: "storm", at: [-600, -2200], beats: [
    { cp: true, after: 3, storm: 1 },
    { after: 6, say: "drum", leg: 0.7, within: 16, until: "leg" },
    { after: 4, say: "drum", leg: -1.0, within: 16, until: "leg" },
    { cp: true, after: 4, storm: 1, say: "drum", leg: 0.9, within: 15, until: "leg" },
    { after: 4, say: "drum", leg: -0.7, within: 14, until: "leg" },
    { cp: true, after: 6, storm: 1, say: "hard", leg: 1.9, within: 6.5, wall: true, until: "leg" },
    { after: 2 }
  ] }, // the storm is still up when the next verse begins, and clears to show the ship
  { mood: "dusk", at: [2400, -900], beats: [
    { cp: true, after: 6, ship: true, say: "ship", until: "cables", n: 1 },
    { cp: true, after: 3, until: "cables", n: 2 },
    { cp: true, after: 4, raiders: 3, say: "raiders", until: "raiders", limit: 60 },
    { cp: true, after: 4, until: "cables", n: 3 },
    { cp: true, after: 3, until: "cables", n: 4 }
  ] }
];
