interface BlackboardEmptyStateProps {
  onSelectPrompt: (prompt: string) => void;
}

const VERIFIED_PROMPTS = [
  {
    label: 'Projectile Motion (45°, 20 m/s)',
    prompt: 'Ball ko 45 degree par 20 meter per second se throw karke trajectory dikhao',
  },
  {
    label: 'Simple Pendulum',
    prompt: 'Show a simple pendulum simulation',
  },
  {
    label: 'Quadratic Graph (y = x²)',
    prompt: 'Plot y = x^2 quadratic function',
  },
  {
    label: 'Light Reflection',
    prompt: 'Show reflection of light at 30 degrees',
  },
  {
    label: 'Gravitation & Orbits',
    prompt: 'Explain gravitational force and how Earth orbits the Sun',
  },
];

export function BlackboardEmptyState({ onSelectPrompt }: BlackboardEmptyStateProps) {
  return (
    <div className="board-empty-state">
      <h2>What would you like to explore today?</h2>
      <p>Ask a question, and watch your curiosity come to life.</p>
      <div className="prompt-chips" role="group" aria-label="Example topics">
        {VERIFIED_PROMPTS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="prompt-chip"
            onClick={() => onSelectPrompt(item.prompt)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
