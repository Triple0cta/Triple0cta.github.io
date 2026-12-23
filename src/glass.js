/**
 * The rim of the glass pop-ups: bends what is behind the edge, like thick glass.
 * The blur, tint and highlights are plain CSS (end of styles.css); this only adds
 * `--lens`. Chromium on a computer is the only place that draws an SVG filter
 * behind an element, so everywhere else the glass is simply without the bend.
 */
const RIM = 46; // px from the edge that bend
const POWER = 150; // how far, in px, at the very edge
const SVG = 'http://www.w3.org/2000/svg';

/** A picture whose red and green say how far to shift each point: grey is not at all. Half size: it is smooth. */
function bendMap(width, height, radius) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.ceil(width / 2);
  const h = canvas.height = Math.ceil(height / 2);
  const context = canvas.getContext('2d');
  const image = context.createImageData(w, h);
  const rim = Math.min(RIM, height / 2);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = x * 2 + 1 - width / 2;
      const dy = y * 2 + 1 - height / 2;
      const qx = Math.abs(dx) - (width / 2 - radius);
      const qy = Math.abs(dy) - (height / 2 - radius);
      const corner = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const depth = radius - Math.min(Math.max(qx, qy), 0) - corner; // px in from the edge
      const bend = depth < rim ? (1 - Math.max(depth, 0) / rim) ** 2 : 0;
      const inCorner = qx > 0 && qy > 0;
      const nx = inCorner ? qx / corner : Number(qx > qy);
      const ny = inCorner ? qy / corner : Number(qx <= qy);
      image.data.set([128 - Math.sign(dx) * nx * bend * 127, 128 - Math.sign(dy) * ny * bend * 127, 128, 255], (y * w + x) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function mountGlass(elements) {
  const chromium = navigator.userAgentData?.brands.some(brand => brand.brand === 'Chromium');
  if (!chromium || !matchMedia('(hover: hover)').matches) return;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0';
  document.body.append(svg);
  let made = 0;
  const filters = new Map();
  const observer = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const { offsetWidth: width, offsetHeight: height } = target;
      if (!width || !height) continue;
      const radius = Math.min(parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0, width / 2, height / 2);
      const filter = document.createElementNS(SVG, 'filter');
      const id = `glass-lens-${made += 1}`; // a new name each time: browsers keep the old picture otherwise
      const box = `x="0" y="0" width="${width}" height="${height}"`;
      filter.id = id;
      for (const [name, value] of Object.entries({ x: 0, y: 0, width, height, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) filter.setAttribute(name, value);
      filter.innerHTML = `<feImage href="${bendMap(width, height, radius)}" ${box} preserveAspectRatio="none" result="bend"/><feDisplacementMap in="SourceGraphic" in2="bend" scale="${POWER}" xChannelSelector="R" yChannelSelector="G"/>`;
      svg.append(filter);
      target.style.setProperty('--lens', `url(#${id})`);
      filters.get(target)?.remove();
      filters.set(target, filter);
    }
  });
  for (const element of elements) observer.observe(element);
}
