import { readConversation } from './transcripts.mjs';

const ASSISTANT = 'assistente-de-edicao';
const FACE_DETECTOR = /detectar-rosto\.py/;
const INGEST_COMMAND = /estudio\.mjs"?\s+ingerir(\s|"|$)/;
const FACE_ZONE_COMMAND = /estudio\.mjs"?\s+zona-do-rosto(\s|"|$)/;
const IMAGE = /\.(jpe?g|png|webp)$/i;
const OVERVIEW_FRAME = /[\\/]frames[\\/]visao-geral[\\/]/;
const CONTACT_SHEET = /[\\/]frames[\\/]zona-do-rosto[\\/]folha-de-contato(-\d+)?\.jpg$/;

const commandOf = (call) => call.input?.command ?? '';
const pathOf = (call) => call.input?.file_path ?? '';
const isOverviewRead = (call) => call.name === 'Read' && OVERVIEW_FRAME.test(pathOf(call));
const isImageRead = (call) => call.name === 'Read' && IMAGE.test(pathOf(call)) && !isOverviewRead(call);

export function faceStepOf(evidenceFolder) {
  const { calls, resultAt, personas } = readConversation(evidenceFolder);
  const assistantThreads = [...personas].filter(([, persona]) => persona.agentType.endsWith(ASSISTANT)).map(([thread]) => thread);
  return assistantThreads.map((thread) => {
    const own = calls.filter((call) => call.thread === thread).sort((a, b) => a.atMs - b.atMs);
    const closing = own.findLast((call) => call.name === 'Bash' && FACE_ZONE_COMMAND.test(commandOf(call)) && resultAt.has(call.id));
    const ingest = own.find((call) => call.name === 'Bash' && INGEST_COMMAND.test(commandOf(call)) && resultAt.has(call.id));
    const firstOfTheStep = own.find((call) => isImageRead(call) || (call.name === 'Bash' && FACE_DETECTOR.test(commandOf(call))));
    const ingestAnswered = ingest && { atMs: resultAt.get(ingest.id) };
    const opening = [firstOfTheStep, ingestAnswered].filter(Boolean).sort((a, b) => a.atMs - b.atMs)[0];
    if (!opening || !closing || opening.atMs > closing.atMs) return { thread, found: false };
    const endMs = resultAt.get(closing.id);
    const inside = own.filter((call) => call.atMs >= opening.atMs && call.atMs <= endMs && !isOverviewRead(call));
    const commands = inside.filter((call) => call.name === 'Bash' && resultAt.has(call.id));
    return {
      thread,
      found: true,
      windowMs: endMs - opening.atMs,
      commandMs: commands.reduce((total, call) => total + (resultAt.get(call.id) - call.atMs), 0),
      imageReads: inside.filter(isImageRead).length,
      sheetReads: inside.filter((call) => isImageRead(call) && CONTACT_SHEET.test(pathOf(call))).length,
      toolCalls: inside.length,
      modelTurns: new Set(inside.map((call) => call.messageId)).size,
    };
  });
}
