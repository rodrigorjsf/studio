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
- **What is read.** Views at 7 and at 28 days and the average percentage viewed of a published Vídeo, the studio's own calculation none: the figures are the ones Analytics returns, and the Vídeo must be on the channel she connected. The retention curve came with #240 (below); the click-through rate comes with a later ticket.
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
