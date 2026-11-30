export type CurriculumSubject = 'mathematics' | 'physics' | 'chemistry' | 'biology';

export interface CurriculumTopic {
  id: string;
  subject: CurriculumSubject;
  gradeRange: [number, number];
  prerequisites: string[];
  objective: string;
  misconceptions: string[];
  visualStrategies: string[];
}

// Lightweight metadata only; this is not a claim of official board coverage.
export const CURRICULUM_TOPICS: CurriculumTopic[] = [
  { id: 'gravitation', subject: 'physics', gradeRange: [8, 12], prerequisites: ['force', 'mass'], objective: 'Explain gravitational attraction between masses and distinguish universal gravitation from Earth’s local pull.', misconceptions: ['gravity is only a force near Earth', 'heavier objects always fall faster in an ideal vacuum'], visualStrategies: ['two masses', 'mutual force arrows', 'Earth and falling object'] },
  { id: 'projectile_motion', subject: 'physics', gradeRange: [9, 12], prerequisites: ['motion', 'vectors'], objective: 'Relate launch conditions to a two-dimensional trajectory.', misconceptions: ['gravity changes horizontal speed in the ideal model'], visualStrategies: ['trajectory', 'velocity vectors', 'comparison overlay'] },
  { id: 'reflection', subject: 'physics', gradeRange: [8, 10], prerequisites: ['angles'], objective: 'Relate incident and reflected rays using the normal.', misconceptions: ['the angle is measured from the surface instead of the normal'], visualStrategies: ['ray diagram', 'normal line', 'angle labels'] },
  { id: 'electric_circuit', subject: 'physics', gradeRange: [6, 10], prerequisites: ['current', 'voltage'], objective: 'Trace a complete circuit and relate components to current flow.', misconceptions: ['current is used up by the first component'], visualStrategies: ['circuit symbols', 'directional flow', 'highlighted loop'] },
  { id: 'pythagorean_theorem', subject: 'mathematics', gradeRange: [7, 10], prerequisites: ['squares', 'right_triangles'], objective: 'Connect the areas of the three squares on a right triangle.', misconceptions: ['the theorem applies to every triangle'], visualStrategies: ['triangle', 'area squares', 'equation transformation'] },
  { id: 'quadratic_function', subject: 'mathematics', gradeRange: [9, 12], prerequisites: ['coordinates', 'polynomials'], objective: 'Relate coefficients to the shape and roots of a parabola.', misconceptions: ['a changes only the vertical intercept'], visualStrategies: ['coordinate axes', 'graph plot', 'parameter comparison'] },
  { id: 'integration', subject: 'mathematics', gradeRange: [11, 12], prerequisites: ['functions', 'area'], objective: 'Interpret a definite integral as accumulated signed area.', misconceptions: ['integration is only an algebraic reverse of differentiation'], visualStrategies: ['rectangles', 'area accumulation', 'curve highlight'] },
  { id: 'atomic_structure', subject: 'chemistry', gradeRange: [8, 12], prerequisites: ['particles', 'charge'], objective: 'Organize the nucleus, electrons and energy levels in a simplified model.', misconceptions: ['electrons orbit like planets in fixed circular tracks'], visualStrategies: ['layered atom', 'charge labels', 'scale disclaimer'] },
  { id: 'photosynthesis', subject: 'biology', gradeRange: [6, 10], prerequisites: ['cells', 'energy'], objective: 'Trace light, carbon dioxide and water into glucose and oxygen.', misconceptions: ['plants get food from soil'], visualStrategies: ['plant diagram', 'directional arrows', 'input/output labels'] },
  { id: 'cell_structure', subject: 'biology', gradeRange: [6, 10], prerequisites: ['living systems'], objective: 'Relate major cell structures to their functions.', misconceptions: ['all cells have the same structures'], visualStrategies: ['labeled cell', 'callouts', 'part highlighting'] },
];

export function findCurriculumTopic(concept: string | null | undefined): CurriculumTopic | undefined {
  const normalized = (concept ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (!normalized) return undefined;
  return CURRICULUM_TOPICS.find((topic) => topic.id === normalized || topic.id.includes(normalized) || normalized.includes(topic.id));
}

export function curriculumContext(concept: string | null | undefined): string {
  const topic = findCurriculumTopic(concept);
  if (!topic) return 'No fixed curriculum metadata is available; use general grade-appropriate pedagogy.';
  return JSON.stringify({
    topic: topic.id,
    subject: topic.subject,
    gradeRange: topic.gradeRange,
    prerequisites: topic.prerequisites,
    objective: topic.objective,
    misconceptions: topic.misconceptions,
    visualStrategies: topic.visualStrategies,
  });
}
