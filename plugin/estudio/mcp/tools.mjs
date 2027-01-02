import {
  ASPECT_RATIOS, FALLBACK_IMAGE_MODEL, IMAGE_MODEL, IMAGE_SIZES, SHOWS, generateImage,
} from './imagery.mjs';
import { DEFAULT_IMAGE_SIZE } from './image-models.mjs';
import { narrate } from './narration.mjs';
import { TODAY } from './picture-facts.mjs';
import { MAX_VARIANTS, THUMBNAIL_ASPECT_RATIO, THUMBNAIL_SIZE, generateThumbnails } from './thumbnails.mjs';
import { PRICE_DATE, imageCost, reviewListPrices } from './prices.mjs';
import { keyStatus, SERVICES, testKey } from './services.mjs';
import { checkBeforeSpending } from './spending-check.mjs';
import { VOICES } from './voices.mjs';
import { MAC_KEEPS_PIPER } from '../scripts/lib/kit.mjs';
import { AUSENTES_MAX, NARRACOES_GEMINI_POR_DIA, PESSOAS_CONTADAS_MAX } from '../scripts/lib/limites.mjs';
import { MEDIA_SOURCES } from '../scripts/lib/licencas.mjs';
import { ETAPAS_DO_ESPECTADOR } from '../scripts/lib/espectador.mjs';
import { FOOTAGE_RECORDS } from '../scripts/lib/filmagens.mjs';
import { SHOT_MEDIA } from '../scripts/lib/lista.mjs';
import { AGY_MODEL } from './antigravity.mjs';
import { concludeArchiveSearch } from './archive-conclusion.mjs';
import { SEARCH_FAILURES, pollArchiveSearch, startArchiveSearch } from './archive-search.mjs';
import { AGY_FAILURES, REVIEW_MODEL, reviewVideo } from './video-review.mjs';
import { judgeAsViewer } from './viewer-review.mjs';
import { structured } from './answers.mjs';
import { youtubeTools } from './youtube-tools.mjs';

export { structured };

export const failure = (message) => ({
  content: [{ type: 'text', text: message }],
  isError: true,
});

export const refusal = ({ reason, message, details }) => ({
  content: [{ type: 'text', text: message }],
  structuredContent: { ok: false, reason, message, ...details },
  isError: true,
});

const imagePrices = IMAGE_SIZES.map((imageSize) => `${imageSize} ${imageCost({ imageSize }).usd} USD`).join(', ');
const thumbnailPrice = imageCost({ imageSize: THUMBNAIL_SIZE }).usd;
const reviewPrices = reviewListPrices();
// What the Gemini limits do to an image (limits.mjs), told to the Diretor in each image tool.
const IMAGE_LIMITS_TEXT = `When Gemini limits a request: a per-minute limit waits as long as Gemini asks (at most a minute) and tries again; a daily limit of ${IMAGE_MODEL} draws with ${FALLBACK_IMAGE_MODEL} (same price, same request), and every later image of that Vídeo goes to ${FALLBACK_IMAGE_MODEL} too, which the answer says in modelChange (from, to, reason daily-limit or unclassified-limit); no balance is the refusal no-balance at once; when ${FALLBACK_IMAGE_MODEL} is limited too the refusal names both limits.`;
// The facts every image request carries (picture-facts.mjs), the same for an image and a thumbnail.
const PICTURE_FACTS = {
  era: { type: 'string', description: `When the picture is set, in English, taken from the words said over it: "1988", "the 1950s", "Rio de Janeiro in 1988", or "${TODAY}". Required, except for shows abstract.` },
  absent: {
    type: 'array', items: { type: 'string' }, maxItems: AUSENTES_MAX, description: `What did not exist yet in that era and this scene could show by mistake, in English, such as "flat screens" or "mobile phones" in 1988. At least one, unless the era is "${TODAY}" or shows is abstract; an empty list, for an era of the last few years, says that you looked and found nothing. The studio writes the list into the request: the prompt never names an item of it.`,
  },
  people: { type: 'integer', minimum: 0, maximum: PESSOAS_CONTADAS_MAX, description: 'Exactly how many people are in the picture, those far away or seen from behind included; 0 for a place or an object with nobody. Required, except for shows abstract, and never given for shows crowd, whose size goes in the prompt.' },
};
const RIGHT_HALF = {
  type: 'object',
  description: 'Only for a before and after whose halves are of two eras: the era and the absent of the right half. era and absent are then the left half\'s, and people counts both halves together.',
  properties: { era: PICTURE_FACTS.era, absent: PICTURE_FACTS.absent },
  required: ['era'],
  additionalProperties: false,
};
const FACTS_TEXT = 'Every request says the era, what did not exist yet then and exactly how many people are in the picture, and is refused (invalid, nothing charged) when one is missing, the prompt names what absent excludes or the prompt counts more people than people says.';
const reviewPriceText = `list price of ${PRICE_DATE}: ${reviewPrices.now.perMinute} USD per minute of video plus ${reviewPrices.now.perReview} USD per review, and ${reviewPrices.later.perMinute} USD plus ${reviewPrices.later.perReview} USD from ${reviewPrices.laterFrom}`;

export const tools = [
  {
    name: 'key_status',
    description: 'Says which services already have a key registered in the plugin. A key is registered once per computer and serves every Projeto, so call this before you name a key to her, and never ask for one that is registered. Free: it calls no service and never shows a key. services lists each one with registered, true or false; lacks region means that the Azure Speech key is there and its region is not. It does not say whether a key works: test_key does. Higgsfield is not here, because she signs in to it as a connector and it has no key.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_args, environment) {
      return structured({ services: keyStatus(environment) });
    },
  },
  {
    name: 'test_key',
    description: 'Tests the key of one service and says in plain terms whether it works. The answer never contains the key.',
    inputSchema: {
      type: 'object',
      properties: {
        service: { type: 'string', enum: Object.keys(SERVICES), description: 'The service whose key is tested.' },
      },
      required: ['service'],
      additionalProperties: false,
    },
    async run(args, environment) {
      if (!Object.hasOwn(SERVICES, args.service)) {
        return failure(`Unknown service. Choose one of: ${Object.keys(SERVICES).join(', ')}.`);
      }
      return structured(await testKey(args.service, environment));
    },
  },
  {
    name: 'check_before_spending',
    description: `Checks, before a Vídeo starts its paid work with Gemini, what would stop it halfway. It makes the smallest paid request there is (under 0.001 USD, not recorded in the Vídeo's cost) and answers ok true when Gemini took it, or ok false with the reason: missing (no key), rejected (a bad key, or a project with its billing or its access off), no-balance with limite saldo (the balance is empty), teto (the monthly spend cap of the Google project was reached) or teto-da-conta (the cap Google sets on the billing account was reached), and limited, daily-limit, unreachable or unexpected, which say nothing about the money. A true ok proves the money is not over, never that it covers the work: Google has no call that reads the balance. narracoes counts the Gemini narrations the Vídeos of this Estúdio recorded today (Google's day, Pacific time) against the ${NARRACOES_GEMINI_POR_DIA} a day the channel was seen to get: hoje, limitePorDia, restantes, voltaEm (when the count starts again, on this computer's clock), with narrations given pedidas and cabem, and naoLidos when the record of some Vídeo could not be read, so the count lacks it. faltaNesteVideo, once the Vídeo's cost is approved, is what is left in USD of that cost and its margin: the room her monthly cap needs above what the Google project already spent this month. teto, once the Kit holds the monthly cap she set at Google (canal.custo.tetoDoGoogle), compares the two without asking Google: doGoogle (the cap), gastoNoMes (what this Estúdio recorded with Gemini this month, all Projetos; Google may have charged more), sobra, precisa (faltaNesteVideo or, before the cost is approved, the Kit's ceiling per Vídeo) and cobre; cobre false means this Vídeo would stop halfway, and tetoMinimo is the cap that fits it. The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        narrations: { type: 'integer', minimum: 0, description: 'How many stretches are about to be narrated with Gemini (pendentes of the narracao command). Leave it out before images.' },
      },
      required: ['folder'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await checkBeforeSpending(args, environment));
    },
  },
  {
    name: 'narrate',
    description: `Narrates a text with one provider and voice and writes one audio file into the Vídeo folder, replacing a file of the same name. A long text is split at sentence boundaries within the provider\'s limits and joined with no gap or click. The provider kokoro (voice pm_alex) is the offline voice: it needs no key and no network, only the voice the voz step of the installer installs, and it costs nothing. Kokoro joins the chunks it cuts at sentence ends with 0.35 s of silence, and first writes every number of the text in pt-BR words (years, thousands, decimals, money, percentages, dates, times, ordinals, and Roman numerals after século), so pass the text word for word; a number it cannot read with confidence stays in digits and is listed in numbersLeftAsDigits in the answer. ${MAC_KEEPS_PIPER ? 'On a Mac, where the free voice is not proven yet, the earlier offline provider piper (voice pt_BR-cadu-medium) is kept beside it, keyless and free too. ' : ''}The other providers receive the numbers of the text unchanged. Inside a Vídeo, every name of the text must be in the list narracao/pronuncia.json of the Vídeo, which says how it sounds: a name that is missing is the refusal names-missing (faltam lists them) and a broken entry names-invalid (problemas), and nothing is called or written. Gemini is told the sound of the names each stretch says as part of its style; a voice that takes no style, and a name marked trocarNoTexto, get the name written by its sound, so pass the text word for word, never respelled; nomes in the answer says how each name went. Returns the file path, its duration and the cost. With pendentes true it narrates, in order and with one voice session for the whole call (the free voice loads its model once), every stretch of the list that the narracao command wrote in the Vídeo's narracao folder, each into its own file, reading each stretch's text from that list, so you never copy a stretch into the call: it takes no text and no fileName, refuses with no-plan when narracao wrote no list, and returns narrados (each stretch's id, arquivo, path, duration and cost) and the total cost. A failure stops the batch: the files already written stay, the refusal carries narrados with what they cost and restantes with the stretches still to narrate, and the same call goes on from the first of them. A Short is narrated only once the Críticos its kind needs judged it as it stands: the script of a Short that has one of its own (the file roteiro-curto.wav of its narracao folder) needs the Verificador de fatos, the Crítico de roteiro and the Crítico do espectador, and the hook line of a Short cut from the long Narração (gancho.wav) needs the Crítico do espectador. Until then the refusal is no-verdict, verdict-outdated, verdict-rejected, verdict-doubts or invalid-turns, with the critico it names, and nothing is called or written. With the gemini provider, a per-minute limit waits as long as Gemini asks (at most a minute) and the same request goes again; a daily limit is the refusal daily-limit and no balance the refusal no-balance, both at once, and a narration never changes its voice or model because of a limit. The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', enum: Object.keys(VOICES), description: 'The speech provider.' },
        voice: { type: 'string', description: 'The provider\'s voice: a Chirp 3 HD or Azure voice name, an ElevenLabs voice id, a Gemini voice name, or pm_alex, the one voice of the offline provider kokoro.' },
        text: { type: 'string', description: 'The whole text to narrate. Required, except with pendentes true, which takes no text.' },
        pendentes: { type: 'boolean', description: 'True to narrate every pending stretch of the list narracao wrote (folder is then the Vídeo\'s narracao folder), instead of the one text given. Narrating one stretch again is the call without it.' },
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder, or of a folder inside it such as its narracao folder, the audio is written into. A folder whose Narração is locked is refused with the reason locked.' },
        fileName: { type: 'string', description: 'Name of the audio file, ending in .wav. Defaults to narracao.wav. An existing file of that name is replaced: use a new name to keep a narration. Not with pendentes.' },
        style: { type: 'string', description: 'How the voice should sound, as a short natural-language direction. Only Gemini uses it.' },
      },
      required: ['provider', 'voice', 'folder'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await narrate(args, environment));
    },
  },
  {
    name: 'generate_image',
    description: `Generates one image with the Gemini API and writes it into the gerados folder of the Vídeo folder. The studio adds a clause that forbids text in the image. It never generates a document, nor the face of a real person who exists in photographs: those are refused, and the real archive item is used instead. ${FACTS_TEXT} Returns the file path, its size, the model that drew it and the cost. ${IMAGE_LIMITS_TEXT} The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'What the image shows, in English.' },
        shows: { type: 'string', enum: SHOWS, description: 'What the image is of. A document or the face of a real person is never generated.' },
        ...PICTURE_FACTS,
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        fileName: { type: 'string', description: 'Name of the image file, ending in .jpg (Gemini draws only JPEG). It goes into the gerados folder and never replaces a file.' },
        style: { type: 'string', description: 'The Kit\'s visual style, added after the prompt so every image of the channel looks alike.' },
        references: { type: 'array', items: { type: 'string' }, maxItems: 14, description: 'Absolute paths of the Kit\'s reference images, used as style anchors. Never a photograph of a real person.' },
        aspectRatio: { type: 'string', enum: ASPECT_RATIOS, description: 'The frame. Defaults to 16:9.' },
        imageSize: { type: 'string', enum: IMAGE_SIZES, description: `The size, which sets the price (list price of ${PRICE_DATE}: ${imagePrices}). Defaults to ${DEFAULT_IMAGE_SIZE}.` },
      },
      required: ['prompt', 'shows', 'folder', 'fileName'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await generateImage(args, environment));
    },
  },
  {
    name: 'generate_thumbnails',
    description: `Generates the thumbnail variants of a Vídeo with the Gemini API, from one to ${MAX_VARIANTS} (YouTube's thumbnail test takes at most ${MAX_VARIANTS}), each a ${THUMBNAIL_ASPECT_RATIO} image of size ${THUMBNAIL_SIZE} written into the gerados folder of the Vídeo folder. The studio adds a clause that forbids text in every image. The rules of generate_image hold: no document, and never the face of a real person who exists in photographs, which is refused with the advice to treat the archive photograph with the miniatura command instead. ${FACTS_TEXT} Every variant is checked before the first one is drawn, so a refused variant costs nothing. Priced per image at the list price of ${PRICE_DATE}: ${THUMBNAIL_SIZE} ${thumbnailPrice} USD. Returns each file's path, size and cost, and the total cost. Each image names the model that drew it. ${IMAGE_LIMITS_TEXT} The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        variants: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_VARIANTS,
          description: 'The thumbnails to draw, each a different scene.',
          items: {
            type: 'object',
            properties: {
              prompt: { type: 'string', description: 'What the thumbnail shows, in English.' },
              shows: { type: 'string', enum: SHOWS, description: 'What the image is of. A document or the face of a real person is never generated.' },
              ...PICTURE_FACTS,
              rightHalf: RIGHT_HALF,
              fileName: { type: 'string', description: 'Name of the image file, ending in .jpg, such as miniatura-1.jpg. It goes into the gerados folder and never replaces a file.' },
            },
            required: ['prompt', 'shows', 'fileName'],
            additionalProperties: false,
          },
        },
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        style: { type: 'string', description: 'The Kit\'s visual style, added after every prompt so the thumbnails look like the channel.' },
        references: { type: 'array', items: { type: 'string' }, maxItems: 14, description: 'Absolute paths of the Kit\'s reference images, used as style anchors. Never a photograph of a real person.' },
      },
      required: ['variants', 'folder'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await generateThumbnails(args, environment));
    },
  },
  {
    name: 'review_video',
    description: `Has Gemini, a model from another family than the one that built the Vídeo, watch a whole rendered MP4 with its audio and judge it: pacing, music over the voice, transitions, a picture that does not match the narration. Its verdict joins the render's Pacote de provas as the second-opinion check, so a rejection blocks the review and the Entrega like any failed check. The Vídeo's Kit must turn the second opinion on (the refusal not-enabled otherwise, calling nobody), and the render must already have its Pacote and it must be current. Gemini is asked through the first of two instruments that can answer, and the answer and the Pacote name it in instrument. First the Antigravity CLI (agy, ${AGY_MODEL}) when it is installed and signed in: no API charge (cost 0 USD, her Antigravity plan quota), a time limit scaled to the video's length, run on a copy of the render in a temporary folder deleted afterwards. When agy fails or runs out of time the answer is the refusal agy-failed with its agyReason, and nothing is charged. Otherwise, or after that refusal with afterAgyFailed, the Gemini API (${REVIEW_MODEL}) with her key, priced from the file's length (${reviewPriceText}); what it uploads is a reduced copy of the render, at most 1080 px on its short side, at a bitrate of at most 2 Mbps and with its audio, made on this computer when the render is larger or heavier (a render already within those limits, one the copy would not make lighter, or one this computer cannot measure goes up as it is, and upload in the answer says which) and the Pacote still names the original render; when this computer cannot encode that copy, or the encode runs past its time limit, the answer is the refusal unexpected, nothing is uploaded or charged and the Pacote is as it was; the uploaded copy and the reduced copy are deleted when the review ends, and agyFallback says why agy did not answer. Call it first with estimateOnly to get the instrument and its exact quote without calling anyone, clear that amount with the studio, then call it for real with the same arguments. Returns the verdict, its findings with their times, the Pacote's new verdict, the instrument and the cost. The answer never contains a key. With neither agy nor a Gemini key the answer is the refusal "missing": a Claude Crítico judges instead.`,
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        render: { type: 'string', description: 'Path of the rendered MP4 inside the Vídeo folder, as the Prova was given it, such as revisao/v01/render.mp4.' },
        brief: { type: 'string', description: 'What the Vídeo should be, in a few sentences: its subject, its shot list or its beats. Optional; it helps the reviewer tell a wrong picture from a right one.' },
        estimateOnly: { type: 'boolean', description: 'True to get the instrument and the cost of the review without calling Gemini or uploading the video. Defaults to false.' },
        afterAgyFailed: { type: 'string', enum: AGY_FAILURES, description: 'The agyReason of an agy-failed refusal on this render: skips agy and asks the Gemini API instead, recording why.' },
      },
      required: ['folder', 'render'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await reviewVideo(args, environment));
    },
  },
  {
    name: 'judge_as_viewer',
    description: `Has the Crítico do espectador judge, as a viewer who clicked would, whether a Narrado Vídeo is worth staying for, before it is built on or rendered in full. The stage plano judges the Plano of a long Vídeo in Planejamento: its shot list with the words of the Narração over each shot, its topic and angle, the promise of its Aposta and the Kit's template. The stage previa judges the preview of a long Vídeo being built, its first minute rendered with its sound (previa-do-render, then juntar-previa): agy is given the preview file itself to watch, and the shots that start inside it. The stage curto judges a Short, before any image is paid for it: its promise and what it delivers by itself, and its script (a Short with a script of its own) or the stretch of the long Narração it was cut from, with the topic of the long Vídeo and never its Aposta; a Short is judged by the same four codes, each with the segundo of the Short it is about, in a Short that is not finished. The stage render gives its opinion on the full render of a version of a Vídeo being built, once the internal Críticos are through and before her review opens (abrir-revisao): agy is given the render file itself, as the reduced copy that review_video makes when the render is larger than agy opens, with the whole shot list; the opinion is advice, so its answer holds pontos, each with one of the four codes, the segundo where a viewer would leave and a sentence, never a veredito, and it is recorded with registrar-veredito and the same etapa; a render whose bytes already have an opinion that watched is answered jaJulgado, with that opinion and no call to agy. All four read from the Vídeo folder, which is never written to. The studio makes a work folder of its own outside the Vídeo folder, holding the inputs (inputs.json), and runs the persona's rules and the inputs through the Antigravity CLI (agy, ${AGY_MODEL}) in plan mode, with a time limit of 10 minutes, or for the stage render 2 minutes and 10 seconds for each second of the render, up to an hour (ESTUDIO_AGY_TIMEOUT_MS sets another): no API charge (cost 0 USD, her Antigravity plan quota), the work folder deleted when agy answered, and never the Gemini API, whatever happens to agy: no key is passed to agy and no request is made to Gemini. When agy answers, the answer is instrumento agy with semAssistir false, the veredito (aprovado or reprovado; none on the stage render), its resumo, its motivos (each with one of the four codes, the cena it is about on the Plano or the segundo of the preview or of the Short, and a sentence; on the stage render the pontos, with a segundo and no cena) and its comentarios, and custo, the {tokens, segundos} to record with the verdict. When agy cannot answer, the answer is instrumento claude with semAssistir true, the reason (absent, not-signed-in, unavailable, no-gemini-model, failed, timed-out, unreadable, and on the preview and the render unwatched or too-large), a message and the work folder, kept: on the preview and the render it holds frames, every three seconds (further apart when the render is long, at most 100), and what ffmpeg measured on it. Spawn the Crítico do espectador as a Claude agent on that folder, and record its verdict as one that did not watch (semAssistir true), which advises and never blocks. Record the verdict with registrar-veredito and the same etapa. The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        etapa: { type: 'string', enum: ETAPAS_DO_ESPECTADOR, description: 'What is judged: plano, the Plano of a long Narrado Vídeo, previa, its preview, curto, a Short, or render, the full render of its version.' },
        render: { type: 'string', description: 'Only for the stage render: the path, inside the Vídeo folder, of the MP4 of the version, such as revisao/v01/render.mp4.' },
      },
      required: ['folder', 'etapa'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await judgeAsViewer(args, environment));
    },
  },
  {
    name: 'start_archive_search',
    description: `Starts the search for the free-licence photographs and clips of a range of arquivo shots of an approved Plano, and answers at once; the search itself runs on, with no time limit, and is followed with poll_archive_search. The studio makes a work folder of its own outside the Vídeo folder, holding the inputs (inputs.json: the shots, the Kit's visual rules, the Dossiê de fontes and the media catalogue), and gives the persona Pesquisador de arquivo (agents/pesquisador-de-arquivo.md) that folder. When the Antigravity CLI (agy, ${AGY_MODEL}) is installed and signed in, the studio runs the persona's rules and the inputs through agy with files and web access in that folder and answers instrumento agy and a runId: no API charge (cost 0 USD, her Antigravity plan quota) and no cost Gate. Otherwise it starts nothing and answers instrumento claude with the work folder and the reason agy cannot run (absent, not-signed-in, unavailable, no-gemini-model, or agy-failed when afterAgyFailed skipped it) with its message: spawn the Pesquisador de arquivo as a Claude agent on that folder, which spends her Claude usage window. Both answers carry mensagemParaEla, the message that ends your turn while the search runs: the shots, the runs, the instrument and what it spends. Run one range per call, at most three at once. A run lives in the memory of this server only. The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder the files will later be moved into. It is never given to agy and never written to.' },
        range: {
          type: 'object',
          description: 'The contiguous scene range of the run.',
          properties: {
            from: { type: 'integer', minimum: 1, description: 'The first scene number.' },
            to: { type: 'integer', minimum: 1, description: 'The last scene number.' },
          },
          required: ['from', 'to'],
          additionalProperties: false,
        },
        shots: {
          type: 'array',
          minItems: 1,
          description: 'The arquivo shots of the range, one entry each, in scene order. Every one gets exactly one entry in the Lista de arquivo.',
          items: {
            type: 'object',
            properties: {
              cena: { type: 'integer', minimum: 1, description: 'The scene number, inside the range.' },
              inicio: { type: 'number', minimum: 0, description: 'Seconds where the shot starts.' },
              fim: { type: 'number', description: 'Seconds where the shot ends, after inicio.' },
              palavraGatilho: { type: 'string', description: 'The Palavra-gatilho the shot starts on.' },
              narracao: { type: 'string', description: 'The Narração\'s words while the shot is on screen.' },
              fonte: { type: 'string', enum: MEDIA_SOURCES, description: 'The source the Plano names for the shot.' },
              visual: { type: 'string', description: 'What the Plano says the shot shows: the era, the place, the object and the quantity.' },
              busca: { type: 'string', description: 'The search the Plano names for the shot.' },
              midia: { type: 'string', enum: SHOT_MEDIA, description: 'The midia of the shot in the Plano: video for a clip, imagem for a photograph, and imagem when the Plano has none.' },
              registro: { type: 'string', enum: FOOTAGE_RECORDS, description: 'Only with midia video, and then required: acontecimento for footage of the event itself, ilustracao for footage of the same kind of thing.' },
              pagina: { type: 'string', description: 'Only with midia video: the page of the footage the research already found, when the Plano names one.' },
            },
            required: ['cena', 'inicio', 'fim', 'palavraGatilho', 'narracao', 'fonte', 'busca', 'midia'],
            additionalProperties: false,
          },
        },
        kit: { type: 'string', description: 'The Kit\'s visual rules, in text.' },
        dossie: { type: 'string', description: 'The Dossiê de fontes of the Vídeo, in text.' },
        afterAgyFailed: { type: 'string', enum: SEARCH_FAILURES, description: 'The reason of a failed poll of this range, once agy failed on it twice: skips agy and answers instrumento claude.' },
        refusedRunId: { type: 'string', description: 'The runId of an agy run that conclude_archive_search refused with lista-refused, or of the run that was correcting one and failed (also with afterAgyFailed): the search goes on in that run\'s folder, with the files it found, its Lista and the problems, to correct them. It replaces the refused run.' },
      },
      required: ['folder', 'range', 'shots', 'kit', 'dossie'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await startArchiveSearch(args, environment));
    },
  },
  {
    name: 'poll_archive_search',
    description: 'Answers where a search started with start_archive_search stands: status running (ask again later, with no deadline) with elapsedSeconds and filesInWorkFolder, the files it has put there so far,, finished with its lista (the Lista de arquivo, one entry per shot), failed with the reason (failed or unreadable) and a message to show, or unknown-run for an id this server does not hold, which after a restart of the session means the range is lost and is started again. Runs only in the memory of this server.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'The runId that start_archive_search answered with instrumento agy.' },
      },
      required: ['runId'],
      additionalProperties: false,
    },
    async run(args) {
      return structured(pollArchiveSearch(args));
    },
  },
  {
    name: 'conclude_archive_search',
    description: `Concludes a search: checks the Lista de arquivo of a finished run and, only when every check passes, moves its files into the ativos folder of the Vídeo folder, answers the Lista with each found entry's arquivo rewritten to its path there (ativos/<name>, from the Vídeo folder, as the Plano writes an ativo), writes that Lista into the construcao folder of the Vídeo folder and answers its absolute path as listaFile, ready for receber-lista-de-arquivo, and deletes the work folder. Give the Vídeo folder and either the runId of a finished agy run or the workFolder that start_archive_search answered for the instrument claude, whose Lista the Pesquisador de arquivo wrote to lista.json in it. The checks, each naming the shot: every shot the run asked for is answered exactly once; every found file is a file directly in the work folder, decodes as an image or a video (ffmpeg) and is what its tipo says, a single picture for imagem and a clip for video; a clip lasts at least its shot and has at least 720 pixels on its shorter side (360 for footage of the event itself); a clip says who filmed it and when, and is refused when whoever filmed it is not its author and no words of theirs free it, or when nobody confirmed its licence yet; footage that illustrates was not shown in another Vídeo or shot; a photograph or nenhum for a shot that asks for a clip lists every source of footage tried; no file answers two shots; a shot answered nenhum names every source of the media catalogue in its tentativas; every found entry passes the licence module's check, the one registrar-licenca applies to a new entry (shape, a commercial licence that is not only for hotlinking, a licence on the allowed list of fontes-de-midia.json, every address on a host of the entry's source). On any problem the answer is the refusal lista-refused with every problem (cena, problem, message) and how to correct it, and nothing is moved or deleted. A run that is still running is refused with still-running, a run the server does not hold (never started, already concluded, or lost by a restart of the session) with unknown-run, a failed run with run-failed: relaunch the range with start_archive_search. A name already taken in ativos is kept and the file gets a numbered name. The answer never contains a key.`,
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder the files are moved into.' },
        runId: { type: 'string', description: 'The runId that start_archive_search answered with instrumento agy. Give this or workFolder, not both.' },
        workFolder: { type: 'string', description: 'The folder that start_archive_search answered with instrumento claude. Give this or runId, not both.' },
      },
      required: ['folder'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await concludeArchiveSearch(args, environment));
    },
  },
  ...youtubeTools,
];
