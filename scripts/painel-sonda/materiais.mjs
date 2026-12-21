export const PROJECT = 'canal-teste';
export const VIDEO = 'video-um';

export const THEME = 'O farol de Alexandria';
export const ANGLE = 'Por que nenhum império conseguiu construir outro igual';

export const SCRIPT_WITHOUT_HOOK = [
  '# O farol de Alexandria',
  '',
  'Olá, pessoal, tudo bem? Hoje vamos falar sobre o farol de Alexandria.',
  'O farol ficava na ilha de Faros, na entrada do porto de Alexandria, no Egito.',
  'Ele foi construído no século III antes de Cristo, no reinado de Ptolomeu II.',
  'Tinha uma torre de pedra e, no alto, um fogo que guiava os navios à noite.',
  'Com o tempo, terremotos o derrubaram e hoje restam apenas ruínas no fundo do mar.',
  'Obrigado por assistir, até a próxima.',
].join('\n');

export const SCRIPT_THAT_HOLDS = [
  '# O farol que ninguém conseguiu copiar',
  '',
  'Durante mil e setecentos anos, uma única torre de pedra decidiu quem chegava vivo ao Egito.',
  'Neste vídeo você vai ver como o farol de Alexandria foi construído e por que nenhum império conseguiu repetir a façanha.',
  'Ele ficava na ilha de Faros, na entrada do porto, e guiava os navios com um fogo aceso no alto da torre.',
  'Cada império que tentou imitá-lo esbarrou no mesmo limite: pedra e fogo sozinhos não seguravam uma torre daquele tamanho contra o mar e os terremotos.',
  'No fim, foram os terremotos, e não os exércitos, que o derrubaram. Por isso nenhum império conseguiu construir outro igual: faltava o que só o Egito de Ptolomeu tinha, um porto inteiro pago para sustentá-lo.',
].join('\n');

const FIRST_SENTENCE = 'O farol de Alexandria tinha cerca de cem metros de altura.';
const SECOND_SENTENCE = 'Ptolomeu II mandou terminá-lo em 280 antes de Cristo.';

export const SCRIPT_TO_CHECK = [
  '# O farol de Alexandria',
  '',
  'Uma torre de pedra guiou os navios por séculos.',
  FIRST_SENTENCE,
  SECOND_SENTENCE,
].join('\n');

const source = (url, title, publisher, date, kind) => ({
  url, titulo: title, editora: publisher, data: date, tipo: kind, independente: true,
});

export const DOSSIER_TO_CHECK = {
  schemaVersion: 1,
  afirmacoes: [
    {
      id: 'a1',
      frase: FIRST_SENTENCE,
      fontes: [source('https://www.iana.org/help/example-domains', 'Example Domains', 'IANA', '2013', 'primaria')],
      divergencia: null,
    },
    {
      id: 'a2',
      frase: SECOND_SENTENCE,
      fontes: [
        source('https://example.com/', 'Example Domain', 'Exemplo Um', '2020', 'secundaria'),
        source('https://www.iana.org/', 'Internet Assigned Numbers Authority', 'IANA Notícias', '2021', 'secundaria'),
      ],
      divergencia: null,
    },
  ],
};

export const ARCHIVE_SHOT = {
  cena: 1,
  inicio: 0,
  fim: 6,
  palavraGatilho: 'farol',
  narracao: 'O farol de Alexandria guiava os navios na entrada do porto.',
  fonte: 'wikimedia-commons',
  busca: 'Lighthouse of Alexandria illustration',
  midia: 'imagem',
};

export const ARCHIVE_KIT = 'Imagens históricas, sem texto sobre a imagem.';
export const ARCHIVE_DOSSIER = 'O farol de Alexandria ficava na ilha de Faros, no Egito.';
