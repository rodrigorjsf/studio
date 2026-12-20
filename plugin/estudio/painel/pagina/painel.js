const personas = document.getElementById('personas');
const notice = document.getElementById('aviso');
const POLL_MS = 2000;
const TICK_MS = 1000;

let shown = { now: 0, personas: [] };
let receivedAt = Date.now();
let offline = false;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function lasted(milliseconds) {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return plural(seconds, 'segundo', 'segundos');
  const rest = seconds % 60;
  return rest === 0 ? plural(minutes, 'minuto', 'minutos') : `${plural(minutes, 'minuto', 'minutos')} e ${plural(rest, 'segundo', 'segundos')}`;
}

const clock = (moment) => new Date(moment).toLocaleTimeString('pt-BR');

const videoOf = (persona) => (persona.video ? `Vídeo: ${persona.video}` : 'Vídeo não identificado');

function timeOf(persona, now) {
  if (persona.status === 'finished') return `Terminou às ${clock(persona.until)}, depois de ${lasted(persona.until - persona.since)}`;
  return `Trabalhando há ${lasted(now - persona.since)}`;
}

function line(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function render() {
  const now = shown.now + (Date.now() - receivedAt);
  if (offline) notice.textContent = 'Sem conexão com o Painel.';
  else notice.textContent = shown.personas.length === 0 ? 'Nenhuma persona trabalhou ainda.' : '';
  personas.replaceChildren(...shown.personas.map((persona) => {
    const item = document.createElement('li');
    item.className = persona.status === 'finished' ? 'persona terminou' : 'persona';
    item.append(line('h2', persona.name), line('p', videoOf(persona)), line('p', persona.sentence), line('p', timeOf(persona, now)));
    return item;
  }));
}

function show(state) {
  shown = state;
  receivedAt = Date.now();
  offline = false;
  render();
}

function lostConnection() {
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

if (typeof EventSource === 'function') followByStream();
else followByPolling();
setInterval(render, TICK_MS);
