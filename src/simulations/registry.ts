/**
 * ChalkTalk — Concept Registry
 *
 * Register each subject as a plug-in pair: Engine + Renderer.
 * LessonPage looks up the renderer by `action.concept` and renders it.
 */

import type {
  ConceptEngine,
  SimRenderer,
} from './types';

const ENGINE_REGISTRY = new Map<string, ConceptEngine>();
const RENDERER_REGISTRY = new Map<string, SimRenderer>();

export function registerConcept(
  concept: string,
  engine: ConceptEngine,
  renderer: SimRenderer
): void {
  ENGINE_REGISTRY.set(concept, engine);
  RENDERER_REGISTRY.set(concept, renderer);
}

/** Registers a deterministic model before a renderer is available. */
export function registerEngine(concept: string, engine: ConceptEngine): void {
  ENGINE_REGISTRY.set(concept, engine);
}

export function getEngine(concept: string): ConceptEngine | undefined {
  return ENGINE_REGISTRY.get(concept);
}

export function getRenderer(concept: string): SimRenderer | undefined {
  return RENDERER_REGISTRY.get(concept);
}

export function listConcepts(): string[] {
  return Array.from(ENGINE_REGISTRY.keys());
}

export function hasConcept(concept: string): boolean {
  return ENGINE_REGISTRY.has(concept);
}

export interface RegisteredConcept {
  concept: string;
  engine: ConceptEngine;
  renderer: SimRenderer;
}

export function getRegisteredConcept(concept: string): RegisteredConcept | undefined {
  const engine = ENGINE_REGISTRY.get(concept);
  const renderer = RENDERER_REGISTRY.get(concept);
  if (!engine || !renderer) return undefined;
  return { concept, engine, renderer };
}
