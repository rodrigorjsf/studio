# Ideation data, fact sources, YouTube monetization policy and packaging guidance (canal dark)

Research date: 2026-11-30. Every URL below was accessed on 2026-11-30 unless stated otherwise.

## Labels

- **[verified]**: I read the raw primary-source text myself, by curl of the page and text extraction, a raw GitHub file, or a live API call.
- **[sourced]**: the text comes from a primary-source page, but I read it through a summarizing fetch or search tool. The wording is a summary.
- **[unverified]**: a search snippet, a third-party claim, an inference, or my own design proposal. Check it before building on it.

---

## 0. Brief premises that changed (read first)

| Premise in the brief | What the primary source says on 2026-11-30 | Label |
|---|---|---|
| `search.list` costs 100 units | Since 2026-06-01, `search.list` has its **own quota bucket: 100 calls/day, 1 unit per call**. All other methods share a separate 10,000-unit/day bucket. | [verified] https://developers.google.com/youtube/v3/determine_quota_cost (page "Last updated 2026-11-12"); https://developers.google.com/youtube/v3/revision_history (entry "June 1, 2026") |
| YPP = 1,000 subs + 4,000 watch hours in 12 months, or 10M Shorts views in 90 days | True today. **From 2027-02-01, new applicants need 1,000 subs + 8,000 qualified watch hours in 365 days, or 20M qualified Shorts views in 90 days.** Channels already in YPP are not affected. | [verified] https://support.google.com/youtube/answer/72851?hl=en ; https://support.google.com/youtube/answer/12843009?hl=en |
| Lower tier = 500 subs etc. | 500 subs **+ 3 valid public uploads in the last 90 days** + (3,000 qualified watch hours in 12 months **or** 3M qualified Shorts views in 90 days). This tier unlocks fan funding and Shopping, not ad revenue. It is unchanged in the 2027 update. | [verified] https://support.google.com/youtube/answer/13429240?hl=en ; https://support.google.com/youtube/answer/12843009?hl=en |
| "Inauthentic content" policy (renamed from "repetitious content", July 2025) | The rename is real, but "Inauthentic content" **is no longer a section heading** on the live policy page. The page now has: **Generic or Repetitive Content**, **Reused content**, **Unsatisfying or Off-putting Content**, and **AI Personas Related to Sensitive Topics**. The word "inauthentic" survives only in the 2025-07-15 changelog note. I did not find when the page was restructured. | [verified] https://support.google.com/youtube/answer/1311392?hl=en ; restructure date [unverified] (not in https://support.google.com/youtube/answer/10008196) |
| "Altered or synthetic content" toggle | The help page is now titled **"Disclosing use of GenAI content"**. The Studio field is **"AI use"** (Yes/No) under **Attributes**. The API field is still `status.containsSyntheticMedia`. | [verified] https://support.google.com/youtube/answer/14328491?hl=en ; https://developers.google.com/youtube/v3/docs/videos |
| Views | Since Aug 2026, public views count **from the first frame**, autoplay included. From 2026-11-16, they also include TV **co-views**. YPP thresholds use "qualified" (engaged) metrics, not public view counts. | [verified] https://developers.google.com/youtube/v3/revision_history (entries "August 27, 2026" and "November 16, 2026") |
| pytrends | The GitHub repository is **archived**. The last PyPI release is 4.9.2, uploaded 2023-04-13. | [verified] GitHub API `repos/GeneralMills/pytrends` (`"archived": true`); https://pypi.org/pypi/pytrends/json |
| Google Trends official API | Still **alpha with limited access**, by application. | [sourced] https://developers.google.com/search/apis/trends |
| Chronicling America API | The legacy `chroniclingamerica.loc.gov` API is retired. Access now goes **only** through the loc.gov JSON API. | [sourced] (search summary of loc.gov pages; loc.gov returned HTTP 403 to my fetches) |
| (implied assumption, not in the brief) An API-based outlier tool is unrestricted | The Developer Policies **forbid using API Data "to create new or derived data or metrics"** and limit storage of non-authorized statistics to **30 days**. An outlier score computed from API data is a derived metric. See §1.3. | [verified] https://developers.google.com/youtube/terms/developer-policies (page "Last updated 2026-11-06") |

---

## 1. Data access for ideation

### 1.1 YouTube Data API v3: quota and calls an outlier finder needs

**Quota model (granular buckets since 2026-06-01)**

- Default allocation: "100 search.list calls, 100 videos.insert calls, and 10,000 units per day combined for all other endpoints". [verified] https://developers.google.com/youtube/v3/determine_quota_cost
- "Daily quotas reset at midnight Pacific Time (PT)." Every request costs at least 1 point, invalid requests included. [verified] same page.
- "The search.list and videos.insert methods have their own quota buckets. Each of these methods has a default daily limit of 100 per day. The quota cost is 1 per call." Each additional page of results costs again. [verified] same page.
- Extra quota: request it through the "Quota extension request form". [sourced] https://developers.google.com/youtube/v3/getting-started

| Method | Cost | Use in ideation | Label |
|---|---|---|---|
| `search.list` | 1 call from the 100/day Search bucket | Find candidate videos: `q`, `type=video`, `publishedAfter` (RFC 3339), `order=viewCount`, `videoDuration` (`short` < 4 min, `medium` 4–20 min, `long` > 20 min), `regionCode`, `relevanceLanguage`, `maxResults` 0–50 (default 5) | [verified] https://developers.google.com/youtube/v3/docs/search/list |
| `videos.list` | 1 unit | Statistics, duration and `publishedAt` for up to a page of IDs | [verified] cost; max IDs per call not stated on the page [unverified] |
| `videos.batchGetStats` (new 2026-06-03) | 1 unit, **own bucket, 10,000/day default** | Bulk `viewCount`, `likeCount`, `commentCount`, `snippet.publishTime`, `contentDetails.duration`. "Authentication is required ... against non-public videos, but is not required for public videos." | [verified] cost and auth: https://developers.google.com/youtube/v3/docs/videos/batchGetStats and revision history; field list [sourced] |
| `channels.list` | 1 unit | `forHandle` lookup, `statistics.subscriberCount` ("rounded down to three significant figures"), `statistics.videoCount`, `contentDetails.relatedPlaylists.uploads` ("The ID of the playlist that contains the channel's uploaded videos") | [verified] https://developers.google.com/youtube/v3/docs/channels ; `forHandle`: https://developers.google.com/youtube/v3/docs/channels/list |
| `playlistItems.list` | 1 unit | A channel's recent uploads, through its uploads playlist | [verified] cost |
| `captions.list` | 50 units | List caption tracks | [verified] cost |
| `captions.download` | 200 units | **Not usable on competitors' videos**: "This method requires the user to have permission to edit the video." It needs OAuth. | [verified] https://developers.google.com/youtube/v3/docs/captions/download |

Search caveats, all [verified] on the `search.list` page:

- `totalResults` "is an approximation", with a maximum of 1,000,000.
- With `channelId` + `type=video`, results "are constrained to a maximum of 500 videos".
- `order=date` relies on the search index. Google says: "To reliably retrieve a channel's most recently uploaded videos, do not use search.list" and use the uploads playlist instead.

Note: `mostPopular` chart content changed on 2025-07-21. It now reflects the Trending Music, Movies and Gaming charts, because the Trending page was removed. [verified] revision history, entry "July 10, 2025".

**Daily budget for one niche scan (my estimate)** [unverified, my arithmetic on the verified costs]:

- 10 queries × 2 pages = 20 search calls (of 100).
- About 1,000 video IDs → about 20 `videos.list`/`batchGetStats` calls.
- About 300 channels → about 6 `channels.list` calls (by ID, batched) + about 300 `playlistItems.list` calls (1 per channel).
- The 20 and 6 call counts assume 50 IDs per call. That limit is not stated on the pages I read [unverified].
- Total: about 330 units of the 10,000.
- The binding constraint is the 100 search calls/day, not units.

**API key steps** [sourced] https://developers.google.com/youtube/registering_an_application:

1. Create or select a project in the Google Cloud console (console.cloud.google.com).
2. Open the API Library and enable **YouTube Data API v3**.
3. On the Credentials page (console.cloud.google.com/apis/credentials), select **Create credentials > API key**.
4. **Restrict the key**: application restriction plus API restriction to YouTube Data API v3.

An API key is the right credential for public-data reads. OAuth is only for writes and private data. Google says: "Use an API key for requests that only retrieve public data, such as public video metadata or search results."

### 1.2 Fields that changed meaning in 2026 (outlier-score confounders)

- `viewCount` "counts views the moment a video begins to play (includes autoplay, hold the pointer over, and click/tap to play)". It "includes co-views when multiple people watch together on a television screen". [verified] https://developers.google.com/youtube/v3/docs/videos
- Consequence [unverified inference]: views for videos published before about 2026-08 and after are counted differently. A cross-period baseline is biased. Compare like-for-like windows.
- Shorts views have counted plays and replays with no minimum watch time since 2025-03-31. [verified] revision history, entry "March 26, 2025".
- `subscriberCount` is rounded down to 3 significant figures, and hidden when `hiddenSubscriberCount=true`. Do not use views/subscriber ratios on small channels without that caveat. [verified] channels resource page.

### 1.3 Terms that constrain an API-based outlier finder and a stored history

Quoted from the YouTube API Services Developer Policies (https://developers.google.com/youtube/terms/developer-policies, "Last updated 2026-11-06 UTC"), [verified]:

- **Derived metrics (III.E.4):** "Your API Clients must not (i) replace API Data with similar, independently calculated data, or (ii) access or use API Data to create new or derived data or metrics." The page's own example: "you are not permitted to use the number of likes returned in the API Data to calculate other metrics, such as ... a score that factors in likes, total views, or any other API Data."
- **Storage of public (Non-Authorized) statistics:**
  - "an API Client must not store statistics retrieved as Non-Authorized Data for more than 30 days. For example, an API Client must not store the subscriber count for a YouTube channel for more than 30 days without authorization from the channel owner."
  - Other Non-Authorized Data: "may temporarily store limited amounts ... but not longer than 30 calendar days ... after 30 calendar days, the API Client must either delete or refresh the stored data."
  - "Non-Authorized Data" means "API Data accessible by an API Client without User Credentials".
- **Aggregation ("Data Aggregation"; section number III.E.2 [sourced]):**
  - "Do not aggregate API Data except that you may only aggregate API Data relating to YouTube channels that are under the same content owner".
  - Also: "Do not aggregate API Data or otherwise use API Data or YouTube API Services to gain insights into YouTube's usage, revenue, or any other aspects of YouTube's business."
- **Scraping ("Scraping"; section number III.E.6 [sourced]):** "You and your API Clients must not ... directly or indirectly, scrape YouTube Applications ... or obtain scraped YouTube data or content."

From the companion "Developer Policies guide" (https://developers.google.com/youtube/terms/developer-policies-guide, "Last updated 2026-09-14"), [verified]:

- "Additional policies for derived metrics and data storage: These policies are only applicable to audited developers with analytics use cases that have explicitly applied for permission to create additional metrics and/or store statistical data through the standard quota extension request from (starting June 01, 2026). If you have not applied for this permission and/or your use case has not been approved, don't create derived metrics and/or store data beyond what is permitted in the developer policies."

**Design consequences** [unverified: my reading, framed as requirements]:

- **R-API-1:** An outlier multiplier (views ÷ channel baseline) or a VPH computed from API data is a "derived metric".
  - A computed multiplier is clean on neither path. On the API path it hits the derived-metrics clause. On the keyless path it hits the ToS automated-access clause (§1.4). Which path to take is the user's decision.
  - On an unaudited key, the candidate shapes are these:
  - (a) Show only raw API numbers (views, publish date, channel recent views). The human or the LLM judges "this is far above the channel's usual" in context, with no persisted score.
  - (b) Apply for the audited derived-metrics permission through the quota extension form.
  - (c) Take the multiplier from a tool the user already licenses (vidIQ in the browser) and record it by hand as the user's own note.
- **R-API-2:** The 30-day delete-or-refresh rule covers **all** Non-Authorized API Data fetched through the API: statistics, but also titles, IDs and other metadata. It is not limited to statistics.
  - Anything fetched through the API carries a fetch date and falls under the 30-day rule.
  - The durable history holds **our own facts** (our video titles, our sources, our publish dates) plus reference URLs that the human entered by hand.

### 1.4 Keyless path: yt-dlp and youtube-transcript-api

**YouTube Terms of Service (US, "Effective as of December 15, 2023")** [verified] https://www.youtube.com/t/terms?hl=en. Users may not:

- "access the Service using any automated means (such as robots, botnets or scrapers) except (a) in the case of public search engines, in accordance with YouTube's robots.txt file; or (b) with YouTube's prior written permission".
- "access, reproduce, download ... any part of the Service or any Content except: (a) as expressly authorized by the Service; or (b) with prior written permission from YouTube".

The pt-BR rendering served to a Brazilian IP shows "Em vigor a partir de 5 de janeiro de 2022" [sourced]. The ToS version depends on region.

Both tools below are automated, non-API access. Under the ToS text above they are not an authorized channel.

**yt-dlp** (latest release `2026.11.23`, published 2026-11-23) [verified] GitHub releases API; README https://github.com/yt-dlp/yt-dlp/blob/master/README.md:

- Search prefix `ytsearch:` (supportedsites: "youtube:search ... 'ytsearch:' prefix"). [verified] The `ytsearchN:` count syntax is not restated in what I read [unverified].
- `--flat-playlist`: "Do not extract a playlist's URL result entries; some entry metadata may be missing". [verified] Which fields are present in flat mode is not documented [unverified].
- The `youtubetab` extractor arg `approximate_date`: "Extract approximate `upload_date` and `timestamp` in flat-playlist." [verified]
- Metadata fields include:
  - `view_count`
  - `channel_follower_count`
  - `upload_date` (YYYYMMDD UTC)
  - `timestamp` ("UNIX timestamp of the moment the video became available")
  - `duration`
  - `-j`/`-J` JSON output

  [verified] README "output template" section. Parse `-J`/`--print`, not stdout: the README says stdout format "may change".
- Full YouTube support now needs `yt-dlp-ejs` plus a JavaScript runtime (deno recommended; node, bun or QuickJS also work). [verified] README "Dependencies".
- Rate limit, from the official wiki (https://github.com/yt-dlp/yt-dlp/wiki/Extractors): "With the default yt-dlp settings, the rate limit for guest sessions is ~300 videos/hour (~1000 webpage/player requests per hour). For accounts, it is ~2000 videos/hour". The overflow error is "This content isn't available, try again later". The wiki recommends "a delay of around 5-10 seconds between downloads with `-t sleep`". [verified]
- `-t sleep` preset = `--sleep-subtitles 5 --sleep-requests 0.75 --sleep-interval 10 --max-sleep-interval 20`. [verified] README.
- PO Token: "YouTube is gradually enforcing the use of a 'PO Token' ... yt-dlp cannot generate them". The wiki also warns: "By using your account with yt-dlp, you run the risk of it being banned". [verified] wiki.

**youtube-transcript-api** (latest `v1.2.5`, 2026-11-05) [verified] GitHub releases API; README https://github.com/jdepoix/youtube-transcript-api:

- "This code uses an undocumented part of the YouTube API, which is called by the YouTube web-client". [verified]
- "YouTube has started blocking most IPs that are known to belong to cloud providers ... you will most likely run into `RequestBlocked` or `IpBlocked` exceptions ... Same can happen to the IP of your self-hosted solution, if you are doing too many requests." The README's workaround is rotating residential proxies. [verified]
- **R-KEYLESS-1** [unverified, design]: if the pipeline reads competitor transcripts at all, keep it to single, human-triggered lookups at low rate. The brief's own direction (original research instead of rewriting a competitor transcript) removes most of the need.

### 1.5 Trend signals

- **Google Trends API (official):** "we're now accepting applications for alpha testers" ... "we can't open the API for everyone yet". [sourced] https://developers.google.com/search/apis/trends
  - Coverage: a rolling 5-year window, with daily, weekly, monthly or yearly aggregation and region breakdowns.
  - The page does not mention a YouTube Search property. [sourced]
  - Announced July 2025: https://developers.google.com/search/blog/2025/07/trends-api [sourced]
- **pytrends:** archived; README says "Unofficial API for Google Trends ... Only good until Google changes their backend again". [verified] https://github.com/GeneralMills/pytrends
- **Wikimedia Pageviews API (no key; useful keyless demand proxy for evergreen history and science topics):**
  - Per-article monthly or daily views from 2015-07-01 onward.
  - Tested live: `GET https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/pt.wikipedia/all-access/user/Naufr%C3%A1gio_do_RMS_Titanic/monthly/20251101/20261031` → HTTP 200, e.g. 13,513 views in Oct 2026. [verified]
  - Docs: https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html [verified]
- **Wikipedia "On this day" feed (anniversary hooks for history niches):** `GET https://pt.wikipedia.org/api/rest_v1/feed/onthisday/events/MM/DD` → HTTP 200 with events, year and linked pages. [verified live call]

### 1.6 vidIQ, TubeBuddy, 1of10, ViewStats

- **vidIQ Outlier Score:** "measures a video's performance relative to the average performance of other videos on the same channel" ... "compares the video's view count to the channel's average views within a similar timeframe". Worked example: 10,000 views on a channel that averages 1,000 = 10x. No exact window or formula is published. [sourced] https://support.vidiq.com/en/articles/9660010-uncover-top-performers-outliers
- **vidIQ VPH:** "Views Per Hour (VPH) aka view velocity". vidIQ gives no formula or window, and notes "VPH updates over time". [sourced] https://support.vidiq.com/en/articles/108672-what-is-vph-views-per-hour
- **Public API:** I found **no official public API** for vidIQ, TubeBuddy, 1of10 or ViewStats. Claims of absence come only from competitors (OutlierKit) and from unofficial scrapers. [unverified: absence not confirmed on the vendors' own sites]

### 1.7 What an outlier finder must compute (design proposal, not sourced)

[unverified: my design. It is subject to R-API-1 when fed from API data.]

1. **Candidate set:**
   - Niche queries (PT and EN), `type=video`, `publishedAfter = now − 365 d`, `order=viewCount`, `videoDuration=long|medium`, with `regionCode`/`relevanceLanguage` set.
   - Keep videos with views ≥ V_min (the case study uses 1M).
2. **Faceless filter:** this cannot be done from metadata alone. Use the human or LLM on thumbnails and titles, or channel-level tags in the Projeto.
3. **Channel baseline:**
   - Median views of the channel's last N uploads (N = 15–30). Use the uploads playlist, not search.
   - Exclude the candidate and anything younger than 7 days (views still accruing).
   - Prefer the median over vidIQ's average, because one hit inflates an average.
4. **Outlier multiplier** = candidate views ÷ baseline median. Flag at ≥ 5x, rank by multiplier, report ≥ 10x.
5. **Age-normalized velocity:**
   - `VPH_lifetime = views / hours_since_publish`.
   - Prefer a **delta VPH** between two snapshots (views_t2 − views_t1) / (t2 − t1). It shows current heat, and snapshots expire after 30 days anyway (R-API-2).
6. **Channel-size context:**
   - Views ÷ subscriberCount, as a "small channel breakout" signal.
   - Remember subs are rounded to 3 significant figures, and hidden subs are null.
7. **Confounders to correct or flag:**
   - The view-count definition change (Aug and Nov 2026).
   - Shorts vs long-form (count each against its own format's baseline).
   - Channels with fewer than N uploads.
   - Videos younger than about 72 h.
8. **Output to ideation (per sub-niche, top 10–20):**
   - Title, channel, publish date, views, multiplier, VPH, duration, and a URL.
   - The topic and angle extracted by the LLM.
   - Never the competitor's script: the output feeds *topic and angle selection*, then §2 research.

---

## 2. Fact sources for original, cited scripts

| Source | Access / auth | Limits | Text licence and reuse | Niche fit | Label |
|---|---|---|---|---|---|
| **Wikipedia (EN + PT) via REST** `/api/rest_v1/page/summary/{title}`, `/page/html/{title}`, `/feed/onthisday/...` | No key. **A User-Agent with contact info is required.** Format: `<client>/<version> (<contact>) <lib>/<version>` | 2026 limits per minute: unidentified (IP only) **10 req/min**; compliant User-Agent, unauthenticated **200 req/min**; authenticated higher. "limit the number of concurrent requests to 3 or fewer". | Text **CC BY-SA 4.0** (and GFDL). Reuse needs (a) a hyperlink or URL to the page, (b) a stable alternative copy, or (c) a list of authors, plus a licence notice linking https://creativecommons.org/licenses/by-sa/4.0/. Media files have their own licences. | Every niche: entry point, dates, names, the article's own reference list (follow it to primary sources) | [verified] https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits ; https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy ; https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use ; https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content ; live call to pt REST summary → 200, fields include `revision`, `timestamp`, `wikibase_item` |
| **Wikidata SPARQL** `https://query.wikidata.org/sparql` | No key. User-Agent required. | Hard 60 s query deadline. Per client (UA+IP): 60 s of processing per 60 s, and 30 error queries per minute. HTTP 429 carries `Retry-After`. Ignoring 429s can bring a temporary ban. | Structured data **CC0**: no attribution required | Exact dates, death tolls, coordinates, dimensions, astronomical quantities (mass, distance), with per-statement references | [verified] https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual ; https://www.wikidata.org/wiki/Wikidata:Licensing |
| **OpenAlex** (papers) | Works with no key. A **free key** "raises your daily budget 10×" and is "required for cursor paging past the first page". A free account = **$1/day** budget. | 10 req/s without a key, 30 req/s with a free key. 429 when you exceed the budget or the rate. The rate was 100 req/s before 2026-06-27. | Data **CC0** | Science and space and any topic with literature; citation counts help pick authoritative papers | [verified] https://help.openalex.org/api/authentication/ (the keyless budget "$0.10/day" is my inference from "10×" [unverified]) |
| **Semantic Scholar Academic Graph** | Most endpoints need no key, limited to "1000 requests per second shared among all unauthenticated users". With a key: "introductory rate limit ... 1 RPS". | as stated | API License Agreement (last updated 2023-05-17); paper metadata and abstracts are subject to it | Same as OpenAlex; TLDRs and abstracts for scripting | [verified] https://www.semanticscholar.org/product/api ; https://www.semanticscholar.org/product/api/license |
| **Internet Archive Scholar** | Web full-text search with Lucene syntax. Metadata comes from fatcat. | A JSON API was not confirmed: the search URL redirected (302) to HTML in my test. | Per item | Digitized old journals and conference papers, "digitized pages about a topic from specific years" | [verified] https://scholar.archive.org/about ; https://scholar.archive.org/help ; API [unverified] |
| **Open Library** | No key. Identify with a User-Agent + email. | Non-identified 1 req/s; identified 3 req/s. "Please Do Not: Scrape HTML pages". Bulk use goes through the monthly dumps. | Catalogue data (licence page not read) | Find books to cite, editions, ISBNs, borrowable scans | [verified] https://openlibrary.org/developers/api |
| **NASA ADS** (astro literature) | **Token required**: `Authorization: Bearer <token>`, generated in the ADS user settings | Per-endpoint daily limit advertised in headers, e.g. `X-RateLimit-Limit: 5000`; resets at midnight UTC | Bibliographic metadata | Space niche: the primary papers behind "curiosidades do universo" claims | [verified] https://github.com/adsabs/adsabs-dev-api (README) |
| **api.nasa.gov** (APOD, etc.) | `DEMO_KEY` or a free key | Free key 1,000 req/hour. DEMO_KEY 30 req/hour and 50 req/day per IP. | — | Space niche: images of the day, mission data | [verified] https://api.nasa.gov/assets/html/authentication.html |
| **NASA Image and Video Library** `https://images-api.nasa.gov/search` | No key | — | NASA content "generally [is] not subject to copyright in the United States". "NASA should be acknowledged as the source". Use must not imply endorsement. **The NASA insignia and logotype are protected.** Third-party images are marked as copyrighted. | Space niche b-roll and stills, with a credit line | [verified] live call → 200, fields `title`, `date_created`, `description`, `center`, `nasa_id`; https://www.nasa.gov/nasa-brand-center/images-and-media/ |
| **Library of Congress, Chronicling America** (US historic newspapers) via the loc.gov JSON API | No key or authentication ("accessible to the public with no API key or authentication required") | "Search queries with more than 100,000 results are too big for the loc.gov API." Rate limits apply. The search summary gives **20 req/min with a 1-hour block** on excess, plus possible 429s or CAPTCHA. | LoC notebooks: "free to use and reuse without restriction" (the notebooks). Newspaper page rights need a per-item check. | History and tragedies niche: contemporary newspaper accounts (e.g., Titanic 1912), with quotes and dates for citations | [verified] https://libraryofcongress.github.io/data-exploration/loc.gov%20JSON%20API/Chronicling_America/README.html ; 20 req/min [sourced] (https://www.loc.gov/apis/json-and-yaml/working-within-limits/ returned 403 to curl and WebFetch) |
| **Hemeroteca Digital Brasileira** (Fundação Biblioteca Nacional) `https://memoria.bn.gov.br/hdb/periodico.aspx` | Web UI only. **No public API found.** | FBN suspended access preventively over a PHP vulnerability alert. On **2026-10-23** FBN announced Hemeroteca access was "restabelecido", with the full online collection to be restored "de forma gradual". On 2026-10-22, 20 FBN open-data sets were temporarily offline on the federal portal. | Per item (public-domain status depends on date; not researched) | Brazilian tragedies and history: period Brazilian newspapers (which titles are online again was not checked [unverified]) | [verified] https://www.gov.br/bn/pt-br/central-de-conteudos/noticias/aos-usuarios-da-hemeroteca-digital-brasileira-3 ; https://www.gov.br/bn/pt-br/central-de-conteudos/noticias/aviso-de-indisponibilidade-temporaria-de-dados-abertos-fbn ; API absence [unverified] |
| **Google Books API** `volumes?q=` | API key (or OAuth) for public data; key steps match §1.1 | Default daily quota not shown on the page I read | Metadata and snippets; book text stays the publisher's | Locate books and page numbers to cite; `filter=free-ebook` for public-domain scans | [verified] https://developers.google.com/books/docs/v1/using ; quota [unverified] |
| **The Guardian Open Platform** (news archive; start year not read [unverified]) | Free developer key | 1 call/s, 500 calls/day, article text included, **non-commercial only**. A monetized channel needs the commercial tier. | Guardian terms | Modern-era events | [verified] https://open-platform.theguardian.com/access/ |
| NYT Archive / Article Search API | Key | Not read: the page is JS-rendered | — | — | [unverified] |

**Citation and quoting requirements for the script pipeline** [unverified: design derived from the licences above]:

- **R-SRC-1:** Every factual claim in a script carries a source record: URL, title, publisher, access date, and for Wikipedia the `revision` ID returned by the REST summary.
- **R-SRC-2:** Paraphrase facts. Facts and CC0 Wikidata values need no attribution.
  - Any verbatim Wikipedia passage read on air, or shown on screen, triggers CC BY-SA attribution: a hyperlink or URL plus a licence notice in the video description.
  - Copying long Wikipedia passages also runs into the Reused-content line "readings of other materials you did not originally create" (§3.3).
- **R-SRC-3:** Prefer the primary source behind a Wikipedia statement (newspaper page, paper, NASA release). Wikipedia is the map, not the citation.
- **R-SRC-4:** Images: NASA requires a credit line and no endorsement, and no NASA logo. Wikimedia Commons uses a per-file licence, read from the file page.

---

## 3. YouTube monetization policy as production requirements

### 3.1 Eligibility thresholds

[verified] https://support.google.com/youtube/answer/72851?hl=en ; https://support.google.com/youtube/answer/13429240?hl=en ; https://support.google.com/youtube/answer/12843009?hl=en

| Tier | Until 2027-01-31 | From 2027-02-01 (new applicants) |
|---|---|---|
| Ads + Premium revenue | 1,000 subs + (4,000 qualified watch hours / 12 months **or** 10M qualified Shorts views / 90 days) | 1,000 subs + (**8,000** qualified watch hours / 365 days **or** **20M** qualified Shorts views / 90 days) |
| Fan funding, Shopping ("expanded YPP") | 500 subs + 3 valid public uploads / 90 days + (3,000 qualified watch hours / 12 months **or** 3M qualified Shorts views / 90 days) | unchanged |
| Staying active (YPP) | Current rule: may lose monetization after "6 months or more" with no upload or post | Active = 1,000 qualified watch hours / 365 days, **or** 1M qualified Shorts views / 90 days, **or** **2 long-form videos or 5 Shorts uploaded every 90 days** |
| Shorts Creator Pool earnings | — | Must "maintain 10M qualified Shorts views over the last 90 days" to earn each month; missing it does not remove the channel from YPP |

Other requirements:

- No active Community Guidelines strikes.
- 2-Step Verification on.
- Advanced features access.
- One AdSense for YouTube account.
- Brazil is on the expanded-YPP country list.
- Review "typically in about 1 month".
- After a rejection, appeal within 21 days, or re-apply after 30 days (90 days after a repeat rejection).
- Watch hours from Shorts in the Shorts Feed do not count toward the watch-hour threshold.

Production requirements:

- **R-YPP-1:** Cadence ≥ 2 long-form videos per 90 days. This meets one of the three alternative 2027 activity conditions without relying on watch hours or Shorts views; the real cadence will be higher.
- **R-YPP-2:** Long-form public videos are the watch-hour engine. Count only public long-form in the progress tracker.

### 3.2 What reviewers look at (channel review)

[verified] https://support.google.com/youtube/answer/1311392?hl=en, section "What we check when we review your channel". Your content is expected to:

- "Be your original creation. If you borrow content from someone else, you need to change it significantly to make it your own."
- "Not be mass-produced, generic, repetitive, or manipulative. It should be made for the enjoyment or education of viewers, rather than for the sole purpose of getting views."

Reviewers "may focus on your channel's":

- Main theme
- Most viewed videos
- Newest videos
- Biggest proportion of watch time
- Video metadata (including titles, thumbnails, and descriptions)
- Channel's "About" section

The YPP page adds: "Our automated systems and human reviewers will review your channel as a whole". [verified] answer/72851.

Production requirements:

- **R-REV-1:** The channel "About" text states the editorial premise and the research method, e.g. "every episode is researched from primary sources listed in the description".
- **R-REV-2:** The metadata check runs on every upload: title, thumbnail and description match the video's actual content (see §3.6).
- **R-REV-3:** Before applying to YPP, audit the 6 surfaces above: top-viewed, newest, and highest-watch-time videos against §3.3–3.5.

### 3.3 Policy text (live headings) and pipeline checks

All quotes are [verified] from https://support.google.com/youtube/answer/1311392?hl=en.

**Changelog note, July 15, 2025:** "We're making a minor update to our 'repetitious content' policy to better clarify this includes content that is repetitive or mass-produced. We are also renaming this policy from 'repetitious content' to 'inauthentic content.' ... There is no change to our reused content policy".

TeamYouTube Q&A (Sarah, TeamYouTube, July 2025) [verified] https://support.google.com/youtube/blog/356734251?hl=en:

- "we're not introducing a new YPP policy".
- "These guidelines apply regardless of how the content was made."
- "channels that use AI in their content remain eligible to monetize ... creators are required to disclose when their realistic content is altered or synthetic."
- Examples of "mass-produced" content: "A channel that uploads narrated stories with only superficial differences between them" and "A channel that uploads slideshows that all have the same narration".

**(a) Generic or Repetitive Content**

- Definition: "content that looks like it's made with a template, or that may feel repetitive to viewers after watching several videos in a row from the same channel" ... "the substance of each video should be materially varied and deliver creative, educational, or other value."
- Allowed: "Same intro and outro for your videos, but the bulk of your content is different". Also "Similar content, like a series ... but in which each video has a distinct storyline, focus, or concept".
- Not allowed:
  - "Similar or repetitive content with low educational value, commentary, narratives, or minimal variation across videos".
  - "Videos where characters are put in the same situation over and over again with the same outcome".
  - "Image slideshows, templated storylines, or scrolling text with minimal or no narrative, commentary, or educational value".
  - "AI-generated content made with generic or unoriginal templates giving the impression of mass production without adding the creator's original, authentic insights or perspective".

**(b) Reused content**

- Definition: "channels that repurpose content that's already on YouTube or another online source without adding significant original commentary, substantive modifications, or educational or entertainment value." It is also known as "duplicative or scraped content (taking unique or original content from other websites and publishing it as your own)."
- "applies to your channel as a whole ... if we cannot clearly tell that you made the content, monetization may be removed from your entire channel."
- "This policy applies even if you have permission from the original creator." It is "not based on copyright, permission, or fair use."
- Not allowed, among others:
  - "Content uploaded many times by other creators".
  - "Content downloaded or copied from another online source without any substantive modifications".
  - "Content that exclusively features readings of other materials you did not originally create, like text from websites or news feeds".

**(c) Unsatisfying or Off-putting Content**

- Definition: "content that relies heavily on emotionally manipulative formulas, mimics existing formats or stories to a degree that the videos feel interchangeable, or appears designed to shock or surprise viewers for the sole purpose of getting views."
- Allowed:
  - "Content with a cohesive storyline that doesn't rely solely on shock value".
  - "using AI to visualize a unique character and narrative you invented".
  - "Content that utilizes creative tools to assist in delivering a unique, well-researched, or creative narrative, like using AI to edit your video scripts or generate a unique background visual for your content".
- Not allowed:
  - "Content that repeatedly uses disturbing themes (such as violence or loss) without building a cohesive narrative".
  - "Content that lacks a clear narrative arc or logical progression, such as videos that stitch together unrelated or inconsistent AI clips to surprise or shock viewers".
  - "Content that uses deceptive or misleading imagery or narratives, such as realistic visuals tricking viewers into believing a fake celebrity death or natural disaster has occurred".

**(d) AI Personas Related to Sensitive Topics**

- "channels that use AI-generated personas to deliver information on sensitive topics ... presents itself as a human expert providing advice ... health, legal issues, finances, or politics". Examples: an AI "doctor", AI podcast hosts giving financial guidance, AI personas giving legal advice.

**Pipeline checks derived from (a)–(d)** [unverified: thresholds and checks are my design, not YouTube's]:

| ID | Check the pipeline enforces | Policy hook |
|---|---|---|
| R-ORIG-1 | Each script is written from the Projeto's own research packet (§2 sources). The script record lists ≥ N primary or secondary sources (suggest N ≥ 5), and every factual sentence maps to a source ID. | Reused (b): "significant original commentary ... educational value"; Unsatisfying (c): "well-researched ... narrative" |
| R-ORIG-2 | No competitor transcript is used as script input. If a reference video informed the *topic*, store its URL as "inspiration", not as text. Run an n-gram overlap check of the script against any reference transcript the human pasted; fail above a threshold (suggest > 10% shared 8-grams). | Reused (b): "taking unique or original content from other websites and publishing it as your own" |
| R-ORIG-3 | Verbatim quotes from sources are short, attributed on air or on screen, and below a share of the script (suggest ≤ 10% of words). | Reused (b): "exclusively features readings of other materials" |
| R-VAR-1 | Template-distance check across the channel. Compare a new script with the last K scripts (suggest K = 10) on (i) structure skeleton and (ii) text similarity. Fail if the skeleton is identical and text similarity is high. A shared intro and outro are exempt. | Generic (a): "same intro and outro ... but the bulk ... is different"; Sarah Q&A: "narrated stories with only superficial differences" |
| R-VAR-2 | Each episode declares a distinct "focus / concept" field (the one-sentence angle), and ideation rejects an angle already in the history. The history doubles as a dedupe index. | Generic (a): "each video has a distinct storyline, focus, or concept" |
| R-NARR-1 | The script has an explicit narrative arc (setup, development, resolution) with causal links. A lint step rejects scripts that are lists of disconnected shock facts. | Unsatisfying (c): "lacks a clear narrative arc or logical progression" |
| R-NARR-2 | Visual track coherence: shots or AI clips are tied to script beats, with no unrelated clips. Every shot in the edit decision list (EDL) references a script beat ID. | Unsatisfying (c): "stitch together unrelated or inconsistent AI clips" |
| R-NARR-3 | Tragedy niche: disturbing material must serve the narrative; the episode states context (who, what, when, where, why). Count shock-only beats (≤ 0 is the goal). | Unsatisfying (c): "repeatedly uses disturbing themes ... without building a cohesive narrative"; EDSA (§3.5) |
| R-NARR-4 | No fabricated realistic depiction of an event that did not happen, and no "fake death or disaster" framing in titles or thumbnails. | Unsatisfying (c): "realistic visuals tricking viewers" |
| R-PERS-1 | The narrator voice never presents itself as a human expert giving health, legal, finance or politics advice. Curiosity and history narration is out of scope; keep it that way per Projeto. | AI Personas (d) |
| R-VIS-1 | No slideshow-only episodes: a minimum visual variety (motion, maps, archival, generated scenes) per minute, plus narration that carries analysis. | Generic (a): "Image slideshows ... with minimal or no narrative" |

### 3.4 GenAI disclosure ("AI use" setting)

[verified] https://support.google.com/youtube/answer/14328491?hl=en

- "We require creators to disclose AI-generated or altered content that seems realistic." Creators must disclose GenAI content that:
  - "Makes a real person appear to say or do something they didn't do."
  - "Alters footage of a real event or place."
  - "Generates a realistic scene that didn't actually occur."
  - "Creates music that's the main focus of the video."
- No disclosure needed:
  - Non-realistic content (e.g., "Using an AI-generated or altered animation of a missile in a fully animated video").
  - Minor edits.
  - "Production assistance, like using generative AI tools to create or improve a video outline, script, thumbnail, title, or infographic".
  - "Idea generation".
  - "Cloning one's own voice to create voice overs or dubs".
- Disclosure required, examples:
  - "AI generated extra footage of a real place".
  - "Showing a realistic depiction of a tornado or other weather events moving toward a real city that didn't actually happen".
  - "Making it look like a real person has been arrested or imprisoned".
- How: YouTube Studio upload, **Attributes**, under **"AI use"**, select **Yes** or **No**.
- "Disclosing AI content alone won't limit a video's audience or impact its eligibility to earn money."
- Automatic labels can be applied for YouTube GenAI tools, **C2PA metadata**, or internal detection. Creators can change them in most cases, but not for C2PA or after manual review.
- Consistent non-disclosure may lead to a "manual application of a label, or penalties ... removal of content or suspension from the YouTube Partner Program".
- API: `status.containsSyntheticMedia` (boolean) on `videos.insert`/`videos.update`. It "allows the channel owner to disclose that a video contains realistic Altered or Synthetic (A/S) content". [verified] https://developers.google.com/youtube/v3/docs/videos

**AI voice narration:** the only first-party line I found is "Cloning one's own voice" (no disclosure needed). **I found no first-party YouTube text on synthetic or stock TTS voices for narration** (not own clone). [unverified: not found]

- The disclosure triggers are about *realistic depiction of real people or events*, not about narration voice per se.
- A Community thread claim that TTS is "an automatic rejection reason" is not in any policy page I read. [unverified]
- For narration, the applicable requirements are (a) and (b): no near-identical narration across videos, and no reading of other people's text.

Pipeline checks [unverified: design]:

- **R-AI-1:** Each episode manifest records, per visual asset, `{generated: bool, realistic: bool, depicts_real_person|real_event|real_place: bool}`.
  - If any asset is realistic **and** depicts a real person, event or place it did not capture, set `ai_use=Yes` at upload.
  - Also set `status.containsSyntheticMedia=true` if the uploader uses the API.
- **R-AI-2:** History or tragedy reconstructions with photoreal AI imagery of the real event → `ai_use=Yes` by default. Stylized or illustrated reconstructions → `No`, but keep the manifest.
- **R-AI-3:** If the voice is a clone of the creator's own voice, record that. If it is a synthetic or stock voice depicting a real person speaking (e.g., a "voice" of a historical figure), treat it as "make a real person appear to say" → `Yes`.
- **R-AI-4:** Keep C2PA metadata from generators intact. Do not strip it, because an auto-label based on C2PA cannot be reversed anyway.

### 3.5 Tragedy / history context (EDSA and advertiser-friendly)

**EDSA** [verified] https://support.google.com/youtube/answer/6345162?hl=en:

- "We review WHAT context is present and WHERE the context is."
- The primary context is "Basic facts about what's happening in the content: Identify who's in the content, describe what the content shows or when and where it takes place, or explain why certain content is present."
- Less likely to get an exception: emoji superimposed on violent footage, or a title saying it will "gross out" or "shock".

**Advertiser-friendly guidelines** [verified] https://support.google.com/youtube/answer/6162278?hl=en:

- Under Violence, "Death & tragedy", this can earn ad revenue: "Educational or historical content with: Non-graphic depictions of dead bodies ... Fully obscured (such as blurred out), graphic dead bodies. Coverage of tragedies involving one or more deaths (excluding sensitive events such as mass shootings or terrorist attacks) with limited or no display of violent acts or their results ... Severe property damage where death or severe bodily harm likely occurred (such as bombings, fires, building collapses, etc)".
- Also allowed: "dead bodies that are fully obscured, blurred, prepared for burial, or shown in historical events like wars, as part of an educational video."
- "Sensitive events": examples include "civil emergencies, natural disasters, public health emergencies, terrorism ..., conflict, or mass acts of violence".
  - "we may allow content to earn ad revenue if it features news reporting, documentary content or discussions".
  - No ad earnings for "Using keywords related to a sensitive event to attempt to drive additional traffic."

Pipeline checks [unverified: design]:

- **R-TRAG-1:** No graphic remains on screen: blur or obscure is the default for any archival image showing bodies.
- **R-TRAG-2:** On-screen or narrated context (date, place, what happened, why it matters) appears in the audio or video itself, not only in the description.
- **R-TRAG-3:** Titles and thumbnails carry no "shock / gross-out" framing and no emoji over victims.
- **R-TRAG-4:** Recent sensitive events (ongoing disasters, attacks) are excluded from ideation for the "tragédias históricas" Projeto. Use an age floor, e.g. ≥ 10 years old [my threshold].

### 3.6 Metadata honesty (spam / deceptive practices)

[verified] https://support.google.com/youtube/answer/2801973?hl=en: "Malicious clickbait: Using maliciously misleading titles, thumbnails, descriptions, or imagery to trick users into clicking on a video that does not deliver what was promised."

- **R-META-1** [unverified: design]: a "promise check" compares the title and thumbnail claims against the script.
  - Every claim in the title or thumbnail must be answered in the video.
  - Answer the main promise early; see §4 on the first 30 s.

---

## 4. Retention and packaging, first-party guidance only

**Test & Compare (A/B titles and thumbnails)** [verified] https://support.google.com/youtube/answer/13861714?hl=en:

- "Creators can test and compare up to 3 different titles and thumbnails. At the end of the test, the title or combination of title and thumbnail with the highest watch time will be shown to all viewers."
- Eligibility:
  - Desktop YouTube Studio, with advanced features enabled.
  - No Shorts, scheduled lives or Premieres; Premieres become eligible after they convert.
  - Not for made-for-kids, mature-audience or private videos.
- Modes: "Title only, Thumbnail only, or Title and thumbnail". Changing the title or thumbnail mid-test stops the test. Tests finish "within two weeks".
- Results are Winner, Performed Same, or Inconclusive, "based on watch time share".
  - Why watch time: "we optimize tests for overall watch time over other metrics, like click-through-rate."
  - Third-party tools "often only optimize for click-through rate".
- Tips:
  - "we recommend testing older videos first".
  - "Testing titles and thumbnails that are too similar ... can cause tests to run for longer".
  - Thumbnails below 720p (1280×720) downscale all variants to 480p.
- Note: uploads ≤ 3 minutes that are square or vertical count as Shorts and cannot be A/B tested.

**Thumbnail & title tips** [verified] https://support.google.com/youtube/answer/12340300?hl=en:

- "90% of the best-performing videos have custom thumbnails."
- Thumbnail design:
  - For casual viewers, "focus on actions and emotions that are more universally relatable".
  - Use the "rule of thirds" and "a font that's easy to read".
  - "Try not to make the design too complex."
  - Experiment "with updating older thumbnails".
- Titles:
  - "Be accurate ... If not, viewers may stop watching, which can impact discoverability."
  - "Be succinct ... put the most important words near the beginning. Save episode numbers and branding for the end. Limit ALL CAPS and emoji."
- Two title types: "Searchable titles" and "Intriguing titles".
- Measure:
  - For general audiences, the "CTR on Home and Suggested in the first 24 hours after publication", checked "on videos that have above-average Impressions".
  - For subscribers, the CTR in the Subscriptions feed in the first 24 h.
- Inspiration: the "research insights in YouTube Analytics" and the Audience tab's "other videos your audience watched".

**Custom thumbnail specs** [verified] https://support.google.com/youtube/answer/72431?hl=en:

- Recommended 3840×2160 for videos and 2160×3840 for Shorts; minimum width 640 px for videos.
- JPG or PNG, up to 50 MB on desktop.
- 16:9 for videos, 9:16 for Shorts.
- Thumbnails must follow the Community Guidelines; violence in a thumbnail can bring a strike.
- There is a daily custom-thumbnail limit, which varies by channel history.
- "Ask Studio" can generate thumbnail suggestions from the transcript.
- API: `thumbnails.set` max file size rose from 2 MB to 50 MB (2026-09-14). Shorts custom thumbnails have been supported via API since 2026-11-03. [verified] revision history.

**Audience retention, key moments** [verified] https://support.google.com/youtube/answer/9314415?hl=en:

- Four moment types:
  - **Intro**: "what percentage of your audience still watched your video after the first 30 seconds". A high value means "The content in the first 30 seconds matched the viewer's expectation of the video's thumbnail and title".
  - **Top moments**: "if the top moments are occurring in a later portion in the video, consider introducing the compelling content earlier".
  - **Spikes**: rewatched or shared, or "Your content isn't clear".
  - **Dips**: skipped or abandoned.
- Typical retention compares your 10 latest videos of similar length.
- Key moments need a video ≥ 60 s with ≥ 100 views. Data takes 1–2 days.
- Segments: new vs returning, subscriber vs non-subscriber, organic vs paid.

**Impressions and CTR** [verified] https://support.google.com/youtube/answer/9314486?hl=en:

- An impression counts when the "thumbnail is shown for more than 1 second and at least 50% of the thumbnail is visible".
- Views now count "the moment a video starts to play" and include co-viewing.

**Chapters** [verified] https://support.google.com/youtube/answer/9884579?hl=en:

- The description timestamps list starts at `00:00` and has ≥ 3 timestamps in ascending order, each chapter ≥ 10 s.
- Automatic chapters are on by default.
- Chapters are unavailable when the channel has active strikes or "the content may be inappropriate to some viewers". This is relevant to the tragedy niche.

**YouTube Blog, "Stop guessing, start growing: Master these 4 metrics"** (The YouTube Team, 2025-09-03) [verified] https://blog.youtube/creator-and-artist-stories/master-these-4-metrics/:

- "If your CTR is high but your retention is low, your thumbnail may be making a promise the video doesn't deliver on."
- "experiment with different intros, pacing, and storytelling techniques based on your retention graph, looking for steep drops during slow intros, confusing explanations, or jump cuts".
- CTR falls as impressions grow: "3% of a million impressions is a lot more than 10% of a thousand".
- Lower overall retention can come from external traffic.
- The "Videos Growing Your Audience" report (90 days) shows the "gateway" content.

**How recommendations work** [verified] https://www.youtube.com/intl/en_us/howyoutubeworks/recommendations/:

- The system is "designed to ... drive value through relevant and satisfying viewing experiences".
- It uses "viewing behaviour, likes, dislikes, subscriptions and feedback, including from satisfaction surveys".
- "we also consider the reputation and the quality of a channel".

**Creator Insider videos:** not reviewed. I read no video transcripts, so there are no claims from them here. [unverified: not covered]

**Packaging and retention requirements** [unverified: design, derived from the above]:

- **R-PKG-1:** Each episode ships with 2–3 *materially different* title and thumbnail variants for Test & Compare, at ≥ 1280×720 and ideally 3840×2160.
- **R-PKG-2:** Title lint:
  - The key words come first.
  - Branding and episode number at the end.
  - Limited ALL CAPS and emoji.
  - Every title claim must be answered in the script (R-META-1).
- **R-PKG-3:** The first 30 s of the script restate the thumbnail and title promise and start delivering it. This is the "Intro" key moment.
- **R-PKG-4:** The strongest beat is not held to the end. The script structure moves the compelling material early ("introducing the compelling content earlier").
- **R-PKG-5:** Every long-form episode gets a chapters block in its description (≥ 3, starting at 00:00, each ≥ 10 s), generated from the script's beats.
- **R-PKG-6:** After publishing, feed back into ideation:
  - The 24 h Home/Suggested CTR.
  - The intro retention at 30 s.
  - Top moments and dips.
  - The winning Test & Compare variant.

  Store these as **own-channel Analytics** in the Projeto history. Own-channel data accessed with the owner's authorization is "Authorized Data", unlike competitor statistics (§1.3).

---

## 5. Open items

- `videos.list` max IDs per call, as stated on the live page.
- Field coverage of yt-dlp `--flat-playlist` for YouTube channel tabs; `ytsearchN:` / `ytsearchdate` syntax in current docs.
- The loc.gov rate-limit page: read it directly (blocked by 403 from this host).
- The Google Books default quota; the NYT API terms.
- The date the monetization-policy page was restructured into the four headings.
- First-party YouTube guidance on non-own synthetic narration voices (none found).
- Whether the YouTube "audited derived-metrics" permission (quota extension form) is realistic for a single-creator tool.
