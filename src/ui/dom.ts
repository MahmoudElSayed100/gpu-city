type Child = Node | string | null | false | undefined;
type Props = Record<string, string | number | boolean | EventListener | undefined>;

/** Tiny element helper. Text is always inserted as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  setProps(node, props);
  node.append(...(children.filter((c) => c !== null && c !== false && c !== undefined) as (Node | string)[]));
  return node;
}

export function svg(tag: string, props: Props = {}, ...children: (Node | string)[]): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setProps(node, props);
  node.append(...children);
  return node;
}

function setProps(node: Element, props: Props) {
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
