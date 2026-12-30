// `aprovar-automatico`: her Autonomia turns an eligible Gate into an automatic approval the
// Diretor records on her behalf. It is never silent: the Gate is counted like any other and
// in `aprovacoesAutomaticas`, listed with her Autonomia, the time and the Diretor's `decisao`
// (what he chose, and the alternative) in the Vídeo's `aprovacoes-automaticas.json` (which
// `estado` reports), and the Diretor shows that list beside the version she reviews (ADR 0015).
//
// What each Autonomia lets the Diretor approve (the Perfil's words for her):
//   baixa  nothing: every approval stops for her;
//   média  no Gate: what the Kit de marca already answers is not asked in the briefing, and a Kit
//          that defines the style merges the Plano and Quadros into one Gate, but the Plano, the
//          cost and the review before the final video still stop for her;
//   alta   result first: the topic, the script (once the Verificador passed it), the Narração,
//          the Plano and Quadros, the cost in dollars within the Kit's ceilings, the internal
//          review's escalation (once per version) and any other decision the skills would ask
//          her (`decisao`); it stops for her review of the edit.
// Some Gates are hers whatever the Autonomia: credits and Higgsedit (her Higgsfield account),
// the Pré-corte (it changes her video), the Kit de marca and its learnings (her identity), an
// exception to a defect the Revisor de plataforma rejected (`registrar-excecao`), and her review.
// A cost over the Kit's ceilings, or in a Kit with no ceiling, is hers too.
import fs from 'node:fs';
import path from 'node:path';
import { videoWithKit } from './creditos.mjs';
import { aprovarCusto, ceilingsOf } from './custo.mjs';
import { aprovarRoteiro } from './dossie.mjs';
import { curtoJudgement } from './espectador.mjs';
import { estado, readAutomaticApprovals } from './estado.mjs';
import { APROVACOES_AUTOMATICAS } from './layout.mjs';
import { aprovarNarracao } from './narracao.mjs';
import { APOSTA_DO_ESTUDIO } from './perfil.mjs';
import { aprovarPlano, ETAPAS } from './plano.mjs';
import { trocarPromessa } from './promessa.mjs';
import { internalTurns, locate } from './revisao.mjs';
import { escolherTema } from './tema.mjs';
import { isObject, parseJsonObject } from './valores.mjs';
import { scriptJudgement } from './veredito.mjs';
import {
  findVideo, isShort, readVideoRecord, registrarVideo,
} from './video.mjs';

const RESULTADO_PRIMEIRO = ['tema', 'promessa', 'roteiro', 'narracao', ...ETAPAS, 'custo', 'escalada', 'decisao'];
const AUTOMATIC = { baixa: [], média: [], alta: RESULTADO_PRIMEIRO };
const NEVER_AUTOMATIC = ['creditos', 'higgsedit', 'precorte', 'kit', 'revisao', 'aprendizados', 'hipotese', 'layout', 'excecao'];
const GATES = new Set([...Object.values(AUTOMATIC).flat(), ...NEVER_AUTOMATIC]);
// The Gates whose record must say what the Diretor chose: no command of their own carries it.
const NEEDS_DECISAO = new Set(['tema', 'promessa', 'custo', 'escalada', 'decisao']);
const NEEDS_ESCOLHA = {
  tema: 'tema needs escolha: the recommended topic as escolher-tema takes it ({tema, foco, fontes, nicho, nichoMotivo, aposta})',
  promessa: 'promessa needs escolha: the new Aposta and why the earlier promise fell, as trocar-promessa takes them ({aposta, motivo})',
};
const APOSTA_GATES = new Set(['tema', 'promessa']);
const INPUTS = ['decisao', 'escolha', 'custoEstimado'];

function readInput(gate, text) {
  const { value: input, problem } = parseJsonObject(text, INPUTS.join(', '));
  if (problem) return { problem };
  const unknown = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of aprovar-automatico (${INPUTS.join(', ')})` };
  if ('decisao' in input && (typeof input.decisao !== 'string' || input.decisao.trim() === '')) {
    return { problem: 'decisao must be one pt-BR line: what you chose and the alternative' };
  }
  if (NEEDS_DECISAO.has(gate) && !input.decisao) return { problem: `${gate} needs decisao: one pt-BR line, what you chose and the alternative` };
  if (Object.hasOwn(NEEDS_ESCOLHA, gate) && !isObject(input.escolha)) return { problem: NEEDS_ESCOLHA[gate] };
  return { input };
}

// The cost in dollars within the Kit's ceilings: a Kit with no ceiling never lets him spend alone.
function custo(folder, projetoNome, videoNome, input) {
  const found = videoWithKit(folder, projetoNome, videoNome);
  if (found.refusal) return { approved: false, ...found.refusal };
  const orcamento = ceilingsOf(found.kit);
  if (orcamento.porVideo === null && orcamento.porMes === null) {
    return { approved: false, reason: 'no-ceiling', projeto: found.projeto, video: found.video };
  }
  const estimate = 'custoEstimado' in input ? JSON.stringify({ custoEstimado: input.custoEstimado }) : '{}';
  return aprovarCusto(folder, projetoNome, videoNome, estimate);
}

// The internal review escalated: he follows the Críticos' recommended direction, once per version,
// by closing the Gate the escalation opened; a second escalation goes to her review.
function escalada(folder, projetoNome, videoNome, aprovacoes) {
  const { projeto, video, dir, gate, latest, refusal } = locate(folder, projetoNome, videoNome);
  if (refusal) return { approved: false, ...refusal };
  const { turnos, problem } = latest ? internalTurns(dir, latest) : { turnos: [] };
  if (problem) return { approved: false, reason: 'invalid-turns', projeto, video, message: problem };
  if (gate !== 'aberto' || !turnos.at(-1)?.escalado) return { approved: false, reason: 'not-escalated', projeto, video };
  if (aprovacoes.some((a) => a.gate === 'escalada' && a.versao === latest)) {
    return { approved: false, reason: 'already-decided', projeto, video, versao: latest };
  }
  const closed = registrarVideo(folder, projetoNome, videoNome, '{"gate": null}');
  if (!closed.recorded) return { approved: false, ...closed };
  return { approved: true, projeto, video, versao: latest };
}

function openPointOfShort(found) {
  const { record } = readVideoRecord(found);
  return isShort(record) ? [...scriptJudgement(found.dir).pontoEmAberto, ...curtoJudgement(found.dir, record).pontoEmAberto] : [];
}

function approve(gate, folder, projetoNome, videoNome, input, aprovacoes) {
  if (ETAPAS.includes(gate)) return aprovarPlano(folder, projetoNome, videoNome, gate);
  switch (gate) {
    case 'tema': {
      const { nichoConfirmado, ...choiceWithoutNicheConfirmation } = input.escolha;
      const { chosen, ...rest } = escolherTema(folder, projetoNome, videoNome, JSON.stringify(choiceWithoutNicheConfirmation));
      return { approved: chosen, ...rest };
    }
    case 'promessa': {
      const { replaced, ...rest } = trocarPromessa(folder, projetoNome, videoNome, JSON.stringify(input.escolha));
      return { approved: replaced, ...rest };
    }
    case 'roteiro': return aprovarRoteiro(folder, projetoNome, videoNome);
    case 'narracao': return aprovarNarracao(folder, projetoNome, videoNome);
    case 'custo': return custo(folder, projetoNome, videoNome, input);
    case 'escalada': return escalada(folder, projetoNome, videoNome, aprovacoes);
    default: {
      const found = findVideo(folder, projetoNome, videoNome);
      if (found.refusal) return { approved: false, ...found.refusal };
      const pontoEmAberto = openPointOfShort(found);
      return {
        approved: true, projeto: found.projeto, video: found.video, ...(pontoEmAberto.length > 0 && { pontoEmAberto }),
      };
    }
  }
}

export function aprovarAutomatico(folder, projetoNome, videoNome, gate, inputText = '{}') {
  if (!GATES.has(gate)) return { approved: false, reason: 'invalid-gate', message: `gate must be one of: ${[...GATES].join(', ')}` };
  if (NEVER_AUTOMATIC.includes(gate)) return { approved: false, reason: 'never-automatic', gate };
  const { input, problem: invalid } = readInput(gate, inputText);
  if (invalid) return { approved: false, reason: 'invalid-input', message: invalid };
  const { autonomia, aposta } = estado(folder).perfil ?? {};
  if (!Object.hasOwn(AUTOMATIC, autonomia ?? '')) return { approved: false, reason: 'no-autonomia' };
  const { projeto, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { approved: false, ...refusal };
  if (!AUTOMATIC[autonomia].includes(gate)) return { approved: false, reason: 'not-eligible', projeto, video, autonomia, gate };
  if (APOSTA_GATES.has(gate) && aposta !== APOSTA_DO_ESTUDIO) return { approved: false, reason: 'aposta-is-hers', projeto, video, autonomia, gate };

  const { aprovacoes, problem } = readAutomaticApprovals(dir);
  if (problem) return { approved: false, reason: 'invalid-record', projeto, video, message: problem };

  const approval = approve(gate, folder, projetoNome, videoNome, input, aprovacoes);
  if (!approval.approved) return approval;
  const entrada = { gate, autonomia, em: new Date().toISOString() };
  if (input.decisao) entrada.decisao = input.decisao.trim();
  if (approval.versao) entrada.versao = approval.versao;
  if (approval.pontoEmAberto?.length > 0) entrada.pontoEmAberto = approval.pontoEmAberto;
  aprovacoes.push(entrada);
  fs.writeFileSync(path.join(dir, APROVACOES_AUTOMATICAS), `${JSON.stringify({ aprovacoes }, null, 2)}\n`);
  const { aprovacoesAutomaticas } = registrarVideo(folder, projetoNome, videoNome, '{"somar": {"aprovacoesAutomaticas": 1}}');
  return { ...approval, automatica: true, autonomia, gate, aprovacoesAutomaticas, registro: APROVACOES_AUTOMATICAS };
}
