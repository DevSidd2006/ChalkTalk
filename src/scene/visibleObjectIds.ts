import type { ChalkScriptAction, ChalkScriptSegment } from '../contracts/chalkScript.js';

/** Reconstructs the bounded visible-ID set used for contextual tutor follow-ups. */
export function visibleObjectIds(segments: ChalkScriptSegment[], max = 100): string[] {
  const ids = new Set<string>();
  const visit = (actions: ChalkScriptAction[]): void => {
    for (const action of actions) {
      switch (action.type) {
        case 'object.create': ids.add(action.object.id); break;
        case 'object.remove': ids.delete(action.target); break;
        case 'object.duplicate': ids.add(action.newId); break;
        case 'object.group': ids.add(action.groupId); break;
        case 'board.clear': ids.clear(); break;
        case 'animation.sequence':
        case 'animation.parallel': visit(action.actions); break;
        default: break;
      }
    }
  };
  segments.forEach((segment) => visit(segment.actions));
  return [...ids].slice(0, Math.max(1, Math.min(100, max)));
}
