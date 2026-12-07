(() => {
  const stage = document.querySelector('.account-badge-stage');
  const badge = stage.querySelector('.account-badge');
  const profileLink = badge.querySelector('[data-badge-link]');
  const anchor = stage.querySelector('.account-badge-anchor');
  const canvas = stage.querySelector('canvas');
  const context = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const stiffness = 100;
  const damping = 10;

  let layout, drag, frame, previousTime;
  let x = 0, y = 0, angle = 0;
  let speedX = 0, speedY = 0, speedAngle = 0;

  function measure() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const anchorX = anchor.offsetLeft;
    const hang = anchor.offsetHeight;
    const badgeWidth = badge.offsetWidth;
    const badgeHeight = badge.offsetHeight;
    const firstDraw = !layout;
    if (!firstDraw && width === layout.width && height === layout.height &&
        anchorX === layout.anchorX && hang === layout.hang &&
        badgeWidth === layout.badgeWidth && badgeHeight === layout.badgeHeight) return;
    layout = { width, height, anchorX, hang, badgeWidth, badgeHeight };
    const density = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.ceil(width * density);
    canvas.height = Math.ceil(height * density);
    context?.setTransform(density, 0, 0, density, 0, 0);
    stage.setAttribute('data-ready', '');
    if (drag) endDrag();
    reset();
    if (firstDraw && !reducedMotion.matches) {
      x += 14;
      angle = 5;
      queueFrame();
    }
    paint();
  }

  function reset() {
    x = layout.anchorX;
    y = layout.hang;
    angle = speedX = speedY = speedAngle = 0;
  }

  function ropePath(offset) {
    const { anchorX } = layout;
    const endY = y - 6;
    const bend = x - anchorX;
    context.beginPath();
    context.moveTo(anchorX + offset, -16);
    context.bezierCurveTo(anchorX + offset - bend * .10, endY * .37,
      x + offset - bend * .38, endY * .65, x + offset, endY);
  }

  function paint() {
    badge.style.transform = `translate3d(${x - layout.badgeWidth / 2}px, ${y}px, 0) rotate(${angle}deg)`;
    if (!context) return;
    context.clearRect(0, 0, layout.width, layout.height);
    context.lineCap = 'round';
    ropePath(0);
    context.lineWidth = 20;
    context.strokeStyle = '#102a20';
    context.stroke();
    context.lineWidth = 16;
    context.strokeStyle = '#45664a';
    context.stroke();
    context.lineWidth = 11;
    context.strokeStyle = '#7f9c65';
    context.stroke();
    ropePath(-5);
    context.lineWidth = 1.15;
    context.strokeStyle = '#d5e4ab';
    context.stroke();
  }

  function queueFrame() {
    if (!frame) frame = requestAnimationFrame(step);
  }

  function step(time) {
    frame = 0;
    if (drag) {
      paint();
      return;
    }
    if (reducedMotion.matches) {
      reset();
      paint();
      return;
    }
    const elapsed = previousTime ? clamp((time - previousTime) / 1000, .001, .024) : 1 / 60;
    previousTime = time;
    speedX += ((layout.anchorX - x) * stiffness - speedX * damping) * elapsed;
    speedY += ((layout.hang - y) * stiffness - speedY * (damping + 4)) * elapsed;
    speedAngle += ((x - layout.anchorX) * 13 - angle * stiffness - speedAngle * damping) * elapsed;
    x += speedX * elapsed;
    y += speedY * elapsed;
    angle += speedAngle * elapsed;

    const settled = Math.abs(x - layout.anchorX) + Math.abs(y - layout.hang) + Math.abs(angle) < .5 &&
      Math.abs(speedX) + Math.abs(speedY) + Math.abs(speedAngle) < 5;
    if (settled) {
      previousTime = 0;
      reset();
    } else {
      queueFrame();
    }
    paint();
  }

  badge.addEventListener('pointerdown', event => {
    if (!layout || drag || event.button !== 0 || event.target.closest('a')) return;
    drag = { id: event.pointerId, initialX: event.clientX - x, initialY: event.clientY - y, time: event.timeStamp };
    speedX = speedY = speedAngle = 0;
    badge.setPointerCapture(event.pointerId);
    badge.setAttribute('data-dragging', '');
  });

  badge.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const margin = layout.badgeWidth / 2 + 4;
    const bottom = Math.min(layout.hang + 150, layout.height - layout.badgeHeight - 6);
    const nextX = clamp(event.clientX - drag.initialX, margin, layout.width - margin);
    const nextY = clamp(event.clientY - drag.initialY, 20, Math.max(layout.hang, bottom));
    const elapsed = Math.max((event.timeStamp - drag.time) / 1000, .008);
    speedX = speedX * .32 + clamp((nextX - x) / elapsed, -360, 360) * .68;
    speedY = speedY * .32 + clamp((nextY - y) / elapsed, -280, 280) * .68;
    x = nextX;
    y = nextY;
    angle = reducedMotion.matches ? 0 : clamp((x - layout.anchorX) * .16, -24, 24);
    drag.time = event.timeStamp;
    queueFrame();
  });

  function endDrag(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    if (event?.type !== 'pointerup' || event.timeStamp - drag.time > 80) speedX = speedY = 0;
    const pointer = drag.id;
    drag = null;
    if (badge.hasPointerCapture(pointer)) badge.releasePointerCapture(pointer);
    previousTime = 0;
    badge.removeAttribute('data-dragging');
    queueFrame();
  }

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    badge.addEventListener(type, endDrag);
  }
  badge.addEventListener('focusin', event => {
    if (layout && !drag && event.target.matches(':focus-visible')) {
      reset();
      paint();
    }
  });

  // After dragging, Chromium can deliver a tap without synthesizing a click.
  let linkTouch;
  const moved = touch => !linkTouch || touch.identifier !== linkTouch.identifier ||
    Math.hypot(touch.clientX - linkTouch.clientX, touch.clientY - linkTouch.clientY) > 10;
  profileLink.addEventListener('touchstart', event => {
    linkTouch = event.touches.length === 1 ? event.changedTouches[0] : null;
  }, { passive: true });
  profileLink.addEventListener('touchmove', event => {
    if (moved(event.changedTouches[0])) linkTouch = null;
  }, { passive: true });
  profileLink.addEventListener('touchcancel', () => { linkTouch = null; });
  profileLink.addEventListener('touchend', event => {
    const touch = event.changedTouches[0];
    const tapped = !event.touches.length && !moved(touch) &&
      profileLink.contains(document.elementFromPoint(touch.clientX, touch.clientY));
    linkTouch = null;
    if (!tapped) return;
    if (event.cancelable) event.preventDefault();
    profileLink.click();
  }, { passive: false });

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    observer.observe(badge);
  } else {
    window.addEventListener('resize', measure);
  }
  measure();
})();
