/**
 * ChalkTalk — Projectile Canvas Renderer (SimRenderer adapter)
 *
 * Mounts the existing ChalkboardCanvas into a plain DOM container so the
 * plug-in registry can treat it like any other concept renderer.
 * Animation is driven by `animateTrigger` (restarts the ball flight).
 */

import ReactDOM from 'react-dom/client';
import type { SimRenderer, SimRendererProps } from '../types';
import { ChalkboardCanvas } from '../../canvas/ChalkboardCanvas';
import type { SimulationRun } from '../../contracts/chalktalk';

export class ProjectileCanvasRenderer implements SimRenderer {
  concept = 'projectile_motion';
  private root: ReactDOM.Root | null = null;
  private container: HTMLElement | null = null;
  private currentProps: SimRendererProps | null = null;

  mount(container: HTMLElement): void {
    this.container = container;
    this.root = ReactDOM.createRoot(container);
    this.render(this.currentProps ?? this.emptyProps());
  }

  unmount(): void {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.container = null;
    this.currentProps = null;
  }

  render(props: SimRendererProps): void {
    this.currentProps = props;
    if (!this.root || !this.container) return;

    const baseline = props.baseline as SimulationRun | null;
    const comparison = props.comparison as SimulationRun | null;

    this.root.render(
      <ChalkboardCanvas
        baselineRun={baseline}
        comparisonRun={comparison}
        learningLevel={props.level}
        animateTrigger={props.animateTrigger}
        concept={props.concept}
      />
    );
  }

  resize(_width: number, _height: number): void {
    // ChalkboardCanvas uses ResizeObserver internally; no manual resize needed.
    // This hook exists for renderers that need explicit resize (WebGL, etc.).
  }

  dispose(): void {
    this.unmount();
  }

  private emptyProps(): SimRendererProps {
    return {
      concept: 'projectile_motion',
      baseline: null,
      comparison: null,
      level: '8_12',
      language: 'hinglish',
      animateTrigger: 0,
    };
  }
}
