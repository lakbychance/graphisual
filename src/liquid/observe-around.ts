/**
 * A watch on everything under `root` except what lies inside one element (`skip`: the graph, while
 * the WebGPU lane draws it from its data). A drag changes the graph's elements many times a frame,
 * and a watch on the whole page was handed every one of those changes only to pass them over: here
 * they are never reported. What the graph shows is heard of from the graph's store, its motion and
 * its own element (`observeOwn`: a change of the element's own attributes, the SVG's view box
 * following the zoom and pan, the canvas drawn again).
 *
 * The elements around the graph (its ancestors) are watched without their insides, and every other
 * element in full. Something put beside the graph later is watched in full from when it comes; the
 * graph's element (or one around it) taken away or put on the page wires the watch again, and so does
 * `rewire` when the element to leave out changes (the lane starts or stops drawing the graph).
 */
const ALL: MutationObserverInit = { subtree: true, childList: true, attributes: true, characterData: true };
const NEAR: MutationObserverInit = { childList: true, attributes: true, characterData: true };

export function watchAround(
  root: Node,
  skip: () => Element | null,
  heard: (records: MutationRecord[]) => void,
  observeOwn = false,
): { rewire: () => void; stop: () => void } {
  /** The element left out as wired, and the elements around it (each watched without its insides). */
  let left: Element | null = null;
  const around = new Set<Node>();
  const observer = new MutationObserver((records) => {
    let gone = false;
    let added = false;
    for (const record of records) {
      if (record.type !== "childList" || !around.has(record.target)) continue;
      for (const node of record.removedNodes) if (left && (node === left || node.contains(left))) gone = true;
      for (const node of record.addedNodes) {
        observer.observe(node, ALL);
        added = true;
      }
    }
    // (What was put beside the graph may hold a new element to leave out: then the watch is wired again for it.)
    if (gone || (added && skip() !== left)) wire();
    heard(records);
  });
  const wire = () => {
    observer.disconnect();
    around.clear();
    const target = skip();
    left = target && root.contains(target) && target !== root ? target : null;
    if (!left) return void observer.observe(root, ALL);
    for (let node: Node = root; node !== left; ) {
      around.add(node);
      observer.observe(node, NEAR);
      let inner: Node | null = null;
      for (const child of node.childNodes) {
        if (child === left || child.contains(left)) inner = child;
        else observer.observe(child, ALL);
      }
      if (!inner) break;
      node = inner;
    }
    if (observeOwn) observer.observe(left, { attributes: true });
  };
  wire();
  return {
    rewire: () => {
      if (skip() !== left) wire();
    },
    stop: () => {
      observer.disconnect();
      around.clear();
      left = null;
    },
  };
}
