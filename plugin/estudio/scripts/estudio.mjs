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
  estado: { load: () => import('./lib/estado.mjs'), exportName: 'estadoDaSessao', args: [] },
  criar: { load: () => import('./lib/criar.mjs'), exportName: 'criar', args: [] },
  'atualizar-modelo': { load: () => import('./lib/modelo.mjs'), exportName: 'atualizarModelo', args: [] },
  'novo-projeto': { load: () => import('./lib/projeto.mjs'), exportName: 'novoProjeto', args: ['"<projeto>"'], optional: ['"<tipo>"'] },
  perspectivas: { load: () => import('./lib/fluxo.mjs'), exportName: 'perspectivas', args: [] },
  fluxo: { load: () => import('./lib/fluxo.mjs'), exportName: 'fluxo', args: ['"<projeto>"'], optional: ['"<vídeo>"'] },
  'aprovar-kit': { load: () => import('./lib/projeto.mjs'), exportName: 'aprovarKit', args: ['"<projeto>"'] },
  'editar-kit': { load: () => import('./lib/editar.mjs'), exportName: 'editarKit', args: ['"<projeto>"', "'<json>'"] },
  'atualizar-kit-video': { load: () => import('./lib/editar.mjs'), exportName: 'atualizarKitVideo', args: ['"<projeto>"', '"<vídeo>"'] },
  'novo-video': { load: () => import('./lib/video.mjs'), exportName: 'novoVideo', args: ['"<projeto>"', '"<vídeo>"'], optional: ['"<gravação>"'] },
  'novo-curto': { load: () => import('./lib/curto.mjs'), exportName: 'novoCurto', args: ['"<projeto>"', '"<vídeo longo>"', '"<curto>"', "'<json>'"] },
  'montar-curto': { load: () => import('./lib/curto.mjs'), exportName: 'montarCurto', args: ['"<projeto>"', '"<curto>"', '"<python>"', '"<modelos>"'] },
  'registrar-video': { load: () => import('./lib/video.mjs'), exportName: 'registrarVideo', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'zona-do-rosto': { load: () => import('./lib/video.mjs'), exportName: 'zonaDoRosto', args: ['"<projeto>"', '"<vídeo>"'] },
  ingerir: { load: () => import('./lib/ingerir.mjs'), exportName: 'ingerir', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<modelos>"'] },
  plano: { load: () => import('./lib/plano.mjs'), exportName: 'plano', args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-plano': { load: () => import('./lib/plano.mjs'), exportName: 'aprovarPlano', args: ['"<projeto>"', '"<vídeo>"', '"<etapa>"'] },
  'aprovar-automatico': { load: () => import('./lib/autonomia.mjs'), exportName: 'aprovarAutomatico', args: ['"<projeto>"', '"<vídeo>"', '"<gate>"'], optional: ["'<json>'"] },
  'vincular-notion': { load: () => import('./lib/notion.mjs'), exportName: 'vincularNotion', args: ['"<projeto>"', "'<json>'"] },
  'resumo-notion': { load: () => import('./lib/notion.mjs'), exportName: 'resumoNotion', args: ['"<projeto>"', "'<json>'"] },
  'conferir-notion': { load: () => import('./lib/notion.mjs'), exportName: 'conferirNotion', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  pausas: { load: () => import('./lib/precorte.mjs'), exportName: 'pausas', args: ['"<projeto>"', '"<vídeo>"', '"<ffprobe>"'] },
  precorte: { load: () => import('./lib/precorte.mjs'), exportName: 'precorte', args: ['"<projeto>"', '"<vídeo>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'nova-versao': { load: () => import('./lib/revisao.mjs'), exportName: 'novaVersao', args: ['"<projeto>"', '"<vídeo>"'] },
  'abrir-revisao': { load: () => import('./lib/revisao.mjs'), exportName: 'abrirRevisao', args: ['"<projeto>"', '"<vídeo>"'] },
  'decidir-revisao': { load: () => import('./lib/revisao.mjs'), exportName: 'decidirRevisao', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'refazer-versao': { load: () => import('./lib/versao-refeita.mjs'), exportName: 'refazerVersao', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  entregar: { load: () => import('./lib/entrega.mjs'), exportName: 'entregar', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  caderno: { load: () => import('./lib/caderno.mjs'), exportName: 'caderno', args: ["'<json>'"] },
  'rascunho-issue': { load: () => import('./lib/rascunho-issue.mjs'), exportName: 'rascunhoIssue', args: ["'<json>'"] },
  'texto-do-post': { load: () => import('./lib/texto-do-post.mjs'), exportName: 'textoDoPost', args: ['"<projeto>"', '"<vídeo>"'] },
  'folha-de-publicacao': { load: () => import('./lib/folha-de-publicacao.mjs'), exportName: 'folhaDePublicacao', args: ['"<projeto>"', '"<vídeo>"'], optional: ["'<json>'"] },
  miniatura: { load: () => import('./lib/miniatura.mjs'), exportName: 'miniatura', args: ['"<projeto>"', '"<vídeo>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'revisar-texto': { load: () => import('./lib/revisar-texto.mjs'), exportName: 'revisarTexto', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  arquivar: { load: () => import('./lib/arquivar.mjs'), exportName: 'arquivar', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  publicar: { load: () => import('./lib/publicado.mjs'), exportName: 'publicar', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-desempenho': { load: () => import('./lib/publicado.mjs'), exportName: 'registrarDesempenho', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-hipotese': { load: () => import('./lib/hipotese.mjs'), exportName: 'registrarHipotese', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'numeros-para-analise': { load: () => import('./lib/analise-do-canal.mjs'), exportName: 'numerosParaAnalise', args: ['"<projeto>"', '"<vídeo>"'] },
  'conferir-analise': { load: () => import('./lib/analise-do-canal.mjs'), exportName: 'conferirAnalise', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-tentativa': { load: () => import('./lib/teste-proposto.mjs'), exportName: 'registrarTentativa', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-teste': { load: () => import('./lib/teste-do-youtube.mjs'), exportName: 'registrarTeste', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-retencao': { load: () => import('./lib/curva-de-retencao.mjs'), exportName: 'registrarRetencao', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-alcance': { load: () => import('./lib/alcance-por-dia.mjs'), exportName: 'registrarAlcance', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-mudanca': { load: () => import('./lib/mudancas-de-embalagem.mjs'), exportName: 'registrarMudanca', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'conferir-variedade': { load: () => import('./lib/variedade.mjs'), exportName: 'conferirVariedade', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-variedade': { load: () => import('./lib/variedade.mjs'), exportName: 'registrarVariedade', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  historico: { load: () => import('./lib/publicado.mjs'), exportName: 'historico', args: ['"<projeto>"'] },
  'esquecer-leituras': { load: () => import('./lib/leituras.mjs'), exportName: 'esquecerLeituras', args: [], optional: ["'<json>'"] },
  'conferir-leituras': { load: () => import('./lib/leituras.mjs'), exportName: 'conferirLeituras', args: [] },
  'oferecer-conexao-youtube': { load: () => import('./lib/leituras.mjs'), exportName: 'oferecerConexaoYoutube', args: [] },
  prova: { load: () => import('./lib/prova.mjs'), exportName: 'prova', args: ['"<projeto>"', '"<vídeo>"', '"<render>"', '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<modelos>"'] },
  'segunda-opiniao': { load: () => import('./lib/segunda-opiniao.mjs'), exportName: 'segundaOpiniao', args: ['"<projeto>"', '"<vídeo>"', '"<render>"', "'<json>'"] },
  qc: { load: () => import('./lib/qc.mjs'), exportName: 'qc', args: ['"<projeto>"', '"<vídeo>"', '"<render>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'qc-interno': { load: () => import('./lib/qc-interno.mjs'), exportName: 'qcInterno', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-excecao': { load: () => import('./lib/excecao.mjs'), exportName: 'registrarExcecao', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  dissecar: { load: () => import('./lib/dissecar.mjs'), exportName: 'dissecar', args: ['"<projeto>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"', '"<python>"', '"<yt-dlp>"', '"<modelos>"'] },
  'concluir-dissecacao': { load: () => import('./lib/dissecar.mjs'), exportName: 'concluirDissecacao', args: ['"<projeto>"', "'<json>'"] },
  'ler-outliers': { load: () => import('./lib/outliers.mjs'), exportName: 'lerOutliers', args: ['"<arquivo>"'] },
  'conferir-temas': { load: () => import('./lib/tema.mjs'), exportName: 'conferirTemas', args: ['"<projeto>"', "'<json>'"] },
  'conferir-apostas': { load: () => import('./lib/aposta.mjs'), exportName: 'conferirApostas', args: ["'<json>'"] },
  'escolher-tema': { load: () => import('./lib/tema.mjs'), exportName: 'escolherTema', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'liberar-consulta-vidiq': { load: () => import('./lib/vidiq.mjs'), exportName: 'liberarConsultaVidiq', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'devolver-consulta-vidiq': { load: () => import('./lib/vidiq.mjs'), exportName: 'devolverConsultaVidiq', args: ['"<projeto>"', '"<vídeo>"'] },
  'trocar-promessa': { load: () => import('./lib/promessa.mjs'), exportName: 'trocarPromessa', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-embalagem': { load: () => import('./lib/embalagem.mjs'), exportName: 'registrarEmbalagem', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  embalagem: { load: () => import('./lib/embalagem.mjs'), exportName: 'embalagem', args: ['"<projeto>"', '"<vídeo>"'] },
  'exemplo-de-miniatura': { load: () => import('./lib/miniatura-exemplo.mjs'), exportName: 'exemploDeMiniatura', args: ['"<projeto>"', "'<json>'", '"<ffmpeg>"', '"<ffprobe>"'] },
  'aprovar-layout': { load: () => import('./lib/miniatura-exemplo.mjs'), exportName: 'aprovarLayout', args: ['"<projeto>"', "'<json>'"] },
  'escolher-voz': { load: () => import('./lib/voz.mjs'), exportName: 'escolherVoz', args: ['"<projeto>"', "'<json>'"] },
  dossie: { load: () => import('./lib/dossie.mjs'), exportName: 'dossie', args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-roteiro': { load: () => import('./lib/dossie.mjs'), exportName: 'aprovarRoteiro', args: ['"<projeto>"', '"<vídeo>"'] },
  'registrar-veredito': { load: () => import('./lib/veredito.mjs'), exportName: 'registrarVeredito', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'nova-serie': { load: () => import('./lib/ficcao.mjs'), exportName: 'novaSerie', args: ['"<projeto>"', '"<série>"'] },
  'editar-serie': { load: () => import('./lib/ficcao.mjs'), exportName: 'editarSerie', args: ['"<projeto>"', '"<série>"', "'<json>'"] },
  'nova-ficha': { load: () => import('./lib/ficcao.mjs'), exportName: 'novaFicha', args: ['"<projeto>"', '"<personagem>"'] },
  'editar-ficha': { load: () => import('./lib/ficcao.mjs'), exportName: 'editarFicha', args: ['"<projeto>"', '"<personagem>"', "'<json>'"] },
  'aprovar-ficha': { load: () => import('./lib/ficcao.mjs'), exportName: 'aprovarFicha', args: ['"<projeto>"', '"<personagem>"'] },
  elenco: { load: () => import('./lib/ficcao.mjs'), exportName: 'elenco', args: ['"<projeto>"'] },
  'roteiro-de-ficcao': { load: () => import('./lib/ficcao.mjs'), exportName: 'roteiroDeFiccao', args: ['"<projeto>"', '"<vídeo>"'] },
  'aprovar-roteiro-de-ficcao': { load: () => import('./lib/ficcao.mjs'), exportName: 'aprovarRoteiroDeFiccao', args: ['"<projeto>"', '"<vídeo>"'] },
  narracao: { load: () => import('./lib/narracao.mjs'), exportName: 'narracao', args: ['"<projeto>"', '"<vídeo>"'] },
  'montar-narracao': { load: () => import('./lib/narracao.mjs'), exportName: 'montarNarracao', args: ['"<projeto>"', '"<vídeo>"'] },
  'alinhar-narracao': { load: () => import('./lib/narracao-alinhar.mjs'), exportName: 'alinharNarracao', args: ['"<projeto>"', '"<vídeo>"', '"<python>"', '"<modelos>"'] },
  'aprovar-narracao': { load: () => import('./lib/narracao.mjs'), exportName: 'aprovarNarracao', args: ['"<projeto>"', '"<vídeo>"'] },
  'reabrir-trechos': { load: () => import('./lib/narracao-reabertura.mjs'), exportName: 'reabrirTrechos', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'desfazer-reabertura': { load: () => import('./lib/narracao-reabertura.mjs'), exportName: 'desfazerReabertura', args: ['"<projeto>"', '"<vídeo>"'] },
  'registrar-licenca': { load: () => import('./lib/licencas.mjs'), exportName: 'registrarLicenca', args: ['"<projeto>"', "'<json>'"] },
  'receber-lista-de-arquivo': { load: () => import('./lib/lista-de-arquivo.mjs'), exportName: 'receberListaDeArquivo', args: ['"<projeto>"', '"<vídeo>"', '"<lista>"', "'<json>'"] },
  'receber-imagens-geradas': { load: () => import('./lib/imagens-geradas.mjs'), exportName: 'receberImagensGeradas', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'animacao-local': { load: () => import('./lib/blender.mjs'), exportName: 'animacaoLocal', args: [] },
  animar: { load: () => import('./lib/animacao.mjs'), exportName: 'animar', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"', "'<json>'"] },
  'registrar-critica-3d': { load: () => import('./lib/animacao-critica.mjs'), exportName: 'registrarCritica3d', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-animador-3d': { load: () => import('./lib/animacao-custo.mjs'), exportName: 'registrarAnimador3d', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'numeros-da-cena': { load: () => import('./lib/animacao-numeros.mjs'), exportName: 'numerosDaCena', args: ['"<projeto>"', '"<vídeo>"', '<cena>'] },
  'andamento-das-animacoes': { load: () => import('./lib/animacao-andamento.mjs'), exportName: 'andamentoDasAnimacoes', args: ['"<projeto>"', '"<vídeo>"'] },
  'bloco-de-creditos': { load: () => import('./lib/licencas.mjs'), exportName: 'blocoDeCreditos', args: ['"<projeto>"', '"<vídeo>"'] },
  'importar-musica': { load: () => import('./lib/musica.mjs'), exportName: 'importarMusica', args: ['"<projeto>"', "'<json>'"] },
  'escolher-musica': { load: () => import('./lib/musica.mjs'), exportName: 'escolherMusica', args: ['"<projeto>"', '"<humor>"'] },
  'mixar-audio': { load: () => import('./lib/audio-narrado.mjs'), exportName: 'mixarAudio', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ["'<json>'"] },
  aceleracao: { load: () => import('./lib/codificador.mjs'), exportName: 'remotionAcceleration', args: [] },
  'comandos-de-render': { load: () => import('./lib/render-comandos.mjs'), exportName: 'comandosDeRender', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'registrar-render': { load: () => import('./lib/fingerprint.mjs'), exportName: 'registrarRender', args: ['"<projeto>"', '"<vídeo>"', '"<versão>"', '"<composição>"'] },
  profundidade: { load: () => import('./lib/profundidade.mjs'), exportName: 'profundidade', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<python>"', '"<modelos>"'] },
  'momentos-do-convite': { load: () => import('./lib/convite.mjs'), exportName: 'momentosDoConvite', args: ['"<projeto>"', '"<vídeo>"'] },
  'partes-do-render': { load: () => import('./lib/render-narrado.mjs'), exportName: 'partesDoRender', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ["'<json>'"] },
  claridade: { load: () => import('./lib/claridade.mjs'), exportName: 'claridade', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"'] },
  'iniciar-trabalho': { load: () => import('./lib/trabalhos.mjs'), exportName: 'iniciarTrabalho', args: ["'<json>'"] },
  trabalhos: { load: () => import('./lib/trabalhos.mjs'), exportName: 'trabalhos', args: [], optional: ["'<json>'"] },
  'parar-trabalho': { load: () => import('./lib/trabalhos.mjs'), exportName: 'pararTrabalho', args: ['"<id>"'] },
  'juntar-render': { load: () => import('./lib/render-narrado.mjs'), exportName: 'juntarRender', args: ['"<projeto>"', '"<vídeo>"', '"<destino>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'previa-do-render': { load: () => import('./lib/render-previa.mjs'), exportName: 'previaDoRender', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'juntar-previa': { load: () => import('./lib/render-previa.mjs'), exportName: 'juntarPrevia', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'aprovar-creditos': { load: () => import('./lib/creditos.mjs'), exportName: 'aprovarCreditos', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-creditos': { load: () => import('./lib/creditos.mjs'), exportName: 'gastarCreditos', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'aprovar-custo': { load: () => import('./lib/custo.mjs'), exportName: 'aprovarCusto', args: ['"<projeto>"', '"<vídeo>"'], optional: ["'<json>'"] },
  'folha-do-flow': { load: () => import('./lib/flow.mjs'), exportName: 'folhaDoFlow', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'ingerir-flow': { load: () => import('./lib/flow.mjs'), exportName: 'ingerirFlow', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-custo': { load: () => import('./lib/custo.mjs'), exportName: 'gastarCusto', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'anular-custo': { load: () => import('./lib/custo.mjs'), exportName: 'anularCusto', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  custo: { load: () => import('./lib/custo.mjs'), exportName: 'custo', args: ['"<projeto>"'] },
  painel: { load: () => import('./lib/painel.mjs'), exportName: 'painel', args: ['"<dados>"'] },
  'registrar-painel': { load: () => import('./lib/perfil-resposta.mjs'), exportName: 'registrarPainel', args: ['"<resposta>"'] },
  'registrar-limpeza': { load: () => import('./lib/perfil-resposta.mjs'), exportName: 'registrarLimpeza', args: ['"<resposta>"'] },
  'limpar-publicado': { load: () => import('./lib/limpeza.mjs'), exportName: 'limparPublicado', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"'], optional: ["'<json>'"] },
  registro: { load: () => import('./lib/registros.mjs'), exportName: 'registro', args: ['"<projeto>"', '"<registro>"'], optional: ['"<vídeo>"'] },
  'gravar-registro': { load: () => import('./lib/registros.mjs'), exportName: 'gravarRegistro', args: ['"<projeto>"', '"<registro>"', "'<json>'"], optional: ['"<vídeo>"'] },
  'aprovar-registro': { load: () => import('./lib/registros.mjs'), exportName: 'aprovarRegistro', args: ['"<projeto>"', '"<registro>"', "'<json>'"], optional: ['"<vídeo>"'] },
  'registrar-parecer': { load: () => import('./lib/pareceres.mjs'), exportName: 'registrarParecer', args: ['"<projeto>"', "'<json>'"], optional: ['"<vídeo>"'] },
  prontidao: { load: () => import('./lib/prontidao.mjs'), exportName: 'prontidao', args: ['"<projeto>"', '"<vídeo>"'] },
  'medir-musica': { load: () => import('./lib/medir-musica.mjs'), exportName: 'medirMusica', args: ['"<projeto>"', '"<tema/versão>"', '"<arquivo>"', '"<ffmpeg>"', '"<ffprobe>"'] },
  'montar-esboco': { load: () => import('./lib/esboco.mjs'), exportName: 'montarEsboco', args: ['"<projeto>"', '"<vídeo>"', '"<ffmpeg>"', '"<ffprobe>"'], optional: ['previa'] },
  'aprovar-gasto': { load: () => import('./lib/gastos-por-tomada.mjs'), exportName: 'aprovarGasto', args: ['"<projeto>"', "'<json>'"], optional: ['"<vídeo>"'] },
  'gastar-tomada': { load: () => import('./lib/gastos-por-tomada.mjs'), exportName: 'gastarTomada', args: ['"<projeto>"', "'<json>'"] },
  'avaliar-tomada': { load: () => import('./lib/gastos-por-tomada.mjs'), exportName: 'avaliarTomada', args: ['"<projeto>"', "'<json>'"] },
  gastos: { load: () => import('./lib/gastos-por-tomada.mjs'), exportName: 'gastos', args: ['"<projeto>"'], optional: ['"<vídeo>"'] },
  'aprovar-higgsedit': { load: () => import('./lib/creditos.mjs'), exportName: 'aprovarHiggsedit', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
  'gastar-higgsedit': { load: () => import('./lib/creditos.mjs'), exportName: 'gastarHiggsedit', args: ['"<projeto>"', '"<vídeo>"', "'<json>'"] },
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
const subcommand = (await entry.load())[entry.exportName];
const target = path.resolve(folder);
if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) usageError(`not a folder: ${target}`);
const answer = await subcommand(target, ...args);
// A command on a Vídeo records the plugin version it ran on (versao-do-plugin.mjs), so a Vídeo
// made over several versions says which; `estado` tells her when the version changed.
const projetoAt = entry.args.indexOf('"<projeto>"');
const videoAt = entry.args.findIndex((arg) => arg === '"<vídeo>"' || arg === '"<curto>"');
if (projetoAt !== -1 && videoAt !== -1) (await import('./lib/versao-do-plugin.mjs')).recordVersionOfVideo(target, args[projetoAt], args[videoAt]);
process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
