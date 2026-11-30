# Every render is watched and heard before it is called ready

Following Lauren Tan's "Prove It Works" (verify the real output, not proxies or self-reports; the judge is never the author; an unrun check is inconclusive), no Vídeo of either kind is called ready from a successful render alone. Before the Criadora sees it, the studio observes the rendered file: it transcribes the render's speech and compares it word by word with the approved script (Narrado) or the Master's transcript (Gravado); measures absolute loudness, peaks, long silences and clipping; extracts a frame per shot at viewing size and checks it against the shot list for the right image, legible text and no blank or placeholder frame; and checks that each insert lands on its Palavra-gatilho. The result is the Pacote de provas, delivered with the Vídeo. When the Criadora has a Gemini API key, Gemini also watches the whole MP4 with its audio as a second opinion from another model family, paid from the Kit's cost ceiling; without one, a Claude Crítico that did not build the Vídeo judges the frames, transcript and measurements alone.

## Consequences

- The default voices (Gemini, Chirp 3 HD) return no word timestamps, so the Narração's timings come from the local faster-whisper pass, which transcribes rather than force-aligns. A sync check measured with the same instrument that placed the inserts cannot fail independently: a spike must show how well whisper aligns to a known script per voice, and the sync check needs an instrument other than the one that produced the timings.

- Every render costs extra minutes of checking, and the Gemini review costs API credit.
- The plugin's tests include deliberately broken renders (silent track, missing shot) to prove each check can fail.
- Automated checks prove a Vídeo correct, not good; taste stays with the Criadora at the render Gate.
