/**
 * ChalkTalk — ChalkScript protocol
 *
 * ChalkScript is the versioned, strongly typed, declarative animation language
 * that forms the central interface between the AI teacher and the visual
 * runtime. It describes what to draw, how to animate it, when to narrate, and
 * how students may interact with it.
 *
 * Design principles (from the system implementation prompt):
 * - Schema versioning.
 * - Stable object / lesson / scene / segment / turn / board revision ids.
 * - Ordered actions with object references, action dependencies, parallel and
 *   sequential animations.
 * - Narration segments, interaction checkpoints, error handling, cancellation,
 *   replay, scene snapshots, backward-compatible adapters.
 * - Discriminated TypeScript unions with runtime validation.
 * - Single shared source of truth for frontend and backend contracts.
 * - No unbounded loops or unrestricted expressions. No arbitrary executable code.
 */

export const CHALKSCRIPT_VERSION = '1.0';

export type ChalkScriptVersion = '1.0';

export type LessonId = string;
export type SceneId = string;
export type SegmentId = string;
export type TurnId = string;
export type BoardRevision = number;
export type ObjectId = string;

// ---------------------------------------------------------------------------
// Coordinate system
// ---------------------------------------------------------------------------

export type Coord = number; // normalized 0-1000 canvas space unless world-space flag set

export interface Point2D {
  x: Coord;
  y: Coord;
}

export interface Size2D {
  width: Coord;
  height: Coord;
}

// ---------------------------------------------------------------------------
// Primitive object kinds
// ---------------------------------------------------------------------------

export type PrimitiveKind =
  | 'point'
  | 'line'
  | 'polyline'
  | 'polygon'
  | 'rectangle'
  | 'circle'
  | 'ellipse'
  | 'arc'
  | 'bezier'
  | 'freeform'
  | 'arrow'
  | 'vector'
  | 'angle'
  | 'brace'
  | 'dashed'
  | 'text'
  | 'equation'
  | 'table'
  | 'matrix'
  | 'axes'
  | 'graph'
  | 'grid'
  | 'region'
  | 'particle'
  | 'group';

export type PrimitiveStyle = {
  fill?: string;
  stroke?: string;
  strokeWidth?: Coord;
  opacity?: number; // 0-1
  visible?: boolean;
  layer?: number; // higher = drawn on top
  pathProgress?: number; // 0-1 reveal progress for traced paths
};

// ---------------------------------------------------------------------------
// Primitive object model (renderer-independent)
// ---------------------------------------------------------------------------

export interface PrimitiveObject {
  id: ObjectId;
  kind: PrimitiveKind;
  geometry: Record<string, unknown>; // kind-specific geometry (points, radius, etc.)
  position?: Point2D;
  size?: Size2D;
  transform?: {
    rotation?: Coord; // degrees
    scale?: Coord;
  };
  style?: PrimitiveStyle;
  parentId?: ObjectId; // group membership
  label?: string;
  semanticRole?: string; // e.g. 'incident_ray', 'triangle_abc', 'equation_step_2'
  scientificMeaning?: string;
  createdRevision?: BoardRevision;
  modifiedRevision?: BoardRevision;
}

// ---------------------------------------------------------------------------
// Animation actions (discriminated union)
// ---------------------------------------------------------------------------

export type Easing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface AnimationTiming {
  durationMs?: number;
  startOffsetMs?: number;
  easing?: Easing;
  loopCount?: number; // bounded
}

export interface ObjectCreateAction {
  type: 'object.create';
  object: PrimitiveObject;
}

export interface ObjectUpdateAction {
  type: 'object.update';
  target: ObjectId;
  patches: Partial<PrimitiveObject>;
}

export interface ObjectRemoveAction {
  type: 'object.remove';
  target: ObjectId;
}

export interface ObjectDuplicateAction {
  type: 'object.duplicate';
  target: ObjectId;
  newId: ObjectId;
}

export interface ObjectGroupAction {
  type: 'object.group';
  targets: ObjectId[];
  groupId: ObjectId;
}

export interface ObjectUngroupAction {
  type: 'object.ungroup';
  groupId: ObjectId;
}

export interface ObjectMoveAction {
  type: 'object.move';
  target: ObjectId;
  to: Point2D;
  timing?: AnimationTiming;
}

export interface ObjectRotateAction {
  type: 'object.rotate';
  target: ObjectId;
  rotation: Coord; // degrees
  timing?: AnimationTiming;
}

export interface ObjectScaleAction {
  type: 'object.scale';
  target: ObjectId;
  scale: Coord;
  timing?: AnimationTiming;
}

export interface ObjectMorphAction {
  type: 'object.morph';
  target: ObjectId;
  toGeometry: Record<string, unknown>;
  timing?: AnimationTiming;
}

export interface ObjectFadeAction {
  type: 'object.fade';
  target: ObjectId;
  opacity: Coord; // 0-1
  timing?: AnimationTiming;
}

export interface ObjectHighlightAction {
  type: 'object.highlight';
  target: ObjectId;
  color?: string;
  timing?: AnimationTiming;
}

export interface ObjectUnhighlightAction {
  type: 'object.unhighlight';
  target: ObjectId;
}

export interface ObjectRecolorAction {
  type: 'object.recolor';
  target: ObjectId;
  color: string;
}

export interface ObjectTraceAction {
  type: 'object.trace';
  target: ObjectId;
  durationMs: number;
}

export interface ObjectFollowPathAction {
  type: 'object.followPath';
  target: ObjectId;
  pathId: ObjectId;
  durationMs: number;
}

export interface ObjectSetVisibilityAction {
  type: 'object.setVisibility';
  target: ObjectId;
  visible: boolean;
}

export interface ObjectSetLayerAction {
  type: 'object.setLayer';
  target: ObjectId;
  layer: number;
}

export interface PathDrawAction {
  type: 'path.draw';
  target: ObjectId;
  durationMs: number;
}

export interface TextWriteAction {
  type: 'text.write';
  target: ObjectId;
  text: string;
  timing?: AnimationTiming;
}

export interface EquationWriteAction {
  type: 'equation.write';
  target: ObjectId;
  latex: string;
  timing?: AnimationTiming;
}

export interface GraphPlotAction {
  type: 'graph.plot';
  target: ObjectId;
  series: Array<{ label?: string; points: Point2D[] }>;
  timing?: AnimationTiming;
}

export interface GraphUpdateAction {
  type: 'graph.update';
  target: ObjectId;
  seriesIndex: number;
  points: Point2D[];
}

export interface CameraPanAction {
  type: 'camera.pan';
  to: Point2D;
  timing?: AnimationTiming;
}

export interface CameraZoomAction {
  type: 'camera.zoom';
  factor: Coord;
  timing?: AnimationTiming;
}

export interface CameraFocusAction {
  type: 'camera.focus';
  target: ObjectId;
  timing?: AnimationTiming;
}

export interface BoardClearAction {
  type: 'board.clear';
}

export interface BoardSnapshotAction {
  type: 'board.snapshot';
  label?: string;
}

export interface AnimationWaitAction {
  type: 'animation.wait';
  durationMs: number;
}

export interface AnimationParallelAction {
  type: 'animation.parallel';
  actions: ChalkScriptAction[];
}

export interface AnimationSequenceAction {
  type: 'animation.sequence';
  actions: ChalkScriptAction[];
}

export interface InteractionCreateAction {
  type: 'interaction.create';
  target: ObjectId;
  kind: 'tap' | 'drag' | 'hover';
  onTrigger?: string; // semantic label, resolved by client
}

export interface InteractionRemoveAction {
  type: 'interaction.remove';
  target: ObjectId;
}

export interface SimulationCreateAction {
  type: 'simulation.create';
  target: ObjectId;
  concept: string;
  params: Record<string, unknown>;
}

export interface SimulationUpdateAction {
  type: 'simulation.update';
  target: ObjectId;
  params: Record<string, unknown>;
}

export interface SimulationCompareAction {
  type: 'simulation.compare';
  baseline: ObjectId;
  comparison: ObjectId;
}

export interface SimulationResetAction {
  type: 'simulation.reset';
  target: ObjectId;
}

export interface TutorSpeakAction {
  type: 'tutor.speak';
  text: string;
  language?: 'en' | 'hi' | 'hinglish';
}

export interface TutorAskAction {
  type: 'tutor.ask';
  text: string;
  language?: 'en' | 'hi' | 'hinglish';
  nextQuestion?: string | null;
}

export type ChalkScriptAction =
  | ObjectCreateAction
  | ObjectUpdateAction
  | ObjectRemoveAction
  | ObjectDuplicateAction
  | ObjectGroupAction
  | ObjectUngroupAction
  | ObjectMoveAction
  | ObjectRotateAction
  | ObjectScaleAction
  | ObjectMorphAction
  | ObjectFadeAction
  | ObjectHighlightAction
  | ObjectUnhighlightAction
  | ObjectRecolorAction
  | ObjectTraceAction
  | ObjectFollowPathAction
  | ObjectSetVisibilityAction
  | ObjectSetLayerAction
  | PathDrawAction
  | TextWriteAction
  | EquationWriteAction
  | GraphPlotAction
  | GraphUpdateAction
  | CameraPanAction
  | CameraZoomAction
  | CameraFocusAction
  | BoardClearAction
  | BoardSnapshotAction
  | AnimationWaitAction
  | AnimationParallelAction
  | AnimationSequenceAction
  | InteractionCreateAction
  | InteractionRemoveAction
  | SimulationCreateAction
  | SimulationUpdateAction
  | SimulationCompareAction
  | SimulationResetAction
  | TutorSpeakAction
  | TutorAskAction;

// ---------------------------------------------------------------------------
// Lesson / scene / segment model
// ---------------------------------------------------------------------------

export interface ChalkScriptNarration {
  text: string;
  language?: 'en' | 'hi' | 'hinglish';
}

export interface ChalkScriptSegment {
  id: SegmentId;
  narration?: ChalkScriptNarration;
  actions: ChalkScriptAction[];
}

export interface ChalkScriptScene {
  id: SceneId;
  segments: ChalkScriptSegment[];
}

export interface ChalkScriptLesson {
  version: ChalkScriptVersion;
  lessonId: LessonId;
  sceneId: SceneId;
  turnId: TurnId;
  baseRevision: BoardRevision;
  subject: string; // 'mathematics' | 'physics' | 'chemistry' | 'biology'
  concept: string; // e.g. 'pythagorean_theorem', 'gravitation'
  grade: number; // 4-12
  scenes: ChalkScriptScene[];
}

// ---------------------------------------------------------------------------
// Runtime validation
// ---------------------------------------------------------------------------

const VALID_KINDS: Set<PrimitiveKind> = new Set([
  'point','line','polyline','polygon','rectangle','circle','ellipse','arc',
  'bezier','freeform','arrow','vector','angle','brace','dashed','text','equation',
  'table','matrix','axes','graph','grid','region','particle','group',
]);

const VALID_EASINGS: Set<Easing> = new Set(['linear','ease-in','ease-out','ease-in-out']);

const VALID_LANGUAGES: Set<'en'|'hi'|'hinglish'> = new Set(['en','hi','hinglish']);

const VALID_SUBJECTS: Set<string> = new Set(['mathematics','physics','chemistry','biology']);

const ACTION_TYPE_REQUIRED_FIELDS: Record<string, string[]> = {
  'object.create': ['object'],
  'object.update': ['target','patches'],
  'object.remove': ['target'],
  'object.duplicate': ['target','newId'],
  'object.group': ['targets','groupId'],
  'object.ungroup': ['groupId'],
  'object.move': ['target','to'],
  'object.rotate': ['target','rotation'],
  'object.scale': ['target','scale'],
  'object.morph': ['target','toGeometry'],
  'object.fade': ['target','opacity'],
  'object.highlight': ['target'],
  'object.unhighlight': ['target'],
  'object.recolor': ['target','color'],
  'object.trace': ['target','durationMs'],
  'object.followPath': ['target','pathId','durationMs'],
  'object.setVisibility': ['target','visible'],
  'object.setLayer': ['target','layer'],
  'path.draw': ['target','durationMs'],
  'text.write': ['target','text'],
  'equation.write': ['target','latex'],
  'graph.plot': ['target','series'],
  'graph.update': ['target','seriesIndex','points'],
  'camera.pan': ['to'],
  'camera.zoom': ['factor'],
  'camera.focus': ['target'],
  'board.clear': [],
  'board.snapshot': [],
  'animation.wait': ['durationMs'],
  'animation.parallel': ['actions'],
  'animation.sequence': ['actions'],
  'interaction.create': ['target','kind'],
  'interaction.remove': ['target'],
  'simulation.create': ['target','concept','params'],
  'simulation.update': ['target','params'],
  'simulation.compare': ['baseline','comparison'],
  'simulation.reset': ['target'],
  'tutor.speak': ['text'],
  'tutor.ask': ['text'],
};

export interface ChalkScriptValidationError {
  path: string;
  message: string;
}

export interface ChalkScriptValidationResult {
  valid: boolean;
  errors: ChalkScriptValidationError[];
}

function isObjectId(value: unknown): value is ObjectId {
  return typeof value === 'string' && value.length > 0;
}

function isCoord(value: unknown): value is Coord {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPoint2D(value: unknown): value is Point2D {
  return (
    typeof value === 'object' &&
    value !== null &&
    isCoord((value as Point2D).x) &&
    isCoord((value as Point2D).y) &&
    Math.abs((value as Point2D).x) <= 1_000_000 &&
    Math.abs((value as Point2D).y) <= 1_000_000
  );
}

function isSize2D(value: unknown): value is Size2D {
  return (
    typeof value === 'object' &&
    value !== null &&
    isCoord((value as Size2D).width) &&
    isCoord((value as Size2D).height) &&
    (value as Size2D).width >= 0 && (value as Size2D).height >= 0 &&
    (value as Size2D).width <= 1_000_000 && (value as Size2D).height <= 1_000_000
  );
}

function isValidStyle(value: unknown): value is PrimitiveStyle {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as PrimitiveStyle;
  const safeNamedColors = new Set([
    'black', 'grey', 'white', 'red', 'orange', 'yellow', 'green', 'blue',
    'violet', 'light-red', 'light-green', 'light-blue', 'light-violet',
    'amber', 'none', 'semi',
  ]);
  const validColor = (color: unknown): color is string =>
    typeof color === 'string' && (safeNamedColors.has(color.toLowerCase()) || /^#[0-9a-fA-F]{3,4}(?:[0-9a-fA-F]{2})?$/.test(color));
  if (s.fill !== undefined && !validColor(s.fill)) return false;
  if (s.stroke !== undefined && !validColor(s.stroke)) return false;
  if (s.strokeWidth !== undefined && !isCoord(s.strokeWidth)) return false;
  if (s.opacity !== undefined && (!isCoord(s.opacity) || s.opacity < 0 || s.opacity > 1)) return false;
  if (s.visible !== undefined && typeof s.visible !== 'boolean') return false;
  if (s.layer !== undefined && !isCoord(s.layer)) return false;
  if (s.pathProgress !== undefined && (!isCoord(s.pathProgress) || s.pathProgress < 0 || s.pathProgress > 1)) return false;
  return true;
}

function isBoundedData(value: unknown, depth = 0): boolean {
  if (depth > 6) return false;
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= 1_000_000;
  if (typeof value === 'string') return value.length <= 4000;
  if (Array.isArray(value)) return value.length <= 2000 && value.every((item) => isBoundedData(item, depth + 1));
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    return entries.length <= 100 && entries.every(([key, item]) => key.length <= 100 && isBoundedData(item, depth + 1));
  }
  return false;
}

export function isValidPrimitiveObject(value: unknown): value is PrimitiveObject {
  if (typeof value !== 'object' || value === null) return false;
  const o = value as PrimitiveObject;
  if (!isObjectId(o.id) || o.id.length > 120) return false;
  if (!VALID_KINDS.has(o.kind)) return false;
  if (typeof o.geometry !== 'object' || o.geometry === null || Array.isArray(o.geometry) || !isBoundedData(o.geometry)) return false;
  if (o.position !== undefined && !isPoint2D(o.position)) return false;
  if (o.size !== undefined && !isSize2D(o.size)) return false;
  if (o.style !== undefined && !isValidStyle(o.style)) return false;
  if (o.parentId !== undefined && !isObjectId(o.parentId)) return false;
  if (o.transform !== undefined) {
    if (typeof o.transform !== 'object' || o.transform === null || Array.isArray(o.transform)) return false;
    const { rotation, scale } = o.transform;
    if (rotation !== undefined && (!Number.isFinite(rotation) || Math.abs(rotation) > 36_000)) return false;
    if (scale !== undefined && (!Number.isFinite(scale) || scale <= 0 || scale > 100)) return false;
  }
  if (o.label !== undefined && (typeof o.label !== 'string' || o.label.length > 500)) return false;
  if (o.semanticRole !== undefined && (typeof o.semanticRole !== 'string' || o.semanticRole.length > 120)) return false;
  if (o.scientificMeaning !== undefined && (typeof o.scientificMeaning !== 'string' || o.scientificMeaning.length > 500)) return false;
  for (const revision of [o.createdRevision, o.modifiedRevision]) {
    if (revision !== undefined && (!Number.isInteger(revision) || revision < 0)) return false;
  }
  const nonnegativeGeometryNumber = (key: string): boolean => {
    const field = o.geometry[key];
    return field === undefined || (typeof field === 'number' && Number.isFinite(field) && field >= 0 && field <= 1_000_000);
  };
  if ((o.kind === 'circle' && !nonnegativeGeometryNumber('radius')) ||
      (o.kind === 'ellipse' && (!nonnegativeGeometryNumber('radiusX') || !nonnegativeGeometryNumber('radiusY'))) ||
      ((o.kind === 'rectangle' || o.kind === 'region') && (!nonnegativeGeometryNumber('width') || !nonnegativeGeometryNumber('height')))) return false;
  if (o.kind === 'arc') {
    const { radius, startAngle, endAngle, points } = o.geometry;
    const hasAngles = o.position !== undefined && typeof radius === 'number' && radius > 0 &&
      typeof startAngle === 'number' && Number.isFinite(startAngle) &&
      typeof endAngle === 'number' && Number.isFinite(endAngle) && startAngle !== endAngle;
    const hasPoints = Array.isArray(points) && points.length >= 2;
    if (!hasAngles && !hasPoints) return false;
  }
  return true;
}

export function isValidTiming(value: unknown): value is AnimationTiming {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as AnimationTiming;
  if (t.durationMs !== undefined && (!isCoord(t.durationMs) || t.durationMs < 0)) return false;
  if (t.startOffsetMs !== undefined && (!isCoord(t.startOffsetMs) || t.startOffsetMs < 0)) return false;
  if (t.easing !== undefined && !VALID_EASINGS.has(t.easing)) return false;
  if (t.loopCount !== undefined && (!Number.isInteger(t.loopCount) || t.loopCount < 1 || t.loopCount > 100)) return false;
  return true;
}

export function validateChalkScript(value: unknown): ChalkScriptValidationResult {
  const errors: ChalkScriptValidationError[] = [];

  if (typeof value !== 'object' || value === null) {
    return { valid: false, errors: [{ path: '', message: 'lesson must be an object' }] };
  }

  const lesson = value as ChalkScriptLesson;

  if (lesson.version !== CHALKSCRIPT_VERSION) {
    errors.push({ path: 'version', message: `unsupported version '${String(lesson.version)}', expected '${CHALKSCRIPT_VERSION}'` });
  }
  if (!isObjectId(lesson.lessonId)) errors.push({ path: 'lessonId', message: 'lessonId is required' });
  if (!isObjectId(lesson.sceneId)) errors.push({ path: 'sceneId', message: 'sceneId is required' });
  if (!isObjectId(lesson.turnId)) errors.push({ path: 'turnId', message: 'turnId is required' });
  if (!Number.isInteger(lesson.baseRevision) || lesson.baseRevision < 0) errors.push({ path: 'baseRevision', message: 'baseRevision must be a non-negative integer' });
  if (!VALID_SUBJECTS.has(lesson.subject)) errors.push({ path: 'subject', message: `invalid subject '${String(lesson.subject)}'` });
  if (!isObjectId(lesson.concept)) errors.push({ path: 'concept', message: 'concept is required' });
  if (!Number.isInteger(lesson.grade) || lesson.grade < 4 || lesson.grade > 12) errors.push({ path: 'grade', message: 'grade must be an integer 4-12' });
  if (!Array.isArray(lesson.scenes) || lesson.scenes.length === 0) {
    errors.push({ path: 'scenes', message: 'scenes must be a non-empty array' });
  } else if (lesson.scenes.length > 20) {
    errors.push({ path: 'scenes', message: 'at most 20 scenes are allowed' });
  } else {
    const sceneIds = new Set<string>();
    const segmentIds = new Set<string>();
    lesson.scenes.forEach((scene, si) => {
      const sp = `scenes[${si}]`;
      if (!isObjectId(scene.id)) errors.push({ path: `${sp}.id`, message: 'scene id is required' });
      else if (sceneIds.has(scene.id)) errors.push({ path: `${sp}.id`, message: 'scene id must be unique' });
      else sceneIds.add(scene.id);
      if (!Array.isArray(scene.segments)) {
        errors.push({ path: `${sp}.segments`, message: 'segments must be an array' });
      } else if (scene.segments.length > 100) {
        errors.push({ path: `${sp}.segments`, message: 'at most 100 segments are allowed per scene' });
      } else {
        scene.segments.forEach((seg, sj) => {
          const sjp = `${sp}.segments[${sj}]`;
          if (!isObjectId(seg.id)) errors.push({ path: `${sjp}.id`, message: 'segment id is required' });
          else if (segmentIds.has(seg.id)) errors.push({ path: `${sjp}.id`, message: 'segment id must be unique' });
          else segmentIds.add(seg.id);
          if (seg.narration !== undefined) {
            const n = seg.narration;
            if (typeof n.text !== 'string' || n.text.length === 0 || n.text.length > 4000) errors.push({ path: `${sjp}.narration.text`, message: 'narration text must be 1-4000 characters' });
            if (n.language !== undefined && !VALID_LANGUAGES.has(n.language)) errors.push({ path: `${sjp}.narration.language`, message: 'invalid language' });
          }
          if (!Array.isArray(seg.actions)) {
            errors.push({ path: `${sjp}.actions`, message: 'actions must be an array' });
          } else if (seg.actions.length > 200) {
            errors.push({ path: `${sjp}.actions`, message: 'at most 200 actions are allowed per segment' });
          } else {
            seg.actions.forEach((action, ak) => {
              const akp = `${sjp}.actions[${ak}]`;
              const actionResult = validateChalkScriptAction(action);
              actionResult.errors.forEach((error) => errors.push({ path: `${akp}.${error.path}`, message: error.message }));
            });
          }
        });
      }
    });
  }

  return { valid: errors.length === 0, errors };
}

/** Validate one action before a renderer or scene graph consumes it. */
export function validateChalkScriptAction(value: unknown, depth = 0): ChalkScriptValidationResult {
  if (depth > 5) return { valid: false, errors: [{ path: '', message: 'nested action depth exceeds 5' }] };
  const errors: ChalkScriptValidationError[] = [];
  if (typeof value !== 'object' || value === null) {
    return { valid: false, errors: [{ path: '', message: 'action must be an object' }] };
  }
  const action = value as { type?: unknown; [key: string]: unknown };
  if (typeof action.type !== 'string') {
    return { valid: false, errors: [{ path: 'type', message: 'action type is required' }] };
  }
  const required = ACTION_TYPE_REQUIRED_FIELDS[action.type];
  if (!required) return { valid: false, errors: [{ path: 'type', message: `unknown action type '${action.type}'` }] };
  for (const field of required) {
    if (action[field] === undefined) errors.push({ path: field, message: `required field '${field}' missing` });
  }
  const targetFields = ['target', 'pathId', 'groupId', 'baseline', 'comparison', 'newId'];
  for (const field of targetFields) {
    if (action[field] !== undefined && !isObjectId(action[field])) {
      errors.push({ path: field, message: `${field} must be a non-empty object id` });
    }
  }
  if (action.timing !== undefined && !isValidTiming(action.timing)) {
    errors.push({ path: 'timing', message: 'invalid animation timing' });
  }
  for (const field of ['text', 'latex', 'color', 'concept']) {
    if (action[field] !== undefined && (typeof action[field] !== 'string' || action[field].length > 4000)) {
      errors.push({ path: field, message: `${field} must be a string of at most 4000 characters` });
    }
  }
  if (action.params !== undefined && !isBoundedData(action.params)) {
    errors.push({ path: 'params', message: 'params must be bounded data' });
  }
  if (action.type === 'object.create' && !isValidPrimitiveObject(action.object)) {
    errors.push({ path: 'object', message: 'invalid primitive object' });
  }
  if (action.type === 'object.update') {
    if (typeof action.patches !== 'object' || action.patches === null || !isBoundedData(action.patches)) {
      errors.push({ path: 'patches', message: 'patches must be bounded object data' });
    } else {
      const patches = action.patches as Partial<PrimitiveObject>;
      if (patches.id !== undefined && patches.id !== action.target) errors.push({ path: 'patches.id', message: 'object id cannot change through update' });
      if (patches.kind !== undefined && !VALID_KINDS.has(patches.kind)) errors.push({ path: 'patches.kind', message: 'invalid primitive kind' });
      if (patches.geometry !== undefined && !isBoundedData(patches.geometry)) errors.push({ path: 'patches.geometry', message: 'geometry must be bounded data' });
      if (patches.position !== undefined && !isPoint2D(patches.position)) errors.push({ path: 'patches.position', message: 'position must be a finite point' });
      if (patches.size !== undefined && !isSize2D(patches.size)) errors.push({ path: 'patches.size', message: 'size must be finite' });
      if (patches.style !== undefined && !isValidStyle(patches.style)) errors.push({ path: 'patches.style', message: 'invalid style' });
    }
  }
  if (action.type === 'object.group') {
    if (!Array.isArray(action.targets) || action.targets.length === 0 || action.targets.length > 100 || action.targets.some((id) => !isObjectId(id))) {
      errors.push({ path: 'targets', message: 'targets must contain 1-100 object ids' });
    }
  }
  const seriesIndex = action.seriesIndex;
  if (action.type === 'graph.update' && (typeof seriesIndex !== 'number' || !Number.isInteger(seriesIndex) || seriesIndex < 0 || seriesIndex > 20)) {
    errors.push({ path: 'seriesIndex', message: 'seriesIndex must be an integer from 0 to 20' });
  }
  if (action.type === 'camera.zoom' && (!isCoord(action.factor) || action.factor <= 0 || action.factor > 10)) {
    errors.push({ path: 'factor', message: 'zoom factor must be between 0 and 10' });
  }
  const boundedValue = action.type === 'object.scale' ? action.scale : action.type === 'object.fade' ? action.opacity : undefined;
  const boundedMax = action.type === 'object.scale' ? 100 : 1;
  if ((action.type === 'object.scale' || action.type === 'object.fade') && (typeof boundedValue !== 'number' || !isCoord(boundedValue) || boundedValue <= 0 || boundedValue > boundedMax)) {
    errors.push({ path: action.type === 'object.scale' ? 'scale' : 'opacity', message: 'value is outside the permitted range' });
  }
  if (action.type === 'animation.parallel' || action.type === 'animation.sequence') {
    if (!Array.isArray(action.actions) || action.actions.length > 100) {
      errors.push({ path: 'actions', message: 'nested actions must be an array of at most 100 items' });
    } else {
      action.actions.forEach((nested, index) => {
        const result = validateChalkScriptAction(nested, depth + 1);
        result.errors.forEach((error) => errors.push({ path: `actions[${index}].${error.path}`, message: error.message }));
      });
    }
  }
  if (action.type === 'graph.plot' && Array.isArray(action.series)) {
    if (action.series.length > 20) errors.push({ path: 'series', message: 'at most 20 graph series are allowed' });
    action.series.forEach((series, index) => {
      const points = (series as { points?: unknown })?.points;
      if (!Array.isArray(points) || points.length > 2000 || points.some((point) => !isPoint2D(point))) {
        errors.push({ path: `series[${index}].points`, message: 'series points must be finite 2D points, at most 2000' });
      }
    });
  }
  if (action.type === 'graph.update' && (!Array.isArray(action.points) || action.points.length > 2000 || action.points.some((point) => !isPoint2D(point)))) {
    errors.push({ path: 'points', message: 'points must be finite 2D points, at most 2000' });
  }
  if (action.type === 'animation.wait' && (!isCoord(action.durationMs) || action.durationMs < 0 || action.durationMs > 8000)) {
    errors.push({ path: 'durationMs', message: 'durationMs must be between 0 and 8000' });
  }
  return { valid: errors.length === 0, errors };
}
