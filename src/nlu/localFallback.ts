import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
  StructuredAction,
} from '../contracts/chalktalk.js';
import { enforceShortReply } from './parser.js';

export interface LocalNluInput {
  transcript: string;
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
  currentConcept?: string | null;
}

const UNSUPPORTED_RE = /\b(plate|tectonic|himalaya|optics|lens|mirror|circuit|chemistry|molecule|biology|cell|triangle|geometry|pythagoras|quadratic|photosynthesis|atomic|reflection|refraction|wave|integration|fraction)\b/i;
const LAUNCH_RE = /\b(throw|fek|fekna|phek|phekna|launch|maro|dikhao|chalao|projectile)\b/i;
const GRAVITY_RE = /\b(gravity|gurutvakarshan|g)\b/i;
const SPEED_RE = /\b(speed|velocity|raftar|tez|tezi)\b/i;
const ANGLE_RE = /\b(angle|degree|degrees|kon)\b/i;
const HALF_RE = /\b(aadhi|aadha|half|1\/2)\b/i;
const DOUBLE_RE = /\b(double|doguni|dugni|twice)\b/i;
const INCREASE_RE = /\b(badhao|badha|increase|zyada|jyada|up|plus|more)\b/i;
const DECREASE_RE = /\b(kam|ghatao|ghata|decrease|reduce|less|minus|slow)\b/i;
const DETERMINISTIC_CONCEPTS = new Set([
  'uniform_motion',
  'free_fall',
  'simple_pendulum',
  'sinusoidal_wave',
  'reflection',
  'refraction',
]);

function detectConcept(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\b(gravitation|gravity|gravitational force)\b|गुरुत्वाकर्षण/u.test(lower) && /\b(what is|define|explain|meaning of|tell me about|how does .{0,30} work)\b|गुरुत्वाकर्षण क्या है/u.test(lower)) return 'gravitation';
  if (/pythagor|right triangle|hypotenuse/.test(lower)) return 'pythagorean_theorem';
  if (/quadratic|parabola|y\s*=\s*a/.test(lower)) return 'quadratic_function';
  if (/photosynthesis/.test(lower)) return 'photosynthesis';
  if (/plant cell|animal cell|cell structure|cell membrane/.test(lower)) return 'cell_structure';
  if (/atomic structure|atom|electron|proton|neutron/.test(lower)) return 'atomic_structure';
  if (/refraction|snell/.test(lower)) return 'refraction';
  if (/reflection|lens|mirror|ray diagram/.test(lower)) return 'reflection';
  if (/electric circuit|circuit|voltage|current|resistor/.test(lower)) return 'electric_circuit';
  if (/free fall|falling object|apple fall/.test(lower)) return 'free_fall';
  if (/uniform motion|constant velocity/.test(lower)) return 'uniform_motion';
  if (/pendulum/.test(lower)) return 'simple_pendulum';
  if (/wave|oscillation/.test(lower)) return 'sinusoidal_wave';
  if (/integration|integral|area under/.test(lower)) return 'integration';
  if (/fraction|equivalent fraction/.test(lower)) return 'fractions';
  if (/chemical equation|balance.*equation|atom conservation|h2o|co2/.test(lower)) return 'chemical_equations';
  if (/(?:plot|graph|function|curve|draw).*(?:y\s*=|sin\s*\(|cos\s*\(|x\s*\^|1\s*\/\s*x)/.test(lower) || /(?:y\s*=|sin\s*\(|cos\s*\(|x\s*\^|1\s*\/\s*x)/.test(lower)) return 'function_graph';
  return null;
}

function extractGraphExpression(text: string): string {
  const normalized = text.toLowerCase().replace(/[“”]/g, '"').trim();
  const withoutInstruction = normalized.replace(/\s+(?:and|show|plot|graph|for|over|where)\b.*$/i, '');
  const match = withoutInstruction.match(/y\s*=\s*([0-9a-z_+*/^().\s-]+)/i);
  if (match?.[1]) return match[1].replace(/\s+/g, '').replace(/[^0-9a-z_+*/^().-]/gi, '').slice(0, 100) || 'x^2';
  const direct = normalized.match(/((?:sin|cos|tan|sqrt|abs|exp|log)\s*\([^)]*\)|1\s*\/\s*x|x\s*\^\s*-?\d+(?:\.\d+)?|x)/i);
  return direct?.[1]?.replace(/\s+/g, '') ?? 'x^2';
}

function conceptReply(concept: string, language: LanguagePreference): string {
  if (language === 'en') {
    const replies: Record<string, string> = {
      gravitation: 'Gravitation is the attractive force between any two objects with mass. Earth’s gravity is the pull that draws nearby objects toward Earth.',
      pythagorean_theorem: 'Let us draw a right triangle and compare squares.',
      quadratic_function: 'Let us plot the parabola and change its coefficient.',
      photosynthesis: 'Let us trace light, water, and carbon dioxide through a plant.',
      cell_structure: 'Let us draw a cell and label its main parts.',
      atomic_structure: 'Let us draw a simple atom and label its particles.',
      reflection: 'Let us draw the ray, normal, and reflected ray.',
      refraction: 'Let us compare the incident and refracted rays at a boundary.',
      electric_circuit: 'Let us trace current around a complete circuit.',
      free_fall: 'Let us show how height and speed change during free fall.',
      uniform_motion: 'Let us plot position while velocity stays constant.',
      waves: 'Let us draw a wave and track its motion.',
      simple_pendulum: 'Let us show how length affects a pendulum period.',
      sinusoidal_wave: 'Let us plot a wave and connect frequency, wavelength, and speed.',
      integration: 'Let us build area under a curve with rectangles.',
      fractions: 'Let us compare equal fractions with matching areas.',
      chemical_equations: 'Let us count atoms on both sides of the equation.',
    };
    return replies[concept] ?? 'Let us build a simple visual explanation.';
  }
  const replies: Record<string, string> = {
    gravitation: 'Gravitation do mass wali cheezon ke beech aakarshan hai. Earth ki gravity paas ki cheezon ko apni taraf kheenchti hai.',
    pythagorean_theorem: 'Right triangle banaakar squares compare karte hain.',
    quadratic_function: 'Parabola plot karke coefficient ka effect dekhte hain.',
    photosynthesis: 'Plant mein light, water aur carbon dioxide trace karte hain.',
    cell_structure: 'Cell banaakar uske main parts label karte hain.',
    atomic_structure: 'Simple atom banaakar particles label karte hain.',
    reflection: 'Ray, normal aur reflected ray draw karte hain.',
    refraction: 'Boundary par incident aur refracted rays compare karte hain.',
    electric_circuit: 'Complete circuit mein current ka path dekhte hain.',
    free_fall: 'Free fall mein height aur speed ka change dekhte hain.',
    uniform_motion: 'Constant velocity mein position plot karte hain.',
    waves: 'Wave draw karke uski motion samajhte hain.',
    simple_pendulum: 'Pendulum ki length aur period ka relation dekhte hain.',
    sinusoidal_wave: 'Wave plot karke frequency, wavelength aur speed dekhte hain.',
    integration: 'Rectangles se curve ke neeche area banate hain.',
    fractions: 'Equal fractions ko matching areas se compare karte hain.',
    chemical_equations: 'Equation ke dono sides atoms count karte hain.',
  };
  return replies[concept] ?? 'Simple visual explanation banate hain.';
}

function socraticQuestionFor(level: LearningLevel, language: LanguagePreference): string {
  if (language === 'en') {
    return level === '4_7'
      ? 'Gravity became less, so why did the ball go higher?'
      : 'Why did maximum height double when gravity was halved?';
  }
  return level === '4_7'
    ? 'Gravity kam hui, toh ball aur upar kyun gayi?'
    : 'Gravity half karne se maximum height double kyun hui?';
}

function makeClarify(
  level: LearningLevel,
  field: keyof ProjectileParams | 'unclear_speech',
  question: string,
  candidates: number[] = []
): StructuredAction {
  const shortQ = enforceShortReply(question);
  return {
    action_type: 'clarify',
    concept: 'projectile_motion',
    learning_level: level,
    parameters: null,
    delta: null,
    ambiguity: {
      is_ambiguous: true,
      field,
      candidates,
      question: shortQ,
    },
    socratic: null,
    spoken_reply: shortQ,
  };
}

function extractNumberAfterKeyword(text: string, keywordRe: RegExp): number | null {
  const match = text.match(new RegExp(`${keywordRe.source}[^\\d-]*(-?\\d+(?:\\.\\d+)?)`, 'i'));
  if (match) return Number(match[1]);
  const before = text.match(new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s*(?:deg|degree|degrees|m\\/s|meter per second|metres per second)?\\s*${keywordRe.source}`, 'i'));
  if (before) return Number(before[1]);
  return null;
}

function conceptParameterRequest(text: string, concept: string): { param: string; value: number } | null {
  const rules: Array<[RegExp, string]> = concept === 'sinusoidal_wave'
    ? [[/frequency|freq/i, 'frequency_hz'], [/wavelength/i, 'wavelength_m'], [/amplitude/i, 'amplitude_m']]
    : concept === 'simple_pendulum'
      ? [[/length/i, 'length_m'], [/gravity|g\b/i, 'gravity_mps2']]
      : concept === 'reflection' || concept === 'refraction'
        ? [[/angle|incident/i, 'incident_angle_deg'], ...(concept === 'refraction' ? [[/n\s*2|second medium|index/i, 'n2'] as [RegExp, string]] : [])]
        : concept === 'free_fall'
          ? [[/height/i, 'height_m'], [/gravity|g\b/i, 'gravity_mps2']]
          : concept === 'uniform_motion'
            ? [[/velocity|speed/i, 'velocity_mps']]
            : [];
  for (const [keyword, param] of rules) {
    if (!keyword.test(text)) continue;
    const match = text.match(/-?\d+(?:\.\d+)?/);
    if (match) return { param, value: Number(match[0]) };
  }
  return null;
}

function extractAngleAndSpeed(text: string): { angle: number | null; speed: number | null } {
  let angle: number | null = null;
  let speed: number | null = null;

  const degMatch = text.match(/(-?\d+(?:\.\d+)?)\s*(?:deg|degree|degrees|°)\b/i);
  if (degMatch) angle = Number(degMatch[1]);

  const speedMatch = text.match(/(-?\d+(?:\.\d+)?)\s*(?:m\/s|mps|meter per second|metres per second|meter\/s)\b/i);
  if (speedMatch) speed = Number(speedMatch[1]);

  if (angle === null) angle = extractNumberAfterKeyword(text, ANGLE_RE);
  if (speed === null) speed = extractNumberAfterKeyword(text, SPEED_RE);

  return { angle, speed };
}

function evaluateSocraticAnswer(
  text: string,
  level: LearningLevel,
  language: LanguagePreference
): StructuredAction {
  const lower = text.toLowerCase();

  // Bucket 3: Known misconceptions (mass/weight confusion or zero acceleration at peak)
  if (/\b(halki|halka|light|lighter|weight|mass|vajan|wajan|bhari|heavy)\b/i.test(lower)) {
    const hint =
      language === 'en'
        ? 'Mass is unchanged. What changed in gravity?'
        : 'Ball ka mass wahi hai. Gravity mein kya badla?';
    return {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: level,
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'known_misconception',
        feedback: hint,
        next_question: hint,
        is_resolved: false,
      },
      spoken_reply: enforceShortReply(hint),
    };
  }

  if (/\b(ruk|band|zero|khatam)\b/i.test(lower) && /\b(top|upar|peak|height)\b/i.test(lower)) {
    const hint = 'Top par speed zero hui, par gravity pull karti hai.';
    return {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: level,
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'known_misconception',
        feedback: hint,
        next_question: hint,
        is_resolved: false,
      },
      spoken_reply: enforceShortReply(hint),
    };
  }

  // Bucket 1: Causal mechanism (pass)
  if (
    /\b(pull|khinchav|khinch|force|acceleration|downward|neeche|slow down|rokti|rokna|kam rokti)\b/i.test(
      lower
    )
  ) {
    const reply =
      language === 'en'
        ? 'Correct! The downward pull became weaker.'
        : 'Bilkul sahi! Downward pull kam ho gaya.';
    return {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: level,
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'causal_mechanism',
        feedback: reply,
        next_question: null,
        is_resolved: true,
      },
      spoken_reply: enforceShortReply(reply),
    };
  }

  // Bucket 2: Circular restatement (nudge deeper)
  if (/\b(gravity|aadhi|half|kam)\b/i.test(lower)) {
    const nudge =
      language === 'en'
        ? 'Yes, gravity halved. How did that affect upward motion?'
        : 'Haan, par isse upward motion par kya asar pada?';
    return {
      action_type: 'answer_socratic',
      concept: 'projectile_motion',
      learning_level: level,
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: {
        bucket: 'circular_restatement',
        feedback: nudge,
        next_question: nudge,
        is_resolved: false,
      },
      spoken_reply: enforceShortReply(nudge),
    };
  }

  // Bucket 4: Unclear / off-topic
  const retry =
    language === 'en'
      ? 'Could not hear clearly. Please repeat your reason.'
      : 'Samajh nahi aaya, apna reason phir se boliye.';
  return {
    action_type: 'answer_socratic',
    concept: 'projectile_motion',
    learning_level: level,
    parameters: null,
    delta: null,
    ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
    socratic: {
      bucket: 'unclear_audio',
      feedback: retry,
      next_question: null,
      is_resolved: false,
    },
    spoken_reply: enforceShortReply(retry),
  };
}

/**
 * Zero-key deterministic Hinglish NLU & Socratic evaluator.
 * Guarantees all core prompt.md scenarios work offline or without API keys.
 */
export function runLocalFallback(input: LocalNluInput): StructuredAction {
  const text = input.transcript.trim();
  const { learningLevel, language, currentParams, pendingClarification, activeQuestion } = input;

  if (!text) {
    return makeClarify(learningLevel, 'unclear_speech', 'Awaaz nahi aayi, phir se boliye.');
  }

  const explicitConcept = detectConcept(text);
  const followUpConcept = input.currentConcept && input.currentConcept !== 'projectile_motion' && /^(how|why|what|explain|samjha|kaise|kyun|kyon)\b/i.test(text)
    ? input.currentConcept
    : null;
  const conceptualTopic = explicitConcept ?? followUpConcept;
  const isProjectileCommand = !conceptualTopic && (LAUNCH_RE.test(text) || Boolean(currentParams && (GRAVITY_RE.test(text) || SPEED_RE.test(text) || ANGLE_RE.test(text))));
  const activeConcept = input.currentConcept && DETERMINISTIC_CONCEPTS.has(input.currentConcept) ? input.currentConcept : null;
  if (activeConcept && !explicitConcept && !isProjectileCommand) {
    const request = conceptParameterRequest(text, activeConcept);
    if (request && request.value > 0) {
      return {
        action_type: 'modify_concept_parameter',
        concept: activeConcept,
        learning_level: learningLevel,
        parameters: null,
        conceptParameters: {},
        conceptDelta: { param: request.param, operation: 'set', value: request.value },
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: enforceShortReply('Deterministic model update kar raha hoon.'),
      };
    }
  }
  if (conceptualTopic && !isProjectileCommand) {
    if (DETERMINISTIC_CONCEPTS.has(conceptualTopic)) {
      return {
        action_type: 'create_concept_simulation',
        concept: conceptualTopic,
        learning_level: learningLevel,
        parameters: null,
        conceptParameters: {},
        delta: null,
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: enforceShortReply(conceptReply(conceptualTopic, language)),
      };
    }
    return {
      action_type: 'unsupported',
      concept: conceptualTopic,
      learning_level: learningLevel,
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: enforceShortReply(conceptReply(conceptualTopic, language)),
      ...(conceptualTopic === 'function_graph'
        ? { visual: { kind: 'function_graph' as const, expression: extractGraphExpression(text), minX: -6, maxX: 6 } }
        : {}),
    };
  }

  // 1. Unsupported subject guard
  if (UNSUPPORTED_RE.test(text)) {
    return {
      action_type: 'unsupported',
      concept: 'general',
      learning_level: learningLevel,
      parameters: null,
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: enforceShortReply('Is topic ke liye voice tutor use karo — text mode abhi physics commands ke liye hai.'),
    };
  }

  // 2. Ambiguous number pairs like "15 or 50" / "15 ya 50"
  const orMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:or|ya|versus|vs)\s*(\d+(?:\.\d+)?)/i);
  if (orMatch) {
    const a = Number(orMatch[1]);
    const b = Number(orMatch[2]);
    const field: keyof ProjectileParams = SPEED_RE.test(text)
      ? 'speed_mps'
      : GRAVITY_RE.test(text)
        ? 'gravity_mps2'
        : 'angle_deg';
    const unit = field === 'angle_deg' ? 'degree' : field === 'speed_mps' ? 'm/s' : '';
    const q = `${a} ${unit} ya ${b} ${unit}?`.replace(/\s+/g, ' ').trim();
    return makeClarify(learningLevel, field, q, [a, b]);
  }

  // 3. Resolve pending clarification (e.g. "50" or "10 badhao")
  if (pendingClarification && pendingClarification.field !== 'unclear_speech') {
    const numMatch = text.match(/(-?\d+(?:\.\d+)?)/);
    if (numMatch) {
      const value = Number(numMatch[1]);
      const field = pendingClarification.field;

      if (field === 'angle_deg' && (value <= 0 || value > 90)) {
        return makeClarify(learningLevel, 'angle_deg', 'Angle 1 se 90 degree ke beech batao.');
      }
      if (value <= 0) {
        return makeClarify(learningLevel, field, 'Value zero se zyada honi chahiye.');
      }

      const isDelta =
        pendingClarification.candidates.length === 0 &&
        (INCREASE_RE.test(text) || DECREASE_RE.test(text) || INCREASE_RE.test(pendingClarification.original_utterance) || DECREASE_RE.test(pendingClarification.original_utterance));
      const signedVal = DECREASE_RE.test(text) || DECREASE_RE.test(pendingClarification.original_utterance) ? -value : value;

      if (!currentParams) {
        const defaults: ProjectileParams = { speed_mps: 20, angle_deg: 45, gravity_mps2: 9.8 };
        defaults[field] = value;
        return {
          action_type: 'create_simulation',
          concept: 'projectile_motion',
          learning_level: learningLevel,
          parameters: defaults,
          delta: null,
          ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
          socratic: null,
          spoken_reply: enforceShortReply(`${defaults.angle_deg} degree par launch kiya.`),
        };
      }

      return {
        action_type: 'modify_parameter',
        concept: 'projectile_motion',
        learning_level: learningLevel,
        parameters: null,
        delta: {
          param: field,
          operation: isDelta ? 'add' : 'set',
          value: isDelta ? signedVal : value,
        },
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: enforceShortReply('Simulation update kar raha hoon.'),
      };
    }
  }

  // 4. Socratic explanation check when activeQuestion is present
  const isExplanation =
    Boolean(activeQuestion) &&
    /\b(kyunki|kyonki|because|isliye|since)\b/i.test(text) &&
    !/\b(kardo|karo|kar do|set|badhao|ghatao)\b/i.test(text);

  if (isExplanation) {
    return evaluateSocraticAnswer(text, learningLevel, language);
  }

  // 5. Modify parameter commands (gravity/speed/angle)
  const mentionsGravity = GRAVITY_RE.test(text);
  const mentionsSpeed = SPEED_RE.test(text);
  const mentionsAngle = ANGLE_RE.test(text);
  const isLaunch = LAUNCH_RE.test(text);

  if (
    currentParams &&
    !isLaunch &&
    (mentionsGravity || mentionsSpeed || mentionsAngle)
  ) {
    const targetParam: keyof ProjectileParams = mentionsGravity
      ? 'gravity_mps2'
      : mentionsSpeed
        ? 'speed_mps'
        : 'angle_deg';

    if (HALF_RE.test(text)) {
      const reply =
        targetParam === 'gravity_mps2'
          ? language === 'en'
            ? 'Halving gravity now.'
            : 'Gravity half kar raha hoon.'
          : `${targetParam === 'speed_mps' ? 'Speed' : 'Angle'} half kar raha hoon.`;
      return {
        action_type: 'modify_parameter',
        concept: 'projectile_motion',
        learning_level: learningLevel,
        parameters: null,
        delta: { param: targetParam, operation: 'multiply', value: 0.5 },
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic:
          targetParam === 'gravity_mps2'
            ? {
                bucket: 'causal_mechanism',
                feedback: '',
                next_question: socraticQuestionFor(learningLevel, language),
                is_resolved: false,
              }
            : null,
        spoken_reply: enforceShortReply(reply),
      };
    }

    if (DOUBLE_RE.test(text)) {
      return {
        action_type: 'modify_parameter',
        concept: 'projectile_motion',
        learning_level: learningLevel,
        parameters: null,
        delta: { param: targetParam, operation: 'multiply', value: 2 },
        ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
        socratic: null,
        spoken_reply: enforceShortReply(
          `${targetParam === 'gravity_mps2' ? 'Gravity' : targetParam === 'speed_mps' ? 'Speed' : 'Angle'} double kar raha hoon.`
        ),
      };
    }

    const numMatch = text.match(/(-?\d+(?:\.\d+)?)/);
    if (!numMatch) {
      // Missing amount like "Speed badhao"
      const label =
        targetParam === 'speed_mps'
          ? 'Speed'
          : targetParam === 'gravity_mps2'
            ? 'Gravity'
            : 'Angle';
      const actionVerb = DECREASE_RE.test(text) ? 'kam karni' : 'badhani';
      return makeClarify(
        learningLevel,
        targetParam,
        `${label} kitni ${actionVerb} hai?`
      );
    }

    const numVal = Number(numMatch[1]);
    const isRelative = INCREASE_RE.test(text) || DECREASE_RE.test(text);

    if (!isRelative && numVal <= 0) {
      return makeClarify(learningLevel, targetParam, 'Value zero se zyada honi chahiye.');
    }
    if (targetParam === 'angle_deg' && !isRelative && numVal > 90) {
      return makeClarify(learningLevel, 'angle_deg', 'Angle 1 se 90 degree ke beech batao.');
    }

    const op = isRelative ? 'add' : 'set';
    const val = isRelative && DECREASE_RE.test(text) ? -numVal : numVal;

    return {
      action_type: 'modify_parameter',
      concept: 'projectile_motion',
      learning_level: learningLevel,
      parameters: null,
      delta: { param: targetParam, operation: op, value: val },
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: enforceShortReply('Simulation update kar raha hoon.'),
    };
  }

  // 5. Create simulation
  const { angle, speed } = extractAngleAndSpeed(text);
  if (isLaunch || angle !== null || speed !== null) {
    const finalAngle = angle ?? 45;
    const finalSpeed = speed ?? 20;
    const finalGravity = 9.8;

    if (finalSpeed <= 0) {
      return makeClarify(learningLevel, 'speed_mps', 'Speed zero se zyada honi chahiye.');
    }
    if (finalAngle <= 0 || finalAngle > 90) {
      return makeClarify(learningLevel, 'angle_deg', 'Angle 1 se 90 degree ke beech batao.');
    }

    const rad = (finalAngle * Math.PI) / 180;
    const rangeM = ((finalSpeed * finalSpeed * Math.sin(2 * rad)) / finalGravity).toFixed(1);

    const reply =
      learningLevel === '4_7'
        ? language === 'en'
          ? `Launched at ${finalAngle} degrees. Watch how far!`
          : `${finalAngle} degree par launch ki. Dekho kitni door gayi!`
        : language === 'en'
          ? `Launched at ${finalAngle} degrees. Range is ${rangeM} metres.`
          : `${finalAngle} degrees par launch kiya. Range ${rangeM} metres hai.`;

    return {
      action_type: 'create_simulation',
      concept: 'projectile_motion',
      learning_level: learningLevel,
      parameters: {
        speed_mps: finalSpeed,
        angle_deg: finalAngle,
        gravity_mps2: finalGravity,
      },
      delta: null,
      ambiguity: { is_ambiguous: false, field: null, candidates: [], question: null },
      socratic: null,
      spoken_reply: enforceShortReply(reply),
    };
  }

  // 6. Socratic answer evaluation if a question is active
  if (activeQuestion) {
    return evaluateSocraticAnswer(text, learningLevel, language);
  }

  // 7. Unrecognized command -> clarify without mutating state
  return makeClarify(learningLevel, 'unclear_speech', 'Samajh nahi aaya, phir se boliye.');
}
