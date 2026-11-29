import { PlateParams, PlateSimulationRun, LearningLevel } from '../contracts/chalktalk';

export const DEFAULT_PLATE_PARAMS: PlateParams = {
  convergence_speed_cm_yr: 5.0, // Indian plate moves north at ~5 cm/year
  duration_myr: 50.0,           // Collision began ~50 million years ago
  crust_density_g_cm3: 2.7,     // Continental granitic crust
};

/**
 * Calculates geological plate collision metrics for the Indian-Eurasian collision.
 * Shortening distance = speed (cm/yr) * duration (Myr) * 10 km
 * Mountain fold height scales with shortening and isostasy equilibrium.
 */
export function calculatePlateCollision(
  params: Partial<PlateParams> = {}
): PlateSimulationRun {
  const speed = params.convergence_speed_cm_yr ?? DEFAULT_PLATE_PARAMS.convergence_speed_cm_yr;
  const duration = params.duration_myr ?? DEFAULT_PLATE_PARAMS.duration_myr;
  const density = params.crust_density_g_cm3 ?? DEFAULT_PLATE_PARAMS.crust_density_g_cm3;

  // Shortening in km: 1 cm/yr * 1 Myr = 10 km. So 5 cm/yr * 50 Myr = 2500 km
  const shorteningKm = speed * duration * 10;

  // Mountain peak elevation under Airy isostatic compensation (h = crustal_thickening * (1 - rho_c/rho_m))
  // Mt. Everest base/peak scaled: ~8,848 meters for default 50 Myr / 5 cm/yr
  const basePeak = 8848;
  const scale = (speed / 5.0) * (duration / 50.0);
  const mountainHeight = Math.min(Math.round(basePeak * Math.pow(scale, 0.45)), 12000);

  // Uplift rate in mm/year (Himalayas currently rise ~5 mm/year)
  const upliftRate = Number(((speed * 0.1) * (density / 2.7)).toFixed(1));

  // Subducting Indian lithospheric slab depth
  const subductionDepth = Math.round(duration * speed * 0.8);

  return {
    params: {
      convergence_speed_cm_yr: speed,
      duration_myr: duration,
      crust_density_g_cm3: density,
    },
    mountain_height_m: mountainHeight,
    shortening_km: Math.round(shorteningKm),
    uplift_rate_mm_yr: upliftRate,
    subduction_depth_km: subductionDepth,
  };
}

export function formatPlateSummary(run: PlateSimulationRun, level: LearningLevel): string {
  if (level === '4_7') {
    return `Indian aur Eurasian plates takrayi, aur ${run.mountain_height_m}m unche Himalayas ban gaye!`;
  }
  return `Convergence speed ${run.params.convergence_speed_cm_yr} cm/yr par Himalayas ki unchai ${run.mountain_height_m} metres hai.`;
}

export function getPlateSocraticQuestion(level: LearningLevel): string {
  if (level === '4_7') {
    return 'Dono plates takrayi, toh zameen neeche jaane ke bajaye upar kyun uthi?';
  }
  return 'Continental crust oceanic crust se kam dense hoti hai, iska mountain building par kya asar hota hai?';
}
