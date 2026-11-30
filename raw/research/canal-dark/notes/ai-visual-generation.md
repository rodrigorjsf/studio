# AI visual generation for a 25-min faceless documentary: cost per video and consistency

Research notes, gathered live on 2026-11-30. Every price below carries its source URL; "accessed 2026-11-30" applies to every URL in this file unless a row says otherwise.

Labels:

- **[verified]**: read on the provider's own page this session (pricing page, API docs, ToS, help center), quoted or computed directly from it.
- **[sourced]**: from a first-party page but indirect (a provider blog post, a reseller's own price list for a third-party model, a third-party benchmark), or a value I derived with stated arithmetic.
- **[unverified]**: could not be read live (JS-only page, 403, no price on page) or rests on secondary sources. Do not build on it without checking.

Scope reminder: the montage engine stays Remotion (ADR 0002). Every route below is only an **asset source**. Ken Burns, crossfades, grain and grading are drawn in Remotion at 0 cost.

---

## 0. Headline findings (read this first)

1. **Several model names in the repo and in the brief are already gone or retiring.** [verified]
   - Veo 3.1 Preview in the **Gemini API was shut down on 2026-10-22**; the replacement is `gemini-omni-1.2-flash` ("Gemini Omni Flash"). Imagen 4 (`imagen-4.0-*-001`) was shut down in the Gemini API on **2026-08-17** (replacement `gemini-nano-banana-2.1`). Source: https://ai.google.dev/gemini-api/docs/deprecations, https://ai.google.dev/gemini-api/docs/video
   - Veo 3.1 (GA `veo-3.1-generate-001`, `veo-3.1-fast-generate-001`; Lite in Preview) still exists on Google Cloud's **Gemini Enterprise Agent Platform (ex-Vertex AI)**. Source: https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate
   - In **Google Flow**, Veo 3.1 Fast, Veo 3.1 Quality and Omni Flash 1.1 **retire on 2026-12-05**; Veo Extend retired 2026-11-05. Flow keeps Omni Flash 1.2 and Veo 3.1 Lite. Source: https://support.google.com/flow/answer/16526234?hl=en
   - OpenAI `gpt-image-1` was **shut down 2026-10-23**; `gpt-image-1.5` and `gpt-image-1-mini` shut down **2026-12-01**. Current: `gpt-image-2.6-sunburst` / `gpt-image-2.6-flare`. Source: https://platform.openai.com/docs/deprecations
2. **Higgsfield "Unlimited" never applies through the MCP.** "Unlimited & free gens work only on higgsfield.ai … not available in MCP/CLI, Canvas, or Supercomputer." Every MCP generation spends credits. [verified] https://higgsfield.ai/pricing.md
3. **Google Flow image generation costs 0 credits**, capped per day (Pro: 100 Nano Banana Pro/day, 1,000 Nano Banana 2.1 + 2 Lite/day). But Flow has **no API**: it is a browser tool the Criadora drives by hand. [verified] https://support.google.com/flow/answer/16729550?hl=en
4. **Two first-party Higgsfield posts disagree on Seedance 2.0 prices** (45 vs 60 credits for 5 s at 1080p). The repo table matches the lower one. Confirm with `models_explore` before quoting a Plano. [sourced] (details in section 1.3)
5. **Per-video AI imagery is cheap next to a channel's output, but the route spread is 7x.** Recipe A (250 stills, 1 try) costs $3.50 on the cheapest script API, $12.60 on the Gemini API and $21.50-$24.60 on Higgsfield at durable monthly prices ($6.70 only at a sale price that ends 2026-12-01 and needs annual prepay). Adding 20 five-second clips adds about 30% on Higgsfield, 60% on Gemini and 180% on the cheapest route. Clip count is the real cost driver: the exemplar's Galveston video is about 58% animated AI clips (section 5).
6. **YouTube disclosure is required** for this genre whenever the imagery is photorealistic: "Generates a realistic scene that didn't actually occur" and "Alters footage of a real event or place". The Data API exposes it as `status.containsSyntheticMedia`. [verified] (section 7)

---

## 1. Higgsfield (current route, official MCP)

### 1.1 Plans and USD per credit

Source: https://higgsfield.ai/pricing.md ("Last updated: 2026-11-30", US prices; a Black Friday sale ends 2026-12-01 00:00 UTC). [verified]

| Plan | Credits / month | Monthly billing | Annual billing (per month) | USD / credit, monthly | USD / credit, annual |
|---|---|---|---|---|---|
| Free | 0 | free | free | n/a | n/a |
| Starter | 270 | $19 | $19 ($228/yr) | $0.0704 | $0.0704 |
| Plus | 1,200 | $40 first month, then $59 | $30 ($360/yr; list $59) | $0.0492 | $0.0250 |
| Ultra | 3,000 | $75 first month, then $129 | $40 ($480/yr; list $129) | $0.0430 | $0.0133 |
| Ultra | 6,000 | $140 first month, then $250 | $75 ($900/yr; list $258) | $0.0417 | $0.0125 |
| Ultra | 9,000 | $199 first month, then $375 | $99 ($1,188/yr; list $387) | $0.0417 | $0.0110 |
| Team (2-9 seats) | 1,000 / seat | $55 / seat (list $79) | $45 / seat | $0.055 | $0.045 |
| Scale (5-15 seats) | 2,500 / seat | $119.99 / seat | $80 / seat | $0.048 | $0.032 |

- USD per credit is my arithmetic (plan price / credits). [sourced]
- The annual prices are marked as a sale against a list price. Whether they survive past 2026-12-01 is [unverified].
- Higgsfield's own blog uses **≈$0.049 per credit** (Plus monthly) for its dollar estimates. [sourced] https://higgsfield.ai/blog/higgsfield-pricing-explained
- Subscription credits do not roll over. Credit Packs and Auto-Refill need an active subscription. Pack credits expire after **90 days** (individual plans, per the blog) or **180 days** (enterprise help center). Pack prices are not published on the pricing page. [verified for the rules; pack USD price unverified] https://higgsfield.ai/enterprise-help-center/manage-account/buy-credits.md
- Free plan: no monthly credits, one generation at a time, and outputs "can carry a visible Higgsfield watermark". Paid plans: no visible watermark. [sourced] blog above.
- Parallel generations: Starter 2 videos and 4 images; Plus 6 videos and 8 images. Starter gets "selected models only"; Plus and Ultra get all models. [verified] pricing.md
- Higgsfield also sells a separate pay-as-you-go **API** with its own dollar balance, apart from plan credits (for example Kling 3.0 from $0.071/s, Seedance 2.0 from $0.080/s, Wan 3.0 from $0.038/s). [verified] https://cloud.higgsfield.ai/pricing. ADR 0002 rejected the API-key route for v1, so this is context only.

### 1.2 Credit cost per generation (first-party figures)

Source A: https://higgsfield.ai/blog/higgsfield-pricing-explained ("Credit costs taken from the Higgsfield pricing page and interface in October 2026"). [sourced]

| Model | Setting | Credits |
|---|---|---|
| FLUX.2 Pro | 1 image | 1 |
| Nano Banana Pro | 1 image | 2 |
| Nano Banana Pro 4K | 1 image | 4 |
| FLUX.2 Max | 1 image | 4 |
| Soul 2.0 | 1 image, 2K | 0.125 |
| Seedance 2.0 | 5 s, 720p / 1080p / 4K | 30 / 60 / 130 |
| Seedance 2.5 | 5 s, 720p / 1080p | 35 / 80 |
| Seedance 2.5 | 30 s, 720p | 210 |
| Google Veo 3 Fast with audio | 8 s, 720p | 22 |
| Google Veo 3 with audio | 8 s, 720p | 58 |
| Wan 2.5 Speak | 5 s, 480p / 1080p | 6 / 20 |

Source B: https://higgsfield.ai/blog/ai-video-credits-explained (2026-08-03, "approximate cost"). [sourced]

| Model | 5 s 720p | 5 s 1080p | 10 s 720p | 10 s 1080p |
|---|---|---|---|---|
| Seedance 2.0 | 23 | 45 | 45 | 90 |
| Kling 3.0 | 10 | 12.5 | 20 | 25 |
| Cinema Studio | 25 | 50 | 50 | 100 |
| Wan 2.7 | 8 | 13 | 15 | 25 |

Soul Cinema, the upscalers and `image_background_remover` have no published credit cost. [unverified] Read them with `models_explore` (or the cost quote on Generate).

### 1.3 Check against the repo table (`level-2-higgsfield.md` section 4)

| Repo row | Repo cost | Live first-party figure | Status |
|---|---|---|---|
| `nano_banana_pro`, 2k | 2 cr | 2 cr per image; 4 cr at 4K (Source A) | **matches** |
| `image_references` variation | 2 cr | same model price | matches |
| `kling3_0`, pro, sound off | ~1.75 cr/s | 2 cr/s at 720p, 2.5 cr/s at 1080p (Source B; mode and sound not stated) | **flag**: the live figure is 14-43% higher. Confirm with `models_explore`. |
| `seedance_2_0`, 1080p | ~9 cr/s | 9 cr/s (Source B, 45/5 s) **vs** 12 cr/s (Source A, 60/5 s) | **flag**: the two first-party posts disagree. Quote the higher until confirmed. |
| `veo3_1`, `veo-3-1-fast`, 8 s | 22 cr | "Google Veo 3 Fast with audio, 8 s, 720p: 22" (Source A) | number matches, **but the model is at risk**: Google retires Veo 3.1 Fast in Flow on 2026-12-05 and shut the Gemini API preview on 2026-10-22. Higgsfield's model guide lists only "Google Veo 3.1 Lite" among Veo models. Whether `veo3_1` fast is still in the MCP catalog is [unverified]. |
| (missing) | n/a | Seedance 2.5 is now Higgsfield's default new-clip route ("Is this a new clip? Check Seedance 2.5") | consider adding |
| (missing) | n/a | Soul 2.0 at 0.125 cr per 2K image; Soul Cinema "film frames" | strong candidate for cheap realistic stills; check its cost in `models_explore` |

Model routing guide: https://higgsfield.ai/enterprise-help-center/platform/ai-models.md (updated 2026-11-01). [verified]

### 1.4 What the MCP exposes

Source: https://higgsfield.ai/enterprise-help-center/platform/integrations.md (updated 2026-11-01). [verified]

- "Generate images and video; upscale, remove backgrounds, expand; use Kling Motion Control, Soul characters and Elements; create voiceover, voice clones and dubbing; send outputs to folders; run Ad Multiplier."
- Reference files: "ask Higgsfield to open its upload window, upload there, and wait for confirmation before generating. A file attached only to the Claude chat is not automatically passed to Higgsfield." This affects anchor images (section 6): the plugin cannot pass local files directly.
- So the MCP covers image, image-to-video (start and end frame on Kling 3.0, Seedance, Wan), upscale and character consistency (Soul characters, i.e. Soul ID). [verified at feature level]
- Soul ID training itself ("A paid plan is required for … Soul ID characters") is documented for the web app. Whether the MCP can **train** a Soul ID or only use an existing one is [unverified].
- Batch limit: `generate_image_batch` takes 1-12 images per call. Sources: the repo table and a third-party connector listing (https://www.gumloop.com/connectors/higgsfield-mcp). No official tool reference was found. [unverified]
- Higgsfield exposes **no seed** ("Higgsfield doesn't expose … seed … The one exception is the 3D lanes"). [verified] ai-models.md section 1.2.

### 1.5 Commercial use (Terms of Use, "Last updated: October 23, 2026")

Source: https://higgsfield.ai/terms-of-use-agreement [verified]

- "Company does not claim ownership of any of your Inputs or Outputs, nor does it restrict your commercial use of Outputs. Your rights in Outputs you have generated and exported survive cancellation of your subscription…"
- Higgsfield may use Inputs and Outputs to train its models (opt-out only by deleting content or the account; Enterprise excluded). Outputs "may not be unique across users".
- "Company may embed machine-readable watermarks, secure metadata, or content-provenance signals (such as those based on the C2PA / Content Credentials standard) into Outputs." This matters for YouTube auto-labelling (section 7).
- The MCP and CLI are licensed "solely for your own personal or internal business purposes". A creator publishing her own channel fits that.

### 1.6 Hosts this route needs (network allowlist)

- `mcp.higgsfield.ai` (MCP endpoint) and `higgsfield.ai` (OAuth login). [verified]
- The host of the asset download URLs the MCP returns. [unverified] Read it from the first `gerados.json` entry and add it to the allowlist.

---

## 2. Google

### 2.1 Google Flow (web app, subscription credits)

Sources: https://support.google.com/flow/answer/16526234?hl=en (credits), https://support.google.com/flow/answer/16352836?hl=en (models), https://support.google.com/flow/answer/16729550?hl=en (images), https://support.google.com/flow/answer/16353333?hl=en (FAQ). [verified]

**Plans and monthly Flow credits** [verified]: everyone gets 50 credits/day. On top of that: Google AI Plus +200/month, Pro +1,000/month, Ultra $100 ("Ultra 5x") +10,000/month, Ultra $200 ("Ultra 20x") +25,000/month. Credits do not roll over. Pro and Ultra can buy top-up AI credits in 2,500, 5,000 or 20,000 lots (not in Japan, not on Plus): https://support.google.com/googleone/answer/17103110

**Plan prices**: Ultra is $100 and $200/month (Google blog, 2026-05-19: "launching a $100/month AI Ultra plan", top tier cut "from $250 to $200"). [verified] https://blog.google/products-and-platforms/products/google-one/google-ai-subscriptions/. The Pro and Plus USD prices did not render on one.google.com from this network. Pro at about $19.99/month is [unverified] (third-party only). AI-credit top-up USD prices: [unverified].

**Video credit costs in Flow** [verified]:

| Model | Setting | Credits |
|---|---|---|
| Omni Flash 1.2 | up to 10 s, 360p / 720p | 1 / 3 per second |
| Omni Flash 1.2 (subscribers) | 11-15 s | 360p: 2/s extra; 720p: 6/s extra |
| Omni Flash 1.2 | upscale to 720p or 1080p | 0 credits for 1-10 s |
| Omni Flash 1.2 | upscale to 4K (Ultra only) | 50 flat for 1-10 s |
| Veo 3.1 Lite | 4/6/8 s, 720p | Ultra 5, others 10 per generation |
| Veo 3.1 Fast (retires 2026-12-05) | 4/6/8 s | non-Ultra 20, Ultra 10 |
| Veo 3.1 Quality (retires 2026-12-05) | 8 s | 100 |

"Credit costs … are per generation, not per request. … a single request … may generate 2 videos." Set outputs to 1.

So a 5 s image-to-video clip ("Frames to Video") at 720p on Omni Flash 1.2 costs 15 credits, upscaled free to 1080p. Pro's 1,000 credits/month cover about 66 such clips. [sourced: arithmetic]

**Images in Flow** [verified]: "Generating and upscaling images in Google Flow does not currently use your monthly Google Flow credits or AI credits." Daily limits:

| Model | No plan | Plus and Pro | Ultra |
|---|---|---|---|
| Nano Banana Pro | 20/day | 100/day | 500/day |
| Nano Banana 2.1 + 2 Lite (shared) | 400/day | 1,000/day | 1,000/day |
| 2K upscale | 200/day | 200/day | 200/day |
| 4K upscale | n/a | n/a | 200/day |

**Watermark** [verified]: "All outputs generated in Google Flow using Veo, Omni, or Nano Banana include invisible SynthID watermarks." A visible watermark is controlled by a "Visible watermarking" toggle and is forced "for users in India, South Korea, and Vietnam who are not on the Google One AI Ultra 20x Plan." Brazil and the US are not in that list.

**Commercial use** [verified]: the Flow FAQ points to the Google Terms of Service: "Google won't claim ownership over that content". Flow data may be human-reviewed and kept up to 18 months while "Help improve Google Flow" is on (https://support.google.com/flow/answer/17025472?hl=en).

**Fit for the plugin**: Flow has **no API** and Google does not document automating it. The plugin can only (a) write a per-beat prompt sheet with the reference images to upload, and (b) ingest what she downloads (Google Takeout gives `<id>.mp4` plus `<id>_metadata.json` with prompt, model and references: https://support.google.com/flow/answer/17571126?hl=en). This matches how the exemplar channel works, but it is manual labour: about 250 prompts per video.

Hosts: `labs.google` (browser only). Not script-callable.

### 2.2 Gemini API (script-callable, pay-as-you-go)

Source: https://ai.google.dev/gemini-api/docs/pricing [verified]. **No image or video model has a free tier** in the API ("Free Tier: Not available").

| Model (API id) | Standard price per image | Batch price per image |
|---|---|---|
| Nano Banana 2.1 (`gemini-nano-banana-2.1`) | 1K $0.0336 · 2K $0.0504 · 4K $0.113 | 1K $0.0168 · 2K $0.0252 · 4K $0.0567 |
| Gemini 3.1 Flash Image, Nano Banana 2 (`gemini-3.1-flash-image`) | 0.5K $0.045 · 1K $0.067 · 2K $0.101 · 4K $0.151 | not listed |
| Gemini 3.1 Flash Lite Image, Nano Banana 2 Lite (`gemini-3.1-flash-lite-image`) | 1K $0.0336 | 1K $0.0168 |
| Gemini 3 Pro Image, Nano Banana Pro (`gemini-3-pro-image`) | 1K/2K $0.134 · 4K $0.24 | not listed |
| Gemini 2.5 Flash Image (`gemini-2.5-flash-image`), shuts down 2027-03-15 | $0.039 | $0.0195 |

Video: `gemini-omni-1.2-flash`, $12 per 1M video output tokens: **$0.023/s at 360p, ~$0.07/s at 720p, $0.104/s at 1080p (with upsampling), $0.209/s at 4K**. Output includes native audio. Clip length 3-15 s, from text or reference images. [verified] (Pricing page plus https://ai.google.dev/gemini-api/docs/video.) `gemini-omni-1.1-flash` reroutes to 1.2 from 2026-12-03.

- Watermark: "All generated images include a SynthID watermark." [verified] https://ai.google.dev/gemini-api/docs/image-generation
- Terms: "Google won't claim ownership over that content." On unpaid services Google uses your content to improve products; the paid tier does not ("Used to improve our products: No"). [verified] https://ai.google.dev/gemini-api/terms
- Host: `generativelanguage.googleapis.com` (in the image-generation docs' code samples). [verified]

### 2.3 Google Cloud (Gemini Enterprise Agent Platform, ex-Vertex AI)

Source: https://cloud.google.com/vertex-ai/generative-ai/pricing [verified]. Veo prices are listed "/ 1 count". Per-second billing is the documented Veo convention, but **the page does not say "per second"** in the extracted text. [sourced]

| Model | Video only | Video + audio |
|---|---|---|
| Veo 3.1 (720p/1080p; 4K) | $0.20/s; $0.40/s | $0.40/s; $0.60/s |
| Veo 3.1 Fast (720p / 1080p / 4K) | $0.08 / $0.10 / $0.25 per s | $0.10 / $0.12 / $0.30 per s |
| Veo 3.1 Lite (720p / 1080p), Preview | $0.03 / $0.05 per s | $0.05 / $0.08 per s |

Veo 3.1 clip lengths are **4, 6 or 8 s** (no 5 s); reference-image-to-video is 8 s only; Lite does not take reference images. [verified] https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate. Content Credentials (C2PA) are supported.

Imagen (Vertex price list, still listed although retired from the Gemini API): Imagen 4 Fast $0.02, Imagen 4 $0.04, Imagen 4 Ultra $0.06, Imagen 4 upscaling $0.06 per image. [verified price; availability on Vertex after the Gemini API shutdown is unverified]

Hosts: `{region}-aiplatform.googleapis.com`, plus `storage.googleapis.com` if outputs go to Cloud Storage [unverified]. A Cloud project with billing is needed, which is heavy for a non-technical Criadora.

---

## 3. Other script-callable image APIs

| Provider / model | Price per image | Notes | Source |
|---|---|---|---|
| **BFL FLUX 3 Image Klein** | 768² $0.008 · 1K $0.009 · 1.5K $0.011 · 2K $0.014 · 4K $0.036 | "Frontier model quality … runs on a single consumer GPU" | https://bfl.ai/pricing [verified] |
| BFL FLUX 3 Image | 1K $0.048 · 2K $0.10 · 4K $0.607 | text and image to image | same [verified] |
| BFL FLUX.2 [pro] | $0.03 first MP + $0.015 each additional MP (≈$0.045 at 1920×1080) | up to 10 reference images (per https://docs.bfl.ai/llms.txt index) | price [verified]; 1080p figure is my arithmetic [sourced] |
| BFL FLUX.2 [klein] 4B / 9B | $0.014 / $0.015 first MP + $0.001 / $0.002 each additional MP | | same [verified] |
| BFL FLUX.2 [max] | $0.07 first MP + $0.03 each additional MP | | same [verified] |
| BFL billing unit | 1 credit = $0.01; batch pricing exists | | https://docs.bfl.ai/quick_start/pricing [verified] |
| OpenAI `gpt-image-2.6-sunburst/flare` | $30 per 1M image output tokens [verified]; the calculator's default state (first quality option, low, at 1024²) shows 823 tokens = **$0.0247** [sourced: inferred from the default selection]; other qualities depend on tokens ("use the calculator") [unverified] | batch $15/1M; up to 16 references (per Higgsfield's table) | https://platform.openai.com/docs/pricing, https://platform.openai.com/docs/guides/image-generation |
| OpenAI `gpt-image-2` (legacy table) | 1536×1024: low $0.005 · medium $0.041 · high $0.165 | | same [verified] |
| Ideogram 4.0 / 4.5 | Turbo/Low $0.03 · Default/Medium $0.06 · Quality/High $0.10 | 3.0 Character Reference $0.10-$0.20 | https://ideogram.ai/pricing/?pricing_tab=api ("as of November 30, 2026") [verified] |
| MiniMax `image-01` (legacy) | $0.0035 | cheapest found; quality not assessed | https://platform.minimax.io/docs/guides/pricing [verified] |
| MiniMax-H3-Image | 1K $0.0218 · 2K $0.0233 | | same [verified] |
| Runway Dev (aggregator, $0.01/credit) | `nano_banana_2.1` 1K 4 cr ($0.04), 2K 6 cr; `gen4_image` 720p 5 cr, 1080p 8 cr; `seedream5.5` 1K 2 cr | | https://docs.dev.runwayml.com/guides/pricing/ [verified] |
| fal (aggregator) | Nano Banana 2 $0.08/image | | https://fal.ai/pricing [verified] |
| Replicate (aggregator) | flux-1.1-pro $0.04; flux-dev $0.025; flux-schnell $3.00 per 1,000 images | | https://replicate.com/pricing [verified] |
| Midjourney | **no official API** | Automation is reported as prohibited by its ToS; the official ToS page returned 403 here | https://docs.midjourney.com/docs/terms-of-service [unverified] |
| Leonardo | not read (403) | | [unverified] |

Hosts seen in the code samples of the docs read this session [verified]: OpenAI `api.openai.com`; BFL `api.bfl.ai` (docs live on `docs.bfl.ml`, dashboard on `dashboard.bfl.ai`); Replicate `api.replicate.com`. BFL, Replicate and fal return results on separate delivery hosts; those hosts were not found in the docs read [unverified]. Ideogram, MiniMax (site `platform.minimax.io`), Runway (docs `docs.dev.runwayml.com`) and fal (site `fal.ai`): API host not found in the docs read [unverified].

### Local options (Apple Silicon, $0 marginal cost)

| Model | Licence | Commercial use | Source |
|---|---|---|---|
| FLUX.1 [schnell] | Apache-2.0 | yes | HF API `black-forest-labs/FLUX.1-schnell` [verified] |
| FLUX.2 [klein] 4B | Apache-2.0 | yes | HF API `black-forest-labs/FLUX.2-klein-4B` [verified] |
| FLUX.1 Krea [dev] | `flux-1-dev-non-commercial-license` | **no** (monetised channel needs a BFL licence) | HF API `black-forest-labs/FLUX.1-Krea-dev` [verified] |
| SDXL base 1.0 | CreativeML OpenRAIL++-M | yes, with use restrictions | HF API `stabilityai/stable-diffusion-xl-base-1.0` [verified] |

Speed: FLUX.2 klein 4B through mflux takes about 30-40 s per 1024 px image on an M1 Max 64 GB, and about 9 s at 512² in 4-bit. [sourced, third-party] https://lilting.ch/en/articles/flux2-klein-4b-mflux-iris-m1-max, https://huggingface.co/ar9av/FLUX.2-klein-4B-mflux-4bit. So 250 images take about 2-3 h on a Max-class Mac, longer on a base M-chip.

Host: `huggingface.co` once, for the weights download.

---

## 4. Video model alternatives (USD per second, script-callable)

The official Kling (https://kling.ai/dev/pricing) and BytePlus Seedance (https://docs.byteplus.com/en/docs/ModelArk/1544106) pages showed **no prices** without JavaScript. Their official per-second rates are [unverified]. The prices below come from first-party reseller price lists.

| Model | Price | Where | Label |
|---|---|---|---|
| Gemini Omni Flash 1.2 | 360p $0.023/s · 720p ~$0.07/s · 1080p $0.104/s (audio included) | Gemini API | [verified] |
| Veo 3.1 Lite | 720p $0.03/s · 1080p $0.05/s (video only); 4/6/8 s clips | Google Cloud | [verified] |
| Veo 3.1 Fast | 1080p $0.10/s video only | Google Cloud | [verified] |
| Kling 3.0 standard / pro (no audio) | 9 cr/s ($0.09/s) / 12 cr/s ($0.12/s) | Runway Dev | [verified] |
| Kling 3.0 Pro (sound on) | Higgsfield API $0.144/s vs fal $0.168/s ("14.1% lower cost" on Higgsfield) | cloud.higgsfield.ai comparison | [sourced] |
| Kling v3 Pro image-to-video | $0.14/s | fal | [verified] |
| Kling 3.0 | from $0.071/s | Higgsfield API | [verified] |
| Seedance 2.0 | from $0.080/s (480p) | Higgsfield API | [verified] |
| Seedance 2.5 | 720p 30 cr/s ($0.30/s) · 1080p 68 cr/s; 80-credit minimum | Runway Dev | [verified] |
| Runway Gen-4 Turbo / Gen-4.5 | $0.05/s / $0.12/s | Runway Dev | [verified] |
| MiniMax-H3 (official) | 768P $0.08/s · 2K $0.13/s | MiniMax | [verified] |
| MiniMax Hailuo 2.3 Fast (legacy) | $0.19 per 768P 6 s clip (≈$0.032/s) | MiniMax | [verified] |
| MiniMax Hailuo 02 (legacy) | $0.10 per 512P 6 s clip | MiniMax | [verified] |
| Luma Ray3.2 | 5 s T2V/I2V: 100 credits at 720p, 400 at 1080p; USD per credit not shown | https://lumalabs.ai/api/pricing | [unverified USD] |
| BFL FLUX 3 Video | HD $0.15/s · FHD $0.24/s; Draft HD $0.06/s | https://bfl.ai/pricing | [verified] |
| Wan 3.0 | from $0.038/s | Higgsfield API | [verified] |

---

## 5. Cost per video (the requested table)

### Assumptions

- 25 min = 1,500 s. At one visual change every ~6 s that is **~250 beats** (range 200-350 at 4-8 s; scale linearly). The sibling note `exemplar-dissection.md` measured ~6-7 s per shot in the history niche (8-10 shots/min) and ~3-4 shots/min in the space niche, so 250 is the upper end for history and about 2x too high for space essays.
- **A**: 250 AI stills, all animated by Ken Burns in Remotion.
- **B**: 200 AI stills + **20 clips of 5 s** (100 s of AI video). Each clip is image-to-video from one of the 200 stills, so it adds no extra still.
- **C**: 125 stock/archival beats ($0) + **100 AI stills** + **10 clips of 5 s** (50 s). The brief's "10% AI clips" would be ~25 clips of 250 beats; I used the brief's literal "10 AI clips". Scale clips linearly if the measured cadence differs.
- Stills at 16:9, 2K-class. Clips silent (narration is the only sound), 1080p or upscaled to 1080p.
- **1 try** per kept asset in the table. Realistic **×1.5** for retries is shown separately. Every finished generation is billed, including rejects (Higgsfield blog and Flow help both say so).
- TTS, stock licences and Remotion rendering are out of scope.

### Route models used

- **Higgsfield MCP**: Nano Banana Pro 2 cr per still; Kling 3.0 5 s 1080p 12.5 cr per clip. Priced at **$0.049/cr (Plus monthly)** and **$0.043/cr (Ultra 3,000 monthly list)**. The sale price $0.0133/cr (Ultra 3,000 annual, $480 prepaid) gives A/B/C = $6.70 / $8.70 / $4.30, but the sale ends 2026-12-01 00:00 UTC.
- **Google Gemini API**: Nano Banana 2.1 2K $0.0504 (Batch $0.0252); Omni Flash 1.2 1080p $0.104/s, so a 5 s clip costs $0.52.
- **Cheapest script API**: BFL FLUX 3 Image Klein 2K $0.014 per still; clips on Gemini Omni Flash 1.2 at 720p, ~$0.07/s, so $0.35 per 5 s clip (reference-image input documented; upscale to 1080p in post or accept 720p). A cheaper clip leg, Veo 3.1 Lite 720p video-only on Google Cloud at $0.03/s (6 s = $0.18), is **not** used: its price unit is shown as "count" (per second assumed), it is in Preview, and the Cloud model page contradicts itself on image input. If Lite's start-frame input is confirmed, B drops to $6.40 and C to $3.20.
- **Google Flow** (manual): stills 0 credits within daily limits; Omni Flash 1.2 720p 5 s = 15 credits, upscaled free to 1080p.

### Table (USD per video, 1 try)

| Recipe | Higgsfield @ $0.049/cr (Plus monthly) | Higgsfield @ $0.043/cr (Ultra 3,000 monthly) | Gemini API (standard) | Gemini API (images on Batch) | Cheapest API (FLUX 3 Klein + Omni Flash 720p) | Google Flow (manual) |
|---|---|---|---|---|---|---|
| A: 250 stills | 500 cr = **$24.60** | **$21.50** | **$12.60** | **$6.30** | **$3.50** | 0 credits; needs 3 days of NB Pro on Pro, or 1 day of NB 2.1 |
| B: 200 stills + 20 clips | 650 cr = **$32.00** | **$27.95** | $10.08 + $10.40 = **$20.50** | **$15.40** | $2.80 + $7.00 = **$9.80** | 300 credits (30% of Pro's month) |
| C: 100 stills + 10 clips | 325 cr = **$16.00** | **$13.98** | $5.04 + $5.20 = **$10.20** | **$7.70** | $1.40 + $3.50 = **$4.90** | 150 credits |

All cells are my arithmetic from the verified unit prices above. [sourced]

- **×1.5 retries**: Higgsfield Plus-monthly A/B/C = $36.90 / $47.90 / $24.00; Gemini standard = $18.90 / $30.70 / $15.40; cheapest = $5.25 / $14.70 / $7.35.
- **Swap sensitivity on Higgsfield**:
  - Seedance 2.0 1080p clips instead of Kling (45-60 cr per 5 s) put B at 1,300-1,600 cr = **$64-79** on Plus monthly.
  - Soul 2.0 stills (0.125 cr) instead of Nano Banana Pro cut A to **31 cr ≈ $1.50**. Check that Soul Cinema / Soul 2.0 hold the dark-cinematic look and that the MCP price matches.
- **Clip-heavy mix like the exemplar** (Galveston ≈ 58% animated AI clips, so ~130 clips of 5 s in 250 beats, 1 try): Higgsfield Kling 1080p 1,625 cr = $80 (Plus monthly) / $70 (Ultra 3,000 monthly); Gemini Omni Flash 1080p $68; Omni Flash 720p $46. Stills for the clips' start frames add $1.80-$6.50. [sourced: arithmetic]
- **Plan fit (Higgsfield)**: Plus (1,200 cr/month) covers about 1 video of B at ×1.5 (975 cr); Ultra 3,000 covers about 3. The Kit's `creditos.porVideo` and `creditos.porMes` should be sized from these numbers.
- **Flow**: marginal cost $0 inside the plan (Pro ≈ $19.99/month [unverified]). The cost is the Criadora's time: ~250 manual prompts and downloads per video.

---

## 6. Visual consistency across a 25-minute video

### What the providers document

**Higgsfield** (https://higgsfield.ai/enterprise-help-center/platform/ai-models.md) [verified]:
- "Reproducibility is structural: identity and look are held by references, persistent assets, and anchor images … the platform's answer to 'make this again' is an asset, not a number." There is no seed.
- Loop: "anchor assets first, then fan out … When a character drifts across shots, that is an outer-loop problem (a bad anchor)."
- Recurring person: train a **Soul ID** (varied angles and expressions, one identity, no group shots, no sunglasses). It plugs into Soul 2.0 / Soul Cinema. Soul models take 1 reference, and "text OR ref, never both".
- Nano Banana Pro: "Architect the reference slots: assign each one a role and state it in the prompt … Keep a style board as a constant input across a campaign (build it with Moodboard)." Up to 14 references.
- Clip chaining: "Extract clip A's final frame … Verify it at full size … Pin it as clip B's start frame … Use the same anchor and the same lighting wording in both prompts." Also: "extend once or twice, then re-anchor with a fresh start frame."
- "Models are not ranked on a single quality scale": do not mix image models inside one Vídeo without reason.

**Google** [verified]:
- Nano Banana models: up to 14 reference images. Per the image docs table, the first column (Gemini 3.1 Flash Image) holds up to 10 object images and 4 character images. Gemini 3 Pro Image holds up to 6 objects, 5 characters and 3 style references. https://ai.google.dev/gemini-api/docs/image-generation
- Flow: "ingredients" (`@asset` and `@character` references) keep "the same images for your character and key objects from one clip to the next". "Provide subject or product references on a plain or segmented background." https://support.google.com/flow/answer/16729550?hl=en

**BFL**: FLUX.2 and FLUX 3 "combine up to ten references", and BFL video can "pin a still as the exact opening frame, pin both ends of time, or steer identity with reference images". [sourced: quoted from the doc index https://docs.bfl.ai/llms.txt; the linked pages were not opened] A `seed` parameter on the BFL API is [unverified] this session.

**OpenAI**: several reference images per request. `gpt-image-2` "processes every image input at high fidelity automatically". [verified] https://platform.openai.com/docs/guides/image-generation

### Recommendation for the plugin

This is my synthesis, not a provider statement.

1. **Style bible per Projeto** (one file): a fixed style suffix appended to every prompt, covering medium, lens, film stock and grain, lighting, palette words, aspect ratio and "no text". Add one or two **style-board anchor images** generated first and passed as a style reference on every call that accepts references.
2. **Cast and location anchors per Vídeo**: for each recurring figure (an anonymous "survivor", a ship, a city), generate a character sheet (front, ¾, profile) once and approve it at the Gate. Every later prompt names it by slot role. On Higgsfield, upload the anchors through the MCP upload window first. Use Soul ID only for a truly recurring person.
3. **One image model per Vídeo** (default Nano Banana Pro / 2.1, or Soul Cinema on Higgsfield). Switch only per scene type, and record the model in `gerados.json`, which already stores the model.
4. **Clips start from approved stills** (image-to-video, start frame). Optionally pin the end frame. Never extend more than twice without re-anchoring.
5. **Unify in Remotion at 0 cost**: one global colour grade (LUT or overlay), grain, vignette and letterbox over every still, clip and stock shot. This is also what blends free archival footage with AI stills in recipe C.
6. **Seeds are not a strategy here**: Higgsfield and Gemini do not expose them. Consistency comes from references.

---

## 7. YouTube "altered or synthetic content": a production requirement

Source: YouTube Help, "Disclosing use of GenAI content", https://support.google.com/youtube/answer/14328491?hl=en [verified]

- "We require creators to disclose AI-generated or altered content that seems realistic." Creators **must** disclose content that:
  - "Makes a real person appear to say or do something they didn't do."
  - "Alters footage of a real event or place."
  - "Generates a realistic scene that didn't actually occur."
  - "Creates music that's the main focus of the video."
- Examples that require disclosure, close to this genre: "AI generated extra footage of a real place", and "Showing a realistic depiction of a tornado or other weather events moving toward a real city that didn't actually happen". Photorealistic AI reconstructions of a historical disaster or of people in distress therefore fall under it.
- No disclosure needed for "non-realistic content", e.g. "Using an AI-generated or altered animation of a missile in a fully animated video". Also exempt: minor edits (colour, filters), "Production assistance, like using generative AI tools to create or improve a video outline, script, thumbnail, title, or infographic", and "Video sharpening, upscaling or repair".
- How: YouTube Studio → upload → **Attributes → "AI use" → Yes**. A label is added. Photorealistic content may get the label on the player itself.
- "Disclosing AI content alone won't limit a video's audience or impact its eligibility to earn money."
- **Auto-labelling**: YouTube may apply the label itself for "Content that contains C2PA metadata" or content its systems detect. Higgsfield (C2PA/Content Credentials) and Google (SynthID; Veo supports C2PA) both mark outputs, so an undisclosed realistic AI video can be labelled anyway.
- API: `status.containsSyntheticMedia` (boolean) in `videos.insert` / `videos.update` "allows the channel owner to disclose that a video contains realistic Altered or Synthetic (A/S) content". [verified] https://developers.google.com/youtube/v3/docs/videos

**Production rule for the plugin**: when any generated still or clip in the Vídeo is photorealistic (the dark-cinematic style), the Entrega:

- marks the Vídeo `sinteticoRealista: true`;
- writes the upload checklist line "AI use → Yes" (or sets `containsSyntheticMedia: true` if the plugin ever uploads);
- adds a one-line disclosure to the description draft, e.g. "Some scenes are AI-generated reconstructions."

An all-illustrated Vídeo (paper cut-out, flat 2D) does not need the flag. The style chosen in the Plano decides it, and `gerados.json` is the evidence.

---

## 8. Gaps to close before building

- Higgsfield: read live costs with `models_explore` for `kling3_0`, `seedance_2_0`, Seedance 2.5, Soul 2.0 / Soul Cinema, `veo3_1` fast (still listed?), upscale and background remover. Also check whether the MCP can train a Soul ID, and which host serves downloads.
- Google: the Pro and Plus plan USD prices and the AI-credit top-up USD price (the page did not render here). Confirm the Veo "count" unit is per second.
- Official Kling and BytePlus Seedance per-second API prices (JS-only pages).
- OpenAI gpt-image-2.6 medium and high token counts at 1536×1024 (calculator is JS).
- Midjourney ToS automation clause (403).
