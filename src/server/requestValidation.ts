import type { PendingClarification, ProjectileParams } from '../contracts/chalktalk.js';

const CLARIFICATION_FIELDS = new Set<PendingClarification['field']>([
  'speed_mps',
  'angle_deg',
  'gravity_mps2',
  'unclear_speech',
]);

/** Parses ephemeral tutor context without trusting the client's type assertions. */
export function parsePendingClarification(value: unknown): PendingClarification | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (!CLARIFICATION_FIELDS.has(raw.field as PendingClarification['field'])) return null;
  if (!Array.isArray(raw.candidates) || raw.candidates.length > 8) return null;
  const candidates = raw.candidates.filter(
    (candidate): candidate is number => typeof candidate === 'number' && Number.isFinite(candidate) && Math.abs(candidate) <= 1_000_000
  );
  if (candidates.length !== raw.candidates.length) return null;
  if (typeof raw.original_utterance !== 'string' || raw.original_utterance.length > 500) return null;
  if (typeof raw.prompt !== 'string' || raw.prompt.length > 500) return null;
  return {
    field: raw.field as PendingClarification['field'],
    candidates,
    original_utterance: raw.original_utterance,
    prompt: raw.prompt,
  };
}

export function parseProjectileParams(value: unknown): ProjectileParams | null {
  if (value === null || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const speed = Number(raw.speed_mps);
  const angle = Number(raw.angle_deg);
  const gravity = Number(raw.gravity_mps2);
  return Number.isFinite(speed) && speed > 0 && speed <= 1000
    && Number.isFinite(angle) && angle > 0 && angle <= 90
    && Number.isFinite(gravity) && gravity > 0 && gravity <= 200
    ? { speed_mps: speed, angle_deg: angle, gravity_mps2: gravity }
    : null;
}
