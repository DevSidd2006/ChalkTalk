/**
 * ChalkTalk — Simulation Platform Bootstrap
 *
 * Registers all concept engines + renderers.
 * Import this once in main.tsx or LessonPage to wire the platform.
 */

import { registerConcept } from './registry';
import { projectileEngine } from '../engine/projectileEngine';
import { ProjectileCanvasRenderer } from './renderers/ProjectileCanvasRenderer';
import { freeFallEngine, pendulumEngine, uniformMotionEngine, waveEngine } from './physics/kinematics';
import { reflectionEngine, refractionEngine } from './physics/optics';
import { registerEngine } from './registry';

export function registerDefaultConcepts(): void {
  registerConcept('projectile_motion', projectileEngine, new ProjectileCanvasRenderer());
  registerEngine('uniform_motion', uniformMotionEngine);
  registerEngine('free_fall', freeFallEngine);
  registerEngine('simple_pendulum', pendulumEngine);
  registerEngine('sinusoidal_wave', waveEngine);
  registerEngine('reflection', reflectionEngine);
  registerEngine('refraction', refractionEngine);
}

export { listConcepts, hasConcept, getEngine, getRenderer, getRegisteredConcept, registerEngine } from './registry';
export type { ConceptEngine, SimRenderer, PlatformAction, ChatMessage } from './types';
