# Free-licence media sources for long-form faceless documentaries

Research note for the `estudio` long-form ("canal dark") mode: which portals the plugin can search and download from programmatically, under which licence, and what each licence obliges the production to do on a monetized YouTube channel.

- Access date for every URL below: **2026-11-30** unless stated otherwise.
- Scope: video/image stock, archives and public-domain collections, music, SFX, maps.
- This is a production-requirements note, not legal advice. Every "may use" below is what the licensor's own page says. The licensor's page wins over this note.

## Evidence labels

- **[verified]**: read this session on the licensor's own page (WebFetch or `curl`), or observed in a live API probe this session. Quotes in quotation marks came back verbatim.
- **[sourced]**: seen only in web-search snippets of the licensor's own domain, in the licensor's source repository, or in the licensor's own JavaScript bundle. The licensor's page itself was not read.
- **[unverified]**: not confirmed from a primary source this session. Treat as an open question.

## Fetch failures (pages that could not be read this session)

These blocked automated fetches from this environment. Facts about them are [sourced] at best.

| Page | Result |
|---|---|
| `www.loc.gov` (all pages, JSON API `?fo=json`, `tile.loc.gov`, `cdn.loc.gov`) | HTTP 403, Cloudflare "Just a moment..." challenge; a Chrome tab still showed it after 8 seconds. **Runtime finding: scripts may be refused by LoC.** |
| `www.si.edu/openaccess`, `si.edu/openaccess/faq` | HTTP 403, "Smithsonian request verification" |
| `www.noaa.gov/noaa-collections/photo-library` | HTTP 405 |
| `pro.europeana.eu/*` | HTTP 403 |
| `musopen.org/*` | HTTP 403 |
| `freesound.org/*` (site, docs, FAQ, `apiv2`) | HTTP 403 (docs read from the GitHub repo instead) |
| `www.metmuseum.org/policies/terms-and-conditions` | HTTP 429 (twice) |
| `sound-effects.bbcrewind.co.uk/licensing` | SPA shell only; text read from its JS bundle |
| `open.esa.int` | DNS failure |
| `web.archive.org` | Unreachable from WebFetch and `curl` timed out |
| `www.videvo.net/*` | 301 to `www.freepik.com/videos`, which returns 403 |

---

## 1. Summary table

"Monetized YT" means: may the asset appear inside a monetized YouTube video under the free licence?

| Source | Content | Licence | Monetized YT | Attribution on the video | API | Direct file URLs | Max quality |
|---|---|---|---|---|---|---|---|
| Pixabay (images, video) | photo, illustration, video | Pixabay Content License | Yes | Not required | Yes, key, 100 req/60 s | Yes (`cdn.pixabay.com`) | video 3840x2160; image 1280 px (original needs approved full access) |
| Pixabay Music / SFX | music, SFX | Pixabay Content License | Yes, but some tracks are Content ID-registered | Not required | **No** (API covers images and videos only) | Manual download only | n/a |
| Pexels | photo, video | Pexels License | Yes | Not required | Yes, key, 200/h and 20,000/month | Yes (`images.pexels.com`; video links on `player.vimeo.com` per docs) | video 4K (`size=large`); photo original |
| Coverr | video (and music) | Coverr licence | Yes per licence page; **API docs conflict** | Not required (site); API free tier requires credit | Yes, key, 50 req/h free | [unverified] field names | 4K |
| Mixkit | video, music, SFX | Mixkit Free Licences (per type); Restricted video licence | Free: yes. **Restricted video: no** | Not required | **No API**; bots prohibited | Manual only | [unverified] |
| Videvo | video | Now Freepik/Magnific terms | [unverified] | Free tier requires attribution (Magnific terms) | No usable API found | n/a | n/a |
| Unsplash | photo | Unsplash License | Yes | Not required by licence; **API requires attribution and hotlinking** | Yes, key, 50/h demo, 1,000/h production | Hotlink-only by API terms | original (`urls.full`/`raw`) |
| Openverse | CC/PD images and audio (aggregator) | Per item (CC0, PDM, CC BY, BY-SA, NC, ND) | Only commercial-compatible items | Per item; API returns ready `attribution` string | Yes, anonymous 100/min and 1,000/day; registered 100/min and 10,000/day | Files on **arbitrary provider hosts** | per provider |
| Wikimedia Commons | photo, map, scan, video, audio | Per file (PD, CC0, CC BY, CC BY-SA, GFDL) | Per file | Per file (author, licence, link) | Yes, no key; descriptive User-Agent required | Yes (`upload.wikimedia.org`) | original |
| Internet Archive / Prelinger | film, audio, texts | Per item (`licenseurl`); many PD dedications, many not | Per item | Requested, not required (Prelinger) | Yes, no key (advancedsearch, metadata) | Yes, 302 to `*.us.archive.org` | per item (example 640x480) |
| NASA Image and Video Library | photo, video, audio | US government work, generally not copyrighted | Yes, with conditions | "NASA should be acknowledged" | Yes, no key | Yes (`images-assets.nasa.gov`, returned as `http://`) | `~orig` file |
| ESA/Hubble, ESA/Webb, ESO | space images, video | CC BY 4.0 | Yes | Full credit line, unaltered | No API found | per site | full-res originals |
| ESA (esa.int) | space images, video | Non-commercial by default; some items CC BY-SA 3.0 IGO | **No** unless item is CC BY-SA 3.0 IGO | Full credit | No | n/a | n/a |
| NOAA | photo | Public domain (NOAA-authored) | Yes | Credit NOAA (and photographer) requested | No | n/a | n/a |
| USGS | photo, maps, data | US public domain (USGS-authored) | Yes | "Credit: U.S. Geological Survey" | n/a | n/a | n/a |
| Library of Congress | photo, maps, film, audio | Per item; "no known restrictions" common | Per item | Credit line requested | JSON API, no key; **403 from this environment** | `tile.loc.gov`, `cdn.loc.gov` (403 here) | per item |
| Smithsonian Open Access | museum images | CC0 for items marked CC0 | Yes (CC0 items) | Not required | Yes, api.data.gov key | Yes (`ids.si.edu`) | e.g. 7009x4502 |
| Europeana | aggregated European heritage | Per item rights statement | Only `reusability=open` items | Per item | Yes, key | **Arbitrary provider hosts** | per provider |
| The Met | artworks | Open Access (CC0) for `isPublicDomain=true` | Yes | Not stated | Yes, no key, 80 req/s | Yes (`images.metmuseum.org`) | original |
| Rijksmuseum | artworks | Public Domain / CC0; some CC BY 4.0 | Yes (PD/CC0) | Requested; required for CC BY 4.0 | Yes, no key observed | IIIF [unverified host] | [unverified] |
| US National Archives (NARA) | photo, film, documents | Federal records generally PD; check "Use Restriction" | Per item | Credit requested with photo number | Yes, **API key required**, 10,000 queries/month | [unverified] | per item |
| Brasiliana Fotográfica / Arquivo Nacional | Brazilian historical photos | Per institution and item; PD under Lei 9.610/98 | [unverified] per item | Arquivo Nacional: citing AN and reference is mandatory | No usable API confirmed | [unverified] | [unverified] |
| YouTube Audio Library | music, SFX | YouTube Audio Library licence | Yes (YPP) | CC tracks: credit in description | **No API** | Studio download only | MP3 |
| Free Music Archive | music | Per track CC (incl. NC, ND) | Licence allows commercial for CC0, BY, BY-SA; **policy here: CC0 and BY only** (BY-SA music makes the video Adapted Material; ND bars video) | Per track | **API shut down** | Manual | n/a |
| Incompetech (Kevin MacLeod) | music | CC BY 4.0 (or paid Standard License) | Yes, with credit | 3-line credit in description | No | Manual | n/a |
| Musopen | PD classical recordings | Per recording | Per recording; Content ID claims reported | Per recording | [unverified] | n/a | n/a |
| ccMixter | music | Per track CC (BY, BY-NC, ...) | Only BY/CC0 tracks | Per track | Query API (`ccmixter.org/api/query`), no key | [unverified] | MP3/FLAC per upload (`systags`) |
| Freesound | SFX | Per sound: CC0, CC BY 4.0, CC BY-NC 4.0, Sampling+ | Only CC0, CC BY | Per sound | Yes, but **free API use is non-commercial only** (repo docs) | Previews via token; originals need OAuth2 | original via OAuth2 |
| BBC Sound Effects | SFX | RemArc Licence | **No** (monetizing counts as commercial) | n/a | No | n/a | n/a |
| Natural Earth | map data | Public domain | Yes | Not required; "Made with Natural Earth." suggested | Static downloads | Yes | vector/raster |
| OpenStreetMap data | map data | ODbL | Yes, with attribution | "© OpenStreetMap contributors" + URL | Data yes; **tiles: no bulk** | `tile.openstreetmap.org` (light use only) | n/a |
| Wikimedia Maps tiles | map tiles | CC BY-SA 4.0 (static), OSM data | **Not usable**: third-party use prohibited | n/a | n/a | n/a | n/a |

---

## 2. Per-source detail

Each source lists two kinds of duty:

- **API duties**: what the API or site terms demand of the software that searches and downloads.
- **Video duties**: what the published video and its description must carry.

### 2.1 Pixabay (images and video)

- **Licence**: Pixabay Content License, Section 5 of the Terms. It grants a licence "for commercial or non-commercial purposes", irrevocable, worldwide, perpetual, non-exclusive and royalty-free, conditional on avoiding the Prohibited Uses. Terms "Last updated: 20 October, 2026". [verified] https://pixabay.com/service/terms/
- **Prohibited uses** [verified] https://pixabay.com/service/terms/ and https://pixabay.com/service/license-summary/:
  - "You cannot sell or distribute the Content (either in digital or physical form) on a Standalone basis." Standalone means "no creative effort has been applied to the Content". Using it inside a new creative work is not Standalone.
  - Trademarks, logos or brands may not be used "for commercial purposes in relation to goods and services".
  - "You cannot use Content in any immoral or illegal way, especially Content which features a recognisable person."
  - "You cannot use Content in a misleading or deceptive way."
  - No use as part of a trade-mark, design-mark, trade-name, business name or service mark.
  - Scraping is "strictly prohibited for all unauthorised purposes, including without limitation for machine learning purposes" (Section 8).
- **Attribution**: not required ("although giving credit is always appreciated"). [verified] license summary.
- **API** [verified] https://pixabay.com/api/docs/:
  - Images `GET https://pixabay.com/api/`; videos `GET https://pixabay.com/api/videos/`; required `key` parameter (visible after login).
  - Rate limit: "By default, you can make up to 100 requests per 60 seconds." Per key. Headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`; HTTP 429 when exceeded.
  - Video renditions under `videos.large|medium|small|tiny`, each with `url`, `width`, `height`, `size`, `thumbnail`. `large` is usually 3840x2160 and may be empty. `medium` is usually 1920x1080 (older 1280x720). Video URLs are on `cdn.pixabay.com`. Appending `download=1` forces a download.
  - Image fields: `largeImageURL` max 1280 px. `fullHDURL` (1920 px), `imageURL` (original) and `vectorURL` are restricted to accounts approved for full API access.
- **API duties** [verified] API docs:
  - "requests must be cached for 24 hours."
  - "Systematic mass downloads are not allowed."
  - "permanent hotlinking of images (using Pixabay URLs in your app) is not allowed." Download to your own storage first. This fits a local render.
  - Show where images and videos come from whenever search results are displayed.
- **Video duties**: none required. Keep the asset inside a larger work (never ship the raw clip). Do not use clips with recognisable people in a defamatory, misleading or "immoral" frame, which matters for true-crime topics.
- **Hosts**: `pixabay.com` (API, image `get/` URLs), `cdn.pixabay.com` (video files, previews).

### 2.2 Pixabay Music and SFX

- **Licence**: same Content License. FAQ: "Yes. You may use Pixabay music in commercial video projects", provided the music is "part of a larger creative work and not distributed as a standalone file". Attribution "isn't required". [verified] https://pixabay.com/service/faq/
- **Content ID** [verified] FAQ:
  - Some contributors "may choose to register their tracks with Content ID".
  - "A Content ID claim is not a copyright strike."
  - Dispute with "I have permission or a license to use the content".
  - "License certificates are available for tracks registered with YouTube's Content ID." For other tracks, keep the download link, file name and licence summary as proof.
  - Registered tracks carry a shield icon / "Content ID Registered" label on the track page. [sourced] search snippets of https://pixabay.com/service/faq/ and https://pixabay.com/blog/posts/how-to-clear-a-youtube-content-id-claim-with-a-pix-190/
- **API**: the API docs cover only images and videos. No music or SFX endpoint. [verified] https://pixabay.com/api/docs/
- **Production requirement**: Pixabay audio is a **manual, human-in-the-loop download**. The plugin may guide the user to the page and must not scrape it (Terms Section 8). The ledger must store the licence certificate `.txt` when the track is Content ID-registered, or else the page URL, file name and download date. Prefer tracks without the Content ID label.

### 2.3 Pexels

- **Licence** [verified] https://www.pexels.com/license/:
  - "All photos and videos on Pexels are free to use." "Attribution is not required." "You can modify the photos and videos from Pexels."
  - Not allowed: "Identifiable people may not appear in a bad light or in a way that is offensive." "Don't sell unaltered copies of a photo or video". "Don't imply endorsement of your product by people or brands on the imagery." "Don't redistribute or sell the photos and videos on other stock photo or wallpaper platforms." No use in a trade-mark or business name.
- **API** [verified] https://www.pexels.com/api/documentation/:
  - Host `https://api.pexels.com`; key in the `Authorization` header; key issued immediately.
  - "By default, the API is rate-limited to 200 requests per hour and 20,000 requests per month." Higher, even unlimited, limits on request for attributed integrations.
  - Video search `GET https://api.pexels.com/v1/videos/search` (`query`, `orientation`, `size` = `large` 4K / `medium` Full HD / `small` HD, `per_page` max 80). Each video has `user` (`name`, `url`) and `video_files[]` with `quality`, `file_type`, `width`, `height`, `fps`, `link`.
  - Hosts named in docs: `images.pexels.com` (photos), `static-videos.pexels.com` (preview frames), `player.vimeo.com` (`video_files` links). The final host behind a `player.vimeo.com` link after redirects is [unverified]. Allowlist `videos.pexels.com` too until a live probe with a key confirms.
- **API duties** [verified]: show a prominent link to Pexels, as a text link or the Pexels logo (paraphrase). "Always credit our photographers when possible", linking to the Pexels page. Do not replicate Pexels core functionality.
- **Video duties**: none required by the licence. The API guideline makes photographer credit expected; put it in the description credits block.

### 2.4 Coverr

- **Licence** [verified] https://coverr.co/license (dated Nov 4, 2026):
  - "Everything Coverr publishes is free for commercial and personal projects."
  - Attribution "Not required for anything you download from Coverr, on any plan". Exception: free (Demo) API apps must "Credit Coverr and the creator where one is listed."
  - No selling, giving away or uploading raw files to other stock sites. "Recognizable people, private places and brands may need separate permission." "Logos and trademarks in the footage aren't licensed to you."
  - "The Coverr API (REST and MCP) follows the same rules as the website." "Every API tier is licensed for commercial use."
- **API** [verified] https://coverr.co/developers: host `https://api.coverr.co`, key in `x-api-key` header (example also uses `api_key` query param). Free tier "50 requests / hour"; Pro "2,000 requests / hour". MCP server at `https://mcp.coverr.co/mcp`. Thumbnails on `cdn.coverr.co`. HD and 4K.
- **Conflict (unresolved)**: https://api.coverr.co/docs (fetched; wording as summarised by the fetch tool, not verbatim) says free access holds as long as you don't charge for it yourself, for example by reselling the videos or using them commercially, and requires a clickable Coverr logo. This contradicts "Every API tier is licensed for commercial use" on the licence page [verified]. Ask Coverr before relying on the free API tier for a monetized channel.
- **Download-URL field names and file host**: [unverified].

### 2.5 Mixkit

- **Licences** [verified] modal pages under https://mixkit.co/license/:
  - **Stock Video Free License** (https://mixkit.co/license/modal/videoFree/): "can be used in your commercial and non-commercial projects, for free". Lists "YouTube videos", "Commercial projects", "Filmmaking". "Attribution is not required".
  - **Stock Video Restricted License** (https://mixkit.co/license/modal/videoRestricted/): prohibits "Commercial Projects" and "YouTube videos"; personal projects never appear in "a monetized YouTube video". **The plugin must reject Restricted clips.**
  - **Stock Music Free License** (https://mixkit.co/license/modal/musicFree/): allows "YouTube videos*". Footnote: "If you receive a claim, please forward the details to team@mixkit.co for assistance." Prohibits CDs/DVDs, TV and radio broadcasts, video games; no remixing into a music-only track, no claiming as your own, no registering "on any rights management service".
  - **Sound Effects Free License** (https://mixkit.co/license/modal/sfxFree/): commercial and non-commercial; "You can't redistribute the Item on its own"; no registering on any rights management service.
- **Automation** [verified] https://mixkit.co/terms/ (revised October 2, 2025): clause 9.10 prohibits "use scripts or bots to mass download Items". No API. Owner listed as Envato / Shutterstock, Inc.
- **Production requirement**: manual download only. Record which of the two video licences the clip carries.

### 2.6 Videvo

- Every `www.videvo.net` URL tried (home, footage, license, terms) returns 301 to `www.freepik.com` (`/videos`, `/license/`, `/terms-of-use/`), which returns 403 to scripts. `www.freepik.com/legal/terms-of-use` redirects to `www.magnific.com/legal/terms-of-use`. [verified by HTTP headers]
- Magnific terms (November 2026) [verified] https://www.magnific.com/legal/terms-of-use: free use is "conditioned upon any use by the User being duly attributed to the Website/Company", format "as indicated by the Company at any given time". Robots and spiders are "strictly prohibited". The page does not mention Videvo.
- **Production requirement**: drop Videvo as a programmatic source. The old "free vs attribution clip" split could not be confirmed. [unverified]

### 2.7 Unsplash

- **Licence** [verified] https://unsplash.com/license: "irrevocable, nonexclusive, worldwide copyright license ... for commercial purposes, without permission from or attributing the photographer or Unsplash". "Images cannot be sold without significant modification." No compiling to replicate a competing service.
- **API** [verified] https://unsplash.com/documentation: host `api.unsplash.com`; `Authorization: Client-ID <key>`. "Initially, your application will be in demo mode and will be rate-limited to 50 requests per hour." "After approval for production, this limit is increased to 1000 requests per hour." Images on `images.unsplash.com`.
- **API duties** [verified] https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines (dated July 27, 2026) and https://unsplash.com/api-terms:
  - "All API uses must use the hotlinked image URLs returned by the API under the `photo.urls` properties."
  - Hit `photo.links.download_location` whenever the app performs a download-like action.
  - Attribute Unsplash and the photographer with a link to their profile, with `?utm_source=your_app_name&utm_medium=referral`.
- **Conflict**: local storage of files is not addressed, and hotlinking is mandated. A local Remotion render needs a local file. **Production requirement**: do not use the Unsplash API for render assets. The licence itself permits a human downloading from the website.

### 2.8 Openverse (search aggregator)

- **API** [verified] by live probe of `https://api.openverse.org/v1/images/`:
  - Anonymous response headers: `x-ratelimit-limit-anon_burst: 100/min`, `x-ratelimit-limit-anon_sustained: 1000/day`.
  - Anonymous `page_size` capped: `{"detail":"page_size may not exceed 20 for anonymous requests"}`.
  - Filter `license_type=commercial` works. Each result carries `license`, `license_version`, `license_url`, `creator`, `foreign_landing_url`, `url`, `provider`, and a ready `attribution` string.
  - Example: `url` was `https://live.staticflickr.com/...` (a Flickr CC BY 2.0 image), so **files live on the provider's host**.
- Registered (OAuth2 client credentials) rates: `oauth2_client_credentials_burst` "100/min", `..._sustained` "10000/day"; enhanced tier "200/min" and "20000/day". [sourced] https://raw.githubusercontent.com/WordPress/openverse/main/api/conf/settings/rest_framework.py
- **Terms** [verified] https://docs.openverse.org/terms_of_service.html: Openverse "does not verify its licensing status". "You are responsible for independently verifying whether you have the right to use the content and data." "You must not scrape the content in the Openverse catalog." Provide proper attribution.
- **Production requirement**: use Openverse for discovery only. Re-check the licence on `foreign_landing_url`. Under a network allowlist, downloads fail unless each provider host is allowed.

### 2.9 Wikimedia Commons

- **API** [verified] by live probe: `https://commons.wikimedia.org/w/api.php` with `prop=imageinfo&iiprop=url|size|mime|extmetadata`. `extmetadata` returns `LicenseShortName`, `License`, `UsageTerms`, `AttributionRequired`, `Copyrighted`, `Restrictions`, `Artist`, `Credit`, `ImageDescription`, `DateTimeOriginal`. Example: a 1912 Library of Congress print returned `License: pd`, `AttributionRequired: false`, original 5239x7805 on `upload.wikimedia.org`.
- **User-Agent** [verified] https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy (edited 27 March 2026): format `<client name>/<version> (<contact information>) <library>/<version>`. "Do not use generic agents such as "curl", "lwp", "Python-urllib"". Missing or generic agents may get HTTP 403 or be "blocked without notice". **The plugin needs a configurable User-Agent with contact info.**
- **Etiquette** [verified] https://www.mediawiki.org/wiki/API:Etiquette: requests in series, not in parallel. "There is no hard speed limit on read requests." Use `maxlag` for non-interactive tasks.
- **Reuse obligations** [verified] https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia: credit the creator (not the uploader); if the licence requires a link to or copy of the licence, give it. Public domain needs no strict attribution but "attribution is recommended". "verify the copyright status of each image".
- **Credit-line forms** [verified] https://commons.wikimedia.org/wiki/Commons:Credit_line: "John Doe / CC-BY-SA-3.0" (with link), "John Doe / Wikimedia Commons / Public Domain"; PD works "should typically avoid the use of the © symbol". GFDL-only files require the full licence text, so **exclude GFDL-only files**.
- **CC BY-SA in a video**: CC BY-SA 4.0 defines Adapted Material to include music "synched in timed relation" with a moving image. [verified] https://creativecommons.org/licenses/by-sa/4.0/legalcode.en. Whether a BY-SA still image edited into a documentary makes the whole video an adaptation is not settled by the Commons page. [unverified] **Production requirement**: prefer PD/CC0/CC BY. Use BY-SA images only when nothing else fits, and credit them with licence link. **Never use BY-SA music.** Synching it makes the video Adapted Material, and the video would have to be released under BY-SA.

### 2.10 Internet Archive and Prelinger Archives

- **Prelinger rights** [verified] https://www.panix.com/~footage/prelarch.html (revised May 27, 2026; linked from the IA collection `rights` field):
  - "While some Prelinger films are in the public domain, many are not." "Many Prelinger films carry a Creative Commons Public Domain Dedication. Others do not."
  - Credit: "We would be delighted if you credit Prelinger Archives and Internet Archive" but "we do not require that you do so".
  - "public domain materials may occasionally incorporate copyrighted elements" (music, archival footage).
  - "The Internet Archive does NOT furnish written license agreements nor make any warranties". Getty Images licenses higher-quality copies for a fee.
- **APIs** [verified] by live probe:
  - Search: `https://archive.org/advancedsearch.php?q=collection:prelinger AND mediatype:movies AND <terms>&fl[]=identifier&fl[]=title&fl[]=licenseurl&output=json`. Returns `licenseurl` per item. Example: `isforAto1953` has `http://creativecommons.org/licenses/publicdomain/`; other hits had no `licenseurl`.
  - Metadata: `https://archive.org/metadata/<id>` lists files with `format`, `size`, `width`, `height` (example h.264 640x480).
  - Download: `https://archive.org/download/<id>/<file>` answers 302 to `https://dn601208.us.archive.org/0/items/...`. **Allowlist `archive.org` and `*.us.archive.org`.**
- **Automation** [verified] https://archive.org/developers/bots.html: "All automated requests to archive.org must include a descriptive User-Agent header". Add delays; honour `429` and `Retry-After`.
- **Production requirement**: accept only items whose `licenseurl` is a PD/CC0 dedication or a commercial-compatible CC licence. Treat items without `licenseurl` as "rights unknown" and keep them out. Listen for embedded copyrighted music (Content ID risk).

### 2.11 NASA Image and Video Library

- **API** [verified] by live probe: `https://images-api.nasa.gov/search?q=...&media_type=video|image|audio`, no key, no rate-limit headers observed. Each item's `href` is a `collection.json` on `images-assets.nasa.gov` listing `~orig.mp4`, `~large.mp4`, `~medium.mp4`, `.vtt`, etc. **The manifest returns `http://` URLs**; rewrite to `https://`. Metadata has `center`, `photographer`, `keywords`, `nasa_id`, `date_created`.
- **Guidelines** [verified] https://www.nasa.gov/nasa-brand-center/images-and-media/ (updated Oct 27, 2026):
  - NASA content "generally are not subject to copyright in the United States."
  - "NASA should be acknowledged as the source of the material."
  - Must "not explicitly or implicitly convey NASA's endorsement of commercial goods or services."
  - Insignia, logotype and NASA identifiers are "protected by law" (Meatball, Worm).
  - Current astronauts and employees "cannot have their names, likenesses or other personality traits displayed" in commercial contexts.
  - Third-party material: "must contact the copyright holder directly".
- **Production requirement**: credit "NASA" (plus the centre/photographer field) in the description. Reject items whose `photographer` field (and `secondary_creator`, if present; not observed in this probe) names a non-NASA party unless cleared. Do not use a NASA logo as branding, and do not frame a sponsor as NASA-endorsed.

### 2.12 ESA/Hubble, ESA/Webb, ESO and esa.int

- **ESA/Hubble** [verified] https://esahubble.org/copyright/: CC BY 4.0 for images, videos and web texts. The credit must be "presented in a clear and readable manner ... with the wording unaltered (for example: "ESA/Hubble")". Logos need written consent. No implied endorsement. Identifiable people may need permission for commercial use. Music, papers and code are not CC.
- **ESA/Webb** [verified] https://esawebb.org/copyright/: CC BY 4.0. Each item's full credit line must be used, not hidden or separated from the work. Note significant alterations after the credit (e.g. "Original image by ESA/Webb (N. Bartmann), warping and recolouring by NN"). Logo excluded; no endorsement.
- **ESO** [verified] https://www.eso.org/public/copyright/: CC BY 4.0 for images, videos and music (Music Archive). Credit "clear and visible", wording unaltered (example "ESO/José Francisco"). "If an image includes a picture of an identifiable person, using that image for commercial purposes is not permitted." "you must clearly indicate if you have used AI to modify our content."
- **esa.int** [verified] https://www.esa.int/terms-and-conditions/terms-and-conditions-for-images-and-videos (revised 18 January 2024): images and videos "shall not be used for a commercial purpose", with "entertainment" and "advertisement" as examples. Commercial use requires written authorisation. Items under CC BY-SA 3.0 IGO follow that licence instead. Credit format "Photo: ©ESA"; videos credited on screen or in end credits.
- ESA CC BY-SA 3.0 IGO credit examples such as "ESA/Rosetta/NavCam – CC BY-SA IGO 3.0": the credit must be reproduced in full, with a link to the licence. [sourced] search snippets of https://open.esa.int/image-usage-creative-commons/ (host unreachable).
- **Production requirement**: treat esa.int material as off-limits unless the item states CC BY-SA 3.0 IGO. Prefer the Hubble, Webb and ESO sites. Store the item's exact credit line verbatim. API availability for these sites was not checked. [unverified]

### 2.13 NOAA and USGS

- **USGS** [verified] https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain." Sample credit "Credit: U.S. Geological Survey". Non-USGS images "are generally marked as being copyrighted". Staff may have publicity rights. The USGS identifier is trademarked.
- **NOAA** [sourced] snippets of https://www.noaa.gov/noaa-collections/photo-library and NOAA Library pages (primary page returned 405):
  - Photo collection images are public domain; credit NOAA and the photographer if noted.
  - Videos are the exception, as they often use third-party copyrighted footage (snippet wording).
  - The NOAA emblem needs written consent.
- **Production requirement**: credit each agency. Reject items whose caption names a non-agency author.

### 2.14 Library of Congress

- **Access from scripts**: every `www.loc.gov` URL, including the JSON API (`?fo=json`), returned HTTP 403 with a Cloudflare challenge. So did `tile.loc.gov` and `cdn.loc.gov` image URLs. A Chrome tab still showed the challenge after 8 seconds. [verified] **Runtime finding**: do not rely on LoC as an automated source from the creator's machine. Reach LoC items through Wikimedia Commons copies, which often cite the LoC record (as in the Commons probe above).
- **Rate limits** [sourced] snippet of https://www.loc.gov/apis/json-and-yaml/working-within-limits/: per-minute limits of 20, 150, 150, 60, 150 and 30 across request types (labels lost in the snippet). Most blocks last one hour; the 30/min tier has a "72 hours block". 429 responses or CAPTCHA HTML can appear below the stated rates.
- **Rights** [sourced] snippets of https://guides.loc.gov/p-and-p-rights-and-restrictions/risk-assessment and https://www.loc.gov/research-centers/prints-and-photographs/researcher-resources/copyright-and-rights-and-restrictions-information/ (paraphrased, not verbatim): the Library does not own rights to its holdings. "No known restrictions" means the Library is unaware of restrictions; it does not establish public-domain status. The user must determine copyright, privacy and publicity rights. A credit line is requested, e.g. Library of Congress, Prints & Photographs Division, plus the reproduction number.

### 2.15 Smithsonian Open Access

- **API** [verified] by live probe: `https://api.si.edu/openaccess/api/v1.0/search?q=...&api_key=<key>`. With `DEMO_KEY` the response header said `x-ratelimit-limit: 10`. Each record has `content.descriptiveNonRepeating.metadata_usage.access` (`CC0`) and `online_media.media[].usage.access`. Resources are on `ids.si.edu`, e.g. "High-resolution JPEG" 7009x4502 at `https://ids.si.edu/ids/download?id=...jpg`.
- **Keys** [verified] https://api.data.gov/docs/developer-manual/: default "1,000 requests per hour". DEMO_KEY "30 requests per IP address per hour" and "50 requests per IP address per day". The observed DEMO_KEY header (10) differs; treat the live header as authoritative.
- **Licence** [sourced] snippets of https://www.si.edu/openaccess/faq and https://npg.si.edu/open-access-frequently-asked-questions (paraphrased): CC0 items can be used for any purpose, free of charge, without further permission, commercially and without attribution. Third-party, trademark, privacy and publicity rights may still apply. Items marked "usage conditions apply" are non-commercial only.
- **Production requirement**: accept a media item only when `usage.access == "CC0"` on the media object itself.

### 2.16 Europeana

- **API** [verified] by live probe: `https://api.europeana.eu/record/v2/search.json?query=...&reusability=open&media=true&profile=rich` with `wskey=api2demo`. Returns per-item `rights` (example `http://creativecommons.org/licenses/by-sa/4.0/`), `dataProvider`, `edmIsShownBy`. The example file was on `resource.culturalia.ro`, so **files live on arbitrary provider hosts**.
- **Keys and limits** [sourced] snippets of https://europeana.atlassian.net/wiki/spaces/EF/pages/2360508417/Europeana+API+FAQ , https://europeana.atlassian.net/wiki/spaces/EF/pages/2385739812/Search+API+Documentation and https://www.europeana.eu/en/how-to-register-for-and-manage-an-api-key : personal keys are free after accepting terms in a confirmed account. `wskey` is being replaced by an `x-api-key` header. `reusability=open` returns only Public Domain Mark, CC0, CC BY and CC BY-SA items. **Rate-limit statements conflict**: one FAQ says no throttling; Search API docs return 429 at a usage limit; personal-key limits were "progressively reduced until April 2026". [unverified] current number.
- **Production requirement**: discovery only. Filter `reusability=open` and then drop BY-SA unless needed (see 2.9).

### 2.17 The Met

- **API** [verified] https://metmuseum.github.io/ and live probe:
  - No key: "we do not require API users to register or obtain an API key".
  - "Please limit request rate to 80 requests per second."
  - CC0 waiver over select datasets "for unrestricted commercial and noncommercial use".
  - `isPublicDomain` true marks public-domain artworks; images on `images.metmuseum.org`.
- **Live finding** [verified] by probe: `"/public/collection/v1/search was retired on 2026-10-01 ... use /public/collection/v1.1/search, which is Elastic-backed and paginated via offset and limit."` Object detail stays at `/public/collection/v1/objects/<id>`.
- **Terms page** (attribution, endorsement): HTTP 429, not read. [unverified]
- **Production requirement**: use only objects with `isPublicDomain: true` and a non-empty `primaryImage`.

### 2.18 Rijksmuseum

- **Policy** [verified] https://data.rijksmuseum.nl/policy/: much of the collection carries "a Public Domain or Creative Commons Zero (CC0) Public Domain Dedication". Where copyright applies, "a Creative Commons BY 4.0 (CC BY 4.0) licence is indicated" and the museum must be acknowledged. Credit is requested even when not required. Some items are not free; the notice names the rights holder.
- **API** [verified] by live probe: `https://data.rijksmuseum.nl/search/collection?title=...&imageAvailable=true` answered without a key (Linked Art `OrderedCollectionPage`). IIIF image host, max size and per-object rights field: [unverified].

### 2.19 US National Archives (NARA)

- **API** [verified] https://www.archives.gov/research/catalog/help/api: "An assigned API key must be incorporated into each API request." Default "10,000 queries per month per key". Exceeding it blocks the key until the first of the next month. Unused keys are deactivated after 12 months. Swagger at `https://catalog.archives.gov/api/v2/api-docs/`. Bulk catalog data is on the AWS Registry of Open Data. Content "may not be modified or falsely represented and still claim the source is NARA". (An unauthenticated probe of `/api/v2/records/search` returned the web app's HTML, not JSON.)
- **Rights and credit** [verified] https://www.archives.gov/research/still-pictures/permissions (reviewed June 17, 2022):
  - Federal works are "treated as though they are in the public domain", but "not all records" are.
  - "The National Archives does not confirm the copyright status of photographs".
  - Credit lines are "encouraged" with the photo number, e.g. "National Archives photo no. 80-G-32500" or "Courtesy National Archives, photo no. 26-G-3422".
- Catalog "Use Restriction" values ("Unrestricted", "Restricted - Fully/Partly/Possibly", "Undetermined"). [sourced] snippets of https://www.archives.gov/research/catalog/lcdrg/authority-lists/use-restriction-status and https://www.archives.gov/faqs
- **Production requirement**: accept only "Unrestricted" items; store the NARA identifier for the credit line.

### 2.20 Brazilian archives

- **Brasiliana Fotográfica** (`brasilianafotografica.bn.gov.br/brasiliana/`): a DSpace repository by Fundação Biblioteca Nacional and Instituto Moreira Salles; its home page mentions OAI-PMH. [verified home page] The OAI endpoint and per-item rights fields could not be reached by the probes tried. [unverified] Use is governed by each holding institution's rules. [unverified]: only third-party secondary pages say so.
- **Arquivo Nacional (SIAN)** [sourced] snippets of https://www.gov.br/arquivonacional/pt-br/canais_atendimento/imprensa/copy_of_noticias/autorizacao-de-uso-dos-materiais , https://www.gov.br/arquivonacional/pt-br/servicos/atendimento/reproducao-e-transcricao-de-documentos and the 2013 "Termo de utilização" (https://www.gov.br/arquivonacional/pt-br/centrais-de-conteudo-old/termo-de-utiliza-c3-a7-c3-a3o-de-documento-custodiado-pelo-an-2013-doc):
  - Online access and download "para uso particular" are free.
  - Documents in the public domain under Lei 9.610/98 "não possuem restrição de uso", but citing that the originals belong to the Arquivo Nacional, the document reference and the author is mandatory.
  - Image and moral rights must be cleared with their holders.
  - Formal reproduction is governed by Portaria AN nº 104/2022 through a per-project Termo.
- **Production requirement**: manual curation only. Record "Arquivo Nacional" plus document reference in the credits. No programmatic source is confirmed.

### 2.21 YouTube Audio Library

- [verified] https://support.google.com/youtube/answer/3376882?hl=en:
  - "If you're in the YouTube Partner Program, you can monetize videos with music and sound effects from the Audio Library."
  - "Copyright-safe music and sound effects downloaded from the Audio Library won't be claimed by a rights holder ... through the Content ID system."
  - Creative Commons tracks: "you must credit the artist in your video's description."
  - The library "is found exclusively in YouTube Studio". No API is mentioned.
- **Production requirement**: manual download by the creator from YouTube Studio. The plugin can only ingest the downloaded MP3 and ask for the licence type and credit text shown in Studio.

### 2.22 Free Music Archive

- [verified] https://freemusicarchive.org/License_Guide: per-track CC licences.
  - BY, BY-SA, BY-ND and CC0 allow commercial use. NC variants: "You cannot use it for commercial purposes."
  - ND variants: "You cannot put this song in a video or other derivative work."
  - The retired FMA-Limited licence allows no video.
  - Attribution includes song name, artist, where retrieved, and licence.
- API: "Due to the heavy load this put on our servers, FMA shut the API down." [sourced] snippet of https://freemusicarchive.org/app-developers
- **Production requirement**: manual; accept only CC0 and CC BY (BY-SA excluded per 2.9; ND excluded because of video).

### 2.23 Incompetech (Kevin MacLeod)

- [verified] https://incompetech.com/music/royalty-free/faq.html:
  - Licence CC BY 4.0.
  - Credit template: "Title Kevin MacLeod (incompetech.com)" / "Licensed under Creative Commons: By Attribution 4.0" / "https://creativecommons.org/licenses/by/4.0/".
  - "YouTube and Vimeo credits should be placed in the video description." YouTube videos may be monetized with credit.
- Paid Standard License for no-attribution use. [verified] https://incompetech.com/music/royalty-free/licenses/
- Content ID [verified] https://incompetech.com/music/royalty-free/youtube-contentid.html: claims are attributed mainly to missing credit ("It's likely someone forgot to add the credit, or the credit was placed in the video itself"). Fix: "Place Credit" in the description, then "Dispute the claim. The claim will come directly from YouTube".
- **Production requirement**: the credits block must contain the exact three lines per track, in the description (not only on screen).

### 2.24 Musopen

- [sourced] snippets of https://musopen.org/faq/ and https://musopen.org/tos/ (site 403):
  - A recording may remain under copyright even when the composition is public domain.
  - Musopen "does not review music uploaded by users".
  - The ToS has general wording against commercial use of site materials; unclear whether it covers downloaded recordings.
  - Musopen Q&A pages report Content ID claims on its recordings (e.g. a UMG claim on Bach, a label claim on Swan Lake).
- **Production requirement**: treat as high Content ID risk. Use only recordings explicitly marked public domain / CC0, and keep the source page URL for disputes.

### 2.25 ccMixter

- [verified] by live probe: `http://ccmixter.org/api/query?f=json&lic=by&tags=...` returns JSON per upload with `license_logo_url`, `file_page_url`, `user_name`, `user_real_name`, `upload_tags` (e.g. `attribution`) and `upload_extra.ccplus`. No key.
- ccMixter home page says "Just give us credit" and describes the music as "liberally licensed". [verified] https://ccmixter.org/
- Exact licence per track, `ccplus` meaning, whether `lic=by` actually filters, and the file URL pattern: [unverified].
- **Production requirement**: use only `lic=by` (CC BY) or CC0 tracks; read the licence URL per upload.

### 2.26 Freesound

- **Licences per sound**: "Creative Commons 0", "Attribution" (CC BY 4.0), "Attribution NonCommercial" (CC BY-NC 4.0), and legacy "Sampling+". [sourced] https://raw.githubusercontent.com/MTG/freesound/master/sounds/fixtures/licenses.json
- **API terms** [sourced] https://raw.githubusercontent.com/MTG/freesound/master/_docs/api/source/terms_of_use.rst: "**You can use the Freesound API for free only for non-commercial purposes**." Commercial API use requires contacting Freesound. "Credit Freesound and sound creators in accordance with the sounds' licenses." No multiple keys to dodge limits.
- **Limits** [sourced] repo `overview.rst`: "60 requests per minute and 2000 requests per day". Original-quality download is "30 requests per minute and 500 requests per day". `settings.py` confirms the 60/min and 2000/day level.
- **Auth** [sourced] repo `authentication.rst` and `resources.rst`: token auth for search and previews (`preview-hq-mp3` ~128 kbps, `preview-hq-ogg` ~192 kbps). `GET /apiv2/sounds/<id>/download/` is "OAuth2 required", with PKCE for new apps.
- **Production requirement (conservative default)**: the full API terms page (https://freesound.org/help/tos_api/) was not read, so whether API use that feeds a monetized video counts as "commercial purposes" is open. Default: do not build the monetized workflow on the free API; have the creator download CC0/CC BY sounds manually from the website, or obtain a commercial API agreement. Preview host (likely `cdn.freesound.org`) is [unverified].

### 2.27 BBC Sound Effects (RemArc)

- [sourced] text from the site's own JS bundle (`sound-effects.bbcrewind.co.uk/static/js/main.c5b8bbec.js`):
  - "Commercial use of this content is not allowed under the RemArc license."
  - "If the usage becomes commercial - i.e. if you monetise it, sell it, or charge for access to it, or if it is advertising-funded or commercially sponsored, then that counts as commercial use, and you will need to license the recording from" Pro Sound Effects.
- **Production requirement**: exclude from a monetized channel unless bought from Pro Sound Effects.

### 2.28 Natural Earth

- [verified] https://www.naturalearthdata.com/about/terms-of-use/: "All versions of Natural Earth raster + vector map data found on this website are in the public domain." Personal, educational and commercial use are invited. "Crediting the authors is unnecessary." Suggested: "Made with Natural Earth." or "Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com."
- **Production requirement**: the default base-map source. Render maps locally from its vector data. Host `naturalearthdata.com` (download links may point to a CDN; [unverified]).

### 2.29 OpenStreetMap

- **Data licence** [verified] https://www.openstreetmap.org/copyright: ODbL. "credit OpenStreetMap and its contributors". Two duties: display the attribution notice, and make clear the data is under the Open Database License. Where links are impossible, include the URL https://www.openstreetmap.org/copyright.
- **Video attribution** [verified] https://osmfoundation.org/wiki/Licence/Attribution_Guidelines, "TV, film, or video productions":
  - Attribution "may be given on the map, in end credits, or ... within the description"; via credits or description "the URL to openstreetmap.org/copyright must be included".
  - Where an OSM map "is a major component", attribution "should typically appear in a corner of the map, in addition to attribution in the end credits or description".
- **Tile policy** [verified] https://operations.osmfoundation.org/policies/tiles/:
  - "You must not: Bulk download (“scrape”) tiles or offer prefetch features."
  - Send a valid identifying User-Agent; generic library agents "will be blocked".
  - Cache at least 7 days.
  - Use exactly `https://tile.openstreetmap.org/{z}/{x}/{y}.png`.
- **Production requirement**: do not fetch OSM tiles for renders beyond a handful of tiles per map. Prefer Natural Earth, or OSM vector data rendered locally. Always add "© OpenStreetMap contributors" plus `openstreetmap.org/copyright` on the map corner and in the description.

### 2.30 Wikimedia Maps

- [verified] https://foundation.wikimedia.org/wiki/Policy:Maps_Terms_of_Use (edited 3 December 2024): "Wikimedia Maps may not be used by third-party services outside of the Wikimedia projects." "Excessive downloading (such as downloading significant areas of tiles for later offline usage)" is prohibited.
- **Production requirement**: do not use `maps.wikimedia.org` tiles. Map *files* hosted on Commons are fine under their own per-file licence (2.9).

---

## 3. (a) Recommended search order per asset kind

The order puts first the sources with machine-readable, commercial-safe licences and direct downloads.

1. **Historical photo**:
   1. Wikimedia Commons (per-file `extmetadata`, PD-heavy, mirrors many LoC/NARA items).
   2. Smithsonian Open Access (`usage.access == CC0`).
   3. The Met / Rijksmuseum (PD/CC0 artworks and early photography).
   4. NARA API ("Unrestricted" only; key required).
   5. Openverse filtered `license_type=commercial` (discovery, verify at source).
   6. Europeana `reusability=open` (discovery).
   7. Manual: LoC (blocked to scripts), Brasiliana / Arquivo Nacional for Brazilian topics.
2. **Generic B-roll**:
   1. Pexels API.
   2. Pixabay API (videos; 24 h cache, no mass download).
   3. Coverr (only after the commercial-API conflict is resolved).
   4. Internet Archive / Prelinger for period footage (PD-dedicated items only).
   5. Manual: Mixkit Free-licence clips.
3. **Space footage and imagery**:
   1. NASA Image and Video Library API.
   2. ESA/Webb, ESA/Hubble, ESO (CC BY 4.0, exact credit line).
   3. Wikimedia Commons (many NASA/ESA mirrors with licence metadata).
   4. Pexels/Pixabay for generic star fields.
   5. Avoid esa.int items not marked CC BY-SA 3.0 IGO.
4. **Map**:
   1. Natural Earth (PD), rendered locally.
   2. OSM data rendered locally with attribution.
   3. Wikimedia Commons historical map scans (per-file licence).
   4. USGS (PD).
   5. Never Wikimedia Maps tiles; never bulk OSM tiles.
5. **Music bed**:
   1. YouTube Audio Library (manual, Content ID-safe per YouTube).
   2. Incompetech CC BY 4.0 (credit in description).
   3. Pixabay Music (manual; avoid "Content ID Registered" tracks or keep the certificate).
   4. Mixkit Free music (manual).
   5. FMA / ccMixter CC0 or CC BY only.
   6. Musopen last (Content ID risk).
   7. No BY-SA, NC or ND music.
6. **SFX**:
   1. Pixabay SFX (manual).
   2. Mixkit SFX (manual).
   3. YouTube Audio Library SFX (manual).
   4. Freesound CC0/CC BY via manual website download (free API use is non-commercial per its docs; see 2.26).
   5. Never BBC RemArc.

Consequence for automation: **all music and most SFX sources are manual**. Pixabay audio and Mixkit have no API and prohibit bots. The YouTube Audio Library is Studio-only. The Freesound API is non-commercial. The plugin's audio role is to guide the creator to download, then ingest the file and capture its licence record.

## 4. (b) Licence-ledger record per downloaded asset

One record per asset (e.g. a JSON Lines `ledger.jsonl` beside the project). Required fields:

| Field | Purpose |
|---|---|
| `asset_id` | Local stable id; links timeline usage to the record |
| `local_path`, `sha256` | Proves which exact file was used |
| `kind` | `video`, `image`, `music`, `sfx`, `map` |
| `source` | Portal key, e.g. `pexels`, `wikimedia-commons`, `nasa` |
| `source_item_id` | Portal's id (Pexels id, Commons title, `nasa_id`, IA identifier, NARA id) |
| `landing_url` | Human page for the item (needed for disputes and credits) |
| `download_url` | The exact file URL fetched |
| `downloaded_at` | ISO timestamp |
| `title` | Item title as given by the source |
| `creator`, `creator_url` | Author/photographer/artist as the source names them |
| `licence_id` | Normalised SPDX-like id: `CC0-1.0`, `PDM`, `US-GOV-PD`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `Pixabay-CL`, `Pexels`, `Mixkit-Free-Video`, `YT-Audio-Library`, ... |
| `licence_url` | Licence text URL (CC deed, portal licence page) |
| `licence_snapshot` | Raw licence fields as returned (e.g. Commons `extmetadata`, Openverse `license*`, SI `usage.access`, IA `licenseurl`) |
| `attribution_required` | Boolean, from the source or licence |
| `credit_line` | Exact text to print, verbatim where the licensor requires "unaltered" (ESO, Hubble, Webb, Incompetech) |
| `credit_placement` | `description`, `on-screen`, `both` (OSM major map, ESA videos) |
| `commercial_ok` | Boolean decided at ingest; reject `false` for monetized projects |
| `modified` | Boolean plus a note (ESA/Webb and ESO require noting alterations / AI modification) |
| `restrictions` | Flags: `identifiable_person`, `trademark_visible`, `third_party_elements`, `no_standalone`, `content_id_registered` |
| `content_id_status` | `registered`, `not_registered`, `unknown` (audio) |
| `proof_files` | Paths to licence certificate `.txt` (Pixabay), screenshots or saved licence page |
| `used_in` | Project id(s) and timeline ranges |

**Credits-block generation**: group records with `attribution_required == true`, or with a requested credit (NASA, NARA, LoC, Prelinger), by `kind`. Print `credit_line` verbatim, then `licence_url` for CC licences. Always print OSM "© OpenStreetMap contributors https://www.openstreetmap.org/copyright" when any OSM-derived map is used. Music first, since YouTube Audio Library CC tracks and Incompetech require description credits. Optional courtesy credits (Pexels photographers, Pixabay authors) are listed last.

## 5. (c) YouTube Content ID risk notes for "free" music

- **Eligibility rules** [verified] https://support.google.com/youtube/answer/2605065?hl=en:
  - Not eligible for Content ID: "Content licensed non-exclusively from a third party", "Content released under Creative Commons or similar free of charge/open licenses", "Public domain footage, recordings, or compositions", and "Sound effects, soundbeds, or production loops".
  - "Content that is sold or licensed at scale for incorporation into other works must be routed for review" (e.g. "royalty free" production libraries).
  - In practice, contributors to free libraries still register tracks. Pixabay's own FAQ acknowledges this (2.2).
- **Effect of a claim** [verified] https://support.google.com/youtube/answer/2797370?hl=en: the owner's policy can "Block", "Monetize" ("running ads against it and sometimes sharing revenue with the uploader") or "Track". On a monetized documentary, a claim can divert or stop revenue for the whole video.
- **Disputes** [verified] https://support.google.com/youtube/answer/2797454?hl=en:
  - Valid grounds include "Having all the necessary rights to the content in your video".
  - Not valid: "Giving credit to the copyright owner", "Owning a copy of the video or song", "Choosing not to monetize".
  - The claimant "has 30 days to respond". Appeal response is 7 days.
  - A valid removal request after appeal brings removal and a copyright strike. "Repeated or malicious abuse of the dispute process can result in penalties".
- **YouTube Audio Library**: downloads "won't be claimed by a rights holder ... through the Content ID system". [verified] (2.21) Lowest risk.
- **Pixabay Music**: claims possible on registered tracks. Certificate available only for those; "A Content ID claim is not a copyright strike." [verified] (2.2)
- **Mixkit Music**: claims possible ("If you receive a claim, please forward the details to team@mixkit.co"). [verified] (2.5)
- **Incompetech**: claims mostly tied to missing description credit; dispute after adding it. [verified] (2.23)
- **Musopen / PD classical**: Content ID matches PD compositions against commercial recordings. User reports exist of label claims. [sourced] (2.24)
- **Production requirements**:
  1. Keep `proof_files` for every track.
  2. Put all music credits in the description before publishing.
  3. Prefer the YouTube Audio Library for the main bed.
  4. Upload as unlisted first and check Studio for claims before going public.
  5. Never use a track whose licence forbids registering it (Mixkit) as if it were your own, and never register any library track in Content ID.

## 6. Related monetization note (not a licence issue)

- YouTube's monetization policy flags "Image slideshows, templated storylines, or scrolling text with minimal or no narrative, commentary, or educational value". "Reused content refers to channels that repurpose content that's already on YouTube or another online source" (the rest of the sentence, paraphrased: when the channel adds little commentary, change, or educational or entertainment value). "we allow reused content if viewers can tell that there's a meaningful difference between the original video and your video." Stock footage is not mentioned. [verified] https://support.google.com/youtube/answer/1311392?hl=en (most recent dated update July 15, 2025)
- A stock- and archive-heavy faceless documentary depends on its narration and editing for that "meaningful difference". A clean licence does not by itself make a video monetizable.

## 7. Hosts to allowlist

Search and API hosts, then file hosts.

| Source | API / search host | File host(s) |
|---|---|---|
| Pixabay | `pixabay.com` | `cdn.pixabay.com`, `pixabay.com` (`/get/`) |
| Pexels | `api.pexels.com` | `images.pexels.com`, `player.vimeo.com` (docs); `videos.pexels.com` [unverified] |
| Coverr | `api.coverr.co`, `mcp.coverr.co` | `cdn.coverr.co` (thumbnails); video file host [unverified] |
| Unsplash | `api.unsplash.com` | `images.unsplash.com` (hotlink-only) |
| Openverse | `api.openverse.org` | provider hosts (e.g. `live.staticflickr.com`, `upload.wikimedia.org`): unbounded |
| Wikimedia Commons | `commons.wikimedia.org` | `upload.wikimedia.org` |
| Internet Archive | `archive.org` | `*.us.archive.org` (302 target) |
| NASA | `images-api.nasa.gov` | `images-assets.nasa.gov` |
| Smithsonian | `api.si.edu` | `ids.si.edu` |
| Europeana | `api.europeana.eu` | provider hosts: unbounded |
| The Met | `collectionapi.metmuseum.org` | `images.metmuseum.org` |
| Rijksmuseum | `data.rijksmuseum.nl`, `id.rijksmuseum.nl` | IIIF host [unverified] |
| NARA | `catalog.archives.gov` | [unverified] |
| Library of Congress | `www.loc.gov` (403 to scripts here) | `tile.loc.gov`, `cdn.loc.gov` (403 here) |
| ccMixter | `ccmixter.org` | `ccmixter.org` |
| Freesound | `freesound.org` (403 here) | `cdn.freesound.org` [unverified] |
| Natural Earth | `www.naturalearthdata.com` | download CDN [unverified] |
| OpenStreetMap | n/a | `tile.openstreetmap.org` (light use only) |
| ESA/Hubble, ESA/Webb, ESO | `esahubble.org`, `esawebb.org`, `www.eso.org` | CDN hosts [unverified] |

## 8. Open questions

- Coverr: does the free API tier allow commercial (monetized) use? The licence page and the API docs disagree.
- Pexels: final download host for `video_files[].link` today (needs a probe with a key).
- Europeana: current personal-key rate limit.
- Rijksmuseum: IIIF host and per-object rights field.
- Brasiliana Fotográfica: OAI-PMH endpoint and `dc.rights` content per item.
- Musopen: licence wording on each recording page; whether the ToS non-commercial clause covers downloads.
- Freesound: does API use that feeds a monetized video count as "commercial purposes"? Is a commercial API agreement obtainable, and on what terms?
- The Met: terms-page wording on attribution and endorsement (HTTP 429).
- CC BY-SA still images inside a video: adaptation or not (decide policy; default is to avoid).
