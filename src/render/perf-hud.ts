// BODYCOUNT — frame-time HUD.
//
// Lives the whole project per tasks/todo.md §0.8. Toggled by `?perf=1`. Phase 0
// only tracks frame time; counters for GPU compute ms, per-tier body counts,
// and tile streaming queue depth attach as those subsystems land.

type CounterFormat = 'int' | 'float1' | 'ms';

type Counter = {
  label: string;
  format: CounterFormat;
  read: () => number;
};

const SMOOTHING = 0.15; // exponential moving average alpha

export class PerfHud {
  private readonly element: HTMLElement;
  private readonly counters: Counter[] = [];
  private lastFrameAt = performance.now();
  private smoothedFrameMs = 0;
  private enabled = false;

  constructor(element: HTMLElement) {
    this.element = element;
    this.registerCounter({
      label: 'frame',
      format: 'ms',
      read: () => this.smoothedFrameMs,
    });
    this.registerCounter({
      label: 'fps',
      format: 'float1',
      read: () => (this.smoothedFrameMs > 0 ? 1000 / this.smoothedFrameMs : 0),
    });
  }

  enable(): void {
    this.enabled = true;
    this.element.hidden = false;
    this.lastFrameAt = performance.now();
  }

  registerCounter(counter: Counter): void {
    this.counters.push(counter);
  }

  tick(now: number = performance.now()): void {
    const delta = now - this.lastFrameAt;
    this.lastFrameAt = now;
    this.smoothedFrameMs =
      this.smoothedFrameMs === 0 ? delta : this.smoothedFrameMs * (1 - SMOOTHING) + delta * SMOOTHING;
    if (this.enabled) {
      this.render();
    }
  }

  private render(): void {
    const lines = this.counters.map(({ label, format, read }) => {
      const value = read();
      return `${label.padEnd(8)} ${formatValue(value, format)}`;
    });
    this.element.textContent = lines.join('\n');
  }
}

function formatValue(value: number, format: CounterFormat): string {
  switch (format) {
    case 'int':
      return String(Math.round(value));
    case 'float1':
      return value.toFixed(1);
    case 'ms':
      return `${value.toFixed(2)} ms`;
  }
}
