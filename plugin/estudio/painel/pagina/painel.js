import { videoLabelOf } from './cena.mjs';
import { createDrawing, loadArt } from './desenho.mjs';

const personas = document.getElementById('personas');
const directors = document.getElementById('diretores');
const waiting = document.getElementById('esperando');
const events = document.getElementById('eventos');
const eventsTitle = document.getElementById('eventos-titulo');
const notice = document.getElementById('notice');
const need = document.getElementById('need');
const changes = document.getElementById('mudancas');
const canvas = document.getElementById('estudio');
const PLAIN_TITLE = 'Painel do Estúdio';
const POLL_MS = 2000;
const TICK_MS = 1000;
const STATUS_WORDS = { working: 'começou', finished: 'terminou', silent: 'está sem notícias', 'cut-off': 'parou sem terminar' };

let shown = { now: 0, title: PLAIN_TITLE, needed: false, waiting: [], directors: [], personas: [], events: [] };
let receivedAt = Date.now();
let offline = false;
let lostAt = 0;
let statuses = null;
let cast = null;
let drawing = null;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function lasted(milliseconds) {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return plural(seconds, 'segundo', 'segundos');
  const rest = seconds % 60;
  return rest === 0 ? plural(minutes, 'minuto', 'minutos') : `${plural(minutes, 'minuto', 'minutos')} e ${plural(rest, 'segundo', 'segundos')}`;
}

const clock = (moment) => new Date(moment).toLocaleTimeString('pt-BR');

function timeOf(persona, now) {
  if (persona.status === 'finished') return `Terminou às ${clock(persona.until)}, depois de ${lasted(persona.until - persona.since)}`;
  if (persona.status === 'cut-off') return `Parou sem terminar: a sessão acabou às ${clock(persona.until)}`;
  if (persona.status === 'silent') return `Sem notícias há ${lasted(now - persona.lastNews)}, desde as ${clock(persona.lastNews)}`;
  return `Trabalhando há ${lasted(now - persona.since)}`;
}

function elementWith(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

const sessionLabelOf = (sessionNumber, sessions) => (sessions > 1 ? ` · sessão ${sessionNumber}` : '');

function areaLineOf(area) {
  const name = cast?.areas[area]?.name;
  return name ? [elementWith('p', `Área: ${name}`, 'area')] : [];
}

function directorItem(director, sessions) {
  const item = document.createElement('li');
  item.className = `diretor ${director.status}`;
  item.dataset.area = director.area;
  item.append(elementWith('h2', `Diretor${sessionLabelOf(director.sessionNumber, sessions)}`), elementWith('p', director.sentence), ...areaLineOf(director.area));
  return item;
}

function waitingItem(video) {
  return elementWith('li', `Vídeo: ${video.video} (${video.status})`, 'esperando-video');
}

function personaItem(persona, now, sessions) {
  const item = document.createElement('li');
  item.className = `persona ${persona.status}`;
  item.dataset.area = persona.area;
  item.append(
    elementWith('h2', `${persona.name}${sessionLabelOf(persona.sessionNumber, sessions)}`),
    elementWith('p', videoLabelOf(persona)),
    elementWith('p', persona.sentence),
    elementWith('p', timeOf(persona, now)),
  );
  if (persona.result) item.append(elementWith('p', `Resultado: ${persona.result}`, 'resultado'));
  item.append(...areaLineOf(persona.area));
  return item;
}

function eventItem(event, sessions) {
  const video = event.video ? ` · Vídeo: ${event.video}` : '';
  return elementWith('li', `${clock(event.t)} · ${event.name}${sessionLabelOf(event.sessionNumber, sessions)}${video} · ${event.text}`, `evento ${event.kind}`);
}

function render() {
  const now = shown.now + ((offline ? lostAt : Date.now()) - receivedAt);
  const sessions = new Set([...shown.directors, ...shown.personas].map((entry) => entry.sessionNumber)).size;
  document.title = offline ? PLAIN_TITLE : shown.title;
  const lastNews = shown.now > 0 ? ` desde as ${clock(now)}. A lista mostra a última notícia` : '';
  if (offline) notice.textContent = `Sem conexão com o Painel${lastNews}. Se o Painel fechou, peça ao Diretor um novo link: "me dá o link do Painel".`;
  else notice.textContent = shown.personas.length === 0 ? 'Nenhuma persona trabalhou ainda.' : '';
  need.hidden = !shown.needed || offline;
  need.textContent = shown.needed ? 'O estúdio está esperando por você.' : '';
  directors.replaceChildren(...shown.directors.map((director) => directorItem(director, sessions)));
  waiting.replaceChildren(...shown.waiting.map(waitingItem));
  personas.replaceChildren(...shown.personas.map((persona) => personaItem(persona, now, sessions)));
  eventsTitle.hidden = shown.events.length === 0;
  events.replaceChildren(...shown.events.map((event) => eventItem(event, sessions)));
  if (drawing && !offline) drawing.update(shown, now);
}

function announceChanges(personasNow) {
  const started = statuses !== null;
  const lines = personasNow
    .filter((persona) => started && statuses.get(persona.id) !== persona.status && STATUS_WORDS[persona.status])
    .map((persona) => `${persona.name}, ${videoLabelOf(persona)}: ${STATUS_WORDS[persona.status]}`);
  statuses = new Map(personasNow.map((persona) => [persona.id, persona.status]));
  if (lines.length > 0) changes.textContent = lines.join('. ');
}

function show(state) {
  announceChanges(state.personas);
  shown = state;
  receivedAt = Date.now();
  offline = false;
  render();
}

function lostConnection() {
  if (!offline) lostAt = Date.now();
  offline = true;
  render();
}

function followByPolling() {
  const ask = () => fetch('estado', { cache: 'no-store' })
    .then((answer) => answer.json())
    .then(show)
    .catch(lostConnection);
  ask();
  setInterval(ask, POLL_MS);
}

function followByStream() {
  const stream = new EventSource('fluxo');
  stream.addEventListener('estado', (message) => show(JSON.parse(message.data)));
  stream.addEventListener('error', lostConnection);
}

async function startDrawing() {
  try {
    cast = await (await fetch('elenco.json', { cache: 'no-store' })).json();
    const art = await loadArt(cast);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    drawing = createDrawing(canvas, cast, art, { reducedMotion: () => reduced.matches });
    const fit = () => drawing.resize(canvas.parentElement.clientWidth);
    new ResizeObserver(fit).observe(canvas.parentElement);
    addEventListener('resize', fit);
    reduced.addEventListener('change', render);
    canvas.hidden = false;
    fit();
    render();
  } catch {
    drawing = null;
    canvas.hidden = true;
  }
}

startDrawing();
if (typeof EventSource === 'function') followByStream();
else followByPolling();
setInterval(render, TICK_MS);
