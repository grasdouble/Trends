/** The item of this element is about to disappear: hands the focus over to the next repository, or to the page. */
export function focusNeighbor(element: HTMLElement) {
  const item = element.closest('ol > li');
  const neighbor = item?.nextElementSibling ?? item?.previousElementSibling;
  const target = neighbor?.querySelector<HTMLElement>('h2 a') ?? document.querySelector('main');
  target?.focus({ preventScroll: true });
}
