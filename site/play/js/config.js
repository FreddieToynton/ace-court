// Shared constants (metres, seconds).
export const COURT = {
  halfLen: 11.885,      // baseline z
  halfSingles: 4.115,   // singles sideline x
  halfDoubles: 5.485,
  serviceLine: 6.40,    // distance from net
  postX: 6.4,
  netCenter: 0.914,
  netPost: 1.07,
};
export const GRAVITY = 9.81;
export const BALL_R = 0.045; // drawn slightly larger than real for visibility

export function netHeight(x) {
  const t = Math.min(Math.abs(x) / COURT.postX, 1);
  return COURT.netCenter + (COURT.netPost - COURT.netCenter) * t;
}

export const SHOTS = {
  drive:   { key: 'KeyJ', label: 'Drive',   spin: 0.25, depth: 0.82, flight: 0.85, color: '#ffffff' },
  topspin: { key: 'KeyK', label: 'Topspin', spin: 1.0,  depth: 0.86, flight: 1.05, color: '#ffd34d' },
  slice:   { key: 'KeyL', label: 'Slice',   spin: -0.55,depth: 0.74, flight: 1.35, color: '#7fd1ff' },
  lob:     { key: 'KeyI', label: 'Lob',     spin: 0.35, depth: 0.88, flight: 2.15, color: '#c89bff' },
  drop:    { key: 'KeyU', label: 'Drop',    spin: -0.9, depth: 0.18, flight: 1.15, color: '#ff9b7a' },
};

export const DIFFICULTY = [
  { name: 'Rookie',  speed: 4.6, react: 0.38, error: 1.55, power: 0.82, faultP: 0.10, shotMix: ['drive','drive','slice','lob'] },
  { name: 'Club',    speed: 5.3, react: 0.30, error: 1.15, power: 0.90, faultP: 0.09, shotMix: ['drive','topspin','slice','lob'] },
  { name: 'County',  speed: 5.9, react: 0.22, error: 0.85, power: 0.96, faultP: 0.08, shotMix: ['drive','topspin','topspin','slice','drop'] },
  { name: 'Tour',    speed: 6.4, react: 0.16, error: 0.62, power: 1.02, faultP: 0.07, shotMix: ['drive','topspin','topspin','slice','drop','lob'] },
  { name: 'Legend',  speed: 7.0, react: 0.10, error: 0.42, power: 1.08, faultP: 0.05, shotMix: ['drive','drive','topspin','topspin','slice','drop','lob'] },
];
