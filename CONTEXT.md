# Estúdio

A Claude plugin that behaves like a professional video-editing studio for one creator, of any technical level: a cast of personas moves each video through a pipeline of gated stages, guided by what the studio has stored about the creator and each of her projects. Canonical terms are the Portuguese words the creator sees; definitions are in English.

## Language

### People and roles

**Criadora**:
The person who owns the Estúdio and approves the studio's work, whatever her technical level; she either records her Vídeos or has the studio narrate them. The studio's only client. The word names the role, not a particular person.
_Avoid_: user, client, influencer, cliente

**Persona**:
One professional role of the studio, played by an agent with a fixed responsibility and a fixed model and effort.
_Avoid_: agent (when the role is meant), bot, worker

**Diretor**:
The persona that talks to the Criadora, runs every Gate, counts Rodadas and consolidates notes into one list. Also plays the producer.
_Avoid_: orchestrator, producer, manager

**Entrevistador**:
The persona that runs the Grilling for the Perfil, a Projeto or a Vídeo.
_Avoid_: interviewer bot, onboarding wizard

**Crítico**:
A persona that approves or rejects another persona's output and never edits it; there are eight — QC técnico, Guardião da marca, Revisor de plataforma, Verificador de fatos, Crítico de roteiro, Crítico do espectador, Crítico de 3D, Crítico de ficção.
_Avoid_: reviewer (when the Criadora's review is meant), checker

**Verificador de fatos**:
The Crítico that holds a script against its Dossiê de fontes and rejects any factual claim without enough sources, before anything is narrated. Its verdict is recorded against the exact script and Dossiê it judged, and the studio approves the script only with that approval of the current text.
_Avoid_: fact-checker (in chat), revisor, pesquisador

**Crítico de roteiro**:
The Crítico that judges whether a script holds a viewer — its hook, its promise, its rhythm and its payoff — before anything is narrated. It never judges facts; when the two disagree, the Verificador de fatos wins.
_Avoid_: revisor de roteiro, editor de roteiro, Roteirista-estrategista (that persona writes the Plano)

**Crítico do espectador**:
The sixth Crítico. It judges, as a viewer who clicked would, whether a Narrado Vídeo is worth staying for, before the full render: first the Plano of a long Vídeo, from its shot list with the words spoken over each shot, then its Prévia, the first minute rendered with its sound; and a Short, from its promise, its delivery and its script or stretch, before any image is paid for it. A rejection carries one code of a closed list (`trecho-parado`, `promessa-atrasada`, `repeticao`, `sem-valor`) and the scene it is about, or on the Prévia and on a Short the second; anything else is a comment and never rejects. It runs on the Antigravity CLI, on her own plan, and never on the Gemini API; when Antigravity cannot answer, Claude judges from the text (on the Prévia, from frames, the words and measurements of the sound) and the verdict is marked "sem assistir", which only advises. After two rejections in a row at a stage it yields: the work goes on with the open point recorded and shown to her. On the finished render of a version it only advises: it names the seconds where a viewer would leave, each with a code from the same list, and never rejects the version (see Opinião do espectador). The last word stays hers.
_Avoid_: crítico de audiência, analista de retenção (the Analista do canal explains numbers after publication), Guardião da marca (that Crítico judges the Kit, not attraction)

**Animador 3D**:
The Autor that draws the cenas 3D of a Narrado Vídeo with the Blender of her computer, during the build: the sheet with the sources, the model, the movement tied to the words, the conferência of the model against the Dossiê, a draft, and another complete execution with what the Crítico de 3D found. It never judges its own work and says at the end what is weak and what nobody could check.
_Avoid_: modelador, artista 3D, Artista generativo (that persona makes the AI images)

**Crítico de 3D**:
The seventh Crítico. It watches each draft and each clip of a cena 3D with one look at a time, movement, facts or light, and rejects what a viewer would notice or what is false. A cena realista gets the three looks, a cena explicativa only the one of the facts. It has no tool to draw with.
_Avoid_: revisor de animação, Guardião da marca (that Crítico judges the Kit, and the quick maquete)

**Autor de ficção**:
The Autor of a Ficção Projeto: it proposes the ideas of its stories, writes the place of an episode in its Série and the Roteiro de ficção. What it invents waits as a proposal until the Criadora takes it.
_Avoid_: roteirista (that is the Roteirista-estrategista, who writes a Plano)

**Compositor**:
The Autor of a Projeto's own music: its sound identity, the theme of each character and its versions, the request each version is made with, and where each piece enters in a Vídeo. It never pays for a piece and cannot hear one: it measures, and the Criadora listens.
_Avoid_: músico, produtor musical, IA de música (that is the service)

**Crítico de ficção**:
The eighth Crítico. It reads a story with one look at a time, each at the last moment a change is still cheap: the idea (`tema`), the episode in its Série (`continuidade`), the request of a piece of music (`trilha`), everything together before the first paid shot (`prontidao`) and each generated take (`tomada`). Its Parecer speaks only of what it read. The words of the script belong to the Crítico de roteiro.
_Avoid_: editor, revisor de história

**Opinião do espectador**:
What the Crítico do espectador says about the full render of a version, once the internal Críticos are through: the seconds where a viewer would leave, each with a code of its closed list, the scene of the Plano at that second and one sentence, as advice. It never rejects the version, never adds a turn to the internal loop and never delays her review, which opens the same way with many points, with none and with no opinion at all; she sees the points then, with their minute and second, after what the Críticos said. It is kept with the version and follows the bytes of the render: a new render needs a new one and a byte-for-byte copy keeps it. It is apart from the second opinion of the Pacote de provas, which keeps judging correctness.
_Avoid_: veredito do espectador, nota, score, segunda opinião (that is the Pacote de provas's check)

**Calibração do Crítico do espectador**:
What the studio counts, once a published long Vídeo has its retention curve, by setting the seconds its Opinião do espectador named on the published version (the render whose bytes are the Entrega's) against the real drops of the curve: the notes near a drop (within `CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS` of where it starts or ends), the notes with no drop near them and the drops no note is near. The history keeps the count for the channel and for each code, so that a code that is never near a drop can be seen, and the Analista do canal reports it in one line with how many Vídeos it rests on. An opinion marked "sem assistir" is counted apart; a Vídeo with no curve, no notes or a published file of another length is left out and named; below the number of Vídeos that lets the numbers weigh the result is too early to judge. It is a count and never a verdict: no code, limit or instruction changes because of it.
_Avoid_: nota de acerto, score do Crítico, taxa de acerto (no combined score exists)

**Prévia**:
The first minute of a long Narrado Vídeo rendered with its mixed sound, or the whole Vídeo when it is shorter, before the full render, in the Vídeo's `previa/` folder. The Crítico do espectador watches it and can send it back, each reason naming a second of it; the Diretor shows it to her and goes on, so it is never a Gate and never makes the studio wait for her, and a note of hers about that minute stops the full render and goes to the Motion designer as a change. It is never a version and never the Entrega, a version whose first minute did not change needs no new one, and two renders never run at once.
_Avoid_: preview render, amostra, trailer, versão

**Pesquisador de arquivo**:
The persona that finds, for each `arquivo` shot of an approved Plano, a free-licence photo or clip that shows what the shot needs, and answers with a Lista de arquivo. It never generates images, edits the Plano or records licences; it searches media, not facts.
_Avoid_: pesquisador (alone), image searcher, arquivista

**Social media**:
The persona that writes a Vídeo's Texto do post after it is approved, for the platforms the Projeto posts on.
_Avoid_: copywriter, redator, marketing

**Estrategista de embalagem**:
The Autor that writes the Aposta of each topic the Diretor suggests for a new Narrado Vídeo, from the evidence of the topic. A topic for which it finds no good packaging does not enter the shortlist, which holds at most three Apostas. While the long Vídeo is built, once the cost Gate has passed, it also writes the packaging of the whole Vídeo from the Aposta she chose (the three title variants, the summary of the description, the keywords, the category and the layout, phrase and scene of each thumbnail), saying nothing the script and its Dossiê do not support, and at the Entrega it reads that packaging again beside the Vídeo that was made and changes only what no longer holds. The Diretor writes no title and the Artista generativo invents no scene: it only draws the one it receives. It checks its list with the studio's command, never judges its own work, never draws a thumbnail and never talks to the Criadora.
_Avoid_: copywriter, redator, gerador de títulos, SEO

**Analista do canal**:
The Autor that, after a Narrado Vídeo is published, explains its numbers through the Diretor: what happened, the likely reason and one thing to test in the next Vídeo. It receives only what the studio's own commands calculated (`numeros-para-analise`: the comparison with the channel's median, the retention with its drops and their scenes, the click-through rate when there is one, each number with where it came from), and every figure, minute and scene it names must be one of them: `conferir-analise` refuses what the studio did not calculate, and an answer that cannot pass is left out and nothing is recorded. With pasted totals only it says that the curve is missing and names no scene, and below the number of measured Vídeos from which the numbers may weigh its answer is marked as a hypothesis from few Vídeos. It also reports, in one line, the Calibração do Crítico do espectador, with how many Vídeos it rests on and marked too early to judge below that number. Its reason enters as a Hipótese de desempenho, which only she confirms, corrects or rejects. It never changes the Kit (a pattern of results reaches it only through the Kit learnings and her yes), never judges its own work and never talks to her.
_Avoid_: analista de retenção, consultor, Estrategista de embalagem (that Autor writes the packaging before publication)

**Autor**:
The persona that produced the artifact a Crítico judges. A Crítico is never the Autor of what it judges.
_Avoid_: maker, creator

### What the studio stores

**Estúdio (pasta)**:
The folder the Criadora opens in Claude that holds her Perfil, her Projetos and all their Vídeos. One folder is one studio.
_Avoid_: workspace, repo, project folder

**Perfil**:
Who the Criadora is: what she does, her routine and time to approve, technical level, preferred conversation tone and Autonomia. One per Estúdio.
_Avoid_: account, user profile, persona

**Autonomia**:
How much the Criadora delegates to the Diretor (baixa, média, alta); it decides which Gates become automatic, recorded approvals. Alta is **result first**: the Diretor decides every stop up to her review of the edit, within the Kit's cost ceilings, and shows each decision beside the version. The topic and its Aposta are the exception: under alta they stay hers unless her Perfil's `aposta` option says `do estúdio`.
_Avoid_: trust level, automation level

**Projeto**:
One domain the Criadora edits for — e.g. her company account, her personal Instagram or a faceless YouTube channel — holding its own briefing, Kit de marca and default technical choices. A Criadora has several.
_Avoid_: front, frente, brand, channel, client

**Perspectiva**:
A kind of Projeto as the studio is configured for it, in one file: the stages its Vídeos go through, who makes and who judges in each and what she approves there, the personas that stay out and why, the Recursos it has, and what it stores as configuration. Today: Gravado, Narrado and Ficção. She hears "tipo de projeto".
_Avoid_: modo, template, plugin, fluxo (that is what a Perspectiva describes)

**Recurso**:
One capability of the studio that a Perspectiva either has or does not have, such as a Narração, a Dossiê de fontes, music of its own or paid takes. Each command of the studio serves one Recurso, and refuses a Projeto whose Perspectiva does not have it.
_Avoid_: feature, tipo (a command never asks for the kind)

**Gravado**:
A Projeto whose Vídeos start from a recording the Criadora makes; each has an Original and a Master.
_Avoid_: normal, padrão, com rosto

**Narrado**:
A Projeto whose Vídeos the studio researches, scripts, narrates by text-to-speech and illustrates, with no recording by the Criadora — e.g. a faceless YouTube channel. Each topic yields one long horizontal Vídeo and three Shorts, or one Vídeo vertical avulso when the Kit delivers no 16:9.
_Avoid_: canal dark (in definitions), faceless, automático

**Ficção**:
A Projeto of invented stories with drawn characters, in one or more Séries, with no recording by the Criadora and no fact to prove. Its Vídeos are made whole of generated clips, with voices and music of their own. Its Esteira ends, today, at the accepted Tomadas and a Prévia da história.
_Avoid_: animação (that is a 3D shot of a Narrado Vídeo), desenho, anime

**Série**:
One line of stories of a Ficção Projeto: its premise, its world, its own rules and its named styles. A Projeto holds several, and a character may be in more than one.
_Avoid_: temporada, playlist, universo

**Ficha de personagem**:
The sheet of one character of a Ficção Projeto: who it is, how it looks, dresses and speaks, its rules and its images. It holds only what the Criadora decided; a suggestion of the studio waits apart, and an undecided field stays open and holds back her approval, which ends when a decided field or an official image changes.
_Avoid_: bíblia, model sheet, perfil (that is the Criadora's)

**Kit de marca**:
The Projeto's persisted visual and sonic identity: colors, fonts, caption style, motion style, default Formato, music policy, credit budget and assets. Loaded before every Plano.
_Avoid_: brand kit (in chat), style guide, template

**O que muda do Kit**:
What she approved to look different in one Vídeo only: its colors, fonts, captions or motion. Every render of that Vídeo follows it over the Kit de marca, it never changes the channel's Kit, and it stays when the Vídeo takes a newer Kit. The voice, the platforms and the channel's identity never change for one Vídeo.
_Avoid_: Kit do Vídeo, override, exceção

**Caderno**:
What the studio has learned about working with the Criadora, kept in two layers: the Estúdio's (about her and her computer) and each Projeto's (about that domain). It has three sections — Elogios, Queixas, Soluções — and guides how the personas behave; it never changes the Kit de marca. When a new Elogio or Queixa contradicts one already written, the Criadora chooses which stays.
_Avoid_: memória, aprendizados (those are Kit learnings), feedback log, lessons

**Elogio**:
A Caderno entry recording something the Criadora liked about how the studio worked, to keep doing it.
_Avoid_: positive feedback, praise

**Queixa**:
A Caderno entry recording something the Criadora disliked about how the studio worked, to stop doing it.
_Avoid_: negative feedback, crítica (collides with Crítico), complaint

**Solução**:
A Caderno entry recording a problem a persona hit during the Esteira and how it was solved, so no later Vídeo suffers it again.
_Avoid_: workaround, fix, aprendizado

**Vídeo**:
One editing job inside a Projeto, from its short briefing to its Entrega, with its own Status, Rodadas and cost record.
_Avoid_: job, edit, episode, task

**Short**:
A vertical Vídeo of a Narrado Projeto that tells one complete idea of a long Vídeo's topic, with a script and Narração of its own or a stretch of the long one's, and its own Status, Pacote de provas and history. It records its own **promessa** and its own **entrega**, one sentence each: what a viewer who never saw the long Vídeo is promised, and what the Short itself gives them. The Shorts of a topic make different promises, and the Crítico do espectador judges a Short before any image is paid for it. The three Shorts of a topic are written and judged while the long Vídeo is built, once the scenes they name have their files, and a Short is never narrated before the verdicts its kind needs.
_Avoid_: corte, clipe, cut-down

**Vídeo vertical avulso**:
A vertical Vídeo of a Narrado Projeto made on its own, for Reels or TikTok, with no long Vídeo behind it. The Kit it follows delivers no 16:9, which is how the studio tells it from a long Vídeo. It has no Folha de publicação, no thumbnails and no Shorts.
_Avoid_: Short (a Short belongs to a long Vídeo), Reels avulso

**Status**:
Where a Vídeo stands. Gravado: Briefing, Planejamento, Construção, QC interno, Revisão (rodada N), Ajustes, Aprovado, Entregue, Publicado, Arquivado. Narrado: Ideia, Pesquisa, Roteiro, Narração, then the same from Planejamento on. Ficção: Ideia, Roteiro, Pré-produção, Geração, Arquivado. Publicado holds the published URL and any performance the Criadora pastes.
_Avoid_: stage (for status), state

### The material

**Original**:
The file the Criadora recorded, kept untouched forever.
_Avoid_: raw, source video

**Master**:
The locked video the studio composes on top of: the Original itself, or the approved result of the Pré-corte. Never cut, reordered, sped up, recompressed or re-voiced.
_Avoid_: final cut, base video

**Pré-corte**:
The optional stage that removes silences and fumbles from the Original to produce a new Master, approved by the Criadora before it locks.
_Avoid_: rough cut, trim, pre-edit

**Página Notion**:
A page in the Criadora's own Notion that she links to a Projeto or a Vídeo as extra context (brand notes, calendar, script). Read only, never written.
_Avoid_: Notion integration, source, doc, fonte

**Resumo Notion**:
The dated summary of what the studio took from the linked Páginas Notion, stored with the Projeto or Vídeo; the only form in which Notion content reaches the personas.
_Avoid_: snapshot, export, cache

**Roteiro de ficção**:
The script of a Ficção Vídeo: scenes in time, each with what is seen and heard and the lines said in it, checked against the Série and the Fichas de personagem and approved by the Criadora after the Crítico de roteiro.
_Avoid_: storyboard, decupagem, Plano

**Registro**:
A stored part of a Ficção Projeto's configuration that every Vídeo of it follows, or of one of its Vídeos: the ideas, the continuity of each Série, the voices, the music, the generation; and the recorded lines, the cue sheet, the Esboço and the Decupagem. Each item is approved by the Criadora on its own, and a change after her yes makes it outdated.
_Avoid_: Kit de marca (that is the look and the rules), Caderno

**Decupagem**:
The list of shots of a Ficção Vídeo: one action in each, what it receives and leaves, the pictures it is sent with, and the whole request.
_Avoid_: Plano (that is the Vídeo of the other kinds), storyboard

**Esboço**:
The whole story of a Ficção Vídeo in time, with drawings, the recorded lines and the music in place, watched before any shot is paid for. A **Prévia da história** is the same with the accepted Tomadas in place of their drawings.
_Avoid_: animatic, Prévia (alone: that is the first minute of a Narrado Vídeo), rascunho

**Tomada**:
One paid attempt at one thing: a shot, a piece of music, a spoken line or a picture. It is cleared against a yes of the Criadora that names its target, and judged before the next one is paid for.
_Avoid_: take (in chat), geração, versão

**Acabamento**:
A Tomada that lifts the accepted Tomada of a shot (an upscale, or the service's own final of its draft) and makes no new one. The lifted file stands for the shot while that Tomada is the accepted one.
_Avoid_: finalização (that is the Finalizador's work), upscale (in chat), versão final

**Prontidão**:
The state in which nothing a Ficção Vídeo needs is open, changed after her yes or unread by the Crítico de ficção. No shot is paid for before it.
_Avoid_: checklist, pronto

**Parecer**:
The recorded answer of the Crítico de ficção about one target with one look, tied to exactly what it read.
_Avoid_: veredito (that is the verdict inside it), nota

**Dossiê de fontes**:
The record of every factual claim a Vídeo's script makes, each with the sources that support it: one primary source, or two independent reliable secondary sources. An encyclopedia or a blog points to sources but never counts as one; where sources disagree, the script says so. It also lists the footage of the event the research found free to use, which proves no claim.
_Avoid_: research packet, bibliografia, referências

**Classe de nicho**:
The Diretor's judgment of a topic against the channel's niche: dentro (the channel's subject), borda (it touches the subject from another side) or fora (another subject), with a one-line reason. The command requires the judgment and keeps it; it never decides it. A topic fora goes ahead only with her own confirmation, at any Autonomia, and that confirmation is not the one for a repeated topic.
_Avoid_: tema válido, relevância, score

**Validação do tema**:
How much evidence of demand a topic carries: validado (its source outlier, search volume and competition), parcial (some of them) or sem validação (none). The command derives it from the evidence it is given and never takes it as an input; each piece carries its origin (read from vidIQ, or pasted by her) and the day, and the origin never changes the level; the size of the source outlier's channel is shown beside it and is not one of the three. It warns; it never blocks, and it promises no views.
_Avoid_: score, aprovação do tema (that is the Gate)

**Consulta do vidIQ**:
A question the Diretor asks of her connected vidIQ to read the demand of a topic that reached the final, with its credits. Only two kinds exist, the volume and competition of a topic and its outliers; a score of a title or of a thumbnail is never one. A command clears each Consulta before it is made, counts it on the Vídeo and refuses the fifth (4 per Vídeo, so her free credits last the month); a Consulta that failed and spent no credit is given back, and the count shows it. Without a connection, without credits or after an error the studio says so in one line and goes on with what she pastes.
_Avoid_: pesquisa no vidIQ, nota do título, nota da miniatura

**Aposta**:
The packaging a suggested topic goes out with, chosen by the Criadora together with the topic at the topic Gate: its promise in one sentence, two or three different titles of at most 100 characters, the thumbnail's phrase (two to four words, never equal to a title) and the thumbnail's scene in words. The topic command requires every part and keeps them on the Vídeo, and the channel's history returns them; a Vídeo from before it has none and is never asked for one. It is a bet, never a forecast: it promises no views. Under Autonomia alta the Diretor chooses it only when her Perfil's `aposta` option says `do estúdio`. Its promise is provisional until the script is approved: the Crítico de roteiro judges the script against it, and when the research shows the sources do not pay it the Vídeo goes back for a new Aposta before the script is written, chosen by her when the Aposta is hers and by the Diretor, as one of his decisions, otherwise; the replaced one stays in the record with the reason, and approving the script confirms the promise.
_Avoid_: pacote, embalagem (alone), previsão, score, pitch

**Estilo de miniatura**:
The part of a Narrado Projeto's Kit (`canal.miniatura`) that says how the studio draws the phrase on a thumbnail: the font, the colors (the light of the first line, the dark of its outline and of the second line, the accent of the box and of the frame), the box, the frame, the tilt, the dark area the art leaves for the text and the Layouts she approved. It enters the Kit through `editar-kit` (the style with the collage) and through the thumbnail layouts step of `novo-projeto` and `editar-projeto`, and the Kit check refuses a style that breaks its rules. With no style the thumbnails are made with no text, as before, and the Guardião da marca rejects any lettering on them; with a style it judges the lettering against it and rejects only what is off it.
_Avoid_: tema da miniatura, template da miniatura (that is the Remotion template)

**Layout de miniatura**:
A way of arranging the art and the phrase of a thumbnail that the studio draws and the Criadora approved for her Kit, named in the style's `layouts`. The first is `colagem`, the collage: two or three cut-out elements with a glow over a dark lower left, the phrase in two lines tilted over it, the first in the light color with a dark outline and the second inside a box in the accent color, and a frame in the accent color. The four others are `objeto-gigante` (one single object, huge, with the phrase at the top left), `antes-e-depois` (the left half of the picture without color, the right half as it is, a divider and an arrow between them), `documento` (a real archive document shown whole on a card, with a circled detail; a generated image is never its document) and `mapa` (a map with a ring and a dot over the place). The `documento` and `mapa` layouts take a `detalhe`: where the ring goes. A layout other than the collage enters the Kit only after she approves an **Exemplo de layout**, and no Autonomia approves it for her. The `miniatura` command takes a layout and a phrase besides the image, refuses a layout the Kit does not have and a layout another thumbnail of the Vídeo already uses, and records the layout of each thumbnail: a Vídeo's three thumbnails use three different layouts, the collage among them when the Kit has it, and a Kit with fewer than three layouts gives a Vídeo as many thumbnails as it has layouts, the Entrega saying which layouts are missing.
_Avoid_: modelo de miniatura, template

**Exemplo de layout**:
A still of a thumbnail layout drawn by `exemplo-de-miniatura` with the Kit's own font and colors over a sample picture and a sample phrase, that she sees before the layout enters her Kit. Her approval of it is `aprovar-layout`, which adds the layout to the style's `layouts`; an example drawn before the style changed is no longer one she approved, and the automatic approval never approves it.
_Avoid_: prévia da miniatura, amostra

**Resultado do teste do YouTube**:
The result she types of the test YouTube Studio runs between a Vídeo's thumbnails, or between its titles, since no API returns it: the winner (a thumbnail by its number, or one of the Vídeo's titles), that YouTube named none, or that she ran no test. Only a published long Vídeo of a Narrado Projeto keeps one (`registrar-teste`), only among its own thumbnails and titles, and the Diretor asks for it once, when she brings the Vídeo's numbers. The Vídeo keeps the winner, its layout and the layouts that took part, and the history gives each layout its tests, wins and tests with no winner (a Short never counts), as a hypothesis below the limit of the channel's numbers and weighing in the Estrategista de embalagem's choice of layouts from it. The collage stays among the three thumbnails whatever the result.
_Avoid_: A/B, experimento, pesquisa

**Variedade do canal**:
The check that a long Narrado Vídeo does not repeat the mold of the latest ones. Each long Vídeo records five traits: its type of opening, its arc and its title formula (named as the Kit names them, kept in `variedade.json`), its thumbnail layouts (from its packaging and its recorded thumbnails) and its mix of images (the share of each kind of shot of its Plano). `conferir-variedade` compares them, at the topic Gate and again at the Plano, with the latest 3 long Vídeos before it (a Short is never compared, nor is a Vídeo with no topic yet) and names what repeats and in which Vídeos; a trait an older Vídeo does not record is left out and named, and the collage never counts as a repeated layout. Voice, fonts, colors and the box are the channel's identity and are never compared. It only warns and suggests one thing to vary, taken from the Kit's options that the window did not use: the Kit's `aberturas`, `arcos` and `formulasDeTitulo` are what there is to vary, and a Kit with a single arc and formula reads as a list of one. `registrar-variedade` records the traits, the warning of the stage and that she went on (under Autonomia `alta`, also among the decisions). It lowers a risk and guarantees nothing about monetization.
_Avoid_: anti-repetição, detector de plágio

**Lembrete de números**:
The one line, once per session, that a published Narrado Vídeo is due for its views at 7 or 28 days (from 28 days on only the 28-day mark), with a long Vídeo and its Shorts asked for together. She pastes the numbers, leaves it for later or dismisses the mark; dismissing one mark never dismisses the other. With her channel connected, the Diretor reads the numbers instead (a Leitura do canal) and the reminder returns only when the reading fails. It never counts as a Vídeo waiting for her and never changes the next step.
_Avoid_: alerta, notificação, tarefa

**Leitura do canal**:
Her published Vídeos' numbers fetched from YouTube by the services server, read only, once she connected her channel: views at 7 and 28 days, the average percentage viewed, the Curva de retenção and the Alcance por dia. Each number is recorded by the same command as a pasted one, with its origin (read or pasted) and the day. A number she typed is never replaced by a read one without telling her, a Vídeo whose numbers were read raises no Lembrete de números, and when the reading fails the reminder stands. She can disconnect at any time: the authorization is revoked at Google and deleted, and every number that was read goes with it, the pasted ones stay.
_Avoid_: sincronização, integração, API do YouTube (she never sees an API)

**Curva de retenção**:
The share of a published Vídeo's viewers still watching at each of 100 equal parts of it, read from YouTube with its comparison against videos of a similar length, and kept in the Vídeo's folder. Code turns it into the largest drops, each placed at a minute and second and linked to the scene of the Plano on screen then, named by its own words; the drop of the opening seconds, which every video has, is told apart. A published file whose length differs from the Entrega's gets no scene, a curve with missing parts says which, and a Vídeo with too few views for YouTube to give a curve is tried again later. The drops are the studio's own calculation from what YouTube returned, and it says so.
_Avoid_: gráfico de retenção, análise de retenção (the Analista do canal explains it; the code calculates it)

**Alcance por dia**:
How many times a published Vídeo's thumbnail was shown and what share of those people clicked it, for each day, read from the daily report YouTube makes once it is switched on (a request that changes nothing on her channel; the first report takes up to two days, and each is kept by YouTube for 60 days, so the studio collects them whenever she opens the Estúdio). The numbers stay in the Vídeo's folder. A day with no report is missing and never zero, the rate over several days is weighted by each day's impressions and is the studio's own calculation, and a click-through rate she pasted stays valid for a Vídeo with no report, with its origin shown. The date she says she changed a title or a thumbnail is hers; the days before and after it are shown apart, the day itself in neither, with no claim about the cause.
_Avoid_: CTR do canal, análise de miniatura (the Analista do canal explains it; the code calculates it)

**Comparação com o canal**:
A measured Vídeo's views set against the median of the channel's other Vídeos of the same format and measure (28 days, else 7): the median, how many Vídeos it rests on and the ratio. Long Vídeos and Shorts, and 7-day and 28-day views, are never mixed, and with no other measured Vídeo there is no comparison. Retention and CTR are shown beside it, with no combined score. From 5 measured Vídeos of a format the numbers may weigh in the recommended topic; below that they are hypotheses only.
_Avoid_: nota, score, ranking

**Hipótese de desempenho**:
The likely reason a published Vídeo did better or worse than its channel's median, proposed by the Analista do canal and confirmed or corrected by the Criadora. It stays a hypothesis: the numbers never prove the cause. It is kept on the Vídeo only with her answer (confirmed, corrected with her own words, or rejected), only for a Vídeo with numbers, and no Autonomia answers for her; the next brainstorm reads the confirmed and corrected ones.
_Avoid_: motivo, causa, aprendizado (that is a Kit learning)

**Teste proposto**:
The one thing to test in the next Vídeo that the Analista do canal proposes beside a Hipótese de desempenho. It is kept with the hypothesis (`registrar-hipotese`, and never with one she rejected) and the history returns it as `tentado`, with the Vídeos that tried it, or `nao-tentado`. A Vídeo that tries it says so on her word (`registrar-tentativa`) and keeps the text of the test it tried; the next brainstorm shows each test as tried or not tried. It is a suggestion and never an instruction, and no Autonomia says it for her.
_Avoid_: experimento, A/B, teste do YouTube (that is the Resultado do teste do YouTube she types)

**Narração**:
The approved text-to-speech voice track of a Narrado Vídeo, locked once approved: never cut, reordered or regenerated afterwards. Its word timings play the role of the Criadora's speech, so every Palavra-gatilho is a word of the Narração.
_Avoid_: voiceover, locução, TTS (for the track)

**Lista de nomes**:
The names a Narrado Vídeo's Narração says, each with who it belongs to and how it is read, written before anything is narrated. A person's name follows the person: a foreigner's keeps its original pronunciation, and a Brazilian's is read the Brazilian way even when the name came from English. The voice hears the reading of the names in each stretch, and the script's own spelling never changes.
_Avoid_: glossário, dicionário de pronúncia, léxico

**Registro de licenças**:
The Projeto's record of every third-party image, video, music, sound or map a Vídeo uses: where it came from, its licence and the credit line it requires.
_Avoid_: licence ledger (in chat), créditos (alone), atribuições

**Efeito sonoro**:
A short sound the studio makes by calculation (air going by, a rise, a hit, a key, a run of keys, a shutter) and plays under the voice, on a word or on the arrival it belongs to. It is no file and has no licence; the Kit says whether a channel has none, subtle or striking ones.
_Avoid_: SFX, som de biblioteca, trilha (that is the music)

**Convite**:
The small animation that asks once for the like, the subscription and the bell in a long Narrado Vídeo, over the picture and with the Narração going on. Only the subscription is clicked; the like and the bell light up. The studio draws it from the Kit; the Motion designer chooses its moment, a calm stretch of the second half, never over death, victims or a rescue.
_Avoid_: CTA, chamada para ação, sticker, pop-up

**Notas de retenção**:
The five marks from 0 to 10 the Crítico de roteiro gives a script, and the Crítico do espectador a Short: hook, being understood alone, emotion, value and ending. The studio weighs them into one total and says which to improve first. They advise and never reject.
_Avoid_: score, nota do vídeo, retenção (alone: that is what YouTube measures after publication)

**Parada**:
A stretch of the Prévia where nothing new appears in the picture for more than three seconds, captions left out: a slow zoom over one photo is one. It is a measure handed to the Motion designer and to the Crítico do espectador, never a rejection by itself.
_Avoid_: congelado (a frozen frame, which the QC técnico reports), trecho-parado (the Crítico's code)

**Filmagem**:
Real footage from a free source shown in an `arquivo` shot, with who filmed it. It is of the event itself (`acontecimento`) or of the same kind of thing (`ilustracao`), and the second is never passed off as the first.
_Avoid_: b-roll (in chat), clipe de IA, stock

**Função da cena**:
What a shot of a Narrado Vídeo is there to do for whoever watches: place them (`situar`), show what happened (`mostrar`), explain (`explicar`), prove (`provar`) or let them feel (`sentir`). The Plano states it for every shot, and the look of the shot follows from it, never the other way round.
_Avoid_: intenção, objetivo, tipo (that is where the picture comes from)

**Visual**:
How a shot looks to the viewer: a clean picture, a foto viva, real footage, a card, a desenho explicativo, a maquete, a cena 3D or a colagem. The `visual` field of a shot in `plano.json` is another thing, the words that say what it shows.
_Avoid_: estilo (that is the Kit's), efeito, tratamento (in chat)

**Foto viva**:
A still picture seen by a camera that moves into it: near things slide over far ones, by a depth map measured on her computer. In a generated picture the fire, the smoke or the water can keep moving; an archive photograph never changes what its record shows.
_Avoid_: animação, parallax (in chat), vídeo de IA

**Marca de cena**:
A circle, an arrow, a line, a strike, a highlighter or a written word drawn by hand over a picture, in the Kit's accent, when the Narração says its Palavra-gatilho. Never on a shot that is there to be felt.
_Avoid_: anotação, overlay, legenda

**Desenho explicativo**:
A shot (`desenho`) that explains by drawing: a cut, a route, a sequence, traced by hand on paper as the words are said. It is an explanation, never a record.
_Avoid_: infográfico, animação, ilustração (that is a clip of the same kind of thing)

**Maquete**:
A shot (`maquete`) that shows a place as a small model in real measures: how high, how far, what stood in between. The studio draws the quick one by itself, several a Vídeo; one that needs more than that is a cena 3D of the level `explicativa`. A wrong measure rejects both.
_Avoid_: 3D (that is the cena 3D), simulação, reconstituição

**Cena 3D**:
A shot (`animacao`) drawn in three dimensions by the Blender of her computer, at no cost, to show what nobody filmed. It has two levels, stated in the Plano: `realista`, the best picture the computer can draw, for the one main moment of the Vídeo and with a notice that it is an illustration; and `explicativa`, a maquette that may be plain. None goes from its first drawing to the Vídeo: there is always a draft, a judgement by the Crítico de 3D and another complete execution. It explains and never proves.
_Avoid_: animação (in chat), simulação, render, reconstituição (alone, as if it were a record)

**Conferência** (of a 3D model):
The list that holds the model of a cena 3D against the Dossiê before it is drawn in motion: each visible part with its colour, size, quantity or era, what the sources say and what the model has. A difference is corrected in the model, never in the list.
_Avoid_: checklist, revisão (that is hers)

**Ensaio**:
Only the stretch of a cena 3D that changed, drawn small and with one frame in three, for the Animador 3D to look at. It is no draft: nobody judges it and it counts as no round.
_Avoid_: rascunho (the whole shot, which the Crítico de 3D judges), prévia (the first minute of the Vídeo), teste

**Padrões 3D**:
The numbers the approved cenas 3D of a Projeto had (light, camera, materials, movement), each with the shots it holds in, the lowest and highest approved and the refused ones. A new shot starts from them. The approved range is what was tried, never a limit.
_Avoid_: preset, regra, limite (a limit of the studio refuses; a standard advises)

**Peça pronta**:
A part of a cena 3D that was approved once and is kept in the stage for any other, with the numbers it was approved with: the rough sea, its foam, the spray, the wet wood. A shot starts from it and is judged like any other.
_Avoid_: preset, template, efeito, asset

**Medida** (of a cena 3D):
What the studio reads by itself in a drawing, in numbers, before the Crítico de 3D sees it: brightness, burnt area, how far the highlight stands out, the camera and the sun. A point of the Crítico that names one closes when it enters its target.
_Avoid_: nota, avaliação (those are judgements), métrica

**Colagem**:
The pictures of consecutive shots laid one by one on the same paper table, whole or cut out, tied by a thread, with a camera that travels from one to the next. It lays evidence side by side or lists things; it never mourns.
_Avoid_: mural, quadro de investigação (in chat), montagem (that is the edit)

**Palco**:
The drawing, the maquete or the colagem that several shots share. It stays as the shot before left it, and two such shots in a row have no cut between them.
_Avoid_: cena (that is the shot), cenário

**Lista de arquivo**:
The Pesquisador de arquivo's answer for a range of shots: one entry per shot, either the file found with its source, author, licence and why it fits, or "nenhum" with every source tried. A shot answered "nenhum" becomes a card.
_Avoid_: shot list, resultados da busca

**Print**:
A screenshot the Criadora supplies as visual proof of what she mentions; always shown intact, highlighted exactly on the quoted phrase.
_Avoid_: image, capture, screenshot (in chat)

**Palavra-gatilho**:
The spoken word, with its exact start time, that makes an insert appear. Nothing appears before it is said.
_Avoid_: cue, keyword, trigger point

**Zona do rosto**:
The area of the frame where the face moves across the whole Vídeo, measured from real frames by a face detector and reviewed by the Assistente de edição; nothing may cover it.
_Avoid_: face box, safe area (for the face)

**Folha de contato**:
The one image that shows every frame of the Zona do rosto's measurement with the detector's box, the union of all boxes and a mark on the frames to review; the Assistente de edição reads it instead of the frames.
_Avoid_: montage, storyboard

**Área livre**:
The region of a vertical frame not covered by the platform's interface, where all text must sit.
_Avoid_: safe zone (in chat), margins

**Formato**:
The frame shape of a delivery: vertical 9:16 by default; horizontal 16:9 when asked.
_Avoid_: aspect, layout, ratio (in chat)

### The pipeline

**Esteira**:
The fixed sequence of stages every Vídeo passes through, from briefing to Entrega.
_Avoid_: workflow, pipeline (in chat), flow

**Grilling**:
The structured interview that settles what the studio needs to decide: in full once for the Perfil and each Projeto, briefly for each Vídeo ("use the Kit as is, or change X?").
_Avoid_: questionnaire, onboarding form, briefing call

**Gate**:
A point in the Esteira where work stops until the Criadora (or Autonomia) approves.
_Avoid_: checkpoint, milestone, approval step

**Plano**:
The Vídeo's approved edit plan: which scene appears when, triggered by which Palavra-gatilho, with expected time and cost.
_Avoid_: storyboard, script, edit decision list

**Reaproveitamento**:
A shot of the Plano that says it shows an earlier shot's picture again, archive photo or generated image, with another framing and with something new in the words spoken over it. Repeating a picture without saying so, or with the same framing, is not a Reaproveitamento and is refused.
_Avoid_: repetição (that is the fault the Crítico do espectador names), foto duplicada, callback

**Quadro de estilo**:
One still frame showing the look proposed for a Vídeo, shown before building.
_Avoid_: mockup, style frame (in chat), preview

**Prévia do Kit**:
One frame drawing a Projeto's Kit de marca (colors, fonts, caption style) with sample copy, not with her footage. It shows the brand, not a Vídeo's look; for that, see Quadro de estilo.
_Avoid_: brand preview, style frame

**Pacote de provas**:
What the studio observed in a rendered Vídeo before calling it ready — frames from every shot, the rendered speech set against the script or the Master, the audio measurements — handed to the Criadora with it. A check that could not run is shown as inconclusive, never as passed.
_Avoid_: QC report, relatório, evidências (alone)

**Trabalho**:
A long render or animation that runs on its own on the Criadora's computer and goes on when the session that started it ends. Its record says how it stands: running, finished, failed, stopped with no mark, or cancelled.
_Avoid_: job, processo, tarefa, background task

**Exceção**:
One defect the Revisor de plataforma rejected in a version that the Criadora chose to keep, such as a caption that is short because the voice is fast there. It takes her own written words, covers that defect on that render alone and stays recorded beside the rejection; no Autonomia gives it for her. It does not approve the version.
_Avoid_: waiver, override, ressalva, aprovação com ressalvas

**Rodada**:
One round of the Criadora's consolidated notes followed by a new version.
_Avoid_: iteration, revision (for the round itself), pass

**Nível**:
How the studio produces visuals: Nível 1 uses only what costs nothing (local drawing, free-licence media); Nível 2 adds paid AI-generated images and video, from Higgsfield credits or the Gemini API. The narration voice is chosen in the Kit de marca, outside the Nível.
_Avoid_: tier, plan, mode

**Escada de custo**:
The order in which the studio picks who runs a step that has free and paid options (the narration voice, a transcription, an image): first open-source software on the Criadora's own computer, at no cost; then a cloud service's free allowance, with her key; a paid service only when she asks for it, or when nothing lower on the ladder reaches the quality the step needs, and always behind a Gate.
_Avoid_: tier, plano grátis, free-first

**Entrega**:
The finished file handed to the Criadora, in the requested Formato, inside the Vídeo's folder.
_Avoid_: export, output, render (for the delivered file)

**Texto do post**:
The suggested words the Criadora pastes into each app when she posts a Vídeo — the first line, the text, the hashtags and, for Shorts, the title — with the credits its images and music require, delivered beside the Entrega without an approval Gate, judged by the Revisor de plataforma before she sees it, and available on request for a Vídeo already Entregue or Arquivado.
_Avoid_: legenda (that is the burned-in caption), caption, descrição (alone), copy

**Folha de publicação**:
The sheet delivered with a long Narrado Vídeo's Entrega that the Criadora applies in YouTube Studio by copy and paste, generated last because it reads what the build settles: three title variants, the description (summary, the Dossiê's sources, the credits block of the Registro de licenças and chapters from the script's beats; what does not fit YouTube's limit moves, the credits whole to a pinned comment, then the addresses of the lesser sources to a list in the sheet), the three thumbnails (each with its phrase drawn in the Kit's thumbnail style, when the Kit has one) and the reminder to set the "AI use" field. Its titles, summary, keywords and category are the packaging the Estrategista de embalagem wrote during the build, and its thumbnails are the ones made during it. The studio never uploads it.
_Avoid_: packaging sheet (in the Criadora's words), ficha, metadata

**Limpeza**:
The freeing of the disk after a Vídeo is published, in three stages: the working files once it is on air, the images and the narration once the long Vídeo and its Shorts are published (28 days later in a Gravado Projeto), and the delivered files after the 28-day numbers. A Short archived without ever being delivered is freed once its long Vídeo is published. She is shown the list first, and the script, the Plano, the licences, the costs, the decisions, the texts, the thumbnails and the numbers always stay, with a small sheet of the images. Her Perfil says whether the studio does the first two stages by itself for what she publishes from then on; the delivered files and a discarded Short are asked for every time.
_Avoid_: arquivar (that is closing the Vídeo), backup, faxina, cleanup (in the Criadora's words)

**Rascunho de issue**:
A report the Diretor writes, stripped of the Criadora's words, names and paths, proposing a fix or an improvement to the studio itself; it leaves her computer only when she approves it.
_Avoid_: bug report, ticket, feedback

**Painel**:
The live page on the Criadora's own computer that shows each persona as a character in a video studio: whether it is working, on which Vídeo and at what, and when the studio waits for her (a question, a permission request or a Vídeo that waits in `estado`), which its title says, and what just happened: each result (a Crítico's verdict with its reason in plain words, or "terminou") and the latest 20 events. It only watches; the Esteira never depends on it. The Diretor offers it once, after the Perfil exists and before the first long work, and keeps her answer (`sim` or `não`) in the Perfil: with `sim` it opens in her browser at each session start and the Diretor always gives its link; with `não` he never asks again; where her browser cannot reach her computer, as in a cloud session, he does not offer it.
_Avoid_: dashboard, escritório, pixel-agents

**Preparação**:
The one-time download, after the Criadora agrees, of everything editing needs on her computer, including the speech model, started in the background so the Perfil and the Projeto go on while it runs; afterwards, editing never reaches the network for tools or models.
_Avoid_: setup, install (for the whole step), onboarding

## Relationships

- An **Estúdio** holds one **Perfil** and many **Projetos**; a **Projeto** has one **Kit de marca** and many **Vídeos**.
- A **Vídeo** of a **Gravado** **Projeto** has one **Original** and one **Master**; the **Master** is the **Original** unless a **Pré-corte** was approved. A **Vídeo** of a **Narrado** **Projeto** has neither: its **Narração** is the locked layer, resting on a **Dossiê de fontes** the **Verificador de fatos** approved.
- The **Diretor** runs every **Gate**; every other **Persona** works between Gates and never asks the **Criadora** anything.
- Every artifact passes a **Crítico** that is not its **Autor** before it reaches the **Criadora**.
- A **Vídeo**'s briefing **Grilling** only asks what its **Projeto**'s **Kit de marca** does not already answer.
- An **Estúdio** has one **Caderno** and each **Projeto** has one more; any **Persona** may originate an entry, and only the **Diretor** writes it down.
- A **Projeto** or **Vídeo** may link any number of **Páginas Notion**; the **Diretor** turns them into a **Resumo Notion**; the **Kit de marca** wins when they disagree.
- No **Vídeo** is ready until its render passed the **Críticos** and its **Pacote de provas** exists.
- A **Short** belongs to one long **Vídeo** of the same **Narrado** **Projeto** and rests on its **Dossiê de fontes**; it is never cropped from the long render.
