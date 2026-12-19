# The channel learns from pasted numbers, as hypotheses she confirms

Spec #48 promised that a Vídeo's pasted performance would feed the next brainstorm. The numbers were stored and never read. Closing that loop invites a worse error: a young channel has few Vídeos, one outlier can look like a rule, and views never say why.

We decided:

- **The numbers stay pasted by her.** `estado` reports a published Narrado Vídeo due for its numbers at 7 and at 28 days, once per mark. She may also connect her channel, and the studio then reads them (see the amendment at the end); pasting always stays.
- **The measure is views at 28 days against the channel's own median;** until they exist, views at 7 days against other 7-day views. Long Vídeos and Shorts are never mixed. Retention and CTR help explain; there is no combined score.
- **Below 5 measured Vídeos everything is a hypothesis.** From 5 on, the numbers may weigh in the recommended topic.
- **The why is a Hipótese de desempenho:** the Diretor proposes it, she confirms or corrects it, and it stays marked as a hypothesis.
- **The Kit changes only by her approval.** A pattern in at least 3 measured Vídeos becomes a proposed Kit learning; no Autonomia applies it.
- **A topic carries its own evidence:** its niche class, its source outlier and its Validação do tema. Missing validation warns and never blocks. A topic outside the niche needs her confirmation at any Autonomia.

Considered and rejected:

- **One combined score.** Its weights would have no basis.
- **Using the numbers from the first Vídeo.** One Vídeo would steer the channel.
- **Requiring an outlier for every topic.** It would stop a channel whose owner has no vidIQ data.

Costs:

- Two more reminders per published Vídeo, and one question on the why.
- Most topics will read "parcial" when she pastes outliers alone.
- The limits of 5 and 3 rest on no measurement: they are adjustable defaults.

Amends [0015](0015-autonomia-alta-is-result-first.md): under `alta` the topic is the Diretor's, except one outside the niche. Decided in the [2026-12-14 grilling](../../raw/grilling/2026-12-14-channel-strategy-and-painel.md); not built yet.

Amended 2026-12-19 (issue #239 of spec #225): the first bullet no longer says "No YouTube API". The numbers can also be read, read only, from her own channel, beside pasting and never instead of it:

- **Optional.** She connects her channel once, and pasting keeps working for whoever does not. With no connection nothing changes, and the studio offers it at most once.
- **Read only.** The services server asks Google for the permissions `youtube.readonly` and `yt-analytics.readonly`, so nothing it does can publish, edit or delete anything on her channel. Where the authorization is kept is [ADR 0009](0009-api-keys-through-plugin-config-and-a-local-mcp-server.md)'s.
- **What is read.** Views at 7 and at 28 days and the average percentage viewed of a published Vídeo, the studio's own calculation none: the figures are the ones Analytics returns, and the Vídeo must be on the channel she connected. The retention curve came with #240 and the click-through rate with #241 (below).
- **The same command records both.** Each number carries its origin, `colada` or `lida`, and the day. A number she typed is never replaced by a read one without telling her, and the newest read is the one shown.
- **The measure, the limits and the rest stand.** The median of her own channel, the 5 and the 3, the Hipótese de desempenho and "the Kit changes only by her approval" do not change: a read number is as good, and as hypothetical, as a pasted one.
- **A Vídeo whose numbers were read raises no reminder**, and when the reading fails the reminder of the two marks returns.
- **What the connection owes her** (YouTube's developer policies, read 2026-12-18 in the [note](../../raw/research/youtube-api-policies-2026/notes.md)): a privacy notice she accepts before the sign-in, only the permissions in use, a disconnect that revokes the authorization at Google at once and deletes every number that was read (the pasted ones stay), a way to ask for that deletion, a check every 30 days that the authorization and the Vídeo still exist, and numbers that stay in her Estúdio, never in a Rascunho de issue, the Pacote de provas or a file she shares.
- **Costs.** She needs her own Google Cloud project and a sign-in of about 15 minutes. In Testing, Google ends the authorization after 7 days and the studio says so before she meets it; Personal mode has no such end, and whether it accepts her channel is for the maintainer's own connection to prove. Until a real Google run of this build exists (#248), the code is proved against a local stand-in of Google.

Amended 2026-12-19 (issue #240 of spec #225): the retention curve of a published Vídeo is read as well, and the drops are placed on the Plano.

- **What is read.** The audience retention report of one Vídeo of the channel she connected: the share of its views still watching in each of 100 equal parts (`audienceWatchRatio`), YouTube's own comparison with videos of a similar length (`relativeRetentionPerformance`) and the length of the published file. It is a new kind of number, so the privacy notice changed and `NOTICE_VERSION` went to 2: a connection made under the first notice reads nothing until she says yes to the new one.
- **What code calculates.** The largest drops, each placed at a minute and second and linked to the scene of the Plano on screen then; the fall of the opening seconds, which every video has, is told apart. A drop is a fall of at least 2 points of the views that started between one part and the next, parts that fall in a row are one drop, 3 are shown, and the opening is the first 30 seconds or the first tenth of a Short: the limits are in one module and rest on no measurement. These are differences and aggregates of the values YouTube returned and are labelled as the studio's own calculation, which is as far as the derived-metrics clause allows without Google's approval ([note](../../raw/research/youtube-api-policies-2026/notes.md)).
- **No scene by guess.** A scene is named only when the file she published lasts what the Entrega lasts, within a second; otherwise the seconds are told and no scene. A curve with missing parts says which, and a Vídeo with too few views for YouTube to give a curve is recorded as such and tried again after 7 days.
- **Where it stays.** In the Vídeo's folder (`curva-de-retencao.json`), never in a Rascunho de issue, the Pacote de provas or a file she shares; `esquecer-leituras` deletes it with the read numbers, and `conferir-leituras` lists it for the 30-day check.

Amended 2026-12-19 (issue #241 of spec #225): the thumbnails' impressions and click-through rate are read by day.

- **What is read.** The daily report `channel_reach_basic_a1` of the YouTube Reporting API (`video_thumbnail_impressions` and `video_thumbnail_impressions_ctr` for each Vídeo and day). YouTube makes it only after a reporting job is switched on, so the studio creates that job once when she connects: the one request of the connection that is not a read, it changes nothing on her channel and needs no permission beyond `yt-analytics.readonly`. It is a new kind of number, so the privacy notice changed (`NOTICE_VERSION` 3), and the third service, the YouTube Reporting API, is switched on in her own Google project.
- **Time.** The first report takes up to 48 hours and each is kept by YouTube for 60 days, so she is told on the day she connects that the first numbers take up to two days, and the studio collects the reports whenever she opens the Estúdio, once per session. Reading a report twice never adds it twice, and a day whose report expired before it was collected stays missing.
- **Missing is not zero.** A day with no report is shown as missing, never as a day of zero impressions. The rate over several days is weighted by each day's impressions, a calculation of the studio from the values YouTube returned and labelled as such.
- **Pasting stays.** A click-through rate she pasted stays valid for a Vídeo with no report, with its origin shown, and a read number never replaces it without telling her.
- **Before and after, with no cause.** She can record the day she changed a title or a thumbnail; the days before and after are shown apart, the day itself in neither, each change compared only up to its neighbour. The studio says nothing about the cause: other things change at the same time. The dates are hers, so `esquecer-leituras` keeps them.
- **Where it stays.** In the Vídeo's folder (`alcance-por-dia.json` and `mudancas-de-embalagem.json`), never in a Rascunho de issue, the Pacote de provas or a file she shares; `esquecer-leituras` deletes the read days, and `conferir-leituras` lists the Vídeos whose days are to be collected.
- **Not proved.** The unit of the rate, the form of the date and the error bodies come from the documentation; the maintainer's own connection (#248) proves them.

Amended 2026-12-19 (issue #242 of spec #225): the why is proposed by a persona that only explains what the studio calculated, and it comes with one thing to test.

- **Who proposes it.** The Analista do canal, an Autor, instead of the Diretor. It receives only what the studio's commands calculated (`numeros-para-analise`: the comparison with the channel's median, the retention with its drops and their scenes, the click-through rate when there is one, each number with its origin), so the arithmetic stays in code and no figure is invented.
- **Every figure it names is checked.** `conferir-analise` refuses a figure, a minute or a scene that is not in what it received, and the Diretor shows her nothing that did not pass; an answer that never passes is left out and nothing is recorded. The check proves the figures, never the reasons: a number written in words is refused, so every figure reaches it in digits, a scene named by its words and not its number is the one thing it does not see, and whether a reason is a good one is hers to say.
- **It says what it could not see.** With pasted totals only the answer says that the curve is missing and names no scene; below the 5 measured Vídeos of the format it is marked as a hypothesis from few Vídeos; a Vídeo with no comparison gets no hypothesis.
- **One test, kept with the hypothesis.** The test for the next Vídeo is recorded with her answer, never with a rejection, returned by the history and shown in the next brainstorm as tried or not tried; a Vídeo that tries it says so, on her word.
- **The rest stands.** Her answer to the hypothesis is hers at every Autonomia, a pattern becomes a Kit change only through the Kit learnings and her yes, and the 5 and the 3 do not change.

Amended 2026-12-19 (issue #244 of spec #225): the outliers of her reference channels are not read from YouTube, and the ticket that would have built the reading is closed with that reason.

- **What the spec asked.** A list of reference channels in the Kit, a read of each one's recent public videos, and for each video its views divided by the median of the other videos of the same kind, long or Short, entering the evidence of a topic as its source outlier.
- **Why it is not built.** YouTube's Developer Policies forbid an API client to "access or use API Data to create new or derived data or metrics" (III.E.4.h), and a video's views over its channel's median is one. The one exception is for an audited developer whose analytics use case Google approved through the quota extension request (III.L): each Criadora would have to ask for her own project, and the documents do not say a personal project can be approved ([note](../../raw/research/youtube-api-policies-2026/notes.md), section 3, read 2026-12-18). The ticket's own text says it is closed with that reason when the calculation is not allowed.
- **Where outliers come from.** As before: the vidIQ data she pastes (`ler-outliers`) and what her connected vidIQ answers (#245), each with its origin and its day, and the size of its channel when the data carries it.
- **Nothing of other channels is read or kept.** The services server reads only the channel she connected (`channel==MINE`, `mine=true`), so there is nothing to delete after 30 days (III.E.4.d), and no Kit field lists reference channels.
- **What would reopen it.** Only the maintainer's decision to apply for the exception. What would still bind then: public data of other channels kept 30 calendar days at most and then deleted or refreshed (III.E.4.b, III.E.4.d), no aggregation across content owners (III.E.2.a), a read only through the API and never a scraper or yt-dlp (III.E.6, III.I.14), and no API key shipped with the plugin (III.D.1.d).
- **Not settled by the documents** [unverified]. Whether showing the raw public numbers of a channel's recent videos side by side, with no stored ratio, is allowed: the studio does not do it. Whether the numbers she pastes, or vidIQ's own outlier score, fall outside a clause that speaks of the API client: the pasted path rests on that reading.
- **Costs.** A Criadora with no vidIQ finds and pastes her outliers by hand, and `parcial` stays the usual level of a topic, as the Costs above already say.
