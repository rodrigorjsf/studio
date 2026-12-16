import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const BAKE_OFF_SCRIPT = fs.readFileSync(path.join(repoRoot, 'raw', 'research', 'canal-dark', 'alignment-spike', 'roteiro.txt'), 'utf8').trim();

export const BAKE_OFF_SCRIPT_SPELLED = 'Na madrugada de quinze de abril de mil novecentos e doze, o Titanic afundou no Atlântico Norte. Eram duas horas e vinte minutos quando a popa desapareceu sob a água gelada. Dos dois mil duzentos e vinte e quatro passageiros e tripulantes, mais de mil e quinhentos morreram. O capitão Edward Smith tinha recebido pelo menos seis avisos de gelo naquele dia. O operador de rádio Jack Phillips continuou enviando pedidos de socorro até o último minuto. O navio Carpathia, comandado por Arthur Rostron, chegou ao local quase duas horas depois. Ele resgatou setecentos e cinco sobreviventes dos botes salva-vidas. A investigação americana, liderada pelo senador William Alden Smith, ouviu oitenta e duas testemunhas. Uma das conclusões foi simples e terrível: havia botes para apenas metade das pessoas a bordo. Depois do naufrágio, a Convenção Internacional para a Salvaguarda da Vida Humana no Mar, assinada em mil novecentos e quatorze, passou a exigir lugar nos botes para todos.';

const comparable = (word) => word.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('.', '').replace(/[^\p{L}\p{N}_]/gu, '');
export const comparableWords = (words) => words.map(comparable).filter((word) => word !== '');

export function wordErrorRate(script, heardWords) {
  const spoken = comparableWords(script.split(/\s+/));
  const heard = comparableWords(heardWords);
  let previous = Array.from({ length: heard.length + 1 }, (_, index) => index);
  spoken.forEach((word, row) => {
    const current = [row + 1];
    heard.forEach((other, column) => {
      current.push(Math.min(previous[column + 1] + 1, current[column] + 1, previous[column] + (word === other ? 0 : 1)));
    });
    previous = current;
  });
  return previous[heard.length] / spoken.length;
}
