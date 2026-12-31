// The shape of every record, as `registro` answers it (`forma`), so whoever writes one reads the fields
// instead of guessing them. `<…>` stands for a name the Projeto gives; every other value says what goes
// there. `tests/producao-de-ficcao.test.mjs` holds these fields against the ones the records accept.
import { TRACOS } from './registros-de-historia.mjs';

const tracos = Object.fromEntries(TRACOS.map((traco) => [traco, 'text: a few words two stories can be compared by']));

export const FORMAS = {
  ideias: {
    ideias: {
      '<I01>': {
        titulo: 'text',
        serie: 'the name of a series',
        premissa: 'text: who wants what, what stands in the way, what it costs',
        porque: 'text: why this one now',
        tracos,
        situacao: 'proposta | escolhida | descartada',
        palavrasDela: 'text: her words, when chosen or put aside',
        video: 'the name of the Vídeo that tells it',
      },
    },
  },
  continuidade: {
    series: {
      '<série>': {
        fim: 'text: how the series ends',
        epocas: 'text: the order of time, what happened before and when each story is',
        estado: {
          '<personagem>': {
            onde: 'text: where the last episode left it', corpo: 'text: a wound, a haircut, clothes', leva: 'text: what it carries', sabe: 'text: what it knows', naoSabe: 'text: what it was never told', mudou: 'text: what the last episode changed in it',
          },
        },
        pistas: {
          '<pista>': {
            descricao: 'text', plantadaEm: 'the episode it is shown in', pagaEm: 'the episode that answers it', como: 'text: how',
          },
        },
        episodios: {
          '<E01>': {
            titulo: 'text', video: 'the name of its Vídeo', recebe: 'text: what they know, carry and feel when it opens', muda: 'text: the one thing that is different at the end', deixa: 'text: what the next episode finds', virada: 'text', tracos,
          },
        },
      },
    },
  },
  vozes: {
    vozes: {
      '<personagem>': {
        servico: 'text', modelo: 'text', voz: 'the id or name of the voice in the service', parametros: 'object: what is always sent', idioma: 'text, as pt-BR', amostra: 'a file inside the Projeto, as vozes/<nome>.wav', direito: 'text: why she may use this voice', nota: 'text',
        candidatas: {
          '<a>': {
            servico: 'text', modelo: 'text', voz: 'the id or name of the voice in the service', parametros: 'object', amostra: 'a file inside the Projeto', nota: 'text: what she said of it',
          },
        },
      },
    },
  },
  falas: {
    falas: { '<F01>': { arquivo: 'a file inside the Vídeo, as falas/F01.wav', duracaoSeg: 'number: the length of the recorded file' } },
  },
  trilha: {
    identidade: {
      base: 'text', instrumentos: 'list of text', tom: 'text: the mood when nothing happens', proibido: 'list of text', mixagem: 'text: how the music makes room for a voice',
    },
    motor: {
      servico: 'text', modelo: 'text', rota: 'conector | site', duracaoMaxSeg: 'number', secaoMinSeg: 'number', secaoMaxSeg: 'number', aceitaBpm: 'true | false', parametros: 'object: what is always sent', direitos: 'text: what her plan lets her do with the music', conferidoEm: 'date (ISO) this was read on the service\'s page',
    },
    cantores: {
      '<cantor>': {
        descricao: 'text: the fixed description, copied into every request', idioma: 'text', jeito: 'text', evitar: 'list of text',
      },
    },
    temas: {
      '<tema>': {
        personagem: 'text: whose it is, or nothing',
        melodia: 'text: the shape of the tune',
        tom: 'text: the key',
        significado: 'text',
        versoes: {
          '<versão>': {
            origem: 'gerada | dela',
            funcao: 'text: what it does in the story',
            bpm: 'number, 30 to 300',
            tom: 'text: the key',
            compasso: 'text, as 3/4',
            duracaoSeg: 'number',
            instrumentos: 'list of text',
            energia: 'text: how it moves from start to end',
            voz: 'instrumental | a name of cantores',
            letra: 'text, when it is sung',
            secoes: [{ nome: 'text', segundos: 'number', descricao: 'text' }],
            pedido: 'text: the whole request, in English',
            evitar: 'list of text',
            parametros: 'object',
            arquivo: 'a file inside the Projeto, as trilha/tema.wav',
            medidas: 'written by medir-musica only',
            direito: 'text: why she may use it, when it is hers',
          },
        },
      },
    },
    referencias: {
      '<nome>': {
        arquivo: 'a file inside the Projeto', uso: 'text: what to take from it', direito: 'text', medidas: 'written by medir-musica only',
      },
    },
  },
  'trilha-do-video': {
    entradas: {
      '<M01>': {
        inicio: 'number: second', fim: 'number: second', tema: 'a name of temas', versao: 'one of its versions', forca: 'number, 1 (barely there) to 5 (it leads)', funcao: 'text: what it does that the picture does not', entra: 'text: how it comes in', sai: 'text: how it goes out', pontos: [{ em: 'number: second', descricao: 'text: what it hits' }], credito: 'text',
      },
    },
    silencios: [{ inicio: 'number: second', fim: 'number: second', porque: 'text: why the music stops' }],
  },
  geracao: {
    servico: 'text',
    moeda: 'creditos | dolares',
    papeis: {
      '<papel>': {
        faz: 'video | imagem | acabamento: it lifts a take she already accepted', modelo: 'text', quando: 'text: which shots it is for', aceita: 'list of text: what can be sent with a request', duracaoMinSeg: 'number', duracaoMaxSeg: 'number', resolucao: 'text', preco: 'number, for each unidade', unidade: 'segundo | peca', parametros: 'object: what is always sent', conferidoEm: 'date (ISO) the limits and the price were read',
      },
    },
    estilo: { prefixo: 'text in English: the fixed words the studio puts in front of every request', evitar: 'list of text: what no request may bring' },
    metodo: {
      rascunhoSegMax: 'number', segundosPorPlanoMin: 'number', tentativasMax: 'number', tamanho: 'text, as 1280x720', quadrosPorSegundo: 'number',
    },
  },
  esboco: {
    arquivo: 'a file inside the Vídeo, written by montar-esboco', duracaoSeg: 'number', comVozes: 'true | false', comTrilha: 'true | false', observacoes: 'text: what she said when she watched it',
  },
  decupagem: {
    planos: {
      '<P001>': {
        cena: 'a scene of the script', inicio: 'number: second', fim: 'number: second', papel: 'a role of geracao that makes video', personagens: 'list of names', acao: 'text: the one action', camera: 'text: the framing and the one move', falas: 'list of lines of the script', continuaDe: 'an earlier shot of this list, whose last frame this one starts from', quadroInicial: 'a file inside the Projeto', quadroFinal: 'a file inside the Projeto', referencias: [{ arquivo: 'a file inside the Projeto', papel: 'text: what the picture is for' }], recebe: 'text: the state it starts from', deixa: 'text: the state it ends in', pedido: 'text in English: the whole request, without the fixed words of the style', evitar: 'list of text: what this shot adds to the exclusions of the style', parametros: 'object',
      },
    },
  },
};
