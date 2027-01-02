# Platform rules for the Texto do post (Reels, TikTok, YouTube Shorts)

The rules the Social media follows when it writes the Texto do post for a small Brazilian creator posting in pt-BR: the first line, the text, the hashtags and, for Shorts, the title. Condensed from a 2026-09-30 research pass; platform pages are cited directly.

Every rule is one top-level bullet and carries three things: a **source label**, a **`sourced:` date** and the **platform URL** it came from. The labels are the ones the research used:

| Label | Meaning | Use |
|---|---|---|
| `[official]` | A platform help center, newsroom, creator account, community guideline or a named platform executive. | Bright-line rules the Revisor de plataforma may reject on. |
| `[study]` | A data-backed study with a stated sample and method. Correlational. | Guidance only. |
| `[marketing]` | A blog or guide with no stated method. | Guidance only, never a reason to reject a post. |

Some official pages (TikTok Creator Academy, the Instagram Help Center) render as JavaScript shells and could not be fetched directly; a rule says so when it was read through a secondary source. The platforms change these limits often: when the newest `sourced:` date is more than 6 months old, warn the Criadora to double-check the limits. The maintainer refreshes the file quarterly and moves each `sourced:` date forward only for a rule re-checked that day.

## How the platforms use the post text

- [official] Distribution on all three platforms follows viewer behaviour (watch time, completion, likes, sends, swipe-away). The post text mainly helps classification and search matching, so it never replaces a good video. sourced: 2026-09-30 <https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you>
- [official] Instagram Search matches the text she types against usernames, bios, captions, hashtags and places, and "the text you enter in the search bar is by far the most important signal for Search": put the keywords in the caption, not in the comments. Accounts that post spam lower their own search ranking. sourced: 2026-09-30 <https://about.instagram.com/blog/announcements/break-down-how-instagram-search-works>
- [official] TikTok's For You feed reads "video information" (captions, sounds, hashtags) and the viewer's language and country settings, so write the keywords in pt-BR, spelled the way people type them. sourced: 2026-09-30 <https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you>
- [official] On TikTok, tiny or off-screen keyword text is a myth and can get a video flagged as spam: add only relevant text. Read through a secondary source (the page did not render). sourced: 2026-09-30 <https://www.tiktok.com/creator-academy/article/Getting-discovered-with-Search>
- [official] On YouTube Shorts the audience is the algorithm and there is no magic formula for hashtags; they are optional and useful for real-world events or topics (Todd Sherman, 2023). Read through press coverage. sourced: 2026-09-30 <https://www.socialmediatoday.com/news/youtube-advice-for-shorts-creators-hashtags-algorithm/691835/>

## First line

- [official] Put the video's main keyword in plain pt-BR in the first line: Instagram Search and TikTok's video information match the literal words of the post. sourced: 2026-09-30 <https://about.instagram.com/blog/announcements/break-down-how-instagram-search-works>
- [marketing] Write the first line as the hook plus the main keyword, at most about 100 characters on Instagram and TikTok, then 1 to 3 honest sentences that reuse the words people search for. The length is marketing guidance that fits the official text-match above; no platform publishes it. sourced: 2026-09-30 <https://about.instagram.com/blog/announcements/break-down-how-instagram-search-works>
- [marketing] The text visible before the cutoff depends on the app's screen: about 125 characters in the Instagram feed and 55 to 60 on the Reels tab, 100 to 150 on TikTok. Put the hook and the keyword before that point, and confirm the cutoff in the app. No platform publishes these lengths; they come from marketing guides. sourced: 2026-09-30 <https://about.instagram.com/blog/announcements/break-down-how-instagram-search-works>

## Hashtags

- [official] Instagram allows at most 5 hashtags in a post or Reel since 2025-12-18, and says fewer, more targeted hashtags beat many generic ones. sourced: 2026-09-30 <https://www.threads.com/@creators/post/DSalXGPCWM4/new-hashtag-guidance-starting-today-instagram-will-allow-up-to-hashtags-in-a>
- [official] YouTube ignores every hashtag on a video or playlist that has more than 60 hashtags, and may remove such content from uploads or search: "the more tags you add, the less relevant they become". Never add misleading or unrelated hashtags. sourced: 2026-09-30 <https://support.google.com/youtube/answer/6390658?hl=en>
- [official] YouTube shows up to three of the hashtags it considers most engaging above the video title; these are not simply the first three. sourced: 2026-09-30 <https://support.google.com/youtube/answer/6390658?hl=en>
- [official] Instagram's head, Adam Mosseri, has said hashtags do not improve reach but help search (2022, 2024, 2025), so a few specific hashtags are enough. Reported by the press. sourced: 2026-09-30 <https://www.digitalinformationworld.com/2025/02/adam-mosseri-declares-hashtags-useless.html>
- [study] A Metricool study of 24.36 million Instagram posts from 375,118 accounts (January to February 2025 against 2026, published 2026-06-16) found posts with at least one hashtag had 31.70% fewer views and 33.89% fewer interactions than average. Correlational, so it does not prove hashtags hurt. sourced: 2026-09-30 <https://metricool.com/press-release-instagram-study-2026/>
- [marketing] Use 3 to 6 relevant hashtags on TikTok, broad and niche together (the Social media keeps to 3 to 5); TikTok sets no hashtag-count cap of its own. sourced: 2026-09-30 <https://metricool.com/tiktok-hashtags/>
- [official] Instagram takes a caption of at most 2,200 characters, credits included: "Maximum 2200 characters, 30 hashtags, and 20 @ tags" (Meta's reference for publishing a Reel; its 30 hashtags are older than the cap of 5 above). The `texto-do-post` check refuses a longer section. sourced: 2027-01-02 <https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media>
- [marketing] The TikTok caption limit is 4,000 characters (it was 2,200). The check refuses a longer section. sourced: 2026-09-30 <https://typecount.com/blog/tiktok-caption-character-limit>
- [marketing] Above the Instagram cap, the post is reportedly blocked or the extra hashtags dropped, with caption and comment hashtags counted together. Unverified. sourced: 2026-09-30 <https://creatorlanehq.com/blog/instagram-5-hashtag-limit-2026>

## Forbidden filler hashtags

- [official] Never use generic filler hashtags: `#fyp`, `#foryou`, `#viral`, `#explore`, `#reels`, `#trending`. No platform says they help, Instagram says hashtags do not raise reach, and hashtag stuffing and irrelevant trending tags count as spam that lowers search ranking. sourced: 2026-09-30 <https://about.instagram.com/blog/announcements/break-down-how-instagram-search-works>
- [marketing] Brazilian listicles push English `#fyp`, `#viral`, `#trending` and `#explorepage` with no evidence, and such tags may attach the video to a non-Brazilian audience. Use English hashtags only when the topic itself is searched in English (`#skincare`, `#chatgpt`). sourced: 2026-09-30 <https://www.tiktok.com/discover/melhores-hashtags-para-2025>

## YouTube Shorts title and description

- [official] The Shorts description holds up to 5,000 characters and helps search. The check refuses a longer one. sourced: 2026-09-30 <https://support.google.com/youtube/answer/12948449?hl=en>
- [official] YouTube Help: "Video titles have a character limit of 100 characters and cannot include invalid characters." The `texto-do-post` check rejects a longer Shorts title. sourced: 2026-09-30 <https://support.google.com/youtube/answer/57407?hl=en>
- [marketing] Write the Shorts title as a human hook plus the keyword, with the hook in the first ~40 characters (the part visible in the feed) and no hashtags in the title. No YouTube page states the ~40 characters; it comes from marketing guides. sourced: 2026-09-30 <https://support.google.com/youtube/answer/12948449?hl=en>
- [official] Put 2 to 3 relevant hashtags and one sentence of context in the Shorts description: YouTube shows a video's hashtags above its title, taken from the description. sourced: 2026-09-30 <https://support.google.com/youtube/answer/6390658?hl=en>
- [official] YouTube's spam policy forbids maliciously misleading titles, thumbnails and descriptions, tag stuffing in the description, and rewards in exchange for likes, views or subscribers. sourced: 2026-09-30 <https://support.google.com/youtube/answer/2801973?hl=en>
- [marketing] Links in a Shorts description are not clickable (2023). sourced: 2026-09-30 <https://www.phonearena.com/news/youtube-shorts-blocks-clickable-links_id149677>

## Engagement bait

These rules are for the Texto do post. On the picture of a long YouTube video, the studio's own Convite (like, subscription and bell) is allowed:

- [official] YouTube's fake engagement policy: "You're allowed to encourage viewers to subscribe, hit the like button, share, or leave a comment." It forbids rewards for engagement, subscribers traded for subscribers and content that exists only to ask for engagement. sourced: 2026-12-30 <https://support.google.com/youtube/answer/3399767?hl=en>
- [official] Never ask for likes, comments, shares, tags, votes or a specific comment word ("comenta SIM", "curte se concorda", "marca 3 amigos"), and never promise rewards or giveaways for engagement. Instagram's recommendation guidelines exclude "clickbait, engagement bait, or which promotes a contest or giveaway". Read through a secondary source (the page did not render). sourced: 2026-09-30 <https://help.instagram.com/313829416281232/>
- [official] Meta defines engagement bait as posts that explicitly request engagement (votes, shares, comments, tags, likes or other reactions). This page is scoped to Facebook. sourced: 2026-09-30 <https://transparency.meta.com/features/approach-to-ranking/content-distribution-guidelines/engagement-bait/>
- [official] TikTok's Community Guidelines (effective 2025-09-13) make "like-for-like" promises and false incentives for gifting or following ineligible for the For You feed. Read through a mirror of the guidelines. sourced: 2026-09-30 <https://github.com/OpenTermsArchive/contrib-versions/blob/main/TikTok/Community%20Guidelines.md>
- [study] A Metricool study found posts with a question got 36.70% more comments and comment-focused calls to action 202.78% more, about comments and not reach. Correlational. A genuine question tied to the video is fine; formulaic bait is penalised. At most one genuine question or call to action per post. sourced: 2026-09-30 <https://metricool.com/press-release-instagram-study-2026/>

## Honest claims

- [official] Never write misleading or clickbait claims, invented numbers or fake urgency: YouTube's spam policy and Instagram's recommendation guidelines both penalise them. Take every claim from what the Criadora said in the video. sourced: 2026-09-30 <https://support.google.com/youtube/answer/2801973?hl=en>
- [official] Never word an original video as a repost ("créditos: @x"; the credits block of its pictures and music is something else, and always goes in): TikTok marks unoriginal reuploads ineligible for the For You feed and Instagram penalises aggregator reposting. sourced: 2026-09-30 <https://www.engadget.com/2160560/instagrams-recommendation-algorithm-will-penalize-unoriginal-photo-and-carousel-posts/>

## Check before posting

- [official] Instagram keeps an unpublished list of restricted hashtags that can be unsearchable or have their recent posts hidden, so the Criadora must look up each hashtag in the app before posting. The Diretor gives her this reminder (and, when this reference is stale, the one to confirm the current limits) in the closing message beside the Texto do post; the Social media leaves both out of the text itself. Read through a secondary source (the page did not render). sourced: 2026-09-30 <https://help.instagram.com/485240378261318>
