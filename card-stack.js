(function () {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const easeOut = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const gatherDuration = 185;
  const openDuration = 245;
  let cancelStack;

  // Scale the photo uniformly and animate its crop to keep faces in proportion.
  function photoFrame(photo, rect, {
    angle = 0, zoom = 1, positionY = .5, radius = 22, bottomRadius = radius, opacity = 1
  } = {}) {
    const scale = Math.max(rect.width / photo.width, rect.height / photo.height) * zoom;
    const cropWidth = Math.min(photo.width, rect.width / scale);
    const cropHeight = Math.min(photo.height, rect.height / scale);
    const horizontal = (photo.width - cropWidth) / 2;
    const top = (photo.height - cropHeight) * positionY;
    const bottom = photo.height - cropHeight - top;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    return {
      transform: `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale}) translate(${-photo.width / 2}px, ${-top - cropHeight / 2}px)`,
      clipPath: `inset(${top}px ${horizontal}px ${bottom}px ${horizontal}px round ${radius / scale}px ${radius / scale}px ${bottomRadius / scale}px ${bottomRadius / scale}px)`,
      opacity
    };
  }

  window.cancelCardStack = () => cancelStack?.();
  window.playCardStack = (feature, banner, open) => {
    if (reducedMotion.matches || !feature.animate || !CSS.supports('clip-path', 'inset(0 round 1px)')) return false;

    const selectedImage = feature.querySelector('.feature-media img');
    if (!selectedImage?.complete || !selectedImage.naturalWidth) return false;
    const images = [...feature.parentElement.querySelectorAll('.feature-media img')]
      .filter(img => img.complete && img.naturalWidth);
    const firstRear = images.find(img => img !== selectedImage);
    const front = selectedImage.parentElement.getBoundingClientRect();
    if (!front.width || !front.height) return false;

    const overlay = document.createElement('div');
    overlay.className = 'feature-stack';
    overlay.setAttribute('aria-hidden', 'true');
    const tabBar = document.querySelector('.tabs');
    const topEdge = document.querySelector('.appbar').getBoundingClientRect().bottom;
    const bottomEdge = getComputedStyle(tabBar).position === 'fixed'
      ? tabBar.getBoundingClientRect().top : window.innerHeight;
    const left = Math.max(26, Math.min(front.left, document.documentElement.clientWidth - front.width - 26));
    const top = Math.max(topEdge + 12, Math.min(front.top - 8, bottomEdge - front.height - 20));

    const layers = images.map(image => {
      const selected = image === selectedImage;
      const photo = new Image(image.naturalWidth, image.naturalHeight);
      photo.alt = '';
      photo.src = image.currentSrc;
      const source = image.parentElement.getBoundingClientRect();
      const zoom = Math.max(1, image.getBoundingClientRect().width / source.width);
      const start = photoFrame(photo, source, { zoom, bottomRadius: 0 });
      const direction = image === firstRear ? -1 : 1;
      const width = front.width * (selected ? 1 : .94);
      const height = front.height * (selected ? 1 : .94);
      const stacked = photoFrame(photo, {
        left: left + (front.width - width) / 2 + (selected ? 0 : direction * 18),
        top: top + (selected ? 0 : 9),
        width,
        height
      }, { angle: selected ? 0 : direction * 7, opacity: selected ? 1 : .86 });
      return { image, photo, selected, start, stacked };
    });
    const leading = layers.find(layer => layer.selected);
    layers.filter(layer => !layer.selected).forEach(layer => overlay.append(layer.photo));
    overlay.append(leading.photo);
    document.body.append(overlay);

    let opened = false;
    let scrollY = window.scrollY;
    const timings = duration => ({ duration, easing: easeOut, fill: 'both' });
    let animations = layers.map(layer => {
      layer.image.setAttribute('data-card-stack-source', '');
      return layer.photo.animate([layer.start, layer.stacked], timings(gatherDuration));
    });
    function finish() {
      if (cancelStack !== finish) return;
      cancelStack = undefined;
      removeEventListener('resize', skipMotion);
      removeEventListener('scroll', onScroll);
      reducedMotion.removeEventListener('change', skipMotion);
      animations.forEach(animation => animation.cancel());
      layers.forEach(layer => layer.image.removeAttribute('data-card-stack-source'));
      overlay.remove();
    }
    function skipMotion() {
      finish();
      if (!opened) open();
    }
    function onScroll() {
      if (window.scrollY !== scrollY) skipMotion();
    }
    cancelStack = finish;
    addEventListener('resize', skipMotion);
    addEventListener('scroll', onScroll, { passive: true });
    reducedMotion.addEventListener('change', skipMotion);

    function revealBanner() {
      const gathered = animations;
      opened = true;
      open();
      scrollY = window.scrollY;
      banner.parentElement.getAnimations()
        .find(animation => animation.animationName === 'panel-in')?.cancel();
      const destination = photoFrame(leading.photo, banner.getBoundingClientRect(), {
        positionY: .52, radius: 27, opacity: 0
      });
      animations = layers.map(layer => layer.photo.animate(layer.selected
        ? [layer.stacked, { opacity: 1, offset: .72 }, destination]
        : [layer.stacked, { ...layer.stacked, opacity: 0 }], timings(openDuration)));
      animations.push(banner.animate([{ opacity: 0 }, { opacity: 1 }], { duration: openDuration }));
      gathered.forEach(animation => animation.cancel());
      return Promise.all(animations.map(animation => animation.finished));
    }
    Promise.all(animations.map(animation => animation.finished))
      .then(revealBanner)
      .then(finish)
      .catch(error => {
        if (error.name !== 'AbortError' && cancelStack === finish) {
          skipMotion();
          console.error(error);
        }
      });
    return true;
  };
}());
