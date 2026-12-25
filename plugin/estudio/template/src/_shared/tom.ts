import tons from './tons.json' with {type: 'json'};

// The light of the pictures. `brilho` and `saturacao` are the CSS filters of the picture (1 leaves
// it as it is), `azul` how much of the Kit's accent colour is laid over it, and `sombra` how strong
// the dark edges and the dark foot are (0 none, 1 full, the look a `tom` with no `sombra` keeps).
export type Tom = {brilho: number; saturacao: number; azul: number; sombra?: number};

// The looks a Vídeo or one shot can ask for by name: 'claro' keeps the picture's own light and
// colour, 'sombrio' is the dark, almost colourless archive look. The Prova reads the same file.
export type NomeDeTom = keyof typeof tons;
export type TomEscolhido = Tom | NomeDeTom;

const tomChamado = (escolhido: TomEscolhido): Tom => {
  if (typeof escolhido !== 'string') return escolhido;
  if (!Object.hasOwn(tons, escolhido)) throw new Error(`Tom desconhecido: "${escolhido}". Os tons são: ${Object.keys(tons).join(', ')}`);
  return tons[escolhido];
};

// A shot's own `tom` wins over the Vídeo's; `false` shows the picture with no grade at all.
export const tomDaCena = (daCena: TomEscolhido | boolean | null | undefined, doVideo: TomEscolhido | false | null | undefined): Tom | undefined => {
  const escolhido = daCena === undefined || daCena === null || daCena === true ? doVideo : daCena;
  return escolhido === undefined || escolhido === null || escolhido === false ? undefined : tomChamado(escolhido);
};

export const sombraDe = (tom: Tom) => Math.min(1, Math.max(0, tom.sombra ?? 1));
