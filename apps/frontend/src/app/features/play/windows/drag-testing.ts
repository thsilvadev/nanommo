/** Specs only: a real mouse drag, over the elements' real rectangles, as the CDK listens to it. */
const at = (target: EventTarget, type: string, x: number, y: number): boolean =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, detail: 1 }));

const centre = (element: Element) => { const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

/** Drags `from` to a point (or to the middle of an element, measured once the drag has started) and drops it. */
export async function dragTo(from: Element, to: Element | { x: number; y: number }, refresh: () => void): Promise<void> {
  const start = centre(from);
  at(from, 'mousedown', start.x, start.y);
  at(document, 'mousemove', start.x + 10, start.y + 10);
  refresh();
  const end = to instanceof Element ? centre(to) : to;
  at(document, 'mousemove', end.x - 1, end.y - 1);
  refresh();
  at(document, 'mousemove', end.x, end.y);
  refresh();
  at(document, 'mouseup', end.x, end.y);
  await new Promise((resolve) => setTimeout(resolve));
  refresh();
}
