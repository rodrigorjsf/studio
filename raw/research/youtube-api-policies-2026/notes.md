# What YouTube's API policies allow the studio to store and to calculate

Ticket #226 of spec #225 (Atração for Narrado Projetos). Read on 2026-12-18. The spec reads the Criadora's own channel numbers and wants to calculate outliers from other channels' public data; this note says what Google's documents allow before any of that is built, and what is left to the maintainer's judgment.

## Labels

- **[verified]**: I read the page's own text on 2026-12-18 (`curl` of the address, HTML turned into text, the cited section read in full). Every quotation below is that text.
- **[sourced]**: the document says it, but the thing it describes was not exercised here.
- **[unverified]**: an inference, or something the documents do not say.

## Sources read

Every address was fetched on 2026-12-18. "Page date" is the page's own "Last updated" line; the Google Cloud Help pages carry none.

| Short name | Address | Page date |
|---|---|---|
| ToS | https://developers.google.com/youtube/terms/api-services-terms-of-service | 2026-11-06 |
| Policies | https://developers.google.com/youtube/terms/developer-policies | 2026-11-06 |
| Guide | https://developers.google.com/youtube/terms/developer-policies-guide | 2026-09-14 |
| Derived metrics | https://developers.google.com/youtube/terms/derived-metrics-policy | 2026-09-14 |
| Revision history | https://developers.google.com/youtube/terms/revision-history | 2026-12-15 |
| Branding | https://developers.google.com/youtube/terms/branding-guidelines | 2026-12-15 |
| RMF | https://developers.google.com/youtube/terms/required-minimum-functionality | 2026-12-03 |
| Audits | https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits | 2026-11-23 |
| Data API guide | https://developers.google.com/youtube/v3/getting-started | 2026-12-03 |
| Reporting reports | https://developers.google.com/youtube/reporting/v1/reports | 2026-11-12 |
| Reporting authorization | https://developers.google.com/youtube/reporting/guides/authorization | 2026-11-12 |
| Analytics overview | https://developers.google.com/youtube/analytics | 2026-11-03 |
| Analytics channel reports | https://developers.google.com/youtube/analytics/channel_reports | 2026-12-03 |
| Analytics metrics | https://developers.google.com/youtube/analytics/metrics | 2026-11-16 |
| OAuth 2.0 | https://developers.google.com/identity/protocols/oauth2 | 2026-11-19 |
| User Data Policy | https://developers.google.com/terms/api-services-user-data-policy | 2024-02-15 |
| Cloud Help, Manage App Audience | https://support.google.com/cloud/answer/15549945 | none |
| Cloud Help, Get started with the Google Auth Platform | https://support.google.com/cloud/answer/15544987 | none |
| Cloud Help, Unverified apps | https://support.google.com/cloud/answer/7454865 | none |
| Cloud Help, When is verification not needed | https://support.google.com/cloud/answer/13464323 | none |
| Cloud Help, OAuth App Verification Help Center | https://support.google.com/cloud/answer/13463073 | none |

## How the documents stack

- The Agreement is the ToS, the Policies, the YouTube Guidelines, the credentials, the Google Software Principles and the YouTube Terms; "If there is any contradiction between these Terms of Service and other documents comprising the Agreement ... then these Terms of Service will take precedence" (ToS 2.1 and 2.4, https://developers.google.com/youtube/terms/api-services-terms-of-service#agreement) [verified].
- The Guide is not the law: the RMF page says it "offers insight into how YouTube enforces certain aspects of the API TOS, but it does not replace any existing documents", and the Revision history says "the legal documents themselves are the authoritative source" [verified]. Where the Guide and a clause of the Policies pull apart, the clause is what binds, and the Guide shows how YouTube reads it.
- The Policies number their lists by CSS; the clause numbers below are rebuilt from the page's nested lists, in page order. The page's own cross-references in III.A.2 (it cites "III.A.2.e" for the item that is now d, and "III.A.2.i" for the item that is now h) are one letter ahead of its current list, so each clause is also quoted.
- The 2026-11-30 note ([ideation-data-and-policy.md](../canal-dark/notes/ideation-data-and-policy.md), section 1.3) found the same derived-metrics rule and cited it as "III.E.4"; it is III.E.4.h, with the same words. What is new since that note: the route to an exception in III.L, the Personal mode of Google's OAuth platform, and the revocation and deletion deadlines below.
- Nothing in the ToS, the Policies or the Guide exempts an app for personal use or an owner's own data. The ToS binds "you" and "your API Client(s)" (ToS 1.ii: "a website or software application (including a mobile application) developed by you that accesses, or uses, the YouTube API Services"). Who "develops" the client when the Criadora runs the maintainer's open-source plugin under her own Google Cloud project is not said [unverified]; the safest reading is that each Criadora is bound for the project she creates.

## Answers at a glance

| # | Question | Answer |
|---|---|---|
| 1 | Store her own channel's numbers? | Yes. Analytics and Reporting API data and view statistics may be kept "for as long as is necessary", with a re-check of her authorization every 30 days; every other kind of her data (titles and descriptions) 30 days then delete or refresh. Revoked or unrefreshable: delete (7 days after she revokes in the studio, 30 days after she revokes at Google). |
| 2 | Store other channels' public data? | Only "limited amounts", at most 30 calendar days, then delete or refresh; statistics of another channel never longer. |
| 3 | Calculate a number of its own from other channels' data, and show it? | No, not by default. III.E.4.h forbids a derived metric from API Data. An exception exists only for a developer whose analytics use case Google approved after a quota extension request; the documents do not say a personal one-Criadora project can be approved. |
| 4 | What must the app show or offer her? | A privacy notice she agrees to first, the YouTube Terms link, a way to revoke that revokes at Google and deletes, a way to delete, honest scopes and purposes. Listed for #239 below. |
| 5 | Verification or audit for the read-only scopes? | Not for a Google Cloud project in Personal mode (documented, not exercised). No YouTube compliance audit at the default quota. |

## 1. May an app on her own computer store the numbers of her own channel, for how long, and what must be refreshed or deleted?

**Answer.** Yes. Her channel's numbers are Authorized Data ("API Data that an active user expressly authorizes an API Client to access ... through User Credentials", Policies IV, https://developers.google.com/youtube/terms/developer-policies#iv.-definitions). Where the files sit (her computer) changes nothing in the clauses [verified]. What may be kept, and for how long:

| Kind of data | Rule |
|---|---|
| Authorization token | "as long as is necessary" for the consent granted (III.E.4.a) |
| Data from the Analytics API, data from the Reporting API, statistics such as views | "for as long as is necessary", with a check "every 30 days that it is still authorized by the user" and "that the video has not been deleted" (III.E.4.b) |
| Every other Authorized Data (titles, descriptions and the like) | "no longer than 30 calendar days. After 30 calendar days, the API Client must either delete or refresh the stored data" (III.E.4.c) |
| Her own pasted numbers | not API Data; no clause applies [unverified: the documents never say so, they define API Data as what the API returns] |

**What must be refreshed.**

- Every 30 days the studio must confirm that her authorization still stands and that each Vídeo still exists (III.E.4.b: "the Client must still ensure every 30 days that it is still authorized by the user"; the example adds "The API Client must also verify, every 30 days, that the video has not been deleted"). A local app that did not run for 30 days does the check on its next run.
- Stored data must be "consistent with the current data available" and an app "must display the most updated API Data available ... although API Clients may display historical API Data provided that it is presented accurately in context of time" (III.E.4.e and III.E.4.f). A number shown with its origin and date satisfies that.
- Resource metadata read from the Data API for the ids in a report "must either delete or refresh stored resource metadata from that API after 30 days" (Reporting reports, "Best practices", https://developers.google.com/youtube/reporting/v1/reports#best-practices, which cites III.E.4.b through III.E.4.d). This is narrower than the 30 days the spec feared: it is the metadata, not the numbers of her own channel.
- A backfill report replaces an earlier one: "your application should retrieve the new report and update your stored data to match the revised dataset" (Reporting reports, https://developers.google.com/youtube/reporting/v1/reports#backfill-data).
- Reports can be downloaded for 60 days after they are generated; those with historical data for 30 days (Reporting reports, "Report characteristics", https://developers.google.com/youtube/reporting/v1/reports#report-characteristics). That is a retrieval window, not a storage limit.

**What must be deleted, and when.**

| Event | Deadline | Clause |
|---|---|---|
| She revokes through the studio | revoke the token "right away" at Google, delete "all Authorized Data that was accessed or stored pursuant to that consent" "within 7 calendar days" | III.D.2.c.i, https://developers.google.com/youtube/terms/developer-policies#d.-accessing-youtube-api-services |
| She revokes at https://security.google.com/settings/security/permissions | delete "all API Data related to that user" "within 30 calendar days"; the studio must "periodically reconfirm that its authorization tokens are still valid and delete API Data associated with users whose authorization tokens cannot be refreshed" | III.D.2.c.ii |
| She asks to delete what the studio stored | "as soon as possible and within 7 calendar days" | III.E.4.g, https://developers.google.com/youtube/terms/developer-policies#e.-handling-youtube-data-and-content |
| She deletes her account in the client | the same 7 days | III.E.4.g |
| The studio stops using the API Services | "delete all YouTube API Services (including all API Data) ... in your possession or control" | ToS 24.3, https://developers.google.com/youtube/terms/api-services-terms-of-service#termination |

An authorization can also stop by itself: "The refresh token has not been used for six months", and a project in "Testing" gets a token "expiring in 7 days" (OAuth 2.0, "Refresh token expiration", https://developers.google.com/identity/protocols/oauth2#refresh-token-expiration) [verified]. A token that cannot be refreshed puts its read data under III.D.2.c.ii.

**Not settled.** Whether a number the studio derived from read data (a drop, a median) is "API Data related to that user" for the deletion; the conservative reading deletes it with its source.

## 2. May it store public data of other channels, and for how long?

**Answer.** Yes, but only briefly. Public data read with an API key is Non-Authorized Data ("API Data accessible by an API Client without User Credentials", Policies IV). The rule (Policies III.E.4.d, https://developers.google.com/youtube/terms/developer-policies#e.-handling-youtube-data-and-content):

> "API Clients may temporarily store limited amounts of Non-Authorized Data for as long as is necessary for the purposes of the API Client but not longer than 30 calendar days. ... after 30 calendar days, the API Client must either delete or refresh the stored data."

For statistics it says so again in III.E.4.b: "an API Client must not store statistics retrieved as Non-Authorized Data for more than 30 days. For example, an API Client must not store the subscriber count for a YouTube channel for more than 30 days without authorization from the channel owner."

Other clauses that bound it:

- **Aggregation.** III.E.2.a: "Do not aggregate API Data except that you may only aggregate API Data relating to YouTube channels that are under the same content owner as recognized by YouTube pursuant to content licensing agreement(s)". The documents do not define "aggregate" [unverified]; the Guide's own list of "Acceptable metrics" includes "Total views in a group of videos/channels" and "Top viewed videos/channels sorted by views", which points the other way.
- **Only through the API.** III.E.6: "must not ... directly or indirectly, scrape YouTube Applications"; III.I.14: must not "use any technology other than YouTube API Services to access or retrieve API Data". A reader of other channels cannot be yt-dlp or a page scraper.
- **One key per Criadora.** III.D.1.d: "you must not share or disclose your API Credentials to any other third party ... or embed your API Credentials in open source projects"; III.D.1.c: "exactly one (1) API Project for that API Client". The plugin cannot ship a key; each Criadora makes her own.
- **Quota.** "100 search.list calls, 100 videos.insert calls, and 10,000 units per day combined for all other endpoints" at the default (Audits, https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits; Data API guide, "Quota usage").
- **Longer storage exists only by exception.** An accepted developer may keep "metrics (e.g., views, likes, subs count, comment counts) from statistical endpoints for up to 36 calendar months"; titles, names and descriptions keep the 30 days (Derived metrics, "Data Storage", https://developers.google.com/youtube/terms/derived-metrics-policy#data-storage).

**Not settled.** What counts as "limited amounts". A list of a few reference channels with a few dozen recent videos each is the likely meaning; the documents give no number [unverified].

## 3. May it calculate a number of its own from other channels' data, such as a Vídeo's views divided by that channel's median, and show it to her?

**Answer.** No, not as the studio would run: the Policies forbid it by default, and the exception is not one a personal project can be assumed to get.

**The prohibition.** III.E.4.h, https://developers.google.com/youtube/terms/developer-policies#e.-handling-youtube-data-and-content:

> "Your API Clients must not (i) replace API Data with similar, independently calculated data, or (ii) access or use API Data to create new or derived data or metrics."

Its own example: "you are not permitted to use the number of likes returned in the API Data to calculate other metrics, such as the percentage of total likes that were made through your API Client or a score that factors in likes, total views, or any other API Data." A Vídeo's views divided by the median of a channel's recent Vídeos is a new metric made from API Data. The clause does not distinguish an owner's data from another channel's, so it also reaches the numbers calculated for her own channel (below).

**The exception.** III.L, https://developers.google.com/youtube/terms/developer-policies#l.-additional-policies-on-derived-metrics-and-data-storage: "These policies are only applicable to audited developers with analytics use cases that have explicitly applied for permission to create additional metrics, store statistical data, or both, through the standard quota extension request from (starting June 01, 2026)." The Derived metrics page lists "Custom Channel Scores and Ratios" ("independently calculated averages, sums, or ratios of API Data") among the acceptable metrics, "subject to your acceptance of the amendment to the Developer Policies (select 'Section 5: Use Cases, API Integration, and Feature Implementation' then 'Analytics & Reporting' as your use case)", and adds "Your API Service must reflect an analytics use case on YouTube" (https://developers.google.com/youtube/terms/derived-metrics-policy#acceptable-metrics). The Guide closes the loop: "If you have not applied for this permission and/or your use case has not been approved, don't create derived metrics and/or store data beyond what is permitted in the developer policies" (https://developers.google.com/youtube/terms/developer-policies-guide#additional_policies_for_derived_metrics_and_data_storage). The Revision history dates the exception: added 2026-05-04, storage clarified 2026-06-01 [verified]. The consequence of a breach is "reduction of your API quota, revoking your API keys and their associated privileges, or other actions, including termination of the Google account associated with the API service" (Guide, introduction).

**What the documents do not settle.**

- Whether Google approves a single Criadora's personal project as one of the "audited developers with analytics use cases". The path is a quota extension request, which needs a compliance audit (Audits page); no document describes a personal project in it [unverified].
- Whether the Guide's "Acceptable metrics" lets the plain arithmetic through: "Acceptable metrics are those that use only YouTube API data and combine them via simple mathematical calculations (combine them via addition, subtraction, averages, multiplication, division). These metrics must not incorporate any other external data sources." Its examples are aggregates ("Average daily views in a month", "Number of subscribers gained or lost", "Total views in a group of videos/channels"), and the same Guide lists as "Don't" to "Calculate and assign custom 'scores' to channels based on independently calculated averages or ratios" and to "Gamify channel performance by ranking or tracking views between different channels" (https://developers.google.com/youtube/terms/developer-policies-guide#only_offer_metrics_that_are_available_via_youtubes_api_services). A video's views over a channel median is a ratio of averages. The Guide does not replace the Policies (see above).
- Whether the Diretor reading two raw public numbers side by side and judging them, with no number stored, is the app that "access[es] or use[s] API Data to create new or derived data or metrics". The clause speaks of the API Client; a Criadora who pastes numbers she copied by hand, or who reads vidIQ's own outlier score, is not an API Client act [unverified].

**For #244.** Not allowed as written (a ratio stored and shown). The ticket's own text decides the rest: "If calculating this from other channels' data is not allowed, this ticket is closed with that reason." Outliers stay pasted or come from vidIQ (#245). If the maintainer wants the ratio anyway, the only documented road is the quota extension request with the Analytics & Reporting use case, and each Criadora would have to make it for her own project.

**The same clause on her own channel (for #240 to #243).** The spec has the CLI calculate "the drops, the scene of the Plano at each, the medians and the ratios". By III.E.4.h(ii) these are derived metrics too. The Guide's "Acceptable metrics" is the only support for plain subtraction and averages of her own API data, and it names a ratio-based custom score as what needs the amendment. YouTube returns some comparisons itself: `audienceWatchRatio` and `relativeRetentionPerformance` ("how well a video retains viewers during playbacks in comparison to all YouTube videos of similar length"), on 100 segments, are Analytics API metrics (Analytics metrics, https://developers.google.com/youtube/analytics/metrics) and are API Data as returned. Numbers the studio calculates should be kept to plain differences and aggregates of API-returned values and labeled as the studio's own calculation; III.E.4.h also asks a "clear and prominent disclosure" for data "not based on API Data" shown beside API Data [verified]. How far to go is the maintainer's risk to take: the penalty falls on the Criadora's own project.

## 4. What must the app show or offer her: a privacy notice, a way to revoke, a way to delete?

**Answer.** All three, and more. None of the documents carves out an app a person runs for herself, and Google's own Personal mode page shows that such apps are a case it expects; so the list below is what the documents require of an API Client, applied to the studio's connection [verified for the clauses, unverified for whether they bind a personal one].

**Listed for #239: what the connection must show or offer her.**

Before she authorizes:

1. **Who asks and why.** The product and the reason, in plain words; no hidden purposes (III.D.2.b.i to III.D.2.b.iii; User Data Policy, "Accurately represent your identity and intent", https://developers.google.com/terms/api-services-user-data-policy).
2. **Only the scopes in use.** "only request access to authorization scopes that they currently use ... Do not try to future-proof your access" (III.D.2.a.ii); ask the later ones in context, when a later ticket needs them (III.D.2.a.iii; User Data Policy, "Request the minimum relevant permissions").
3. **A privacy notice she agrees to first**, "prominently displayed and easily accessible ... at all times" (III.A.2, https://developers.google.com/youtube/terms/developer-policies#a.-api-client-terms-of-use-and-privacy-policies; ToS 7). It must: notify her that the client uses YouTube API Services (III.A.2.b); link the Google Privacy Policy http://www.google.com/policies/privacy (III.A.2.c); say what user information, API Data included, it accesses, collects, stores (III.A.2.d) and how it uses, processes and shares it (III.A.2.e); disclose that it stores information on her device (III.A.2.g); say that she can revoke at https://security.google.com/settings/security/permissions (III.A.2.h); say how to reach the owner or developer with questions and complaints (III.A.2.i). Third-party ads and content (III.A.2.f) are disclosed "if it does so": the studio does not.
4. **That the numbers reach Claude.** The numbers she reads are handed to the model that explains them; that is "how the information is shared" (III.A.2.e) and a transfer the User Data Policy allows "only with the user's consent" for a feature visible in the app (https://developers.google.com/terms/api-services-user-data-policy, "Additional Requirements for Specific API Scopes", Limited Use). Whether the two YouTube scopes are Sensitive, which brings those requirements, is shown in Google's Console and not on the pages read [unverified].
5. **A link to YouTube's Terms of Service** (https://www.youtube.com/t/terms) and the statement that using the connection means being bound by them (III.A.1).
6. **The warning screen, in her case.** See answer 5: what she meets depends on whether her project is in Personal mode.
7. **The name of her Google app.** It must not carry "YouTube": "you must never use the YouTube name or any abbreviation, acronym, or variant of the word YouTube, such as YT or You-Tube in conjunction with the overall name of your application" (Branding, https://developers.google.com/youtube/terms/branding-guidelines); Google's setup page lists "YouTube" and "Mobile YouTube app" as unacceptable names (Cloud Help, Get started with the Google Auth Platform).

What the studio must do and offer after:

8. **An easy way to disconnect** that "programmatically revoke[s] that token right away" at Google (https://oauth2.googleapis.com/revoke?token=<REFRESH_TOKEN>, Reporting authorization page) and then deletes "all Authorized Data that was accessed or stored pursuant to that consent" within 7 days (III.D.2.c.i); the studio can do it at once. Her pasted numbers stay.
9. **A way to ask for deletion** of what the studio stored about her channel, with the words that deleting it here "does not, in any way, affect data stored by YouTube" (III.E.4.g).
10. **The 30-day check.** Verify her authorization and that each Vídeo exists every 30 days; delete the read data when the authorization "cannot be refreshed" (III.E.4.b, III.D.2.c.ii). Tell her in plain words that the reading stopped (user story 50).
11. **Each number says where it comes from and when**, and the newest read is the one shown; an older one is marked with its date (III.E.4.f; the ticket's own criterion).
12. **Her read data stays hers.** "must not display or allow access to Authorized Data to anyone other than the authorizing user or agents expressly approved by that user" (III.E.3.b), and it must be protected on disk and in transit (III.E.5). Read numbers do not belong in a Rascunho de issue, the Pacote de provas or any file she shares.
13. **A new use asks again.** A new scope, a new kind of number or a new purpose needs a new notice and her yes (III.E.3.c: "an API Client must prompt users to re-accept its privacy policy if the Client starts to access, collect, or use API Data in a way or for purposes that were not covered").
14. **Never her Google password.** "must not ... obtain, proxy, request, collect, modify, cache, store, or use any information that the user provides ... during authentication processes" (III.D.2.a.i).
15. **YouTube as the source.** "Any API Client page or feature that displays YouTube content – including, without limitation, search results, YouTube videos, channels, playlists, thumbnails, and YouTube players – must make clear to the viewer that YouTube is the source" with YouTube Brand Features (III.F.2.a). A table of numbers is not in that list; a title or thumbnail read from the API would be [unverified for numbers alone].

The ToS 9 notices and the RMF concern uploads, comments and the embedded player; the studio does none of them [verified].

**Not settled.** Whether a privacy notice shipped in the plugin and shown by the Diretor counts as the "published privacy policy" of ToS 7, since ToS 7 says "published" and the User Data Policy asks for a URL only "when your application is made available to the public" [unverified].

## 5. Does a personal app that each Criadora creates for herself need Google's verification or an audit for the read-only scopes?

**Answer.** No audit at the default quota, and no verification if her project is in Personal mode. Both parts are [sourced]: the pages say it, and the connection has not been tried (spec #225 leaves that to the maintainer's own channel, #248).

**Verification (Google's OAuth platform).**

- **Personal mode.** "Projects configured with a user type of Personal limit authorization requests exclusively to the single Google Account that created the application ... Personal mode apps do not require OAuth app verification, are not subject to the OAuth user cap or 7-day test user token expiration, and do not display the unverified app screen" (Cloud Help, Manage App Audience, https://support.google.com/cloud/answer/15549945). "When is verification not needed" repeats it: "If you are the only user of your app, you can create your project and OAuth client in Personal mode using the Personal mode onboarding page" (https://support.google.com/cloud/answer/13464323). The setup page has the steps, from the onboarding page at https://console.cloud.google.com/auth/overview/personal, with "Desktop app" among the client types (https://support.google.com/cloud/answer/15544987).
- **Limits of Personal mode.** "Personal mode is a one-time selection ... once a project is configured with a user type of Personal, it cannot be changed to External or Internal"; an `client_user_mismatch` error appears for any other Google Account; "Other Google Accounts, even if added as Owners or Editors on the same Google Cloud project, cannot authorize the app" (same pages). The pages say nothing about a channel held by a Brand Account, nor about the two YouTube scopes in this mode [unverified]; the maintainer's one real connection (#248) is where this is proved.
- **If Personal mode is not available.** An External project in "Testing" is limited to 100 test users and "Authorizations by a test user will expire seven days from the time of consent", the refresh token included (Manage App Audience; OAuth 2.0). In production without verification, Google shows the unverified app screen and caps the project at "100 new users in total" for its lifetime; a "Limited Audience" app (fewer than 100 users) may go on unverified, "users will be allowed to click through 'unverified app' warning screens" (Unverified apps; When is verification not needed). The pages do not list which scopes are Sensitive ("indicated automatically in the Google Cloud Console", OAuth App Verification Help Center); whether `youtube.readonly` and `yt-analytics.readonly` carry the mark is not on the pages read [unverified].

**Audit (YouTube).** The YouTube API Compliance Audit is asked for quota above the default: "If you would like to request additional quota beyond the default allocation, you must first complete an audit" (Audits). The default is 10,000 units a day and 100 `search.list` calls. A read-only reading of one channel stays far under it; no clause asks for an audit because of a read-only scope [verified]. The audit and the quota extension request are also the door to the derived-metrics exception of answer 3.

## What the documents change in the spec

> **Contradiction:** spec #225 says the app "has to be published on Google's side" because "In 'Testing', Google ends the authorization after 7 days" (Reading the channel), vs Google's Personal mode, whose apps "are not subject to the OAuth user cap or 7-day test user token expiration" and show no unverified app screen (Manage App Audience). The 7 days are true of an External project in Testing (OAuth 2.0, "Refresh token expiration"); a Personal mode project is not in Testing at all. #239's guide for the Criadora can send her to Personal mode and keep the warning-screen text for the fallback.

> **Contradiction:** the Policies forbid creating "new or derived data or metrics" from API Data (III.E.4.h) vs the Guide, which lists "simple mathematical calculations" on API data as "Acceptable metrics" and in the same page forbids custom ratio scores. The Policies bind; the Guide "does not replace any existing documents" (RMF page).

- The spec's Further Notes expect "the documentation mentions refreshing stored resource metadata after 30 days" to bite; it bites only resource metadata and the data of other channels. Her own views, Analytics and Reporting data may be kept "as long as is necessary" with the 30-day re-check.
- Outliers (#244) are not allowed as a stored ratio; the spec's Further Notes already name the fallback: pasted or from vidIQ.
- The studio's arithmetic on her own channel (#240 to #243) sits under the same clause; the exposure is the Criadora's own project, not the plugin.
- One reading does not settle two things the documents leave open: how Google treats a personal project asking for the derived-metrics exception, and whether Personal mode accepts a Brand Account channel and the two scopes.
