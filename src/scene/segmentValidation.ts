import type { ChalkScriptAction } from '../contracts/chalkScript.js';
import { SceneGraph } from './sceneGraph.js';

/** Checks structural and object-reference validity without mutating the live graph. */
export function canApplySegment(graph: SceneGraph, actions: ChalkScriptAction[]): boolean {
  const probe = new SceneGraph();
  const seed = graph.all().map((object) => ({ type: 'object.create' as const, object }));
  const seeded = probe.applyBatch(seed, probe.getRevision());
  if (!seeded.accepted) return false;
  const ordered: ChalkScriptAction[] = [];
  const expand = (items: ChalkScriptAction[]): void => {
    for (const action of items) {
      if (action.type === 'animation.sequence' || action.type === 'animation.parallel') expand(action.actions);
      else ordered.push(action);
    }
  };
  expand(actions);
  for (const action of ordered) {
    // These actions are owned by playback or other host systems, not the scene graph.
    if (action.type === 'animation.wait' || action.type.startsWith('camera.') ||
        action.type.startsWith('interaction.') || action.type.startsWith('simulation.') ||
        action.type.startsWith('tutor.') || action.type === 'board.snapshot') continue;
    // Clearing an already empty graph is a valid no-op; SceneGraph.applyBatch
    // rejects state batches when an action reports no mutation.
    if (action.type === 'board.clear' && probe.size === 0) continue;
    const result = probe.applyBatch([action], probe.getRevision());
    if (!result.accepted) return false;
  }
  return true;
}
