import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startProvider } from './mcp-session.mjs';
import { canalAprovado, cli, projetoDir, run } from './narrado.mjs';
import { json } from './publicado.mjs';
import { spawnAndCollect } from './spawn-and-collect.mjs';
import { stub, tempRoot } from './stand-in-programs.mjs';

export const PROJETO = 'Minutos Finais';
export const LONGO = 'Pompeia';
export const SHORTS = ['Curto 1', 'Curto 2', 'Curto 3'];
export const PUBLICADO_EM = '2026-12-01';
export const TEN_DAYS_LATER = '2026-12-11T12:00:00.000Z';
export const THIRTY_DAYS_LATER = '2026-12-31T12:00:00.000Z';

export const NO_AR = { situacao: 'no-ar', detalhe: null, titulo: 'O último dia de Pompeia' };

export const linkOf = (id) => `https://www.youtube.com/watch?v=${id.padEnd(11, 'x').slice(0, 11)}`;
export const folderOf = (dir, video, projeto = PROJETO) => path.join(projetoDir(dir, projeto), 'videos', video);

export const write = (dir, relative, content = relative) => {
  const file = path.join(dir, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

export const exists = (dir, relative) => fs.existsSync(path.join(dir, ...relative.split('/')));
export const readRecord = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'limpeza.json'), 'utf8'));

// YouTube's embed description, answered on this machine: every Vídeo is on air unless `statusOf` says otherwise.
export async function youtube(statusOf = () => 200, description = JSON.stringify({ title: NO_AR.titulo })) {
  const provider = await startProvider((request, response) => {
    const watched = new URL(new URL(request.url, 'http://local').searchParams.get('url'));
    response.writeHead(statusOf(watched.searchParams.get('v')), { 'content-type': 'application/json' });
    response.end(description);
  });
  return provider.url;
}

export const OFFLINE = 'http://127.0.0.1:9';

// Reads an image unless its content says it is broken, and writes a tile or a sheet of a few bytes.
// `meanwhile` is a shell command that runs while the images are being drawn.
export function standInFfmpeg(meanwhile = ':') {
  const program = path.join(tempRoot(), 'ffmpeg');
  stub(program, `[ "$1" = "-version" ] && exit 0
previous=""
for argument in "$@"; do
  if [ "$previous" = "-i" ] && [ -f "$argument" ] && grep -q "broken" "$argument"; then exit 1; fi
  previous="$argument"
done
printf 'picture' > "$previous"
${meanwhile}`);
  return program;
}

export async function cleaner(dir, {
  statusOf, description, ffmpeg = standInFfmpeg(), oembed = null,
} = {}) {
  const url = oembed ?? await youtube(statusOf, description);
  return async (video, input, { now = TEN_DAYS_LATER, projeto = PROJETO } = {}) => {
    const args = [cli, 'limpar-publicado', dir, projeto, video, ffmpeg, ...(input === undefined ? [] : [json(input)])];
    const ran = await spawnAndCollect(process.execPath, args, { env: { ...process.env, ESTUDIO_NOW: now, ESTUDIO_YOUTUBE_OEMBED_URL: url } });
    assert.equal(ran.err, '');
    assert.equal(ran.code, 0);
    return JSON.parse(ran.out);
  };
}

export async function confirmed(clean, video, { etapas, now, projeto, ...extra } = {}) {
  const asked = etapas ? { etapas } : {};
  const shown = await clean(video, asked, { now, projeto });
  return clean(video, { ...asked, confirmar: shown.confirmacao, autorizadoPor: 'ela', ...extra }, { now, projeto });
}

export function addVideo(dir, video, { status = 'Entregue', longo = null, publicadoEm = null, entregueEm = null } = {}) {
  assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
  const doc = path.join(folderOf(dir, video), 'video.md');
  if (longo) fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^status: /m, `videoLongo: ${longo}\nstatus: `));
  if (entregueEm) fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^entregueEm:.*$/m, `entregueEm: ${entregueEm}`));
  assert.equal(run('registrar-video', dir, PROJETO, video, json({ status })).out.recorded, true);
  if (publicadoEm) publish(dir, video, publicadoEm);
  return folderOf(dir, video);
}

export const publish = (dir, video, publicadoEm = PUBLICADO_EM) => assert.equal(
  run('publicar', dir, PROJETO, video, json({ url: linkOf(video.replace(/[^A-Za-z0-9]/g, '')), publicadoEm })).out.published,
  true,
);

export const DRAFTS = [
  'construcao/audio.wav', 'construcao/partes/parte-01.mp4', 'entrega-v01-guardada/Pompeia 16x9.mp4', 'entrega/medidas/Pompeia 16x9.mp4/Pompeia 16x9.wav',
  'previa/Pompeia previa.mp4', 'quadros/A.png', 'revisao/v01/01-abertura.png', 'revisao/v01/Pompeia 16x9.mp4', 'revisao/v02/Pompeia 16x9.mp4',
];
export const MEDIA = ['ativos/porto.jpg', 'gerados/cidade.png', 'narracao/narracao.wav', 'narracao/trecho-001.wav'];
export const FINAL = 'entrega/Pompeia 16x9.mp4';
export const RECORDS = [
  'construcao/partes.json', 'construcao/render-v01.log', 'custo.json', 'dossie.json', 'entrega/folha-de-publicacao.md', 'entrega/miniatura-1.jpg',
  'entrega/miniaturas-v2/miniatura-1.jpg', 'entrega-v01-guardada/miniatura-1.jpg', 'gerados/gerados.json', 'gerados/miniatura-1.jpg',
  'narracao/fala/trecho-001.json', 'narracao/trechos.json', 'original/gravação.mp4', 'master/gravação.mp4', 'prints/tela.png',
  'revisao/v01/decisao.json', 'revisao/v01/notas.md', 'roteiro.md', 'transcricao/legendas.srt',
];

const contentOf = (relative) => (relative.endsWith('/decisao.json') ? '{"decisao": "aprovar"}' : `{"arquivo": "${path.posix.basename(relative)}"}`);

export function fillFolder(folder) {
  for (const relative of [...DRAFTS, ...MEDIA, FINAL, ...RECORDS]) write(folder, relative, relative.endsWith('.json') ? contentOf(relative) : relative);
}

// A channel with one published long Vídeo and its three published Shorts, the long one full of files.
export function publishedFamily({ shorts = SHORTS, dir = canalAprovado(PROJETO) } = {}) {
  const folder = addVideo(dir, LONGO, { publicadoEm: PUBLICADO_EM });
  fillFolder(folder);
  for (const short of shorts) addVideo(dir, short, { longo: LONGO, publicadoEm: PUBLICADO_EM });
  return { dir, folder };
}

export function filesIn(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/').normalize('NFC'))
    .sort();
}
