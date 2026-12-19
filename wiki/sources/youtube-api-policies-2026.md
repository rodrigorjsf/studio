---
title: Research — what YouTube's API policies allow the studio to store and to calculate (2026)
type: source
updated: 2026-12-19
sources: [../../raw/research/youtube-api-policies-2026/notes.md]
---

# Research — what YouTube's API policies allow the studio to store and to calculate (2026)

Ticket #226 of spec #225, read on 2026-12-18 from the YouTube API Services Terms of Service, the Developer Policies (page of 2026-11-06), the Developer Policies guide, the derived-metrics page, and the Data, Analytics, Reporting and OAuth pages they point to ([notes](../../raw/research/youtube-api-policies-2026/notes.md)). It settles, before any reading of her channel is built, what the studio may keep and compute.

## Key claims

- Her own channel's Analytics and Reporting data and view statistics may be stored "for as long as is necessary" under her consent, with a re-check every 30 days that she still authorizes it and that each video exists; her other data (titles, descriptions) lasts 30 days, then delete or refresh [verified — Policies III.E.4.a to III.E.4.c].
- Revoking in the studio means revoking the token at Google at once and deleting what was read under it within 7 days; revoking at Google's page means deleting within 30 days; a token that cannot be refreshed puts its data under the same rule [verified — III.D.2.c, III.E.4.g, ToS 24.3].
- Public data of other channels may be kept only in "limited amounts" and for at most 30 calendar days, then deleted or refreshed; statistics of another channel never longer; no aggregation across channels outside one content owner; only through the API, never a scraper; no API key shipped in an open-source plugin [verified — III.E.4.b, III.E.4.d, III.E.2.a, III.E.6, III.I.14, III.D.1.d].
- A number of its own made from API Data, a Vídeo's views over a channel median included, is forbidden by default ("access or use API Data to create new or derived data or metrics", III.E.4.h); it is allowed only to a developer whose analytics use case Google approved through the quota extension request (III.L, derived-metrics page), and the documents do not say a personal one-Criadora project can be approved [verified for the clauses, unverified for approval]. So outliers (#244) stay pasted or come from vidIQ, and ticket #244 was closed on that clause: the services server reads only the channel she connected and the Kit has no list of reference channels (evidence: `plugin/estudio/mcp/youtube-read.mjs`, `tests/mcp-youtube-guards.test.mjs`, ADR 0017 amended).
- The same clause reaches the studio's arithmetic on her own channel (drops, medians, ratios); the Guide's "Acceptable metrics" is the only support for plain differences and aggregates, and it does not replace the Policies [verified].
- The connection must show a privacy notice she agrees to first (what is read, how it is used and shared, that the numbers reach the model, her way to revoke at Google, a contact), the YouTube Terms link, only the scopes in use, an app name without "YouTube"; and it must offer a disconnect that revokes and deletes and a way to ask for deletion; the full list for #239 is in the notes [verified].
- Google's Personal mode apps need no OAuth verification, have no user cap, no 7-day expiry and no unverified-app screen; no YouTube compliance audit is asked at the default quota, which an audit-gated quota extension would raise [sourced — not exercised; whether Personal mode accepts a Brand Account channel and the two YouTube scopes is unverified].

> **Contradiction:** spec #225 says the app "has to be published on Google's side" because in "Testing" Google ends the authorization after 7 days (Reading the channel) vs Personal mode apps "are not subject to the OAuth user cap or 7-day test user token expiration" and show no unverified app screen (Google Cloud Help, Manage App Audience).

> **Contradiction:** the Developer Policies forbid creating "new or derived data or metrics" from API Data (III.E.4.h) vs the Developer Policies guide, which lists "simple mathematical calculations" on API data as "Acceptable metrics" and, on the same page, forbids custom scores from ratios. The Policies bind; the Guide "does not replace any existing documents".

Builds on the derived-metrics finding of the [canal dark research](canal-dark-research.md) (2026-11-30, section 1.3 of its ideation note), which cited the clause as III.E.4.

Used by: [canal dark production](../concepts/canal-dark-production.md) (the reading of her own channel is built, the outliers of other channels are not, by design), tickets #239, #240, #241 and #244 of spec #225.
