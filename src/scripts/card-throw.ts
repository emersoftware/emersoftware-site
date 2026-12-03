// Pointer capture keeps the paper in hand even when the pointer leaves the hero.
export function enableCardThrows(root: HTMLElement) {
  type Point = { x: number; y: number; time: number };
  type Drag = { card: HTMLElement; pointer: number; start: Point; trail: Point[]; moved: boolean };
  let drag: Drag | null = null;
  let suppressClick = false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const point = (event: PointerEvent): Point => ({
    x: event.clientX,
    y: event.clientY,
    time: event.timeStamp,
  });

  function track(event: PointerEvent) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const end = point(event);
    const dx = end.x - drag.start.x;
    const dy = end.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    drag.trail.push(end);
    while (drag.trail.length > 1 && end.time - drag.trail[0].time > 100) drag.trail.shift();
    const { card } = drag;
    card.dataset.handled = '';
    card.dataset.inHand = '';
    card.style.translate = `${dx}px ${dy}px`;
    card.style.transform = `rotate(${Math.max(-18, Math.min(18, dx / 10))}deg)`;
  }

  function release(event?: PointerEvent, cancelled = true) {
    if (!drag || (event && drag.pointer !== event.pointerId)) return;
    if (event && !cancelled) track(event);
    const { card, pointer, start, trail, moved } = drag;
    drag = null;
    if (card.hasPointerCapture(pointer)) card.releasePointerCapture(pointer);
    if (!moved) return;
    suppressClick = true;
    const last = trail[trail.length - 1];
    const dx = last.x - start.x;
    const dy = last.y - start.y;
    const distance = Math.hypot(dx, dy);
    const first = trail[0];
    const recentX = last.x - first.x;
    const recentY = last.y - first.y;
    const recentDistance = Math.hypot(recentX, recentY);
    const speed = recentDistance / Math.max(12, last.time - first.time);
    const toss =
      !cancelled &&
      (distance >= Math.min(100, card.offsetWidth * 0.43) || (distance >= 18 && speed >= 0.55));
    const finish = () => {
      card.style.removeProperty('translate');
      card.style.removeProperty('transform');
      delete card.dataset.inHand;
      if (toss && card.isConnected)
        card.dispatchEvent(new Event('guest-card-throw', { bubbles: true }));
    };
    if (reducedMotion.matches || !card.isConnected) return finish();

    // Continue along the release vector until the trailing edge clears the screen.
    const bounds = card.getBoundingClientRect();
    const flick = speed >= 0.55;
    const ux = flick ? recentX / recentDistance : dx / (distance || 1);
    const uy = flick ? recentY / recentDistance : dy / (distance || 1);
    const edgeX = ux > 0 ? (innerWidth - bounds.left) / ux : ux < 0 ? -bounds.right / ux : Infinity;
    const edgeY =
      uy > 0 ? (innerHeight - bounds.top) / uy : uy < 0 ? -bounds.bottom / uy : Infinity;
    const extra = Math.max(0, Math.min(edgeX, edgeY)) + 24;
    const frames = [
      { translate: card.style.translate, transform: card.style.transform, opacity: 1 },
      toss
        ? {
            translate: `${dx + ux * extra}px ${dy + uy * extra}px`,
            transform: `rotate(${ux * 26}deg)`,
            opacity: 0,
          }
        : { translate: '0px 0px', transform: 'none', opacity: 1 },
    ];
    const animation = card.animate(frames, {
      duration: toss ? Math.max(150, 285 - speed * 40) : 185,
      easing: toss ? 'cubic-bezier(.25,.55,.7,1)' : 'cubic-bezier(.2,.8,.2,1)',
    });
    animation.onfinish = finish;
  }

  root.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || drag || !(event.target instanceof Element))
      return;
    suppressClick = false;
    const card = event.target.closest<HTMLElement>('[data-view-card], .guest-card--expanded');
    if (!card || card.hasAttribute('data-in-hand') || event.target.closest('a')) return;
    const start = point(event);
    drag = { card, pointer: event.pointerId, start, trail: [start], moved: false };
    card.setPointerCapture(event.pointerId);
  });
  root.addEventListener('pointermove', track);
  document.addEventListener('pointerup', (event) => release(event, false));
  document.addEventListener('pointercancel', (event) => release(event));
  document.addEventListener('lostpointercapture', (event) => release(event));
  window.addEventListener('blur', () => release());
  root.addEventListener(
    'click',
    (event) => {
      const settling = event.target instanceof Element && event.target.closest('[data-in-hand]');
      if ((suppressClick || settling) && event.detail) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );
}
