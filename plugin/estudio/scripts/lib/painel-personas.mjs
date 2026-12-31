import fs from 'node:fs';

export const HELPER = 'helper';

let castTable;
const cast = () => (castTable ??= JSON.parse(fs.readFileSync(new URL('../../painel/elenco.json', import.meta.url), 'utf8')));

const GENERAL_SENTENCES = {
  reading: 'Lendo o material do Vídeo',
  writing: 'Escrevendo no Vídeo',
  searching: 'Buscando na internet',
  narrating: 'Gerando a narração do Vídeo',
  rendering: 'Renderizando o Vídeo',
  imaging: 'Criando imagens para o Vídeo',
  checking: 'Conferindo o Vídeo',
  working: 'Trabalhando no Vídeo',
};

const SCRIPT_CRITIC_CODES = {
  'sem-gancho': 'sem gancho',
  'sem-promessa': 'sem promessa',
  'promessa-nao-paga': 'promessa não paga',
  'quebra-de-regra': 'quebra de uma regra sua',
};

const VIEWER_CRITIC_CODES = {
  'trecho-parado': 'trecho parado',
  'promessa-atrasada': 'promessa atrasada',
  repeticao: 'repetição',
  'sem-valor': 'sem valor',
};

const FACT_CHECKER_CODES = {
  'missing-source': 'fonte faltando',
  'invalid-source': 'fonte inválida',
  'encyclopedia-or-blog': 'fonte que é enciclopédia ou blog',
  'insufficient-sources': 'fontes insuficientes',
  'disagreement-not-stated': 'desacordo entre fontes não dito',
  'claim-not-in-script': 'afirmação fora do roteiro',
  'claimless-factual-sentence': 'fato sem afirmação',
  'script-size': 'tamanho do roteiro',
  'no-roteiro': 'sem roteiro',
  'empty-roteiro': 'roteiro vazio',
  'fonte-nao-sustenta': 'fonte que não sustenta',
  'alem-das-fontes': 'além das fontes',
  'fontes-nao-independentes': 'fontes não independentes',
  'divergencia-nao-dita': 'divergência não dita',
  'citacao-sem-fonte': 'citação sem fonte',
  'fato-como-cena': 'fato disfarçado de cena',
};

const TECHNICAL_QC_CODES = {
  duration: 'duração',
  resolution: 'resolução',
  'frame-rate': 'taxa de quadros',
  'audio-tracks': 'faixas de áudio',
  loudness: 'volume',
  'black-frames': 'quadros pretos',
  'frozen-frames': 'quadros congelados',
  speech: 'fala',
  clipping: 'som estourado',
  brightness: 'imagens escuras',
  captions: 'legenda difícil de ler',
  silence: 'silêncio',
  frames: 'quadros',
  sync: 'sincronia',
  'frame-judgement': 'quadro reprovado',
  'second-opinion': 'segunda opinião',
};

const BRAND_GUARD_CODES = {
  cor: 'cor',
  tipografia: 'tipografia',
  logo: 'logo',
  legenda: 'legenda',
  movimento: 'movimento',
  'fazer-evitar': 'regras de fazer e evitar',
  'imagem-fora-da-narracao': 'imagem fora da narração',
};

const PLATFORM_REVIEWER_CODES = {
  'area-livre': 'área livre',
  gancho: 'gancho',
  'legenda-legivel': 'legenda ilegível',
  'isca-de-engajamento': 'isca de engajamento',
  'afirmacao-fora-da-transcricao': 'afirmação fora da transcrição',
  'primeira-linha-sem-palavra-chave': 'primeira linha sem palavra-chave',
  'checagem-mecanica': 'checagem mecânica',
  'afirmacao-fora-do-roteiro': 'afirmação fora do roteiro',
  'promessa-nao-cumprida': 'promessa não cumprida',
  'metadado-enganoso': 'metadado enganoso',
};

const ANIMATION_CRITIC_CODES = {
  geometria: 'formas',
  movimento: 'movimento',
  camera: 'câmera',
  ruido: 'grão na imagem',
  fatos: 'fato errado',
  escala: 'tamanho errado',
  fisica: 'física errada',
  tempo: 'fora da palavra',
  leitura: 'difícil de entender',
  material: 'materiais',
  luz: 'luz',
  composicao: 'composição',
  cor: 'cor',
};

const FICTION_CRITIC_CODES = {
  'repete-historia': 'história repetida',
  'depende-do-anterior': 'depende do episódio anterior',
  'virada-decorativa': 'virada que não muda nada',
  'sem-conflito': 'sem conflito',
  'contradiz-estado': 'contradiz o que já aconteceu',
  'pista-sem-paga': 'pista sem resposta',
  'fora-da-epoca': 'fora da ordem do tempo',
  'nada-muda': 'nada muda',
  'pedido-vago': 'pedido vago',
  'pede-imitacao': 'pede para imitar alguém',
  'tema-irreconhecivel': 'tema irreconhecível',
  'fora-do-limite': 'fora do limite do serviço',
  'nao-serve-a-cena': 'não serve à cena',
  'plano-ambiguo': 'plano ambíguo',
  'acao-demais': 'ação demais num plano',
  'sem-referencia': 'sem imagem de referência',
  'salto-de-continuidade': 'salto de continuidade',
  'nao-cabe-no-tempo': 'não cabe no tempo',
  'musica-atrapalha': 'música que atrapalha',
  'pede-texto-ou-marca': 'pede texto ou marca',
  'personagem-diferente': 'personagem diferente',
  'acao-errada': 'ação errada',
  'defeito-de-imagem': 'defeito na imagem',
  'texto-na-imagem': 'texto na imagem',
  'quebra-de-regra': 'quebra de uma regra sua',
};

export const PERSONAS = {
  'analista-do-canal': { sentences: { reading: 'Lendo os números do canal', working: 'Explicando os números do Vídeo' } },
  'animador-3d': { sentences: { reading: 'Estudando o que a cena 3D precisa mostrar', writing: 'Modelando a cena 3D', rendering: 'Desenhando a cena 3D no Blender', working: 'Fazendo a cena 3D do Vídeo' } },
  'artista-generativo': { sentences: { working: 'Gerando as imagens e os clipes do Vídeo', imaging: 'Gerando as imagens e os clipes do Vídeo' } },
  'assistente-de-edicao': { sentences: { reading: 'Lendo o que a gravação diz', working: 'Preparando a gravação para a edição' } },
  'autor-de-ficcao': { sentences: { reading: 'Lendo a série e os personagens', writing: 'Escrevendo a história', working: 'Escrevendo a história do Vídeo' } },
  compositor: { sentences: { reading: 'Lendo a trilha e as cenas', working: 'Escrevendo a trilha da história' } },
  'critico-de-3d': { codes: ANIMATION_CRITIC_CODES, sentences: { reading: 'Olhando a cena 3D quadro a quadro', working: 'Julgando a cena 3D' } },
  'critico-de-ficcao': { codes: FICTION_CRITIC_CODES, sentences: { reading: 'Lendo a história para julgá-la', working: 'Julgando a história, a trilha ou os planos' } },
  'critico-de-roteiro': { codes: SCRIPT_CRITIC_CODES, sentences: { reading: 'Lendo o roteiro para julgá-lo', working: 'Julgando o roteiro' } },
  'critico-do-espectador': { codes: VIEWER_CRITIC_CODES, sentences: { reading: 'Assistindo como um espectador', working: 'Julgando se vale a pena assistir' } },
  'diretor-de-arte': { sentences: { reading: 'Olhando os quadros da gravação', working: 'Desenhando os quadros de estilo' } },
  'editor-de-pre-corte': { sentences: { reading: 'Lendo a fala para achar os cortes', working: 'Propondo os cortes da gravação' } },
  'estrategista-de-embalagem': { sentences: { reading: 'Lendo os temas do canal', working: 'Escrevendo a promessa do Vídeo' } },
  finalizador: { sentences: { reading: 'Conferindo o Vídeo aprovado', working: 'Entregando o Vídeo aprovado' } },
  'guardiao-da-marca': { codes: BRAND_GUARD_CODES, sentences: { reading: 'Olhando os quadros contra a marca', working: 'Conferindo cores, letras e logo' } },
  'montador-higgsedit': { sentences: { working: 'Montando o efeito no Higgsedit' } },
  'motion-designer': { sentences: { reading: 'Lendo o plano do Vídeo', writing: 'Montando a edição do Vídeo', rendering: 'Renderizando a edição do Vídeo', working: 'Construindo a edição do Vídeo' } },
  'pesquisador-de-arquivo': { sentences: { searching: 'Buscando fotos e clipes de arquivo', reading: 'Lendo a licença da fonte', working: 'Pesquisando o arquivo do Vídeo' } },
  'qc-tecnico': { codes: TECHNICAL_QC_CODES, sentences: { reading: 'Lendo as medidas do render', working: 'Medindo o render do Vídeo' } },
  'revisor-de-plataforma': { codes: PLATFORM_REVIEWER_CODES, sentences: { reading: 'Olhando os quadros contra a plataforma', working: 'Conferindo o que a plataforma pede' } },
  'roteirista-estrategista': { sentences: { reading: 'Lendo a fala e o briefing', writing: 'Escrevendo o plano do Vídeo', working: 'Montando o plano do Vídeo' } },
  'social-media': { sentences: { writing: 'Escrevendo o texto do post', working: 'Escrevendo o texto do post' } },
  'verificador-de-fatos': { codes: FACT_CHECKER_CODES, codesInListItems: true, sentences: { reading: 'Lendo o roteiro e as fontes', searching: 'Conferindo as fontes na internet', working: 'Conferindo os fatos do roteiro' } },
  [HELPER]: { sentences: {} },
};

const entryOf = (persona) => PERSONAS[persona] ?? PERSONAS[HELPER];

export const codesOf = (persona) => (Object.hasOwn(PERSONAS, persona) ? PERSONAS[persona].codes : undefined);

export const codesInListItems = (persona) => Object.hasOwn(PERSONAS, persona) && PERSONAS[persona].codesInListItems === true;

const castEntryOf = (persona) => (Object.hasOwn(cast().personas, persona) ? cast().personas[persona] : cast().ajudante);

export const nameOf = (persona) => castEntryOf(persona).name;

export const areaOf = (persona) => castEntryOf(persona).area;

const AREA_OF_STAGE_WORK = {
  narrating: 'narracao', searching: 'pesquisa', imaging: 'arte', rendering: 'construcao', checking: 'criticos',
};

export const isStageWork = (work) => Object.hasOwn(AREA_OF_STAGE_WORK, work);

export const directorAreaOf = (stageWork) => (isStageWork(stageWork) ? AREA_OF_STAGE_WORK[stageWork] : cast().diretor.area);

export const sentenceOf = (persona, work) => entryOf(persona).sentences[work] ?? GENERAL_SENTENCES[work] ?? GENERAL_SENTENCES.working;

export const PAINEL_TITLE = 'Painel do Estúdio';
export const NEEDED_TITLE = `Esperando por você · ${PAINEL_TITLE}`;

const WAITING_FOR_HER = {
  question: 'Esperando a sua resposta',
  permission: 'Esperando a sua permissão',
  video: 'Esperando a sua decisão sobre um Vídeo',
};

const DIRECTOR_SENTENCES = {
  working: 'Conduzindo o estúdio',
  'waiting-others': 'Esperando as personas terminarem',
  free: 'Livre, sem nada em andamento',
};

export const directorSentenceOf = (status, reason) => (status === 'waiting-her' ? WAITING_FOR_HER[reason] : DIRECTOR_SENTENCES[status]);

export const OUTSIDE_WORK = {
  'archive-search': {
    persona: 'pesquisador-de-arquivo',
    work: 'searching',
    sentence: 'Buscando fotos e clipes de arquivo, fora da conversa',
    endsWithInterrupt: false,
  },
  'second-opinion': {
    persona: 'qc-tecnico',
    work: 'checking',
    sentence: 'Esperando a segunda opinião de outra IA sobre o render',
    endsWithInterrupt: true,
  },
};

export const STARTED_TEXT = 'começou';
export const CUT_OFF_TEXT = 'parou sem terminar';
const FINISHED_TEXT = 'terminou';

const VERDICT_TEXTS = { approved: 'aprovado', doubt: 'ficou em dúvida' };

export function finishedResultOf(persona, verdict, codes) {
  const table = codesOf(persona);
  if (!table || typeof verdict !== 'string') return { verdict: 'finished', text: FINISHED_TEXT };
  if (Object.hasOwn(VERDICT_TEXTS, verdict)) return { verdict, text: VERDICT_TEXTS[verdict] };
  if (verdict !== 'rejected') return { verdict: 'finished', text: FINISHED_TEXT };
  const known = Array.isArray(codes) ? [...new Set(codes)].filter((code) => typeof code === 'string' && Object.hasOwn(table, code)) : [];
  return { verdict, text: known.length > 0 ? `reprovou: ${known.map((code) => table[code]).join(', ')}` : 'reprovou' };
}
