interface BlackboardToolbarProps {
  topicLabel: string;
  hasSimulation: boolean;
  isFullscreen: boolean;
  onReplay: () => void;
  onReset: () => void;
  onToggleFullscreen: () => void;
}

export function BlackboardToolbar({
  topicLabel,
  hasSimulation,
  isFullscreen,
  onReplay,
  onReset,
  onToggleFullscreen,
}: BlackboardToolbarProps) {
  return (
    <div className="board-toolbar">
      <div className="board-toolbar-title">
        <span>{topicLabel}</span>
      </div>

      <div className="board-toolbar-actions">
        {hasSimulation && (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onReplay}
          >
            ▶ Replay
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={onReset}
        >
          Reset
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        >
          {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        </button>
      </div>
    </div>
  );
}
