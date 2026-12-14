---
title: Licence ledger
type: concept
updated: 2026-12-14
sources: [../sources/canal-dark-research.md, ../../raw/research/canal-dark/notes/free-media-sources.md]
---

# Licence ledger

One record per downloaded third-party asset (image, video, music, SFX, map), kept beside the Projeto, so the video description's credits block can be generated and any claim answered. Proposed by the canal dark research ([source](../sources/canal-dark-research.md)); built in ticket #63 of spec #48 as `licencas.json`, `registrar-licenca`, `bloco-de-creditos`, `importar-musica` and `escolher-musica` ([plugin architecture](plugin-architecture.md)). The built record keeps the asset path and hash, kind, source, the asset page and file addresses, licence id and address, the raw licence terms, the credit line, `usoComercial`, `modificado` and the placements; it stamps the time of the record (`registradoEm`); the research fields for the title, the creator on its own, Content ID status and proof files are not recorded yet.

- Fields: asset id, local path and sha256, kind, source and item id, landing and download URL, download time, title, creator, licence id and URL, raw licence snapshot, attribution flag, `credit_line` verbatim, placement, `commercial_ok`, `modified`, restriction flags, Content ID status, proof files, usage [sourced].
- Script-usable sources with commercial-safe licences: Pexels, Pixabay (24 h cache, download not hotlink), NASA Image and Video Library, Wikimedia Commons (per-file `extmetadata`), Internet Archive/Prelinger, Smithsonian CC0, The Met v1.1, ESA/Hubble, ESA/Webb and ESO (CC BY 4.0, credit unaltered) [verified/sourced].
- Out: Unsplash API (hotlinking required), Freesound API (non-commercial), Mixkit Restricted video, BBC Sound Effects, Wikimedia Maps tiles, bulk OSM tiles, BY-SA/NC/ND music.
- Recordability is decided in one place, the licence module (spec #113, ticket #115): for an entry new to the Registro that is not a music track, the licence must be one of the catalogue's closed `licencasPermitidas` list (`fontes-de-midia.json`), and `urls.pagina`, `urls.arquivo` and `urlDaLicenca` must be on a host of the named source (a `*.` host stands for every subdomain; the source `outra` takes any host). `registrar-licenca` refuses each with its own reason (`licence-not-allowed`, `url-outside-source`) naming the field, and the archive search's conclude step and `receber-lista-de-arquivo` (ticket #118, which records a whole concluded Lista in one write with the placement `cena <N>`) call the same check. An entry already in a Registro is not re-checked, so it still opens, still feeds the credits block and still takes a new placement ([plugin architecture](plugin-architecture.md)). A source's `hosts` hold the host of its asset pages as well as its API and file hosts (ticket #172): `images.nasa.gov`, `www.pexels.com`, `www.metmuseum.org` and, for the Smithsonian, `*.si.edu`, because each museum serves its own object pages; `n2t.net`, the resolver the Smithsonian shares with other institutions, and another source's page host stay refused under that `fonte`.
- Music and most SFX are manual downloads (no API or bots banned); the plugin guides the download and records the licence.
- Default maps: Natural Earth (public domain) rendered locally.
