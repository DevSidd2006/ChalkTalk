import type {
  LanguagePreference,
  LearningLevel,
  PendingClarification,
  ProjectileParams,
  StructuredAction,
} from '../contracts/chalktalk.ts';
import { enforceShortReply } from './parser.ts';

export interface LocalNluInput {
  transcript: string;
  learningLevel: LearningLevel;
  language: LanguagePreference;
  currentParams: ProjectileParams | null;
  pendingClarification: PendingClarification | null;
  activeQuestion: string | null;
}

const UNSUPPORTED_RE = /\b(plate|tectonic|himalaya|optics|lens|mirror|circuit|chemistry|molecule|biology|cell|triangle|geometry)\b/i;
const LAUNCH_RE = /\b(throw|fek|fekna|phek|phekna|launch|maro|dikhao|chalao|projectile)\b/i;
const GRAVITY_RE = /\b(gravity|gurutvakarshan|g)\b/i;
const SPEED_RE = /\b(speed|velocity|raftar|tez|tezi)\b/i;
const ANGLE_RE = /\b(angle|degree|degrees|kon)\b/i;
const HALF_RE = /\b(aadhi|aadha|half|1\/2)\b/i;
const DOUBLE_RE = /\b(double|doguni|dugni|twice)\b/i;
const INCREASE_RE = /\b(badhao|badha|increase|zyada|jyada|up|plus|more)\b/i;
const DECREASE_RE = /\b(kam|ghatao|ghata|decrease|reduce|less|minus|slow)\b/i;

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
