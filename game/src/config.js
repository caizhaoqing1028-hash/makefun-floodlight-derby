// Floodlight Derby: every tuning number in one place. Distances are metres, times seconds.
// The pitch runs along x (goal to goal) and across z (touchline to touchline); y is up.

export const STEP = 1 / 60;

export const PITCH = {
  length: 68,
  width: 42,
  halfLength: 34,
  halfWidth: 21,
  runoff: 5,
  goalWidth: 7.2,
  goalHeight: 2.44,
  goalDepth: 2.2,
  penaltyDepth: 14,
  penaltyWidth: 28,
  goalAreaDepth: 5,
  goalAreaWidth: 13,
  penaltySpot: 10,
  centreRadius: 7,
  lineWidth: 0.14,
};

export const BALL = {
  radius: 0.24,
  gravity: 19.5,
  airDrag: 0.16,
  rollFriction: 3.4,
  bounce: 0.52,
  spinCurve: 0.85,
  controlRange: 0.95,
  controlHeight: 0.9,
};

export const PLAYER = {
  radius: 0.48,
  height: 1.95,
  jogSpeed: 6.3,
  sprintSpeed: 9.0,
  accel: 26,
  turnRate: 11,
  dribbleSlow: 0.86,
  staminaMax: 100,
  sprintDrain: 15,
  recoverRate: 6.5,
  tiredBelow: 28,
  tackleRange: 1.55,
  tackleCooldown: 0.9,
  slideDistance: 3.4,
};

export const KICK = {
  passMin: 9,
  passMax: 24,
  shotMin: 17,
  shotMax: 33,
  chargeTime: 0.85,
  loftPassSpeed: 15,
  receiveLock: 0.28,
};

export const MATCH = {
  halfMinutes: 45,
  realSecondsPerHalf: 150,
  setPieceDelay: 1.15,
  goalCelebration: 3.6,
};

/** Each mentality nudges the team's block up or down the pitch and sets how many players hunt the ball. */
export const TACTICS = [
  { key: 'park', label: 'Deep Block', shift: -7, pressers: 1, width: 0.82 },
  { key: 'balanced', label: 'Balanced', shift: 0, pressers: 1, width: 1.0 },
  { key: 'press', label: 'High Press', shift: 7, pressers: 2, width: 1.08 },
];

/** Formation slots for seven a side, in a team attacking +x: [x, z] from its own goal line. */
export const FORMATION = [
  { role: 'GK', x: 1.8, z: 0 },
  { role: 'LB', x: 15, z: -10 },
  { role: 'RB', x: 15, z: 10 },
  { role: 'LM', x: 30, z: -14 },
  { role: 'CM', x: 27, z: 0 },
  { role: 'RM', x: 30, z: 14 },
  { role: 'ST', x: 44, z: 0 },
];

export const TEAMS = [
  {
    id: 'lanterns',
    name: 'Harbour Lanterns',
    short: 'HBL',
    display: 'LANTERNS',
    pattern: 'hoop',
    shirt: '#ff5a1f',
    shirtTrim: '#ffd23f',
    shorts: '#1b2440',
    socks: '#ff5a1f',
    keeper: '#f7e733',
    ring: '#ff7a2f',
    fans: ['#ff5a1f', '#ffd23f', '#1b2440', '#ffffff'],
    players: ['Okafor', 'Brannigan', 'Vesely', 'Tamura', 'Quill', 'Marchetti', 'Adeyemi', 'Lund', 'Ferro'],
  },
  {
    id: 'kestrels',
    name: 'Northgate Kestrels',
    short: 'NGK',
    display: 'KESTRELS',
    pattern: 'sash',
    shirt: '#19c3d6',
    shirtTrim: '#ffffff',
    shorts: '#f4f7fb',
    socks: '#0e5a7a',
    keeper: '#b04dff',
    ring: '#3fe0f0',
    fans: ['#19c3d6', '#ffffff', '#0e5a7a', '#9df3ff'],
    players: ['Haldane', 'Ibarra', 'Kowal', 'Seo', 'Drummond', 'Achebe', 'Lindqvist', 'Navarro', 'Poole'],
  },
];

export const SHIRT_NUMBERS = [1, 3, 2, 7, 8, 11, 9];

export const COLORS = {
  grassA: '#2f8f3a',
  grassB: '#2a8235',
  runoff: '#256d2e',
  line: '#f4f8f2',
  sky: '#0b1430',
};
