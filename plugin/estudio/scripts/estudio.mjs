#!/usr/bin/env node
// WHAT  The Estúdio's deterministic CLI: JSON out on stdout, one subcommand per job.
// WHY   Deterministic logic (state, scaffold, Pré-corte, technical QC) lives behind one tested
//       command so skills read facts instead of re-deriving them, and regressions are caught
//       without running a model.
// WHEN  Skills run it at every session start (`estado`) and at each step of the Esteira that
//       reads or writes a fact of the Estúdio folder. Which skill runs which subcommand is in
//       that skill's SKILL.md; the subcommands themselves are listed once, in COMMANDS below.
// HOW   node "<plugin root>/scripts/estudio.mjs" <command> "<folder>" [arguments…]
//       The arguments each command takes are listed once, in COMMANDS below; run it with no
//       arguments to print them all.
//       Always quote every argument: the Criadora's paths and names carry spaces and accents.
//       Exit 0 with a JSON report; exit 2 with {"error": ...} on a usage error.
import fs from 'node:fs';
import path from 'node:path';

// Each subcommand with the arguments it takes after the Estúdio folder.
const COMMANDS = {
  estado: { load: () => import('./lib/estado.mjs'), run: 'estado', args: [] },
  criar: { load: () => import('./lib/criar.mjs'), run: 'criar', args: [] },
  'atualizar-modelo': { load: () => import('./lib/modelo.mjs'), run: 'atualizarModelo', args: [] },
  'novo-projeto': { load: () => import('./lib/projeto.mjs'), run: 'novoProjeto', args: ['"<projeto>"'], optional: ['"<tipo>"'] },
  'aprovar-kit': { load: () => import('./lib/projeto.mjs'), run: 'aprovarKit', args: ['"<projeto>"'] },
  'editar-kit': { load: () => import('./lib/editar.mjs'), run: 'editarKit', args: ['"<projeto>"', "'<json>'"] },
  'atualizar-kit-video': { load: () => import('./lib/editar.mjs'), run: 'atualizarKitVideo', args: ['"<projeto>"', '"<vídeo>"'] },
  'novo-video': { load: () => import('./lib/video.mjs'), run: 'novoVideo', args: ['"<projeto>"', '"<vídeo>"'], optional: ['"<gravação>"'] },
  'novo-curto': { load: () => import('./lib/curto.mjs'), run: 'novoCurto', args: ['"<projeto>"', '"<vídeo longo>"', '"<curto>"', "'<json>'"] },
  'montar-curto': { load: () => import('./lib/curto.mjs'), run: 'montarCurto', args: ['"<projeto>"', '"<curto>"', '"<python>"', '"<modelos>"'] },
  'registrar-video': { load: () => import('./lib/video.mjs'), run: 'registrarVideo', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'zona-do-rosto': { load: () => import('./lib/video.mjs'), run: 'zonaDoRosto', args: ['"<projeto>"', '"<vídeo>"'] },
  plano: { load: () => import('./lib/plano.mjs'), run: 'plano', args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-plano': { load: () => import('./lib/plano.mjs'), run: 'aprovarPlano', args: ['"<projeto>"', '"<vídeo>"', '"<etapa>"'] },
  'aprovar-automatico': { load: () => import('./lib/autonomia.mjs'), run: 'aprovarAutomatico', args: ['"<projeto>"', '"<vídeo>"', '"<gate>"'], optional: ["'<json>'"] },
  'vincular-notion': { load: () => import('./lib/notion.mjs'), run: 'vincularNotion', args: ['"<projeto>"', "'<json>'"] },
  'resumo-notion': { load: () => import('./lib/notion.mjs'), run: 'resumoNotion', args: ['"<projeto>"', "'<json>'"] },
  'conferir-notion': { load: () => import('./lib/notion.mjs'), run: 'conferirNotion', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  pausas: { load: () => import('./lib/precorte.mjs'), run: 'pausas', args: ['"<projeto>"', '"<vídeo>"', '"<ffprobe>"'] },
  precorte: { load: () => import('./lib/precorte.mjs'), run: 'precorte', args: ['"<projeto>"', '"<vídeo>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'nova-versao': { load: () => import('./lib/revisao.mjs'), run: 'novaVersao', args: ['"<projeto>"', '"<vídeo>"'] },
  'abrir-revisao': { load: () => import('./lib/revisao.mjs'), run: 'abrirRevisao', args: ['"<projeto>"', '"<vídeo>"'] },
  'decidir-revisao': { load: () => import('./lib/revisao.mjs'), run: 'decidirRevisao', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  entregar: { load: () => import('./lib/entrega.mjs'), run: 'entregar', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  caderno: { load: () => import('./lib/caderno.mjs'), run: 'caderno', args: ["'<json>'"] },
  'rascunho-issue': { load: () => import('./lib/rascunho-issue.mjs'), run: 'rascunhoIssue', args: ["'<json>'"] },
  'texto-do-post': { load: () => import('./lib/texto-do-post.mjs'), run: 'textoDoPost', args: ['"<projeto>"', '"<vídeo>"'] },
  'folha-de-publicacao': { load: () => import('./lib/folha-de-publicacao.mjs'), run: 'folhaDePublicacao', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  miniatura: { load: () => import('./lib/miniatura.mjs'), run: 'miniatura', args: ['"<projeto>"', '"<vídeo>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'revisar-texto': { load: () => import('./lib/revisar-texto.mjs'), run: 'revisarTexto', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  arquivar: { load: () => import('./lib/arquivar.mjs'), run: 'arquivar', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  publicar: { load: () => import('./lib/publicado.mjs'), run: 'publicar', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-desempenho': { load: () => import('./lib/publicado.mjs'), run: 'registrarDesempenho', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  historico: { load: () => import('./lib/publicado.mjs'), run: 'historico', args: ['"<projeto>"'] },
  prova: { load: () => import('./lib/prova.mjs'), run: 'prova', args: ['"<projeto>"', '"<vídeo>"', '"<render>"', '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<modelos>"'] },
  'segunda-opiniao': { load: () => import('./lib/segunda-opiniao.mjs'), run: 'segundaOpiniao', args: ['"<projeto>"', '"<vídeo>"', '"<render>"', "'<json>'"] },
  qc: { load: () => import('./lib/qc.mjs'), run: 'qc', args: ['"<projeto>"', '"<vídeo>"', '"<render>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'qc-interno': { load: () => import('./lib/qc-interno.mjs'), run: 'qcInterno', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  dissecar: { load: () => import('./lib/dissecar.mjs'), run: 'dissecar', args: ['"<projeto>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<yt-dlp>"', '"<modelos>"'] },
  'concluir-dissecacao': { load: () => import('./lib/dissecar.mjs'), run: 'concluirDissecacao', args: ['"<projeto>"', "'<json>'"] },
  'ler-outliers': { load: () => import('./lib/outliers.mjs'), run: 'lerOutliers', args: ['"<arquivo>"'] },
  'conferir-temas': { load: () => import('./lib/tema.mjs'), run: 'conferirTemas', args: ['"<projeto>"', "'<json>'"] },
  'escolher-tema': { load: () => import('./lib/tema.mjs'), run: 'escolherTema', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'escolher-voz': { load: () => import('./lib/voz.mjs'), run: 'escolherVoz', args: ['"<projeto>"', "'<json>'"] },
  dossie: { load: () => import('./lib/dossie.mjs'), run: 'dossie', args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-roteiro': { load: () => import('./lib/dossie.mjs'), run: 'aprovarRoteiro', args: ['"<projeto>"', '"<vídeo>"'] },
  narracao: { load: () => import('./lib/narracao.mjs'), run: 'narracao', args: ['"<projeto>"', '"<vídeo>"'] },
  'montar-narracao': { load: () => import('./lib/narracao.mjs'), run: 'montarNarracao', args: ['"<projeto>"', '"<vídeo>"'] },
  'alinhar-narracao': { load: () => import('./lib/narracao-alinhar.mjs'), run: 'alinharNarracao', args: ['"<projeto>"', '"<vídeo>"', '"<python>"', '"<modelos>"'] },
  'aprovar-narracao': { load: () => import('./lib/narracao.mjs'), run: 'aprovarNarracao', args: ['"<projeto>"', '"<vídeo>"'] },
  'reabrir-trechos': { load: () => import('./lib/narracao-reabertura.mjs'), run: 'reabrirTrechos', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'desfazer-reabertura': { load: () => import('./lib/narracao-reabertura.mjs'), run: 'desfazerReabertura', args: ['"<projeto>"', '"<vídeo>"'] },
  'registrar-licenca': { load: () => import('./lib/licencas.mjs'), run: 'registrarLicenca', args: ['"<projeto>"', "'<json>'"] },
  'receber-lista-de-arquivo': { load: () => import('./lib/lista-de-arquivo.mjs'), run: 'receberListaDeArquivo', args: ['"<projeto>"', '"<vídeo>"', '"<lista>"', "'<json>'"] },
  'bloco-de-creditos': { load: () => import('./lib/licencas.mjs'), run: 'blocoDeCreditos', args: ['"<projeto>"', '"<vídeo>"'] },
  'importar-musica': { load: () => import('./lib/musica.mjs'), run: 'importarMusica', args: ['"<projeto>"', "'<json>'"] },
  'escolher-musica': { load: () => import('./lib/musica.mjs'), run: 'escolherMusica', args: ['"<projeto>"', '"<humor>"'] },
  'mixar-audio': { load: () => import('./lib/audio-narrado.mjs'), run: 'mixarAudio', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ["'<json>'"] },
  aceleracao: { load: () => import('./lib/codificador.mjs'), run: 'remotionAcceleration', args: [] },
  'comandos-de-render': { load: () => import('./lib/render-comandos.mjs'), run: 'comandosDeRender', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-render': { load: () => import('./lib/fingerprint.mjs'), run: 'registrarRender', args: ['"<projeto>"', '"<vídeo>"', '"<versão>"', '"<composição>"'] },
  'partes-do-render': { load: () => import('./lib/render-narrado.mjs'), run: 'partesDoRender', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ["'<json>'"] },
  'juntar-render': { load: () => import('./lib/render-narrado.mjs'), run: 'juntarRender', args: ['"<projeto>"', '"<vídeo>"', '"<destino>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'aprovar-creditos': { load: () => import('./lib/creditos.mjs'), run: 'aprovarCreditos', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-creditos': { load: () => import('./lib/creditos.mjs'), run: 'gastarCreditos', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'aprovar-custo': { load: () => import('./lib/custo.mjs'), run: 'aprovarCusto', args: ['"<projeto>"', '"<vídeo>"'], optional: ["'<json>'"] },
  'folha-do-flow': { load: () => import('./lib/flow.mjs'), run: 'folhaDoFlow', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'ingerir-flow': { load: () => import('./lib/flow.mjs'), run: 'ingerirFlow', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-custo': { load: () => import('./lib/custo.mjs'), run: 'gastarCusto', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  custo: { load: () => import('./lib/custo.mjs'), run: 'custo', args: ['"<projeto>"'] },
  'aprovar-higgsedit': { load: () => import('./lib/creditos.mjs'), run: 'aprovarHiggsedit', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-higgsedit': { load: () => import('./lib/creditos.mjs'), run: 'gastarHiggsedit', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
};

function usageError(error) {
  process.stdout.write(`${JSON.stringify({ error })}\n`);
  process.exit(2);
}

const usage = Object.entries(COMMANDS)
  .map(([name, { args, optional = [] }]) => [name, '"<folder>"', ...args, ...optional.map((arg) => `[${arg}]`)].join(' '))
  .join(' | ');
const [command, folder, ...args] = process.argv.slice(2);
const entry = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : null;
const maxArgs = entry ? entry.args.length + (entry.optional?.length ?? 0) : 0;
const usageText = `usage: estudio.mjs ${usage}`;
if (!entry || !folder || args.length < entry.args.length || args.length > maxArgs) usageError(usageText);
const subcommand = (await entry.load())[entry.run];
const target = path.resolve(folder);
if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) usageError(`not a folder: ${target}`);
process.stdout.write(`${JSON.stringify(await subcommand(target, ...args), null, 2)}\n`);
