// Starting data: your exercises and routines as you described them.
// Everything here can be edited in the app afterwards.

const ex = (id, name, muscle, weight, repMin, repMax, opts = {}) => ({
  id, name, muscle, repMin, repMax,
  startWeight: weight,
  startReps: opts.reps ?? repMax,
  startL: opts.L ?? null,
  startR: opts.R ?? null,
  unilateral: !!opts.uni,
  sets: 2,
});

export const SEED_EXERCISES = [
  // Push
  ex('ex_incline_smith', 'Incline Smith Chest Press', 'Chest', 50, 5, 5),
  ex('ex_pec_fly', 'Pec Fly', 'Chest', 107, 5, 6),
  ex('ex_incline_db', 'Incline DB Bench', 'Chest', 28, 7, 8),
  ex('ex_tri_crossbody', 'Tricep Crossbody', 'Triceps', 20.3, 7, 8, { uni: true, L: 7, R: 8 }),
  ex('ex_machine_chest', 'Machine Chest Press', 'Chest', 75.3, 5, 5),
  ex('ex_seated_tri', 'Seated Tricep Press', 'Triceps', 82, 7, 7),
  ex('ex_lat_raise_rope', 'Lat Raise (Rope)', 'Shoulders', 16.3, 6, 7, { uni: true, L: 6, R: 7 }),
  ex('ex_top_half_shoulder', 'Top Half Shoulder Press', 'Shoulders', 50, 8, 8),
  // Pull
  ex('ex_preacher', 'Preacher Curl', 'Biceps', 59, 5, 5),
  ex('ex_rope_hammer', 'Rope Hammer Curl', 'Biceps', 59, 7, 7),
  ex('ex_db_hammer', 'DB Hammer Curl', 'Biceps', 20, 7, 8),
  ex('ex_lat_pulldown', 'Lat Pulldown', 'Back', 68.3, 5, 6),
  ex('ex_wide_cs_row', 'Wide Chest Supported Row', 'Back', 56.6, 6, 7),
  ex('ex_sa_cs_row', 'Single Arm Chest Supported Row', 'Back', 56.6, 8, 8, { uni: true, L: 8, R: 8 }),
  ex('ex_rear_delt', 'Rear Delt Pec Dec', 'Shoulders', 73, 7, 7),
  // Legs
  ex('ex_leg_press_plates', 'Leg Press (Plates)', 'Quads', 100, 7, 7),
  ex('ex_leg_ext', 'Leg Extension', 'Quads', 52, 7, 8),
  ex('ex_abductor', 'Abductor Machine', 'Glutes', 61.3, 8, 9),
  ex('ex_calf_machine', 'Calf Raise Machine', 'Calves', 76, 6, 7),
  ex('ex_ham_curl', 'Hamstring Curl', 'Hamstrings', 41, 6, 6),
  ex('ex_ab_crunch', 'Ab Crunch Machine', 'Abs', 41, 6, 6),
  ex('ex_leg_press_machine', 'Leg Press (Machine)', 'Quads', 86, 7, 7),
];

export const SEED_ROUTINES = [
  { id: 'rt_push', name: 'Push', color: '#ff5a1f', free: false, exerciseIds: ['ex_incline_smith', 'ex_pec_fly', 'ex_incline_db', 'ex_tri_crossbody', 'ex_machine_chest', 'ex_seated_tri', 'ex_lat_raise_rope', 'ex_top_half_shoulder'] },
  { id: 'rt_pull', name: 'Pull', color: '#3d9bff', free: false, exerciseIds: ['ex_preacher', 'ex_rope_hammer', 'ex_db_hammer', 'ex_lat_pulldown', 'ex_wide_cs_row', 'ex_sa_cs_row', 'ex_rear_delt'] },
  { id: 'rt_legs', name: 'Legs', color: '#b6f23a', free: false, exerciseIds: ['ex_leg_press_plates', 'ex_leg_ext', 'ex_abductor', 'ex_calf_machine', 'ex_ham_curl', 'ex_ab_crunch', 'ex_leg_press_machine'] },
  { id: 'rt_upper', name: 'Upper', color: '#c77dff', free: true, exerciseIds: [] },
  { id: 'rt_lower', name: 'Lower', color: '#ffc53d', free: true, exerciseIds: [] },
];

// Friday = Push. The cycle is 7 entries long, so it lines up with the week.
export const SEED_CYCLE = ['rt_push', 'rt_pull', 'rt_legs', 'rest', 'rt_upper', 'rt_lower', 'rest'];

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Other'];

// Turns whatever is stored ("shoulder", " Shoulders", "delts"…) into one of MUSCLES, so no exercise is ever hidden.
const ALIASES = { shoulder: 'Shoulders', delt: 'Shoulders', lat: 'Back', row: 'Back', pec: 'Chest', bicep: 'Biceps', tricep: 'Triceps',
  quad: 'Quads', leg: 'Quads', hamstring: 'Hamstrings', glute: 'Glutes', calf: 'Calves', calves: 'Calves', ab: 'Abs', core: 'Abs' };
export function normMuscle(m) {
  const k = String(m || '').trim().toLowerCase();
  if (!k) return 'Other';
  const exact = MUSCLES.find((x) => x.toLowerCase() === k);
  if (exact) return exact;
  for (const [a, v] of Object.entries(ALIASES)) if (k.startsWith(a)) return v;
  return MUSCLES.find((x) => x.toLowerCase().startsWith(k.slice(0, 4))) || 'Other';
}
