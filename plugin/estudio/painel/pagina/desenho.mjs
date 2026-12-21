import { TILE, createScene, layoutOf } from './cena.mjs';

const WALL_COLOR = '#3b3a4a';
const BASEBOARD_COLOR = '#26252f';
const ROOM_EDGE_COLOR = 'rgba(0, 0, 0, 0.4)';
const FLOOR_WASH = 'rgba(34, 30, 48, 0.2)';
const LABEL_BACKGROUND = 'rgba(20, 24, 31, 0.78)';
const LABEL_COLOR = '#f4f1e8';
const LABEL_HEIGHT = 12;
const BALLOON_INK = '#1b1b1b';
const ATTENTION_COLOR = '#e8890c';
const FONT = 'system-ui, sans-serif';
const BALLOON_FONT_SIZE = 8;
const BALLOON_LINE_HEIGHT = 9;
const BALLOON_MAX_WIDTH = 92;
const BALLOON_MAX_LINES = 3;
const BALLOON_TAIL = 4;
const WALK_FRAME_MS = 150;
const TYPING_FRAME_MS = 250;
const READING_FRAME_MS = 600;
const PULSE_MS = 900;
const MAX_HEIGHT_SHARE = 0.8;
const WALK_CYCLE = ['andar1', 'andar2', 'andar3', 'andar2'];

const TONES = {
  approved: { edge: '#2e7d32', fill: '#e6f4e7', width: 1 },
  rejected: { edge: '#c62828', fill: '#fdeaea', width: 1 },
  doubt: { edge: '#b26a00', fill: '#fff1d9', width: 1 },
  finished: { edge: '#3a3a3a', fill: '#fffdf5', width: 1 },
  quiet: { edge: '#767676', fill: '#f0f0f0', width: 1 },
  attention: { edge: ATTENTION_COLOR, fill: '#fff0c2', width: 2 },
};

const imageFrom = (address) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`the image ${address} did not load`));
  image.src = address;
});

export async function loadArt(cast) {
  const record = await (await fetch('arte/arte.json', { cache: 'no-store' })).json();
  const ids = ['diretor', 'ajudante', ...Object.keys(cast.personas)];
  const [room, ...sheets] = await Promise.all([imageFrom('arte/sala.png'), ...ids.map((id) => imageFrom(`arte/personagens/${id}.png`))]);
  return { record, room, sheets: Object.fromEntries(ids.map((id, index) => [id, sheets[index]])) };
}

const sheetIdOf = (persona) => (persona === 'helper' ? 'ajudante' : persona);

function wrapped(ctx, text) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const attempt = line === '' ? word : `${line} ${word}`;
    if (line !== '' && ctx.measureText(attempt).width > BALLOON_MAX_WIDTH) {
      lines.push(line);
      line = word;
    } else line = attempt;
  }
  lines.push(line);
  if (lines.length <= BALLOON_MAX_LINES) return lines;
  const kept = lines.slice(0, BALLOON_MAX_LINES);
  kept[BALLOON_MAX_LINES - 1] = `${kept[BALLOON_MAX_LINES - 1].slice(0, -1)}…`;
  return kept;
}

export function createDrawing(canvas, cast, art, { reducedMotion = () => false } = {}) {
  const layout = layoutOf(cast);
  const scene = createScene(layout);
  const ctx = canvas.getContext('2d');
  const record = art.record;
  const rowOf = (name) => record.personagens.linhas.indexOf(name);
  const frameOf = (name) => record.personagens.quadros.indexOf(name);
  const pieces = record.sala.pecas;
  let background = null;
  let clock = 0;
  let last = 0;
  let handle = 0;
  let known = false;

  function drawPiece(target, name, x, y) {
    const source = pieces[name];
    if (source) target.drawImage(art.room, source.x, source.y, source.w, source.h, Math.round(x), Math.round(y), source.w, source.h);
  }

  function paintBackground(target) {
    target.fillStyle = WALL_COLOR;
    target.fillRect(0, 0, layout.width, layout.wallRows * TILE);
    target.fillStyle = BASEBOARD_COLOR;
    target.fillRect(0, layout.wallRows * TILE - 2, layout.width, 2);
    for (const prop of layout.wallProps) drawPiece(target, prop.piece, prop.x, prop.y);
    for (const room of layout.rooms) {
      for (let row = 0; row < room.rows; row += 1) {
        for (let column = 0; column < room.cols; column += 1) drawPiece(target, `piso-${room.area}`, (room.col + column) * TILE, (room.row + row) * TILE);
      }
      target.fillStyle = FLOOR_WASH;
      target.fillRect(room.col * TILE, room.row * TILE, room.cols * TILE, room.rows * TILE);
      target.strokeStyle = ROOM_EDGE_COLOR;
      target.lineWidth = 1;
      target.strokeRect(room.col * TILE + 0.5, room.row * TILE + 0.5, room.cols * TILE - 1, room.rows * TILE - 1);
      target.fillStyle = LABEL_BACKGROUND;
      target.fillRect(room.col * TILE + 1, room.row * TILE + 1, room.cols * TILE - 2, LABEL_HEIGHT);
      target.fillStyle = LABEL_COLOR;
      target.font = `bold 8px ${FONT}`;
      target.textBaseline = 'alphabetic';
      target.fillText(room.name, room.col * TILE + 4, room.row * TILE + 10);
    }
  }

  function buildBackground() {
    background = document.createElement('canvas');
    background.width = canvas.width;
    background.height = canvas.height;
    const target = background.getContext('2d');
    target.imageSmoothingEnabled = false;
    target.setTransform(canvas.width / layout.width, 0, 0, canvas.height / layout.height, 0, 0);
    paintBackground(target);
  }

  function spriteOf(figure, time) {
    const sheet = art.sheets[sheetIdOf(figure.persona)];
    if (!sheet) return null;
    let row = 'baixo';
    let name = 'andar2';
    let mirrored = false;
    if (figure.pose === 'walking') {
      name = WALK_CYCLE[Math.floor(time / WALK_FRAME_MS) % WALK_CYCLE.length];
      if (figure.facing === 'cima') row = 'cima';
      else if (figure.facing === 'direita' || figure.facing === 'esquerda') row = 'direita';
      mirrored = figure.facing === 'esquerda';
    } else if (figure.pose === 'seated') {
      if (figure.activity === 'typing') name = Math.floor(time / TYPING_FRAME_MS) % 2 === 0 ? 'digitar1' : 'digitar2';
      else if (figure.activity === 'reading') name = Math.floor(time / READING_FRAME_MS) % 2 === 0 ? 'ler1' : 'ler2';
      else name = 'sentado';
    }
    return {
      sheet, column: frameOf(name), row: rowOf(row), mirrored,
    };
  }

  function drawFigure(target, figure, time) {
    const sprite = spriteOf(figure, time);
    if (!sprite) return;
    const width = record.personagens.quadroLargura;
    const height = record.personagens.quadroAltura;
    const x = Math.round(figure.x - width / 2);
    const y = Math.round(figure.y - height);
    const sourceX = sprite.column * width;
    const sourceY = sprite.row * height;
    if (sprite.mirrored) {
      target.save();
      target.translate(x + width, y);
      target.scale(-1, 1);
      target.drawImage(sprite.sheet, sourceX, sourceY, width, height, 0, 0, width, height);
      target.restore();
    } else target.drawImage(sprite.sheet, sourceX, sourceY, width, height, x, y, width, height);
  }

  function sortables(time, figures) {
    const items = [];
    for (const station of layout.stations) {
      items.push({ sortY: station.chair.sortY, draw: (target) => drawPiece(target, 'cadeira-frente', station.chair.x, station.chair.y) });
      items.push({ sortY: station.desk.sortY, draw: (target) => drawPiece(target, 'mesa-pequena', station.desk.x, station.desk.y) });
      items.push({ sortY: station.monitor.sortY, draw: (target) => drawPiece(target, 'computador-costas', station.monitor.x, station.monitor.y) });
    }
    for (const prop of layout.props) items.push({ sortY: prop.sortY, draw: (target) => drawPiece(target, prop.piece, prop.x, prop.y) });
    for (const figure of figures) items.push({ sortY: figure.y, draw: (target) => drawFigure(target, figure, time) });
    return items.sort((first, second) => first.sortY - second.sortY);
  }

  function balloonRect(target, figure, placed) {
    target.font = `bold ${BALLOON_FONT_SIZE}px ${FONT}`;
    const lines = wrapped(target, figure.balloon.text);
    const width = Math.ceil(Math.max(...lines.map((line) => target.measureText(line).width))) + 6;
    const height = lines.length * BALLOON_LINE_HEIGHT + 4;
    const wanted = { x: Math.min(Math.max(Math.round(figure.x - width / 2), 2), layout.width - width - 2), y: Math.round(figure.y - record.personagens.quadroAltura - height - BALLOON_TAIL) };
    const touches = (other, x, y) => x < other.x + other.width + 1 && other.x < x + width + 1 && y < other.y + other.height + 1 && other.y < y + height + 1;
    let { x, y } = wanted;
    for (const other of placed) if (touches(other, x, y)) x = other.x + other.width + 1;
    if (x + width > layout.width - 2) {
      ({ x, y } = wanted);
      for (const other of placed) if (touches(other, x, y)) y = other.y - height - 1;
    }
    const rect = {
      x, y: Math.max(y, 2), width, height, lines, tone: figure.balloon.tone, tail: Math.min(Math.max(Math.round(figure.x), x + 4), x + width - 4), headY: figure.y - record.personagens.quadroAltura,
    };
    placed.push(rect);
    return rect;
  }

  function drawBalloon(target, rect) {
    const tone = TONES[rect.tone] ?? TONES.finished;
    target.fillStyle = tone.fill;
    target.strokeStyle = tone.edge;
    target.lineWidth = tone.width;
    target.fillRect(rect.x, rect.y, rect.width, rect.height);
    target.strokeRect(rect.x + tone.width / 2, rect.y + tone.width / 2, rect.width - tone.width, rect.height - tone.width);
    const tailTop = rect.y + rect.height;
    if (rect.headY > tailTop) {
      target.beginPath();
      target.moveTo(rect.tail - 3, tailTop - 1);
      target.lineTo(rect.tail + 3, tailTop - 1);
      target.lineTo(rect.tail, Math.min(tailTop + BALLOON_TAIL, rect.headY + 2));
      target.closePath();
      target.fill();
      target.stroke();
      target.fillRect(rect.tail - 2, tailTop - 2, 5, 2);
    }
    target.fillStyle = BALLOON_INK;
    target.font = `bold ${BALLOON_FONT_SIZE}px ${FONT}`;
    target.textBaseline = 'top';
    rect.lines.forEach((line, index) => target.fillText(line, rect.x + 3, rect.y + 2 + index * BALLOON_LINE_HEIGHT));
  }

  function drawAttention(target, time) {
    const pulse = reducedMotion() ? 1 : 0.55 + 0.45 * Math.sin((time / PULSE_MS) * Math.PI * 2);
    target.save();
    target.globalAlpha = pulse;
    target.strokeStyle = ATTENTION_COLOR;
    target.lineWidth = 4;
    target.strokeRect(2, 2, layout.width - 4, layout.height - 4);
    target.restore();
  }

  function paint() {
    if (!background) return;
    const time = reducedMotion() ? 0 : clock;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(background, 0, 0);
    ctx.setTransform(canvas.width / layout.width, 0, 0, canvas.height / layout.height, 0, 0);
    const figures = scene.figures();
    for (const item of sortables(time, figures)) item.draw(ctx);
    const placed = [];
    figures.filter((figure) => figure.balloon).sort((first, second) => first.x - second.x).forEach((figure) => drawBalloon(ctx, balloonRect(ctx, figure, placed)));
    if (scene.attention()) drawAttention(ctx, time);
  }

  const isAnimating = () => !reducedMotion() && (scene.moving() || scene.figures().some((figure) => figure.pose === 'seated' && figure.activity !== 'idle') || scene.attention());

  function frame(timestamp) {
    handle = 0;
    const elapsed = last === 0 ? 0 : Math.min(timestamp - last, 100);
    last = timestamp;
    clock += elapsed;
    scene.step(elapsed);
    paint();
    if (isAnimating()) handle = requestAnimationFrame(frame);
    else last = 0;
  }

  const wake = () => {
    if (handle === 0) handle = requestAnimationFrame(frame);
  };

  function describe() {
    canvas.dataset.cena = JSON.stringify(scene.view());
    canvas.dataset.atencao = String(scene.attention());
  }

  function resize(available) {
    const room = Math.max(1, Math.floor((window.innerHeight * MAX_HEIGHT_SHARE) / layout.height));
    const scale = available >= layout.width ? Math.max(1, Math.min(Math.floor(available / layout.width), room)) : available / layout.width;
    const ratio = window.devicePixelRatio || 1;
    canvas.style.width = `${Math.round(layout.width * scale)}px`;
    canvas.style.height = `${Math.round(layout.height * scale)}px`;
    canvas.width = Math.round(layout.width * scale * ratio);
    canvas.height = Math.round(layout.height * scale * ratio);
    buildBackground();
    wake();
  }

  function update(state, now) {
    scene.update(state, now, { snap: reducedMotion() || !known });
    known = true;
    describe();
    wake();
  }

  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    const figure = scene.figureAt(((event.clientX - box.left) / box.width) * layout.width, ((event.clientY - box.top) / box.height) * layout.height);
    canvas.title = figure?.label ?? '';
  });
  canvas.addEventListener('pointerleave', () => {
    canvas.title = '';
  });

  return { update, resize, layout };
}
