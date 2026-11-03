// A minimal DOM for node tests of the src/ui modules: only what controls.ts,
// methodology.ts and dom.ts touch (element tree, attributes, text, click
// listeners, focus, matchMedia). Not a browser: no layout, CSS or a11y tree,
// so look, focus rings and reflow are checked in a browser instead.

type Listener = () => void;

export class FakeText {
  readonly nodeType = 3;
  parentNode: FakeElement | null = null;
  data: string;
  constructor(data: string) {
    this.data = data;
  }
  get textContent(): string {
    return this.data;
  }
}

type FakeChild = FakeElement | FakeText;

export class FakeElement {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly ownerDocument: FakeDocument;
  parentNode: FakeElement | null = null;
  childNodes: FakeChild[] = [];
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  private readonly listeners = new Map<string, Listener[]>();

  constructor(doc: FakeDocument, tag: string) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
  }

  get children(): FakeElement[] {
    return this.childNodes.filter((n): n is FakeElement => n instanceof FakeElement);
  }
  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }
  get textContent(): string {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(text: string) {
    for (const n of this.childNodes) n.parentNode = null;
    this.childNodes = [];
    if (text !== '') this.appendChild(new FakeText(text));
  }

  // Reflected attributes, as the real DOM does.
  get id(): string { return this.getAttribute('id') ?? ''; }
  set id(v: string) { this.setAttribute('id', v); }
  get className(): string { return this.getAttribute('class') ?? ''; }
  set className(v: string) { this.setAttribute('class', v); }
  get type(): string { return this.getAttribute('type') ?? ''; }
  set type(v: string) { this.setAttribute('type', v); }
  get href(): string { return this.getAttribute('href') ?? ''; }
  set href(v: string) { this.setAttribute('href', v); }
  get scope(): string { return this.getAttribute('scope') ?? ''; }
  set scope(v: string) { this.setAttribute('scope', v); }
  get tabIndex(): number { return Number(this.getAttribute('tabindex') ?? '-1'); }
  set tabIndex(v: number) { this.setAttribute('tabindex', String(v)); }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  appendChild<T extends FakeChild>(node: T): T {
    if (node.parentNode) node.parentNode.childNodes = node.parentNode.childNodes.filter((n) => n !== node);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  append(...nodes: FakeChild[]): void {
    for (const n of nodes) this.appendChild(n);
  }
  prepend(node: FakeChild): void {
    this.appendChild(node);
    this.childNodes = [node, ...this.childNodes.filter((n) => n !== node)];
  }
  remove(): void {
    if (!this.parentNode) return;
    this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this);
    this.parentNode = null;
  }
  contains(node: unknown): boolean {
    for (let n = node as FakeChild | null; n; n = n.parentNode) if (n === this) return true;
    return false;
  }

  addEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn));
  }
  click(): void {
    for (const fn of this.listeners.get('click') ?? []) fn();
  }
  focus(): void {
    this.ownerDocument.activeElement = this;
  }

  /** Every descendant element matching `pred`, in document order. */
  findAll(pred: (e: FakeElement) => boolean): FakeElement[] {
    const out: FakeElement[] = [];
    for (const c of this.children) {
      if (pred(c)) out.push(c);
      out.push(...c.findAll(pred));
    }
    return out;
  }
  byTag(tag: string): FakeElement[] {
    return this.findAll((e) => e.tagName === tag.toUpperCase());
  }
}

export class FakeDocument {
  readonly documentElement: FakeElement;
  readonly head: FakeElement;
  readonly body: FakeElement;
  activeElement: FakeElement;
  readonly defaultView: {
    matchMedia: (query: string) => { matches: boolean; addEventListener: () => void; removeEventListener: () => void };
    setTimeout: (fn: () => void, ms: number) => number;
  };

  constructor(opts: { reducedMotion?: boolean } = {}) {
    this.documentElement = new FakeElement(this, 'html');
    this.head = this.documentElement.appendChild(new FakeElement(this, 'head'));
    this.body = this.documentElement.appendChild(new FakeElement(this, 'body'));
    this.activeElement = this.body;
    const matches = opts.reducedMotion ?? false;
    this.defaultView = {
      matchMedia: () => ({ matches, addEventListener: () => undefined, removeEventListener: () => undefined }),
      setTimeout: (fn) => {
        fn();
        return 0;
      },
    };
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(this, tag);
  }
  createTextNode(text: string): FakeText {
    return new FakeText(text);
  }
  getElementById(id: string): FakeElement | null {
    return this.documentElement.findAll((e) => e.id === id)[0] ?? null;
  }
}

/** A fresh document, installed as the global `document` that src/ui/dom.ts's el() uses. */
export function installFakeDom(opts: { reducedMotion?: boolean } = {}): FakeDocument {
  const doc = new FakeDocument(opts);
  (globalThis as { document?: unknown }).document = doc;
  return doc;
}
