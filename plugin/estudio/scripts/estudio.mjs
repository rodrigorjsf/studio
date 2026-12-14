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
import { arquivar } from './lib/arquivar.mjs';
import { mixarAudio } from './lib/audio-narrado.mjs';
import { aprovarAutomatico } from './lib/autonomia.mjs';
import { caderno } from './lib/caderno.mjs';
import { criar } from './lib/criar.mjs';
import { atualizarModelo } from './lib/modelo.mjs';
import { montarCurto, novoCurto } from './lib/curto.mjs';
import {
  aprovarCreditos, aprovarHiggsedit, gastarCreditos, gastarHiggsedit,
} from './lib/creditos.mjs';
import { aprovarCusto, custo, gastarCusto } from './lib/custo.mjs';
import { concluirDissecacao, dissecar } from './lib/dissecar.mjs';
import { aprovarRoteiro, dossie } from './lib/dossie.mjs';
import { entregar } from './lib/entrega.mjs';
import { folhaDePublicacao } from './lib/folha-de-publicacao.mjs';
import { registrarRender } from './lib/fingerprint.mjs';
import { folhaDoFlow, ingerirFlow } from './lib/flow.mjs';
import { miniatura } from './lib/miniatura.mjs';
import { estado } from './lib/estado.mjs';
import { atualizarKitVideo, editarKit } from './lib/editar.mjs';
import { blocoDeCreditos, registrarLicenca } from './lib/licencas.mjs';
import { receberListaDeArquivo } from './lib/lista-de-arquivo.mjs';
import { escolherMusica, importarMusica } from './lib/musica.mjs';
import { aprovarNarracao, montarNarracao, narracao } from './lib/narracao.mjs';
import { alinharNarracao } from './lib/narracao-alinhar.mjs';
import { desfazerReabertura, reabrirTrechos } from './lib/narracao-reabertura.mjs';
import { conferirNotion, resumoNotion, vincularNotion } from './lib/notion.mjs';
import { aprovarKit, novoProjeto } from './lib/projeto.mjs';
import { aprovarPlano, plano } from './lib/plano.mjs';
import { pausas, precorte } from './lib/precorte.mjs';
import { historico, publicar, registrarDesempenho } from './lib/publicado.mjs';
import { lerOutliers } from './lib/outliers.mjs';
import { prova } from './lib/prova.mjs';
import { comandosDeRender } from './lib/render-comandos.mjs';
import { juntarRender, partesDoRender } from './lib/render-narrado.mjs';
import { segundaOpiniao } from './lib/segunda-opiniao.mjs';
import { remotionAcceleration } from './lib/codificador.mjs';
import { qc } from './lib/qc.mjs';
import { qcInterno } from './lib/qc-interno.mjs';
import { revisarTexto } from './lib/revisar-texto.mjs';
import { rascunhoIssue } from './lib/rascunho-issue.mjs';
import { abrirRevisao, decidirRevisao, novaVersao } from './lib/revisao.mjs';
import { conferirTemas, escolherTema } from './lib/tema.mjs';
import { textoDoPost } from './lib/texto-do-post.mjs';
import { novoVideo, registrarVideo, zonaDoRosto } from './lib/video.mjs';
import { escolherVoz } from './lib/voz.mjs';

// Each subcommand with the arguments it takes after the Estúdio folder.
const COMMANDS = {
  estado: { run: estado, args: [] },
  criar: { run: criar, args: [] },
  'atualizar-modelo': { run: atualizarModelo, args: [] },
  'novo-projeto': { run: novoProjeto, args: ['"<projeto>"'], optional: ['"<tipo>"'] },
  'aprovar-kit': { run: aprovarKit, args: ['"<projeto>"'] },
  'editar-kit': { run: editarKit, args: ['"<projeto>"', "'<json>'"] },
  'atualizar-kit-video': { run: atualizarKitVideo, args: ['"<projeto>"', '"<vídeo>"'] },
  'novo-video': { run: novoVideo, args: ['"<projeto>"', '"<vídeo>"'], optional: ['"<gravação>"'] },
  'novo-curto': { run: novoCurto, args: ['"<projeto>"', '"<vídeo longo>"', '"<curto>"', "'<json>'"] },
  'montar-curto': { run: montarCurto, args: ['"<projeto>"', '"<curto>"', '"<python>"', '"<modelos>"'] },
  'registrar-video': { run: registrarVideo, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'zona-do-rosto': { run: zonaDoRosto, args: ['"<projeto>"', '"<vídeo>"'] },
  plano: { run: plano, args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-plano': { run: aprovarPlano, args: ['"<projeto>"', '"<vídeo>"', '"<etapa>"'] },
  'aprovar-automatico': { run: aprovarAutomatico, args: ['"<projeto>"', '"<vídeo>"', '"<gate>"'], optional: ["'<json>'"] },
  'vincular-notion': { run: vincularNotion, args: ['"<projeto>"', "'<json>'"] },
  'resumo-notion': { run: resumoNotion, args: ['"<projeto>"', "'<json>'"] },
  'conferir-notion': { run: conferirNotion, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  pausas: { run: pausas, args: ['"<projeto>"', '"<vídeo>"', '"<ffprobe>"'] },
  precorte: { run: precorte, args: ['"<projeto>"', '"<vídeo>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'nova-versao': { run: novaVersao, args: ['"<projeto>"', '"<vídeo>"'] },
  'abrir-revisao': { run: abrirRevisao, args: ['"<projeto>"', '"<vídeo>"'] },
  'decidir-revisao': { run: decidirRevisao, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  entregar: { run: entregar, args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  caderno: { run: caderno, args: ["'<json>'"] },
  'rascunho-issue': { run: rascunhoIssue, args: ["'<json>'"] },
  'texto-do-post': { run: textoDoPost, args: ['"<projeto>"', '"<vídeo>"'] },
  'folha-de-publicacao': { run: folhaDePublicacao, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  miniatura: { run: miniatura, args: ['"<projeto>"', '"<vídeo>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'revisar-texto': { run: revisarTexto, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  arquivar: { run: arquivar, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  publicar: { run: publicar, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-desempenho': { run: registrarDesempenho, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  historico: { run: historico, args: ['"<projeto>"'] },
  prova: { run: prova, args: ['"<projeto>"', '"<vídeo>"', '"<render>"', '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<modelos>"'] },
  'segunda-opiniao': { run: segundaOpiniao, args: ['"<projeto>"', '"<vídeo>"', '"<render>"', "'<json>'"] },
  qc: { run: qc, args: ['"<projeto>"', '"<vídeo>"', '"<render>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'qc-interno': { run: qcInterno, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  dissecar: { run: dissecar, args: ['"<projeto>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<yt-dlp>"', '"<modelos>"'] },
  'concluir-dissecacao': { run: concluirDissecacao, args: ['"<projeto>"', "'<json>'"] },
  'ler-outliers': { run: lerOutliers, args: ['"<arquivo>"'] },
  'conferir-temas': { run: conferirTemas, args: ['"<projeto>"', "'<json>'"] },
  'escolher-tema': { run: escolherTema, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'escolher-voz': { run: escolherVoz, args: ['"<projeto>"', "'<json>'"] },
  dossie: { run: dossie, args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-roteiro': { run: aprovarRoteiro, args: ['"<projeto>"', '"<vídeo>"'] },
  narracao: { run: narracao, args: ['"<projeto>"', '"<vídeo>"'] },
  'montar-narracao': { run: montarNarracao, args: ['"<projeto>"', '"<vídeo>"'] },
  'alinhar-narracao': { run: alinharNarracao, args: ['"<projeto>"', '"<vídeo>"', '"<python>"', '"<modelos>"'] },
  'aprovar-narracao': { run: aprovarNarracao, args: ['"<projeto>"', '"<vídeo>"'] },
  'reabrir-trechos': { run: reabrirTrechos, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'desfazer-reabertura': { run: desfazerReabertura, args: ['"<projeto>"', '"<vídeo>"'] },
  'registrar-licenca': { run: registrarLicenca, args: ['"<projeto>"', "'<json>'"] },
  'receber-lista-de-arquivo': { run: receberListaDeArquivo, args: ['"<projeto>"', '"<vídeo>"', '"<lista>"', "'<json>'"] },
  'bloco-de-creditos': { run: blocoDeCreditos, args: ['"<projeto>"', '"<vídeo>"'] },
  'importar-musica': { run: importarMusica, args: ['"<projeto>"', "'<json>'"] },
  'escolher-musica': { run: escolherMusica, args: ['"<projeto>"', '"<humor>"'] },
  'mixar-audio': { run: mixarAudio, args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ["'<json>'"] },
  aceleracao: { run: (folder) => remotionAcceleration(folder), args: [] },
  'comandos-de-render': { run: comandosDeRender, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-render': { run: registrarRender, args: ['"<projeto>"', '"<vídeo>"', '"<versão>"', '"<composição>"'] },
  'partes-do-render': { run: partesDoRender, args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ["'<json>'"] },
  'juntar-render': { run: juntarRender, args: ['"<projeto>"', '"<vídeo>"', '"<destino>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'aprovar-creditos': { run: aprovarCreditos, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-creditos': { run: gastarCreditos, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'aprovar-custo': { run: aprovarCusto, args: ['"<projeto>"', '"<vídeo>"'], optional: ["'<json>'"] },
  'folha-do-flow': { run: folhaDoFlow, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'ingerir-flow': { run: ingerirFlow, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-custo': { run: gastarCusto, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  custo: { run: custo, args: ['"<projeto>"'] },
  'aprovar-higgsedit': { run: aprovarHiggsedit, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-higgsedit': { run: gastarHiggsedit, args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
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
const target = path.resolve(folder);
if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) usageError(`not a folder: ${target}`);
process.stdout.write(`${JSON.stringify(await entry.run(target, ...args), null, 2)}\n`);
