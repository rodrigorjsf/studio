import { HELPER } from './painel-registro.mjs';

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

export const PERSONAS = {
  'analista-do-canal': { name: 'Analista do canal', sentences: { reading: 'Lendo os números do canal', working: 'Explicando os números do Vídeo' } },
  'artista-generativo': { name: 'Artista generativo', sentences: { working: 'Gerando as imagens e os clipes do Vídeo', imaging: 'Gerando as imagens e os clipes do Vídeo' } },
  'assistente-de-edicao': { name: 'Assistente de edição', sentences: { reading: 'Lendo o que a gravação diz', working: 'Preparando a gravação para a edição' } },
  'critico-de-roteiro': { name: 'Crítico de roteiro', sentences: { reading: 'Lendo o roteiro para julgá-lo', working: 'Julgando o roteiro' } },
  'critico-do-espectador': { name: 'Crítico do espectador', sentences: { reading: 'Assistindo como um espectador', working: 'Julgando se vale a pena assistir' } },
  'diretor-de-arte': { name: 'Diretor de arte', sentences: { reading: 'Olhando os quadros da gravação', working: 'Desenhando os quadros de estilo' } },
  'editor-de-pre-corte': { name: 'Editor de pré-corte', sentences: { reading: 'Lendo a fala para achar os cortes', working: 'Propondo os cortes da gravação' } },
  'estrategista-de-embalagem': { name: 'Estrategista de embalagem', sentences: { reading: 'Lendo os temas do canal', working: 'Escrevendo a promessa do Vídeo' } },
  finalizador: { name: 'Finalizador', sentences: { reading: 'Conferindo o Vídeo aprovado', working: 'Entregando o Vídeo aprovado' } },
  'guardiao-da-marca': { name: 'Guardião da marca', sentences: { reading: 'Olhando os quadros contra a marca', working: 'Conferindo cores, letras e logo' } },
  'montador-higgsedit': { name: 'Montador Higgsedit', sentences: { working: 'Montando o efeito no Higgsedit' } },
  'motion-designer': { name: 'Motion designer', sentences: { reading: 'Lendo o plano do Vídeo', writing: 'Montando a edição do Vídeo', rendering: 'Renderizando a edição do Vídeo', working: 'Construindo a edição do Vídeo' } },
  'pesquisador-de-arquivo': { name: 'Pesquisador de arquivo', sentences: { searching: 'Buscando fotos e clipes de arquivo', reading: 'Lendo a licença da fonte', working: 'Pesquisando o arquivo do Vídeo' } },
  'qc-tecnico': { name: 'QC técnico', sentences: { reading: 'Lendo as medidas do render', working: 'Medindo o render do Vídeo' } },
  'revisor-de-plataforma': { name: 'Revisor de plataforma', sentences: { reading: 'Olhando os quadros contra a plataforma', working: 'Conferindo o que a plataforma pede' } },
  'roteirista-estrategista': { name: 'Roteirista-estrategista', sentences: { reading: 'Lendo a fala e o briefing', writing: 'Escrevendo o plano do Vídeo', working: 'Montando o plano do Vídeo' } },
  'social-media': { name: 'Social media', sentences: { writing: 'Escrevendo o texto do post', working: 'Escrevendo o texto do post' } },
  'verificador-de-fatos': { name: 'Verificador de fatos', sentences: { reading: 'Lendo o roteiro e as fontes', searching: 'Conferindo as fontes na internet', working: 'Conferindo os fatos do roteiro' } },
  [HELPER]: { name: 'Ajudante', sentences: {} },
};

const entryOf = (persona) => PERSONAS[persona] ?? PERSONAS[HELPER];

export const nameOf = (persona) => entryOf(persona).name;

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
