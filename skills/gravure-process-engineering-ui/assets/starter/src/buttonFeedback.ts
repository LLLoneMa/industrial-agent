/** A short bubble pulse for icon buttons, including touch and keyboard clicks. */
export function installButtonFeedback() {
  const onClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('button');
    if (
      !button ||
      button.disabled ||
      button.closest(':disabled') ||
      !button.querySelector('svg') ||
      button.classList.contains('sort-handle') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const rect = button.getBoundingClientRect();
    const size = Math.min(96, Math.max(rect.width, rect.height));
    const bubble = document.createElement('span');
    bubble.className = 'button-click-bubble';
    const x = event.detail === 0 ? rect.left + rect.width / 2 : event.clientX;
    const y = event.detail === 0 ? rect.top + rect.height / 2 : event.clientY;
    Object.assign(bubble.style, {
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      color: getComputedStyle(button).color,
    });
    // Keep feedback in the dialog's top layer when a modal is open.
    (button.closest('dialog[open]') ?? document.body).append(bubble);
    const animation = bubble.animate(
      [
        { transform: 'scale(0.2)', opacity: 0.45 },
        { transform: 'scale(1)', opacity: 0 },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.7,.3,1)' }
    );
    animation.finished.then(
      () => bubble.remove(),
      () => bubble.remove()
    );
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
