export const inThePage = (page, inPageFunction, ...inputs) => page.evaluate(`(${inPageFunction.toString()})(...${JSON.stringify(inputs)})`);

export const TEXT_SELECTORS = ['h1', '#need', '.diretor h2', '.diretor p', '.esperando-video', '.persona h2', '.persona p', '.persona.finished p', '.persona.cut-off p', '.persona .resultado', '.evento', '.evento.finished', '#creditos p'];

export function measureLayout() {
  const viewport = document.documentElement.clientWidth;
  const outside = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && (box.left < -0.5 || box.right > viewport + 0.5);
  };
  const shownToTheEye = (element) => getComputedStyle(element).clipPath === 'none';
  const clipped = (element) => element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1 && shownToTheEye(element);
  const nameOf = (element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${element.className ? `.${String(element.className).split(' ').join('.')}` : ''}`;
  const sticking = [...document.body.querySelectorAll('*')].filter((element) => outside(element) || clipped(element));
  return {
    innerWidth: window.innerWidth,
    viewport,
    pageWidth: document.documentElement.scrollWidth,
    sticking: sticking.map(nameOf),
  };
}

export function measureReadability(selectors) {
  const channel = (value) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ([red, green, blue]) => 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
  const colorOf = (text) => text.match(/[\d.]+/g).map(Number);
  const backgroundBehind = (element) => {
    for (let node = element; node; node = node.parentElement) {
      const [red, green, blue, alpha = 1] = colorOf(getComputedStyle(node).backgroundColor);
      if (alpha > 0) return [red, green, blue];
    }
    return [255, 255, 255];
  };
  const contrastOf = (element) => {
    const text = luminance(colorOf(getComputedStyle(element).color).slice(0, 3));
    const behind = luminance(backgroundBehind(element));
    return (Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05);
  };
  const readable = (element) => element.getBoundingClientRect().width > 0 && element.textContent.trim() !== '';
  const samples = selectors
    .flatMap((selector) => [...document.querySelectorAll(selector)].filter(readable).map((element) => ({ selector, ratio: contrastOf(element) })));
  const lowest = samples.reduce((worst, sample) => (sample.ratio < worst.ratio ? sample : worst), { selector: 'none', ratio: Infinity });
  return {
    pageBackground: luminance(backgroundBehind(document.body)),
    pageText: luminance(colorOf(getComputedStyle(document.body).color).slice(0, 3)),
    checked: samples.length,
    selectorsChecked: [...new Set(samples.map(({ selector }) => selector))],
    lowest,
  };
}

export function measureCanvas() {
  const canvas = document.getElementById('estudio');
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const colors = new Set();
  let hash = 2166136261;
  for (let index = 0; index < pixels.length; index += 4) {
    const color = (pixels[index] << 16) | (pixels[index + 1] << 8) | pixels[index + 2];
    colors.add(color);
    hash = Math.imul(hash ^ color, 16777619) >>> 0;
  }
  const corner = (width + 1) * 4;
  return {
    hidden: canvas.hidden,
    shown: canvas.getBoundingClientRect().width,
    hash,
    colors: colors.size,
    corner: [pixels[corner], pixels[corner + 1], pixels[corner + 2]],
    scene: JSON.parse(canvas.dataset.cena ?? '[]'),
    needed: canvas.dataset.atencao === 'true',
  };
}

export function measureMotion() {
  const canvasHash = () => {
    const canvas = document.getElementById('estudio');
    if (!canvas || canvas.hidden) return null;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let index = 0; index < pixels.length; index += 4) hash = Math.imul(hash ^ ((pixels[index] << 16) | (pixels[index + 1] << 8) | pixels[index + 2]), 16777619) >>> 0;
    return hash;
  };
  const boxes = [...document.body.querySelectorAll('*')].map((element) => {
    const box = element.getBoundingClientRect();
    return [box.left, box.top, box.width, box.height].map(Math.round);
  });
  return {
    reducedMotionAsked: matchMedia('(prefers-reduced-motion: reduce)').matches,
    running: document.getAnimations().length,
    boxes: JSON.stringify(boxes),
    canvas: canvasHash(),
  };
}

export async function accessibleTree(page) {
  await page.command('Accessibility.enable');
  const { nodes } = await page.command('Accessibility.getFullAXTree');
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const exposed = nodes.filter((node) => !node.ignored);
  const textUnder = (node) => (node.role?.value === 'StaticText' ? [node.name.value] : (node.childIds ?? []).flatMap((id) => textUnder(byId.get(id))));
  return {
    named: (role, name) => exposed.find((node) => node.role?.value === role && node.name?.value === name),
    withRole: (role) => exposed.filter((node) => node.role?.value === role),
    textUnder,
    levelOf: (node) => node.properties?.find((property) => property.name === 'level')?.value.value,
  };
}
