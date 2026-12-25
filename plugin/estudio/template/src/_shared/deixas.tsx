import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';

// A cue is a word of the Narração: what is drawn on it lands as the word is said, wherever the shot
// was cut. Outside a Narração (a still of a style, a test) a cue falls on the shot's first frame.
export type Gatilho = {indice: number; palavra: string};
export type Fala = {s: number; e: number};

const Falas = React.createContext<{palavras: Fala[]; inicio: number}>({palavras: [], inicio: 0});

// `inicio` is the frame of the Vídeo at which the shot starts.
export const FalasDoPlano: React.FC<{palavras: Fala[]; inicio: number; children: React.ReactNode}> = ({palavras, inicio, children}) => (
  <Falas.Provider value={{palavras, inicio}}>{children}</Falas.Provider>
);

// The frame of the shot at which a cue's word starts; below 0 when it was said before the shot.
export const useQuadroDaDeixa = () => {
  const {palavras, inicio} = React.useContext(Falas);
  const {fps} = useVideoConfig();
  return (gatilho?: Gatilho) => {
    const fala = gatilho ? palavras[gatilho.indice] : undefined;
    return fala ? Math.round(fala.s * fps) - inicio : 0;
  };
};

export const useFalas = () => React.useContext(Falas).palavras;

// The second of the whole Vídeo now being drawn: what a stage shared by several shots is timed on.
export const useSegundoDoVideo = () => {
  const {inicio} = React.useContext(Falas);
  return (inicio + useCurrentFrame()) / useVideoConfig().fps;
};
