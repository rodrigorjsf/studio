// The Estúdio folder layout, shared by `criar` and `estado`. The Criadora's data lives in
// this folder, never inside the plugin, whose root is replaced on every update.
//
//   estudio.json                     marker: {"schemaVersion": 1, "createdAt": ISO}
//   perfil.md                        the Perfil (pt-BR, frontmatter schema in perfil.mjs)
//   projetos/<projeto>/projeto.md    the Projeto briefing (pt-BR, frontmatter)
//   projetos/<projeto>/kit.json      the machine-readable Kit de marca (schema: kit.mjs)
//   projetos/<projeto>/padroes-3d.json   the numbers its approved 3D shots had (schema: animacao-padroes.mjs)
//   projetos/<projeto>/kit/          the Kit's assets: logos, fonts, end card, reference images
//   projetos/<projeto>/series/<série>/serie.json           Ficção only: one series, its world, rules and named styles
//   projetos/<projeto>/personagens/<nome>/ficha.json       Ficção only: one character's sheet, with her approval of it
//   projetos/<projeto>/personagens/<nome>/imagens/         the images of that character, study or official
//   projetos/<projeto>/videos/<vídeo>/roteiro-de-ficcao.json   Ficção only: the script, in scenes and lines, with her approval
//   projetos/<projeto>/{ideias,continuidade,vozes,trilha,geracao}.json   the settings a kind keeps for all its
//                                    Vídeos, with her approval of each item (registros.mjs); the files they
//                                    name are in `vozes/` and `trilha/`
//   projetos/<projeto>/pareceres.json   the Crítico de ficção's verdicts, each with what it judged (pareceres.mjs)
//   projetos/<projeto>/gastos.json      each expense she approved and every paid take of it (gastos-por-tomada.mjs)
//   projetos/<projeto>/videos/<vídeo>/{falas,trilha-do-video,esboco,decupagem}.json   the same kind of record, for one Vídeo
//   projetos/<projeto>/videos/<vídeo>/video.md   the Vídeo document (frontmatter: status, rodada, nivel…)
//   projetos/<projeto>/videos/<vídeo>/kit.json   the Vídeo's own copy of the Kit (Kit snapshot): when
//                                    present, the Vídeo follows it instead of the Projeto's Kit, so a
//                                    later Kit edit never changes a Vídeo behind her back
//   projetos/<projeto>/videos/<vídeo>/original/<her file>   the Original: her recording, copied byte
//                                    for byte by `novo-video` and never touched again
//   projetos/<projeto>/videos/<vídeo>/prints/               the Prints she adds for this Vídeo
//   projetos/<projeto>/videos/<vídeo>/transcricao/          palavras.json ([{w, s, e}], seconds) and transcript.md
//   projetos/<projeto>/videos/<vídeo>/frames/visao-geral/   the overview frames the studio watches, and
//                                    the sampler's amostras.json
//   projetos/<projeto>/videos/<vídeo>/frames/zona-do-rosto/ face-zone frames, the sampler's amostras.json
//                                    and medicoes.json, the face measured on each frame (see ingest.mjs)
//   projetos/<projeto>/videos/<vídeo>/zona-do-rosto.json    the Zona do rosto `zona-do-rosto` measured
//   projetos/<projeto>/videos/<vídeo>/plano.json            the Plano: scenes on Palavras-gatilho, the
//                                    directions proposed, her requests, the Quadros de estilo and the
//                                    approval stamps (schema and checks: plano.mjs)
//   projetos/<projeto>/videos/<vídeo>/quadros/              the Quadros de estilo, one PNG per label
//   projetos/<projeto>/videos/<vídeo>/master/<file>.mp4     the Master a Pré-corte wrote (`precorte`);
//                                    without a Pré-corte the Master is the Original itself
//   projetos/<projeto>/videos/<vídeo>/precorte/             proposta.json (the cuts the Editor de
//                                    pré-corte proposes) and mapa.json (the segment map `precorte` applied)
//   projetos/<projeto>/videos/<vídeo>/transcricao/original/ the Original's transcript, kept aside when a
//                                    Pré-corte moves palavras.json onto the new Master's clock
//   projetos/<projeto>/notion/paginas.json   the Páginas Notion linked to the Projeto (schema: notion.mjs)
//   projetos/<projeto>/notion/resumo.md      the dated Resumo Notion of those pages (pt-BR, frontmatter)
//   projetos/<projeto>/videos/<vídeo>/notion/ the same two files for the pages linked to one Vídeo
//   projetos/<projeto>/videos/<vídeo>/revisao/vNN/          one folder per version of the edit (v01, v02…):
//                                    the key stills she reviews, then decisao.json (her decision and her
//                                    notes consolidated), notas.md (the same list, in pt-BR, for her) and,
//                                    after an approval with small changes, ajustes/ (the stills they changed);
//                                    qc-interno.json holds the internal Crítico turns on it (`qc-interno`)
//                                    and the defects she accepted in her own words (`registrar-excecao`)
//   projetos/<projeto>/videos/<vídeo>/entrega/              the Entrega: the final MP4 (9:16 by default; 16:9
//                                    or transparent MOV overlays on request), checked by `entregar`
//   projetos/<projeto>/videos/<vídeo>/entrega/texto-do-post.md   the Texto do post the Social media writes
//                                    beside the renders (pt-BR, one `## ` section per platform of the Kit);
//                                    `entregar` counts only MP4 and MOV, so it never blocks the Entrega
//                                    (`texto-do-post` checks it: texto-do-post.mjs)
//   projetos/<projeto>/videos/<vídeo>/texto-do-post-revisao.json  the Revisor de plataforma's turns on
//                                    the Texto do post (`revisar-texto`), kept out of `entrega`
//   projetos/<projeto>/videos/<vídeo>/gerados/             Nível 2: the images and clips generated on
//                                    Higgsfield (no text in them), and gerados.json, every generation
//                                    `gastar-creditos` authorized: file, model, quoted credits, prompt
//   projetos/<projeto>/videos/<vídeo>/animacoes/           a Narrado Vídeo's local 3D animations, drawn with
//                                    Blender on her computer: the clip of each `animacao` shot, one
//                                    folder per model (modelo.py, one cena-NN.py per shot, provas/, and
//                                    conferencia.json, the model held against the Dossiê) and
//                                    animacoes.json, what each clip was drawn from and cost (`animar`)
//   projetos/<projeto>/videos/<vídeo>/higgsedit/           Nível 2, only on her explicit request: what
//                                    Higgsedit montaged (a part of the Vídeo or all of it), pedidos.json
//                                    (each request `aprovar-higgsedit` approved: her words, the part, the
//                                    estimate) and higgsedit.json (each paid run `gastar-higgsedit` authorized)
//   projetos/<projeto>/videos/<vídeo>/aprovacoes-automaticas.json  every Gate the Diretor approved on her
//                                    behalf because her Autonomia allowed it (`aprovar-automatico`): the
//                                    Gate, her Autonomia then and when; she is always told
//   projetos/<projeto>/videos/<vídeo>/modelo-de-imagem.json  written when a Gemini limit moved the Vídeo's
//                                    images from Nano Banana 3 to 2.1: the model, why and since when; the
//                                    rest of the Vídeo stays on it (mcp/imagery.mjs)
//   projetos/<projeto>/videos/<vídeo>/versoes-do-plugin.json  each version of the plugin the Vídeo was
//                                    worked on, from the one it started on, with the date it was first
//                                    seen and when `estado` told her of the change (versao-do-plugin.mjs)
//   projetos/<projeto>/videos/<vídeo>/aprendizados.json    after the Entrega: the Kit learnings the Diretor
//                                    proposed, which she approved, and when they reached the Kit (`arquivar`)
//   projetos/<projeto>/videos/<vídeo>/limpeza.json  what `limpar-publicado` deleted once the Vídeo was
//                                    published: each file with its size and, for the ones another command
//                                    still compares, its hash, who authorized it and when (limpeza.mjs)
//   projetos/<projeto>/videos/<vídeo>/folha-de-imagens.jpg  a contact sheet of the images that cleanup
//                                    deleted, drawn before they go; limpeza.json says which is which
//   caderno.md                       the Estúdio's Caderno: what the studio learned about her and her
//                                    computer, in Elogios, Queixas and Soluções (pt-BR, schema: caderno.mjs)
//   projetos/<projeto>/caderno.md    the Projeto's Caderno, the same three sections about that domain
//   issues/NNN-<slug>.md             the Rascunhos de issue: one draft each (frontmatter: id, tipo, titulo, criadoEm,
//                                    and, once she decides, decisao, decididoEm, url; body: what the maintainer reads);
//                                    the ones she declines stay here (schema and checks: rascunho-issue.mjs)
//   package.json, src/, …            the Remotion template; projetos/ is its public folder
//
// Anything else inside a Projeto or Vídeo folder is left to later stages and never rejected here.
export const SCHEMA_VERSION = 1;
export const MARKER = 'estudio.json';
export const PERFIL = 'perfil.md';
export const PROJETOS = 'projetos';
export const PROJETO_DOC = 'projeto.md';
export const CADERNO = 'caderno.md';
export const ISSUES = 'issues';
export const KIT = 'kit.json';
export const KIT_ASSETS = 'kit';
export const MUSICA = 'musica';
export const SERIES = 'series';
export const SERIE = 'serie.json';
export const PERSONAGENS = 'personagens';
export const FICHA = 'ficha.json';
export const IMAGENS_DO_PERSONAGEM = 'imagens';
export const ROTEIRO_DE_FICCAO = 'roteiro-de-ficcao.json';
export const IDEIAS = 'ideias.json';
export const CONTINUIDADE = 'continuidade.json';
export const VOZES = 'vozes.json';
export const PASTA_DE_VOZES = 'vozes';
export const FALAS = 'falas.json';
export const TRILHA = 'trilha.json';
export const PASTA_DA_TRILHA = 'trilha';
export const TRILHA_DO_VIDEO = 'trilha-do-video.json';
export const GERACAO = 'geracao.json';
export const ESBOCO = 'esboco.json';
export const PASTA_DO_ESBOCO = 'esboco';
export const DECUPAGEM = 'decupagem.json';
export const PARECERES = 'pareceres.json';
export const GASTOS = 'gastos.json';
// The JSON records of a Projeto and of a Vídeo that `estado` holds readable, whatever the Perspectiva.
export const REGISTROS_DO_PROJETO = [IDEIAS, CONTINUIDADE, VOZES, TRILHA, GERACAO, PARECERES, GASTOS];
export const REGISTROS_DO_VIDEO = [FALAS, TRILHA_DO_VIDEO, ESBOCO, DECUPAGEM];
export const VIDEOS = 'videos';
export const VIDEO_DOC = 'video.md';
export const VIDEO_KIT = 'kit.json';
export const ORIGINAL = 'original';
export const PRINTS = 'prints';
export const PALAVRAS = 'transcricao/palavras.json';
export const FRAMES_VISAO_GERAL = 'frames/visao-geral';
export const AMOSTRAS_VISAO_GERAL = 'frames/visao-geral/amostras.json';
export const FRAMES_ROSTO = 'frames/zona-do-rosto';
export const AMOSTRAS_ROSTO = 'frames/zona-do-rosto/amostras.json';
export const MEDICOES_ROSTO = 'frames/zona-do-rosto/medicoes.json';
export const ZONA_DO_ROSTO = 'zona-do-rosto.json';
export const PLANO = 'plano.json';
export const QUADROS = 'quadros';
export const MASTER = 'master';
export const TRANSCRIPT_MD = 'transcricao/transcript.md';
export const TRANSCRICAO_ORIGINAL = 'transcricao/original';
export const PRECORTE_MAPA = 'precorte/mapa.json';
export const REVISAO = 'revisao';
export const DECISAO = 'decisao.json';
export const NOTAS_MD = 'notas.md';
export const EDIT_FINGERPRINT = 'impressao-da-edicao.json';
export const QC_INTERNO = 'qc-interno.json';
export const OPINIAO_DO_ESPECTADOR = 'opiniao-do-espectador.json';
export const ENTREGA = 'entrega';
export const PROVA = 'prova';
export const PACOTE = 'pacote.json';
export const FOLHA_DE_CONTATO = 'folha-de-contato.png';
export const QUADROS_DA_PROVA = 'quadros';
export const TRANSCRICAO_DA_PROVA = 'transcricao';
export const SINCRONIA_DA_PROVA = 'sincronia';
export const TEXTO_DO_POST = 'texto-do-post.md';
export const FOLHA_DE_PUBLICACAO = 'folha-de-publicacao.md';
export const FOLHA_DE_PUBLICACAO_PEDIDO = 'folha-de-publicacao.json';
export const MINIATURA_MAXIMO_BYTES = 2 * 1024 * 1024;
export const MINIATURAS_POR_VIDEO = 3;
export const MINIATURAS_REGISTRO = 'miniaturas.json';
export const EMBALAGEM = 'embalagem.json';
export const TESTE_DO_YOUTUBE = 'teste-do-youtube.json';
export const VARIEDADE = 'variedade.json';
export const CURVA_DE_RETENCAO = 'curva-de-retencao.json';
export const ALCANCE_POR_DIA = 'alcance-por-dia.json';
export const MUDANCAS_DE_EMBALAGEM = 'mudancas-de-embalagem.json';
export const EXEMPLOS_DE_MINIATURA = 'exemplos-de-miniatura';
export const EXEMPLOS_DE_MINIATURA_REGISTRO = 'exemplos-de-miniatura/exemplos.json';
export const miniaturaDoEntrega = (numero) => `miniatura-${numero}.jpg`;
export const TEXTO_DO_POST_REVISAO = 'texto-do-post-revisao.json';
export const NOTION_PAGINAS = 'notion/paginas.json';
export const NOTION_RESUMO = 'notion/resumo.md';
export const GERADOS = 'gerados';
export const GERADOS_REGISTRO = 'gerados/gerados.json';
export const ANIMACOES = 'animacoes';
export const ANIMACOES_REGISTRO = 'animacoes/animacoes.json';
export const PADROES_3D = 'padroes-3d.json';
export const MODELO_DE_IMAGEM = 'modelo-de-imagem.json';
export const GENERATED_EXTENSIONS = { image: ['.png', '.jpg', '.jpeg', '.webp'], clip: ['.mp4', '.mov'] };
export const GENERATED_FILE = new RegExp(`^[^/\\\\.][^/\\\\]*(${Object.values(GENERATED_EXTENSIONS).flat().map((extension) => `\\${extension}`).join('|')})$`, 'i');
export const generatedKindOf = (name) => Object.keys(GENERATED_EXTENSIONS)
  .find((kind) => GENERATED_EXTENSIONS[kind].some((extension) => name.toLowerCase().endsWith(extension))) ?? null;
export const FOLHA_DO_FLOW = 'flow.json';
export const CUSTO_REGISTRO = 'custo.json';
export const HIGGSEDIT = 'higgsedit';
export const HIGGSEDIT_PEDIDOS = 'higgsedit/pedidos.json';
export const HIGGSEDIT_REGISTRO = 'higgsedit/higgsedit.json';
export const APROVACOES_AUTOMATICAS = 'aprovacoes-automaticas.json';
export const VERSOES_DO_PLUGIN = 'versoes-do-plugin.json';
export const APRENDIZADOS = 'aprendizados.json';
export const LIMPEZA = 'limpeza.json';
export const folhaDeImagensOf = (numero) => (numero === 1 ? 'folha-de-imagens.jpg' : `folha-de-imagens-${numero}.jpg`);
export const PROMESSAS_ANTERIORES = 'promessas-anteriores.json';
export const ROTEIRO = 'roteiro.md';
export const DOSSIE = 'dossie.json';
export const ROTEIRO_VEREDITOS = 'roteiro-vereditos.json';
export const PLANO_VEREDITOS = 'plano-vereditos.json';
export const PREVIA_VEREDITOS = 'previa-vereditos.json';
export const CURTO_VEREDITOS = 'curto-vereditos.json';
export const REGISTRO_DE_LICENCAS = 'licencas.json';
export const NARRACAO = 'narracao';
export const NARRACAO_AUDIO = 'narracao/narracao.wav';
export const NARRACAO_MAPA = 'narracao/trechos.json';
export const NARRACAO_ALINHAMENTO = 'narracao/alinhamento.json';
export const NARRACAO_FALA = 'narracao/fala';
export const NARRACAO_REGISTRO = 'narracao/narracao.json';
export const NARRACAO_PENDENTES = 'narracao/pendentes.json';
export const NARRACAO_PRONUNCIA = 'narracao/pronuncia.json';
// A locked Narração reopened for a few stretches: the record of her request, and the locked audio,
// map and stretch files kept as they were, so the correction can be undone byte for byte.
export const NARRACAO_REABERTURA = 'narracao/reabertura.json';
export const NARRACAO_ANTERIOR = 'narracao/anterior';
export const CURTO_REFERENCIA = 'narracao/curto.json';
export const GANCHO_AUDIO = 'narracao/gancho.wav';
export const GANCHO_FALA = 'narracao/fala-gancho';
// A Short with a script of its own: its whole narration, narrated anew, and what the speech model heard.
export const ROTEIRO_CURTO_AUDIO = 'narracao/roteiro-curto.wav';
export const ROTEIRO_CURTO_FALA = 'narracao/fala-roteiro-curto';
export const CONSTRUCAO = 'construcao';
export const AUDIO_MIXADO = 'construcao/audio.wav';
export const AUDIO_MIXADO_REGISTRO = 'construcao/audio.json';
export const PARTES_DO_RENDER = 'construcao/partes';
export const PARTES_PLANO = 'construcao/partes.json';
export const FOTOS_DO_RENDER = 'construcao/fotos';
export const PROPS_DO_RENDER = 'construcao/props-do-render.json';
export const PREVIA = 'previa';
export const PREVIA_REGISTRO = 'construcao/previa.json';
export const PREVIA_MUDA = 'construcao/previa/video-mudo.mp4';
export const PREVIA_PROPS = 'construcao/previa/props.json';
export const previaFileOf = (video) => `${PREVIA}/${video} previa.mp4`;
export const ENQUADRAMENTO = 'construcao/enquadramento.json';
export const PROFUNDIDADE = 'construcao/profundidade';
export const MAPAS_DE_PROFUNDIDADE = 'construcao/profundidade/mapas.json';
export const COMPOSITION_ID = /^[\p{L}\p{N}-]+$/u;
export const VERSION_NAME = /^v\d{2,}$/;
export const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
export const compositionIdProblem = (value, name = 'composicao') => (matches(COMPOSITION_ID, value) ? null : `${name} must be a composition id: letters, digits and dashes`);
export const versionNameProblem = (value) => (matches(VERSION_NAME, value) ? null : 'versao must be a version name such as v01');
export const IMAGE_FILE = /\.(jpe?g|png|webp)$/i;
export const CLIP_FILE = /\.(mp4|mov|webm)$/i;
export const formatName = (formato) => formato.replace(':', 'x');
export const renderFileOf = (folderName, video, formato) => `${folderName}/${video} ${formatName(formato)}.mp4`;
