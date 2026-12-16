/** Let the native picker consume Escape before application containers dismiss. */
export function isOpenSelectEvent(event: KeyboardEvent): boolean {
  return (
    event.target instanceof Element &&
    CSS.supports('selector(select:open)') &&
    event.target.closest('select:open') !== null
  );
}
