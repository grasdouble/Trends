/** Where the focus goes when the item of this element disappears: the next repository, or the page. */
export function findNeighbor(element: Element): HTMLElement | null {
  const item = element.closest('ol > li');
  const neighbor = item?.nextElementSibling ?? item?.previousElementSibling;
  return neighbor?.querySelector<HTMLElement>('h2 a') ?? document.querySelector('main');
}

/** The item of this element is about to disappear: hands the focus over. */
export function focusNeighbor(element: Element) {
  findNeighbor(element)?.focus({ preventScroll: true });
}
