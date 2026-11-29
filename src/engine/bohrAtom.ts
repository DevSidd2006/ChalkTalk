import { AtomParams, AtomSimulationRun, LearningLevel } from '../contracts/chalktalk';

export const ELEMENTS_DATABASE: Record<number, { name: string; symbol: string; neutrons: number }> = {
  1: { name: 'Hydrogen', symbol: 'H', neutrons: 0 },
  2: { name: 'Helium', symbol: 'He', neutrons: 2 },
  3: { name: 'Lithium', symbol: 'Li', neutrons: 4 },
  6: { name: 'Carbon', symbol: 'C', neutrons: 6 },
  7: { name: 'Nitrogen', symbol: 'N', neutrons: 7 },
  8: { name: 'Oxygen', symbol: 'O', neutrons: 8 },
  11: { name: 'Sodium', symbol: 'Na', neutrons: 12 },
  12: { name: 'Magnesium', symbol: 'Mg', neutrons: 12 },
  17: { name: 'Chlorine', symbol: 'Cl', neutrons: 18 },
};

/**
 * Calculates electron shell distribution following Bohr-Bury rule:
 * K: max 2
 * L: max 8
 * M: max 8 (up to Ca Z=20)
 * N: max 2
 */
export function calculateAtomStructure(
  params: Partial<AtomParams> = {}
): AtomSimulationRun {
  const z = Math.max(1, Math.min(params.atomic_number ?? 6, 20));
  const el = ELEMENTS_DATABASE[z] ?? { name: `Element-${z}`, symbol: `E${z}`, neutrons: z };

  let remaining = z;
  const shells: number[] = [];

  // Shell K (max 2)
  const k = Math.min(remaining, 2);
  shells.push(k);
  remaining -= k;

  // Shell L (max 8)
  if (remaining > 0) {
    const l = Math.min(remaining, 8);
    shells.push(l);
    remaining -= l;
  }

  // Shell M (max 8)
  if (remaining > 0) {
    const m = Math.min(remaining, 8);
    shells.push(m);
    remaining -= m;
  }

  // Shell N (max 2)
  if (remaining > 0) {
    shells.push(remaining);
  }

  const valence = shells[shells.length - 1];

  return {
    params: {
      atomic_number: z,
      element_name: el.name,
      symbol: el.symbol,
    },
    protons: z,
    neutrons: el.neutrons,
    electrons: z,
    electronShells: shells,
    valence_electrons: valence,
  };
}

export function formatAtomSummary(run: AtomSimulationRun, level: LearningLevel): string {
  if (level === '4_7') {
    return `${run.params.element_name} atom: beech mein nucleus, aur bahar ${run.electrons} electrons ghoom rahe hain!`;
  }
  return `${run.params.element_name} (${run.params.symbol}): Z=${run.protons}, configuration [${run.electronShells.join(', ')}].`;
}

export function getAtomSocraticQuestion(level: LearningLevel): string {
  if (level === '4_7') {
    return 'Electrons nucleus ke andar gir kyun nahi jaate jab opposite charges attract hote hain?';
  }
  return 'Bohr model ke anusaar, pehle shell (K) mein sirf 2 electrons kyun fit hote hain?';
}
