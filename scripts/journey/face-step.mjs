import { readConversation } from './transcripts.mjs';

const ASSISTANT = 'assistente-de-edicao';
const FACE_DETECTOR = /detectar-rosto\.py/;
const FACE_ZONE_COMMAND = /estudio\.mjs"?\s+zona-do-rosto(\s|"|$)/;
const IMAGE = /\.(jpe?g|png|webp)$/i;
const OVERVIEW_FRAME = /[\\/]frames[\\/]visao-geral[\\/]/;
const CONTACT_SHEET = /[\\/]frames[\\/]zona-do-rosto[\\/]folha-de-contato(-\d+)?\.jpg$/;

const commandOf = (call) => call.input?.command ?? '';
const pathOf = (call) => call.input?.file_path ?? '';
const isFaceStepRead = (call) => call.name === 'Read' && IMAGE.test(pathOf(call)) && !OVERVIEW_FRAME.test(pathOf(call));

export function faceStepOf(evidenceFolder) {
  const { calls, events, resultAt, personas } = readConversation(evidenceFolder);
  const assistantThreads = [...personas].filter(([, persona]) => persona.agentType.endsWith(ASSISTANT)).map(([thread]) => thread);
  return assistantThreads.map((thread) => {
    const own = calls.filter((call) => call.thread === thread).sort((a, b) => a.atMs - b.atMs);
    const closing = own.findLast((call) => call.name === 'Bash' && FACE_ZONE_COMMAND.test(commandOf(call)) && resultAt.has(call.id));
    const opening = own.find((call) => isFaceStepRead(call) || (call.name === 'Bash' && FACE_DETECTOR.test(commandOf(call))));
    if (!opening || !closing || opening.atMs > closing.atMs) return { thread, found: false };
    const endMs = resultAt.get(closing.id);
    const inside = own.filter((call) => call.atMs >= opening.atMs && call.atMs <= endMs);
    const reads = inside.filter(isFaceStepRead);
    return {
      thread,
      found: true,
      wallMs: endMs - opening.atMs,
      imageReads: reads.length,
      sheetReads: reads.filter((call) => CONTACT_SHEET.test(pathOf(call))).length,
      toolCalls: inside.length,
      modelTurns: new Set(events.filter((event) => event.thread === thread && event.atMs >= opening.atMs && event.atMs <= endMs).map((event) => event.messageId).filter(Boolean)).size,
    };
  });
}
