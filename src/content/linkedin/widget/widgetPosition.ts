/**
 * Keeps the Write invite button out of other extensions' way. Several extensions (Fillr too)
 * put a floating button in the same bottom-right corner, so before settling we look at what is
 * under our spot and move up just above it. You can also drag the button up or down; the spot
 * is remembered (chrome.storage.sync, never LinkedIn's storage). Only our own button moves:
 * nothing on LinkedIn is touched.
 */
const DEFAULT_BOTTOM_PX = 64;
const SIDE_GAP_PX = 20;
const STEP_PX = 8;
const GAP_ABOVE_OTHERS_PX = 10;
const MAX_BOTTOM_SHARE = 0.75;
const DRAG_THRESHOLD_PX = 5;
const RECHECK_MS = 3000;
const POSITION_KEY = 'ejgOutreach.widgetPosition.v1';

/** The topmost element of a hit, through shadow roots: what owns that spot on the page. */
function findTopLevelOwner(element: Element): Element {
  let current: Element = element;
  for (;;) {
    const root = current.getRootNode();
    if (root instanceof ShadowRoot) {
      current = root.host;
      continue;
    }
    if (!current.parentElement || current.parentElement === document.documentElement || current.parentElement === document.body) return current;
    current = current.parentElement;
  }
}

/**
 * Another extension's widget, not LinkedIn's page: added straight under <html>, or a custom
 * element / shadow host added under <body>. LinkedIn's own app and its Messaging bar live in
 * ordinary elements under <body> and are never counted.
 */
function isOtherWidget(owner: Element, ownHost: Element): boolean {
  if (owner === ownHost) return false;
  if (owner.parentElement === document.documentElement && owner !== document.body && owner !== document.head) return true;
  return owner.parentElement === document.body && (Boolean(owner.shadowRoot) || owner.tagName.includes('-'));
}

/** The real element under a point inside another widget: through its (open) shadow root. */
function findInnermostAt(hit: Element, x: number, y: number): Element {
  let current = hit;
  while (current.shadowRoot) {
    const inner = current.shadowRoot.elementsFromPoint(x, y).find((element) => element !== current);
    if (!inner || inner === current) break;
    current = inner;
  }
  return current;
}

/**
 * The highest top edge of other widgets inside our button's area, or undefined. Points are 1 px
 * inside the edges, so even a small overlap is found. A closed shadow root shows only its empty
 * host: then we just step up until the spot is free.
 */
function findBlockingTop(ownHost: Element, left: number, right: number, bottomPx: number, heightPx: number): number | undefined {
  const top = innerHeight - bottomPx - heightPx;
  const xs = [left + 1, (left + right) / 2, right - 1];
  const ys = [top + 1, top + heightPx / 2, top + heightPx - 1];
  let highestTop: number | undefined;
  for (const x of xs)
    for (const y of ys) {
      for (const hit of document.elementsFromPoint(x, y)) {
        if (!isOtherWidget(findTopLevelOwner(hit), ownHost)) continue;
        const rect = findInnermostAt(hit, x, y).getBoundingClientRect();
        // An empty host has no box of its own: treat the point itself as the blocking edge.
        const hitTop = rect.height > 0 ? rect.top : y;
        highestTop = highestTop === undefined ? hitTop : Math.min(highestTop, hitTop);
      }
    }
  return highestTop;
}

export function keepWidgetClear(host: HTMLElement, wrap: HTMLElement, launcher: HTMLElement): () => void {
  let preferredBottom = DEFAULT_BOTTOM_PX;
  let isDragging = false;

  const applyBottom = (bottomPx: number) => {
    wrap.style.bottom = `${Math.round(bottomPx)}px`;
  };
  /** From the preferred spot, step up until nothing else is under the button. */
  const settle = () => {
    if (isDragging || host.hidden) return;
    const rect = launcher.getBoundingClientRect();
    const width = rect.width || 150;
    const height = rect.height || 42;
    const left = innerWidth - SIDE_GAP_PX - width;
    const right = innerWidth - SIDE_GAP_PX;
    let bottom = preferredBottom;
    const ceiling = innerHeight * MAX_BOTTOM_SHARE;
    while (bottom < ceiling) {
      const blockingTop = findBlockingTop(host, left, right, bottom, height);
      if (blockingTop === undefined) break;
      bottom = Math.max(bottom + STEP_PX, innerHeight - blockingTop + GAP_ABOVE_OTHERS_PX);
    }
    applyBottom(Math.min(bottom, ceiling));
  };

  // Drag up or down by holding the button; a short click still works as a click.
  let dragStartY = 0;
  let dragStartBottom = 0;
  let hasMoved = false;
  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    isDragging = true;
    hasMoved = false;
    dragStartY = event.clientY;
    dragStartBottom = parseFloat(wrap.style.bottom) || preferredBottom;
  };
  const handlePointerMove = (event: PointerEvent) => {
    if (!isDragging || !(event.buttons & 1)) return;
    const delta = dragStartY - event.clientY;
    if (!hasMoved && Math.abs(delta) < DRAG_THRESHOLD_PX) return;
    // Capture only once it is really a drag, so a plain click still reaches the button.
    if (!hasMoved) launcher.setPointerCapture(event.pointerId);
    hasMoved = true;
    applyBottom(Math.min(Math.max(8, dragStartBottom + delta), innerHeight * MAX_BOTTOM_SHARE));
  };
  const handlePointerUp = () => {
    if (!isDragging) return;
    isDragging = false;
    if (!hasMoved) return;
    preferredBottom = parseFloat(wrap.style.bottom) || DEFAULT_BOTTOM_PX;
    void chrome.storage.sync.set({ [POSITION_KEY]: preferredBottom }).catch(() => undefined);
    settle();
  };
  // A drag must not also fire the button's click.
  const handleClickCapture = (event: MouseEvent) => {
    if (!hasMoved) return;
    hasMoved = false;
    event.stopPropagation();
    event.preventDefault();
  };
  launcher.addEventListener('pointerdown', handlePointerDown);
  launcher.addEventListener('pointermove', handlePointerMove);
  launcher.addEventListener('pointerup', handlePointerUp);
  launcher.addEventListener('pointercancel', handlePointerUp);
  launcher.addEventListener('click', handleClickCapture, true);

  void chrome.storage.sync
    .get(POSITION_KEY)
    .then((stored) => {
      if (typeof stored[POSITION_KEY] === 'number') preferredBottom = stored[POSITION_KEY];
      settle();
    })
    .catch(() => settle());
  // Other extensions add their buttons at any time: look again when the page's top level
  // changes, on resize, and every few seconds.
  const observer = new MutationObserver(() => settle());
  observer.observe(document.documentElement, { childList: true });
  if (document.body) observer.observe(document.body, { childList: true });
  addEventListener('resize', settle);
  const timer = window.setInterval(settle, RECHECK_MS);
  return () => {
    observer.disconnect();
    removeEventListener('resize', settle);
    window.clearInterval(timer);
  };
}
