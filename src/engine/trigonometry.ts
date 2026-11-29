import { TrigParams, TrigSimulationRun, LearningLevel } from '../contracts/chalktalk';

export const DEFAULT_TRIG_PARAMS: TrigParams = {
  angle_deg: 45,
  radius: 1,
};

export function calculateTrigCircle(
  params: Partial<TrigParams> = {}
): TrigSimulationRun {
  const angle = params.angle_deg ?? DEFAULT_TRIG_PARAMS.angle_deg;
  const radius = params.radius ?? DEFAULT_TRIG_PARAMS.radius;

  const rad = (angle * Math.PI) / 180;
  const sinVal = Number(Math.sin(rad).toFixed(3));
  const cosVal = Number(Math.cos(rad).toFixed(3));

  // Tan is undefined at 90 deg, 270 deg
  const mod90 = angle % 180;
  const tanVal = Math.abs(mod90 - 90) < 1e-4 ? null : Number(Math.tan(rad).toFixed(3));

  // Generate sine wave curve points from 0 to 360 deg
  const wavePoints: { deg: number; sin: number; cos: number }[] = [];
  for (let d = 0; d <= 360; d += 4) {
    const r = (d * Math.PI) / 180;
    wavePoints.push({
      deg: d,
      sin: Number(Math.sin(r).toFixed(3)),
      cos: Number(Math.cos(r).toFixed(3)),
    });
  }

  return {
    params: {
      angle_deg: angle,
      radius,
    },
    sin_val: sinVal,
    cos_val: cosVal,
    tan_val: tanVal,
    wavePoints,
  };
}

export function formatTrigSummary(run: TrigSimulationRun, level: LearningLevel): string {
  if (level === '4_7') {
    return `${run.params.angle_deg}° angle par vertical height (sine) ${run.sin_val} hai!`;
  }
  return `Angle ${run.params.angle_deg}°: sin(θ) = ${run.sin_val}, cos(θ) = ${run.cos_val}.`;
}

export function getTrigSocraticQuestion(level: LearningLevel): string {
  if (level === '4_7') {
    return 'Jab angle 0° se badhkar 90° hota hai, toh vertical height kyun badhti hai?';
  }
  return 'sin²(θ) + cos²(θ) = 1 hamesha kyun hota hai? Unit circle par Pythagoras socho.';
}
