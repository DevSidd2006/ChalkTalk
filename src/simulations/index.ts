/**
 * ChalkTalk — Simulation Platform Bootstrap
 *
 * Registers all concept engines + renderers.
 * Import this once in main.tsx or LessonPage to wire the platform.
 */

import { registerConcept } from './registry';
import { projectileEngine } from '../engine/projectileEngine';
import { ProjectileCanvasRenderer } from './renderers/ProjectileCanvasRenderer';

export function registerDefaultConcepts(): void {
  registerConcept('projectile_motion', projectileEngine, new ProjectileCanvasRenderer());
}

export { listConcepts, hasConcept, getEngine, getRenderer, getRegisteredConcept } from './registry';
export type { ConceptEngine, SimRenderer, PlatformAction, ChatMessage } from './types';
