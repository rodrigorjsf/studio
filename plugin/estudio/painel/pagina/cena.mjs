export const TILE = 16;
export const BALLOON_MS = 12000;
export const WALK_PIXELS_PER_SECOND = 56;

const COLUMNS = 20;
const ROWS = 21;
const WALL_ROWS = 2;
const DESK_COLUMNS_WIDTH = 3;
const STATION_ROWS_HEIGHT = 4;
const HOME = 'direcao';
const DIRECTOR = 'diretor';
const HELPER = 'helper';
const DIRECTOR_NAME = 'Diretor';

const PLAN = [
  { area: 'pesquisa', col: 0, row: 2, cols: 5, rows: 5, deskColumns: 2, deskRows: 1 },
  { area: 'roteiro', col: 5, row: 2, cols: 5, rows: 5, deskColumns: 2, deskRows: 1 },
  { area: 'narracao', col: 10, row: 2, cols: 5, rows: 5, deskColumns: 0, deskRows: 0 },
  { area: 'arte', col: 15, row: 2, cols: 5, rows: 5, deskColumns: 2, deskRows: 1 },
  { area: 'construcao', col: 0, row: 7, cols: 6, rows: 9, deskColumns: 2, deskRows: 2 },
  { area: 'criticos', col: 6, row: 7, cols: 9, rows: 9, deskColumns: 3, deskRows: 2 },
  { area: 'entrega', col: 15, row: 7, cols: 5, rows: 9, deskColumns: 2, deskRows: 1 },
  { area: HOME, col: 0, row: 16, cols: 20, rows: 5, deskColumns: 2, deskRows: 1 },
];

const LOUNGE_FIRST_COLUMN = 5;
const LOUNGE_ROWS = [{ row: 18, columns: 10 }, { row: 20, columns: 9 }];

const WALL_PROPS = [
  { piece: 'quadro-grande', x: 2 * TILE, y: 0 },
  { piece: 'quadro-branco', x: 6 * TILE, y: 0 },
  { piece: 'relogio', x: 9 * TILE, y: 0 },
  { piece: 'estante-dupla', x: 11 * TILE, y: 0 },
  { piece: 'quadro-pequeno', x: 14 * TILE, y: 0 },
  { piece: 'quadro-grande', x: 16 * TILE, y: 0 },
];

const PROPS = [
  { piece: 'estante', col: 10, row: 3 },
  { piece: 'microfone', col: 11, row: 5 },
  { piece: 'planta', col: 14, row: 4 },
  { piece: 'lixeira', col: 5, row: 15 },
  { piece: 'planta', col: 14, row: 15 },
  { piece: 'camera', col: 16, row: 14 },
  { piece: 'microfone', col: 19, row: 14 },
  { piece: 'planta', col: 15, row: 12 },
  { piece: 'planta', col: 10, row: 6 },
  { piece: 'sofa', col: 15, row: 20 },
  { piece: 'poltrona', col: 17, row: 20 },
  { piece: 'planta', col: 19, row: 20 },
  { piece: 'mesa-pequena', col: 16, row: 19 },
  { piece: 'cafe', col: 17, row: 18, over: true },
];

const PIECE_SIZES = {
  estante: [32, 16], microfone: [16, 32], planta: [16, 32], lixeira: [16, 16], camera: [16, 32], sofa: [32, 16], poltrona: [16, 16], 'mesa-pequena': [32, 32], cafe: [16, 16],
};

const key = (tile) => `${tile.col},${tile.row}`;
const NEIGHBOURS = [[0, -1], [-1, 0], [1, 0], [0, 1]];

function stationsOf(room, homes) {
  const stations = [];
  for (let line = 0; line < room.deskRows; line += 1) {
    for (let column = 0; column < room.deskColumns; column += 1) {
      const left = room.col + DESK_COLUMNS_WIDTH * column;
      const head = room.row + 1 + STATION_ROWS_HEIGHT * line;
      const seatColumn = column === 0 ? left + 1 : left;
      const monitorColumn = column === 0 ? left : left + 1;
      stations.push({
        area: room.area,
        home: homes[stations.length] ?? null,
        seat: { col: seatColumn, row: head + 1 },
        chair: { x: seatColumn * TILE, y: head * TILE + 6, sortY: head * TILE + 30 },
        desk: { x: left * TILE, y: head * TILE + 20, sortY: head * TILE + 52 },
        monitor: { x: monitorColumn * TILE, y: head * TILE + 6, sortY: head * TILE + 53 },
        footprint: [0, 1, 2, 3].flatMap((offset) => [{ col: left, row: head + offset }, { col: left + 1, row: head + offset }]),
      });
    }
  }
  return stations;
}

function freeColumnsOf(room, stations) {
  const taken = new Set(stations.filter((station) => station.area === room.area).flatMap((station) => station.footprint.map((tile) => tile.col)));
  return Array.from({ length: room.cols }, (_, index) => room.col + index).filter((column) => !taken.has(column));
}

function visitsOf(room, stations, blocked) {
  const columns = freeColumnsOf(room, stations);
  const heads = Array.from({ length: Math.max(room.deskRows, 1) }, (_, line) => room.row + 2 + STATION_ROWS_HEIGHT * line);
  const rows = Array.from({ length: room.rows - 1 }, (_, index) => room.row + 1 + index);
  const ordered = [
    ...heads.flatMap((row) => columns.map((col) => ({ col, row }))),
    ...rows.flatMap((row) => columns.map((col) => ({ col, row }))),
  ];
  const seen = new Set();
  return ordered.filter((tile) => {
    if (seen.has(key(tile)) || blocked.has(key(tile))) return false;
    seen.add(key(tile));
    return true;
  });
}

function propsOf(blocked) {
  return PROPS.map((prop) => {
    const [width, height] = PIECE_SIZES[prop.piece];
    const x = prop.col * TILE;
    const y = (prop.row + 1) * TILE - height;
    if (!prop.over) for (let offset = 0; offset < width / TILE; offset += 1) blocked.add(key({ col: prop.col + offset, row: prop.row }));
    return { piece: prop.piece, x, y: prop.over ? y + 4 : y, sortY: (prop.row + 1) * TILE + (prop.over ? 1 : 0) };
  });
}

function restsOf(cast) {
  const areaOrder = Object.keys(cast.areas);
  const personas = [...Object.entries(cast.personas).map(([id, entry]) => [id, entry.area]), [HELPER, cast.ajudante.area]]
    .sort(([firstId, firstArea], [secondId, secondArea]) => areaOrder.indexOf(firstArea) - areaOrder.indexOf(secondArea) || firstId.localeCompare(secondId));
  const tiles = LOUNGE_ROWS.flatMap(({ row, columns }) => Array.from({ length: columns }, (_, index) => ({ col: LOUNGE_FIRST_COLUMN + index, row })));
  if (tiles.length < personas.length) throw new Error('the lounge has fewer places than the cast has characters');
  return Object.fromEntries(personas.map(([id], index) => [id, tiles[index]]));
}

function reachableFrom(blocked, start) {
  const seen = new Set([key(start)]);
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    for (const [dx, dy] of NEIGHBOURS) {
      const next = { col: queue[head].col + dx, row: queue[head].row + dy };
      if (next.col >= 0 && next.col < COLUMNS && next.row >= WALL_ROWS && next.row < ROWS && !seen.has(key(next)) && !blocked.has(key(next))) {
        seen.add(key(next));
        queue.push(next);
      }
    }
  }
  return seen;
}

export function layoutOf(cast) {
  const planned = PLAN.map((room) => room.area);
  const missing = Object.keys(cast.areas).filter((area) => !planned.includes(area));
  if (missing.length > 0) throw new Error(`no room is planned for the area ${missing[0]}`);
  const homesOf = (area) => (area === HOME ? [DIRECTOR, HELPER] : Object.entries(cast.personas).filter(([, entry]) => entry.area === area).map(([id]) => id));
  const stations = PLAN.flatMap((room) => stationsOf(room, homesOf(room.area)));
  const blocked = new Set(stations.flatMap((station) => station.footprint.map(key)));
  const props = propsOf(blocked);
  const seats = new Set(stations.map((station) => key(station.seat)));
  const visits = Object.fromEntries(PLAN.map((room) => {
    const lounge = room.area === HOME ? (tile) => tile.col >= LOUNGE_FIRST_COLUMN : () => false;
    return [room.area, visitsOf(room, stations, blocked).filter((tile) => !seats.has(key(tile)) && !lounge(tile))];
  }));
  seats.forEach((seat) => blocked.add(seat));
  const reachable = reachableFrom(blocked, Object.values(restsOf(cast))[0]);
  for (const area of Object.keys(visits)) visits[area] = visits[area].filter((tile) => reachable.has(key(tile)));
  return {
    columns: COLUMNS,
    rows: ROWS,
    width: COLUMNS * TILE,
    height: ROWS * TILE,
    wallRows: WALL_ROWS,
    rooms: PLAN.map((room) => ({ ...room, name: cast.areas[room.area].name, floor: cast.areas[room.area].floor })),
    stations,
    visits,
    rests: restsOf(cast),
    names: {
      ...Object.fromEntries(Object.entries(cast.personas).map(([id, entry]) => [id, entry.name])), [HELPER]: cast.ajudante.name, [DIRECTOR]: cast.diretor.name,
    },
    blocked,
    props,
    wallProps: WALL_PROPS,
  };
}

export function pathOf(layout, from, to) {
  const start = key(from);
  const goal = key(to);
  const cameFrom = new Map([[start, null]]);
  const queue = [from];
  const walkable = (tile) => tile.col >= 0 && tile.col < layout.columns && tile.row >= layout.wallRows && tile.row < layout.rows
    && (key(tile) === goal || !layout.blocked.has(key(tile)));
  for (let head = 0; head < queue.length; head += 1) {
    const tile = queue[head];
    if (key(tile) === goal) {
      const path = [];
      for (let step = key(tile); step !== null; step = cameFrom.get(step)) {
        const [col, row] = step.split(',').map(Number);
        path.unshift({ col, row });
      }
      return path;
    }
    for (const [dx, dy] of NEIGHBOURS) {
      const next = { col: tile.col + dx, row: tile.row + dy };
      if (!cameFrom.has(key(next)) && walkable(next)) {
        cameFrom.set(key(next), key(tile));
        queue.push(next);
      }
    }
  }
  return null;
}

const feetOf = (tile) => ({ x: tile.col * TILE + TILE / 2, y: tile.row * TILE + TILE });
const tileAt = (point) => ({ col: Math.floor(point.x / TILE), row: Math.floor((point.y - 1) / TILE) });
const READING_WORK = new Set(['reading', 'checking']);
const SILENT_TEXT = 'sem notícias';

export const videoLabelOf = (persona) => (persona.video ? `Vídeo: ${persona.video}` : 'Vídeo não identificado');
export const charactersOf = (cast) => [DIRECTOR, 'ajudante', ...Object.keys(cast.personas)];
export const sheetOf = (persona) => (persona === HELPER ? 'ajudante' : persona);
const RESTING_TEXT = 'descansando';

const activityOf = (persona) => (persona.status === 'working' && READING_WORK.has(persona.work) ? 'reading' : 'typing');

function personaPresences(personas, now) {
  const present = [];
  for (const persona of personas) {
    const base = {
      key: `i:${persona.session}:${persona.id}`,
      persona: persona.persona,
      kind: 'persona',
      since: persona.since,
      wants: 'desk',
      area: persona.area,
      label: `${persona.name} · ${videoLabelOf(persona)} · ${persona.sentence}`,
    };
    if (persona.status === 'working') present.push({ ...base, activity: activityOf(persona), balloon: null });
    else if (persona.status === 'silent') present.push({ ...base, activity: 'idle', balloon: { text: SILENT_TEXT, tone: 'quiet' } });
    else if (now - persona.until < BALLOON_MS) {
      const balloon = persona.status === 'finished' ? { text: persona.endText, tone: persona.verdict ?? 'finished' } : { text: persona.endText, tone: 'quiet' };
      present.push({ ...base, activity: 'idle', balloon });
    }
  }
  return present;
}

function directorPresences(state) {
  const asking = (director) => director.status === 'waiting-her';
  const open = state.directors.map((director) => {
    const visiting = director.status === 'working' && director.area !== HOME;
    let balloon = null;
    if (asking(director)) balloon = { text: director.sentence, tone: 'attention' };
    else if (director.status === 'waiting-others') balloon = { text: director.sentence, tone: 'quiet' };
    return {
      key: `d:${director.session}`,
      persona: DIRECTOR,
      kind: 'diretor',
      since: director.sessionNumber,
      wants: visiting ? 'visit' : 'desk',
      area: visiting ? director.area : HOME,
      activity: director.status === 'working' && !visiting ? 'typing' : 'idle',
      balloon,
      label: `${DIRECTOR_NAME} · ${director.sentence}`,
    };
  });
  if (open.length > 0) return open;
  const needs = state.needed && state.neededSentence ? { text: state.neededSentence, tone: 'attention' } : null;
  return [{
    key: 'd:rest', persona: DIRECTOR, kind: 'diretor', since: 0, wants: 'desk', area: HOME, activity: 'idle', balloon: needs, label: `${DIRECTOR_NAME} · ${RESTING_TEXT}`,
  }];
}

export function createScene(layout) {
  const figures = new Map();
  const claims = new Map();
  const targets = new Map();
  const homeSeat = layout.stations.find((station) => station.home === DIRECTOR).seat;
  let attention = false;

  const release = (figureKey) => {
    for (const [tile, owner] of claims) if (owner === figureKey) claims.delete(tile);
    targets.delete(figureKey);
  };
  const free = (tile) => !claims.has(key(tile));

  function freeDeskFor(presence) {
    const inArea = layout.stations.filter((station) => station.area === presence.area);
    const candidates = presence.persona === DIRECTOR
      ? inArea.filter((station) => station.home === DIRECTOR)
      : [...inArea.filter((station) => station.home === presence.persona), ...inArea.filter((station) => station.home !== presence.persona && station.home !== DIRECTOR)];
    return candidates.find((station) => free(station.seat))?.seat ?? null;
  }

  function freeVisitFor(presence) {
    const spots = layout.visits[presence.area];
    return spots.find(free) ?? spots[spots.length - 1];
  }

  function claim(presence, tile, place) {
    claims.set(key(tile), presence.key);
    const target = { tile, place, area: presence.area };
    targets.set(presence.key, target);
    return target;
  }

  function targetFor(presence) {
    const held = targets.get(presence.key);
    if (held && held.area === presence.area) {
      const stays = held.place === 'desk' ? presence.wants === 'desk' : presence.wants === 'visit' || freeDeskFor(presence) === null;
      if (stays) return held;
    }
    release(presence.key);
    const desk = presence.wants === 'desk' ? freeDeskFor(presence) : null;
    return desk ? claim(presence, desk, 'desk') : claim(presence, freeVisitFor(presence), 'visit');
  }

  function placeFigure(figure, target, snap) {
    const unchanged = figure.target !== undefined && key(figure.target.tile) === key(target.tile);
    Object.assign(figure, { area: target.area, place: target.place, target });
    if (unchanged && !snap) return;
    const goal = feetOf(target.tile);
    if (snap) {
      Object.assign(figure, { x: goal.x, y: goal.y, path: [], facing: 'baixo' });
      return;
    }
    const route = pathOf(layout, tileAt(figure), target.tile) ?? [target.tile];
    figure.path = route.map(feetOf);
  }

  function restPresences(presences) {
    const working = new Set(presences.filter((presence) => presence.kind === 'persona').map((presence) => presence.persona));
    return Object.keys(layout.rests).filter((persona) => !working.has(persona)).map((persona) => ({
      key: `r:${persona}`, persona, kind: 'persona', wants: 'rest', area: HOME, activity: 'idle', balloon: null, label: `${layout.names[persona]} · ${RESTING_TEXT}`,
    }));
  }

  function figureFor(presence, pool) {
    const existing = figures.get(presence.key);
    if (existing) return existing;
    const adopted = pool.findIndex((candidate) => candidate.persona === presence.persona);
    if (adopted >= 0) {
      const [figure] = pool.splice(adopted, 1);
      release(figure.key);
      figures.delete(figure.key);
      Object.assign(figure, { key: presence.key, leaving: false });
      figures.set(figure.key, figure);
      return figure;
    }
    const born = feetOf(presence.persona === DIRECTOR ? homeSeat : layout.rests[presence.persona]);
    const figure = {
      key: presence.key, persona: presence.persona, kind: presence.kind, x: born.x, y: born.y, path: [], facing: 'baixo', leaving: false,
    };
    figures.set(figure.key, figure);
    return figure;
  }

  function sendHome(figure, snap) {
    release(figure.key);
    if (snap) {
      figures.delete(figure.key);
      return;
    }
    if (!figure.leaving) {
      figures.delete(figure.key);
      figure.key = `x:${figure.key}`;
      figure.leaving = true;
      figures.set(figure.key, figure);
    }
    figure.balloon = null;
    placeFigure(figure, { tile: figure.persona === DIRECTOR ? homeSeat : layout.rests[figure.persona], place: 'rest', area: HOME }, false);
  }

  function update(state, now, { snap = false } = {}) {
    attention = Boolean(state.needed);
    const shown = [...directorPresences(state), ...personaPresences(state.personas, now).sort((first, second) => first.since - second.since || first.key.localeCompare(second.key))];
    const presences = [...shown, ...restPresences(shown)];
    const wanted = new Set(presences.map((presence) => presence.key));
    const pool = [...figures.values()].filter((figure) => !wanted.has(figure.key));
    for (const presence of presences) {
      const figure = figureFor(presence, pool);
      Object.assign(figure, { activity: presence.activity, balloon: presence.balloon, label: presence.label });
      if (presence.wants === 'rest') {
        release(presence.key);
        placeFigure(figure, { tile: layout.rests[presence.persona], place: 'rest', area: HOME }, snap);
      } else placeFigure(figure, targetFor(presence), snap);
    }
    for (const figure of pool) sendHome(figure, snap);
  }

  function advance(figure, distance) {
    let left = distance;
    while (left > 0 && figure.path.length > 0) {
      const goal = figure.path[0];
      const dx = goal.x - figure.x;
      const dy = goal.y - figure.y;
      if (dx === 0 && dy === 0) {
        figure.path.shift();
      } else {
        const horizontal = dx !== 0;
        const gap = Math.abs(horizontal ? dx : dy);
        const move = Math.min(gap, left);
        const sign = Math.sign(horizontal ? dx : dy);
        if (horizontal) figure.x = move === gap ? goal.x : figure.x + sign * move;
        else figure.y = move === gap ? goal.y : figure.y + sign * move;
        figure.facing = horizontal ? (sign > 0 ? 'direita' : 'esquerda') : (sign > 0 ? 'baixo' : 'cima');
        left -= move;
      }
    }
    while (figure.path.length > 0 && figure.path[0].x === figure.x && figure.path[0].y === figure.y) figure.path.shift();
  }

  function step(milliseconds) {
    for (const figure of [...figures.values()]) {
      advance(figure, (WALK_PIXELS_PER_SECOND * milliseconds) / 1000);
      if (figure.path.length === 0) {
        figure.facing = 'baixo';
        if (figure.leaving) figures.delete(figure.key);
      }
    }
  }

  const poseOf = (figure) => {
    if (figure.path.length > 0) return 'walking';
    return figure.place === 'desk' ? 'seated' : 'standing';
  };

  const snapshot = (figure) => ({
    key: figure.key,
    persona: figure.persona,
    kind: figure.kind,
    area: figure.area,
    place: figure.place,
    pose: poseOf(figure),
    activity: figure.activity,
    facing: figure.facing,
    x: figure.x,
    y: figure.y,
    balloon: figure.balloon,
    label: figure.label,
    leaving: figure.leaving,
  });

  const SPRITE_WIDTH = TILE;
  const SPRITE_HEIGHT = 2 * TILE;
  const figureAt = (x, y) => [...figures.values()]
    .filter((figure) => Math.abs(x - figure.x) <= SPRITE_WIDTH / 2 && y <= figure.y && y > figure.y - SPRITE_HEIGHT)
    .sort((first, second) => second.y - first.y)
    .map(snapshot)[0] ?? null;

  return {
    update,
    step,
    attention: () => attention,
    figureAt,
    moving: () => [...figures.values()].some((figure) => figure.path.length > 0),
    figures: () => [...figures.values()].map(snapshot),
    view: () => [...figures.values()].map(snapshot)
      .map(({ persona, area, place, pose, activity, balloon }) => ({ persona, area, place, pose, activity, balloon: balloon?.text ?? null }))
      .sort((first, second) => first.persona.localeCompare(second.persona) || first.place.localeCompare(second.place)),
  };
}
