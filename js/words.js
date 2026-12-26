// Every name and line of text, in one place. The rules for writing it are in COPY.md.
export const CAST = [
  { id: "all", name: "Everyone", line: "How to tell them apart at speed.", facts: [
    "The rider is the darkest shape. The prophet is the palest.",
    "Your people kneel to hold on. Raiders stand.",
    "Only the child wears indigo."] },
  { id: "driver", name: "The rider", line: "You.", facts: [
    "Leans back on two hooked ropes, feet wide.",
    "A dark, strapped desert suit, hooded, face covered. The cape streams sideways in a drift.",
    "Carries the stake that calls the worm.",
    "No rank, no ornament, and nobody has asked for a name.",
    "Majhul is Arabic for \u201cthe unknown one\u201d. In grammar, it\u2019s the word for a sentence that leaves out who did the deed."] },
  { id: "prophet", name: "The prophet", line: "The one the songs are about.", facts: [
    "A bone-coloured robe edged in rust.",
    "A staff with a sun at its head. You can find him by it from the far end of the worm.",
    "Stands upright while someone else steers."] },
  { id: "raider", name: "The raider", line: "Climbs aboard from the tail.", facts: [
    "Dark red hood, half a torn cape, a pale curved knife.",
    "Comes up a climbing line, one hand after the other.",
    "Always on their feet. That's why a drift can throw them."] },
  { id: "child", name: "The child", line: "Keeps the beat, and forgets nothing.", facts: [
    "A grown-up's cape, far too big.",
    "The only indigo in this desert.",
    "Carries a hand drum. When you can't see the way, listen for it."] },
  { id: "worm", name: "The worm", line: "The same one every time, the rider says.", facts: [
    "Fourteen metres thick, ringed like a tree and crusted with sand.",
    "Seven rows of teeth, and heat in the throat.",
    "One plate of its hide is lifted, and raw underneath. The worm keeps that side up, away from the sand."] }
];
const fs = (id, user, name, use, group, loop) => ({ id, user, name, use, group, loop, page: `https://freesound.org/s/${id}/` });
export const CRY = 587232; // the far voice and the last song: any id from the Voice group below
export const SOUNDS = [
  { ...fs(825860, "Vrymaa", "Desert sand, dune atmosphere", "Open desert, under everything", "Desert", true) },
  { ...fs(146914, "felix.blume", "Strong wind, Atacama desert", "Wind at speed on the worm's back", "Desert", true) },
  { ...fs(467301, "XfiXy8", "Sand sliding out of a shovel", "Sand pouring off the plates", "Desert") },
  { ...fs(438684, "craigsmith", "Small rockslide", "The tail sweeping out in a drift", "Desert") },
  { ...fs(321812, "mmasonghi", "Deep bass rumble", "The worm moving under you", "Worm", true) },
  { ...fs(222521, "uagadugu", "Cracking earthquake", "The worm breaking the surface", "Worm") },
  { ...fs(145721, "Rmutt", "Mooring rope", "The line under load. Slowed right down, the worm straining", "Worm", true) },
  { ...fs(268909, "caoimhe_s1", "Dragging", "Heels skidding on the hide", "Worm", true) },
  { ...fs(627070, "nicoproson", "Sand pour", "Sand running past the rider's head", "Desert") },
  { ...fs(428073, "newagesoup", "Smooth sub drop", "The moment a drift bites", "Worm") },
  { ...fs(149966, "NenadSimic", "Muffled distant explosion", "One beat of the stake", "People") },
  { ...fs(482801, "craigsmith", "Man, long and short yells", "The rider's shout", "People") },
  { ...fs(527740, "khenshom", "Men shouting together", "Your people answering", "People") },
  { ...fs(803168, "salemaudio", "Vocal efforts", "The rider's effort and breath", "People") },
  { ...fs(855844, "Sadiquecat", "Long bamboo stick whoosh", "The line thrown over the rider's head", "People") },
  { ...fs(345636, "cabled_mess", "Frame drum", "The child's hand drum", "People") },
  { ...fs(399926, "Kinoton", "Carabiner on a harness", "Your people hooking in", "People") },
  { ...fs(701647, "IENBA", "Fabric flapping", "The rider's cape", "People") },
  { ...fs(101871, "DickBlox", "Crowd shouting", "Raiders behind you", "People") },
  { ...fs(587232, "womb_affliction", "Lament #5", "The far voice on the title, and the last song", "Voice"), lic: "CC BY 4.0" }
].map(s => ({ ...s, src: new URL(`../sounds/${s.id}.mp3`, import.meta.url).href }));
const W = "https://upload.wikimedia.org/wikipedia/commons/thumb/", C = "https://commons.wikimedia.org/wiki/File:";
const ph = (h, f, who, lic, took, w = 1280) => ({ img: `${W}${h}/${f}/${w}px-${f}`, page: C + f, who, lic, took });
export const PHOTOS = [
  ph("5/57", "Liwa_Desert_-_Empty_Quarter_-_Abu_Dhabi_UAE_2.jpg", "Eugfralan2", "CC BY-SA 4.0", "Liwa, Abu Dhabi. The knife-edge crest, lit on one side and dark on the other."),
  ph("a/ab", "Liwa_desert.jpg", "ShiluGeo1PU", "CC BY-SA 4.0", "Liwa. The pale haze and the way far dunes fade."),
  ph("8/85", "Desert_ripples_%284184941765%29.jpg", "Peter Dowley", "CC BY 2.0", "Wind ripples across the windward side."),
  ph("6/6f", "Liwa_Desert_Dune.jpg", "JSPhotography2016", "CC BY-SA 4.0", "Liwa. Lit and middle sand colours."),
  ph("5/5b", "Red_sand_of_the_Wadi_Rum_desert.jpg", "John Romano D'Orazio", "CC BY-SA 4.0", "Wadi Rum, Jordan. Rust sand, the colour of the prophet's edging."),
  ph("0/01", "Desert_plain_and_sandstone_massifs%2C_Wadi_Rum%2C_Jordan%2C_2018.jpg", "Middle East Minorities", "CC BY 4.0", "Wadi Rum. The stacked sandstone on the horizon."),
  ph("2/2b", "63_Bedu%C3%AD_a_la_vall_d%27Um_Ixr%C3%ADn_%28Wadi_Ram%29.jpg", "Enric", "CC BY-SA 4.0", "Wadi Rum. How a head wrap falls on the shoulders.", 960)
];
export const SOURCES = {
  land: "These photos show Liwa in Abu Dhabi and Wadi Rum in Jordan. They guided the shapes and colours of this desert. None of them is used inside the game.",
  gear: "The gear is plain desert kit: a hooded suit, hooks and lines, a curved knife, and a stake to call the worm.",
  made: [
    ["https://static.makehumancommunity.org/", "MakeHuman", "Bodies, faces, hair and clothes for the people, reshaped and recoloured. CC0."],
    ["https://quaternius.com/", "Quaternius", "The movement in the walking, climbing, falling and knife work. CC0."],
    ["https://polyhaven.com/license", "Poly Haven", "Surfaces for the rock, metal, linen and hide, and the crane and pipes on the ship. CC0."],
    ["https://science.nasa.gov/3d-resources/", "NASA 3D Resources", "Shapes for the ship's deck, mast, tank, booster and pod. NASA has no part in this game and doesn't endorse it."]
  ],
  tech: "3D by three.js, MIT licence. Type is Vollkorn SC, Aref Ruqaa, Alegreya and Alegreya Sans, SIL Open Font Licence."
};

// The story. The rider is always "they", and never a "driver": nobody drives a worm. `touch` versions are used on phones.
export const UI = {
  title: "Majhul", titleAr: "مجهول", under: "The nameless rider", // Arabic, "the unknown one"; also the grammar word for a sentence that hides who did the deed
  premise: "At dusk a ship will lift a captured worm off this world. A prophet has sworn to stop it. You ride.",
  play: "Play", cont: "Carry on", again: "Start again", sure: "Start over and lose your place",
  soundOn: "Sound: on", soundOff: "Sound: off", extras: "Extras", back: "Back", skip: "Skip the walk",
  ride: "Ride", next: "Go on", walk: "Walk", paused: "Paused", resume: "Carry on", restart: "Start this ride again",
  quit: "Back to the title", pause: "Pause", shout: "Shout", turn: "Turn your phone sideways", turnWhy: "Still upright? Turn off the rotation lock.", turnIt: "Play sideways", best: "Best on a laptop, with the sound on.",
  drift: "Drift", hold: "Hold", tap: "Tap", full: "To fill the screen, tap Share, then Add to Home Screen.",
  raidersLeft: n => n === 1 ? "1 raider left" : n + " raiders left", asks: "Who was the rider?", yourName: "Your name", mine: "That was me"
};
export const RIDE_NAMES = ["The call", "The raiders", "The sight", "The other worm", "The storm", "The ship"];
export const GOALS = ["Turn the worm north, toward the ship.", "Keep the raiders off the prophet.", "Remember what the prophet saw.", "Keep clear of the other worm.", "Follow the drum through the storm.", "Cut the four cables. Free the worm."];
export const BEFORE = [
  ["He stood and called the worm.", "He lifted one hand", "and it lay down like a dog", "and waited while he climbed."],
  ["A hundred men climbed its back.", "He did not turn his head.", "He lifted one hand", "and they were gone."],
  ["The road split in two.", "He lifted one hand", "and saw where death was waiting", "and took the other road."],
  ["Death rode up beside him", "in a red hood.", "He lifted one hand", "and death looked away."],
  ["The sand stood up and hid the sun.", "He lifted one hand", "and walked in with his eyes shut.", "Nobody told him the way."],
  ["An iron ship came down", "and tied up the oldest worm.", "He lifted one hand", "and the ropes let go."]
];
export const AFTER = [
  ["He looked to the north", "and the earth turned under him."],
  ["He threw a hundred men from its back", "and never moved his feet."],
  ["The stones knew his name", "and leaned out of his way."],
  ["He outran death", "and never once hurried."],
  ["He came out of the storm", "with no sand in his robe."]
];
export const LAST = n => ["He stood and called the worm.", [n, " planted the stake."], "He threw a hundred men from its back.", [n, " leaned until they fell."], "He lifted one hand.", [n, " held on with both."], "He outran death.", [n, " was the rider."]];
export const CREW_END = ["None of your people rode to the end.", "One of your people rode to the end.", "Two of your people rode to the end.", "All three of your people rode to the end."];
export const LINES = {
  sees: "The prophet sees ahead. Watch and remember.", now: ["Now ride it. Steer with the left and right arrows.", "Now ride it. Steer with your left thumb."], again: ["He sees it again. Press Space to skip.", "He sees it again. Tap Drift to skip."],
  sees_clear: "This way is open. Remember it.", sees_open: "This way is open. You'll need to drift.", sees_closed: "Dead end. Take the other way.", sees_raiders: "Raiders wait here. Be ready to drift.",
  sees_half: "One side falls. Keep to the other side.", sees_weave: "First one side falls, then the other. Switch sides.", sees_toll: "Open, but you lose one of your people.", sees_roll: "A wave of sand. Cross where it's lowest.",
  aboard: ["Raiders climbing on. Press S to shout, then drift.", "Raiders climbing on. Tap Shout, then drift."], loose: "Raiders gone.", taken: "Raiders took one of your people.", stones: "The rocks took one of your people.", bricks: "The wall took one of your people.", roll: "The sand threw one of your people.",
  run: ["Open sand. Press S and the worm runs.", "Open sand. Tap Shout and the worm runs."],
  spice: "That orange sand is spice. Ride through it.", ate: "Spice. The worm can run again sooner.", all: "All the spice. Shout and the worm runs.", rightway: "You remembered. The worm can run again sooner.",
  ahead: "{n} s ahead of your best.", behind: "{n} s behind your best.",
  walk: ["Hold Space to walk up the dune.", "Hold to walk up the dune."],
  plant: ["Hold Space to plant the stake.", "Hold to plant the stake."],
  listen: "Wait. The beat calls the worm.",
  coming: "There. The ground is moving.",
  leap: ["Now jump. Press Space.", "Now jump. Tap."],
  release: ["Let go, then press Space.", "Lift your thumb, then tap."],
  soon: "Not yet. Let it come alongside.",
  missed: "It passed you. It's coming round again.",
  steer: ["Steer with the left and right arrows.", "Slide your left thumb to steer."],
  shout: ["Press S to shout. Your people hold on.", "Tap Shout. Your people hold on."],
  lean: ["Steer, then hold Space to drift that way.", "Slide to steer, then hold Drift."],
  other: ["Now drift the other way.", "Now drift the other way."],
  north: "Ship on your {side}. Drift until you face it.",
  northon: "Almost there. One more drift, toward the ship.",
  letgo: "Let go.", longer: "Hold the drift longer.",
  raiders: ["Raiders climbing on. Press S to shout, then drift.", "Raiders climbing on. Tap Shout, then drift."],
  rock: "Drift {side} when you reach the rocks.",
  wait: "Not yet. Let go until the bend.",
  brace: ["Bend ahead. Press S so your people hold on.", "Bend ahead. Tap Shout so your people hold on."],
  bend: ["Now steer {side} and hold Space.", "Now slide {side} and hold Drift."],
  round: "Keep holding round the bend.",
  other_way: ["The other way. Steer {side}.", "The other way. Slide {side}."],
  beside: "Another rider is coming alongside.",
  charge: "The other worm, on your {side}. Drift {away}.",
  drum: "Drum on your {side}. Steer toward it.", drumon: "Good. Keep the drum ahead.",
  hard: "The drum is far {side}. Drift {side}.",
  ship: "Pass a cable, then drift away. The tail cuts it.",
  cut: "Cable cut.", cut3: "One cable left.",
  turnback: "The ship is behind you. Turn {side}."
};
export const GONE = "You lost one of your people.";
export const SLIPPING = { child: "The child is slipping. Let go.", prophet: "The prophet is slipping. Let go." };
export const LOSS = {
  fell: "That was a dead end. Take the other way.", left: "You left the way. Stay between the walls.", stone: "You hit a rock. Steer round it sooner.", under: "That side falls. Keep to the other side.", both: "First one side falls, then the other. Switch sides.", sank: "That way sinks. Take the other way.", opened: "The sand opens there. Keep to the other side.",
  prophet: "The prophet fell. Shout before you drift.", child: "The child fell. Shout before you drift.", overheld: "You held too long. Let go sooner.",
  reached: "Raiders reached the prophet. Drift sooner.", crash: "You hit the rock. Drift with the bend.", wide: "Too wide. Drift to get round the bend.", struck: "The other worm struck you. Drift away sooner.",
  storm: "You lost the drum. Turn toward the beat."
};
export const PRIVACY = {
  count: ["The game counts rides: where they start, where they end, how long they take and how smoothly they run. That shows what to fix next.", "The count notes your country and whether you play on a phone. Your device gets a random number, so a second visit isn't taken for a new player. The count never includes your name or anything you type."],
  said: "Your browser asks sites not to track you, so this is off.",
  board: "A name you put on today's board can be seen by everybody who plays. It comes off after about eight days."
};
