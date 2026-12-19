# Connecting her YouTube channel

Talk to the Criadora in pt-BR; this reference is for you. It is how her published Vídeos' numbers come by themselves, read only, instead of pasted. Pasting never stops working: the connection is a choice, offered once (see [the estudio skill](../SKILL.md)), and every step below is hers to refuse.

The services server holds the connection: `youtube_status`, `youtube_connect_start`, `youtube_connect_wait`, `youtube_read_numbers` and `youtube_disconnect` (`mcp__plugin_estudio_services__<name>`). The studio asks Google for two permissions that can only read, `youtube.readonly` and `yt-analytics.readonly`, so nothing it does can publish, edit or delete anything on her channel. Her authorization never passes through you, a Bash command, the Estúdio or a Projeto: only the sign-in address does, and Google returns the rest to the server on her own computer.

## 1. Before anything: say who asks, why, and what the warning screen is

In plain words, in this order, before she opens any page:

1. **Who and why.** The Estúdio wants to read, read only, the numbers of her published Vídeos from YouTube: views in the first 7 days, views in the first 28 days and the average percentage viewed. It reads nothing else today. When a later feature needs another kind of number, it asks again, with a new notice and her yes.
2. **What she has to do herself.** Only she can create a small project in her own Google account, switch on two Google services and sign in. You guide each step. It takes about 15 minutes, once.
3. **The warning screen.** When she signs in, Google may show a page called "O Google não verificou este app". Say before she meets it that it is not a danger: the app is hers, made by her for her own channel, and Google only warns about apps it did not check. Which button continues matters (see section 3).
4. **Why the app must not stay in "Testing".** An External project left in "Testando" has its authorization ended by Google after 7 days, so she would sign in again every week. A project in Personal mode has no warning screen and no 7-day end, but only the Google Account that created it can sign in: that is her case. Start from Personal mode (section 3) and keep the other text as the fallback.

## 2. The privacy notice she says yes to first

Show this notice in pt-BR, whole, and ask one question (`AskUserQuestion` when available): does she accept it, to go on. Call `youtube_connect_start` with `avisoAceito: true` only after her yes. When she says no, nothing starts, and she pastes as before. Every fact in it is the truth of this version: change it only together with the code.

> **Aviso de privacidade: leitura do seu canal do YouTube**
>
> - **Quem pede e para quê.** O Estúdio quer ler, só leitura, os números dos seus vídeos publicados no YouTube: visualizações nos primeiros 7 e 28 dias e a porcentagem média assistida. É para você não precisar colar. Hoje ele não lê mais nada. Se um dia precisar de outro tipo de número, vai pedir de novo, com um aviso novo.
> - **O que isto usa.** O Estúdio usa os Serviços de API do YouTube (YouTube API Services). Ao usar a conexão, você também aceita os Termos de Serviço do YouTube: https://www.youtube.com/t/terms. A Política de Privacidade do Google está em http://www.google.com/policies/privacy.
> - **O que ele acessa e guarda.** Os números acima, só dos seus vídeos. Cada número fica no `video.md` do vídeo, no seu computador, com a origem ("lida do YouTube") e o dia em que foi lida. A autorização que o Google entrega ao Estúdio fica num arquivo do seu computador, fora da pasta do seu Estúdio e dos seus Projetos: no Windows, cifrada pelo próprio Windows em `.estudio`, dentro da sua pasta de usuário; no Linux e no WSL, em `~/.config/estudio`, um arquivo que só o seu usuário lê, mas que qualquer programa do seu usuário consegue abrir; no macOS, em `~/Library/Application Support/estudio` (ainda não testado). O ID e o segredo do cliente do seu projeto do Google ficam na configuração do plugin, que o Claude Code guarda em texto simples no Windows e no WSL.
> - **Como usa e com quem compartilha.** Os números servem para mostrar como o vídeo foi e comparar com os seus outros vídeos. Eles são entregues ao Claude, o modelo que conduz o Estúdio, para que ele os explique a você. Não vão para mais ninguém: nem para um rascunho de issue, nem para o pacote de provas, nem para qualquer arquivo que você compartilhe.
> - **Nunca a sua senha.** A sua senha do Google só é digitada na página do Google. O Estúdio nunca a vê.
> - **Como parar.** A qualquer momento, pelo Estúdio ("desconectar"): ele revoga a autorização no Google na hora e apaga do seu computador os números lidos. Os números que você colou ficam. Apagar aqui não apaga nada no YouTube. Você também pode revogar sozinha em https://security.google.com/settings/security/permissions.
> - **Dúvidas e reclamações.** Abra uma issue em https://github.com/rodrigorjsf/studio/issues.

After her yes, the server needs only the sign-in; nothing is written about the notice but the version it covered, kept with the authorization. When `youtube_status` later answers `noticeCurrent: false`, the studio reads something this notice did not cover: show the current notice again, with her yes, and connect again.

## 3. Step by step in Google

She does this in the browser, in her own Google Account, once. Read her the next step only when she has done the one before, and ask what she sees when a page differs from what is described: the names below are the ones Google showed the maintainer (pt-BR) or its documentation, and Google changes its pages.

1. **Create a project.** Open `console.cloud.google.com/projectcreate`, name it, create it. The **name of the app must not contain "YouTube", "YT" or any variant**: Google refuses it and YouTube's rules forbid it. Suggest "Estúdio de vídeo".
2. **Switch on two services** in the project's library: "YouTube Data API v3" and "YouTube Analytics API". A reading that answers `api-not-enabled` means one is still off.
3. **Set up the Google Auth Platform** ("Começar"): app name, her e-mail as support e-mail and as contact e-mail, agree, create.
4. **Prefer Personal mode.** When the audience choice offers "Pessoal" (Personal mode), pick it: no verification, no 7-day end, no warning screen, only her own account can sign in. When Google shows only "Externo", pick it and go on with the fallback in step 6 [unverified: whether Personal mode accepts a channel held by a Brand Account and these two permissions is proved by the maintainer's own connection].
5. **Add the two permissions** (Acesso a dados, "Adicionar ou remover escopos"): by hand, `https://www.googleapis.com/auth/youtube.readonly` and `https://www.googleapis.com/auth/yt-analytics.readonly`, then save.
6. **Fallback, External.** Leave "Status de publicação" on "Testando" and add her own account under "Usuários de teste" ("Adicionar usuários"). "Publicar app" stays disabled: Google asks for a home page and a privacy page on a domain she does not have. So the authorization ends after 7 days and she signs in again every week, or pastes. Tell her this plainly before she chooses it.
7. **Create the client.** Under "Clientes", create one of type "App para computador" (Desktop app). Copy the **client ID** and the **client secret**; the secret may be shown only once.
8. **Put the two in the plugin configuration.** In the Claude Code session she types `/plugin configure` and fills the two options of the Estúdio, "ID do cliente do Google" and "Segredo do cliente do Google", then `/reload-plugins`. Never take the secret into the chat: she types it into that dialog.

## 4. Signing in

1. Call `youtube_connect_start` with `avisoAceito: true`. When it refuses `missing-client`, step 8 is not done.
2. Give her the `url` of the answer to open. Tell her what she will see, in order:
   - **The warning** (External in Testing only): "Fazer Login com o Google", "O Google não verificou este app", "Você recebeu acesso a um app que está em testes no momento…". Two buttons: **"Continuar"** is the plain one on the left, and it is the one she needs; **"Voltar à segurança"** is the highlighted one on the right, and it cancels.
   - **The permissions page**: "O app <nome> quer acessar sua Conta do Google", with two boxes ticked, "Visualize sua conta do YouTube" and "Visualize os relatórios do Google Analytics para seu conteúdo no YouTube". **Both must stay ticked.** The second is worded "Analytics", and it is what gives the numbers of her Vídeos. The page also says the app has no privacy policy or terms link: that is expected for an app of her own. Then "Continuar".
   - **The last page**, from the Estúdio: "Pronto: o Estúdio recebeu a autorização. Pode fechar esta aba e voltar ao Claude."
3. Call `youtube_connect_wait`. `still-waiting`: ask whether she finished, and call it again. `denied` or `scope-missing`: nothing was kept; say which, and start again. `exchange-refused`: the client ID or the secret is wrong. On success it answers `expiresOn` when Google gave an end date (a project in Testing): tell her that day.
4. Then read the Vídeos that are due, as [step 8 of the edicao skill](../../edicao/SKILL.md) says.

## 5. When it stops working

`youtube_read_numbers` ends in its own refusal; say it to her in one plain pt-BR line and never repeat Google's words.

| Refusal | What to tell her, and what you do |
|---|---|
| `authorization-expired`, `authorization-revoked` | Google ended the authorization (time ran out, or she removed the access): the studio reads no more. Run `esquecer-leituras` (what was read under it must go), tell her the numbers she pasted stay, and offer to connect again or to paste. When she leaves it, call `youtube_disconnect` to clear the record |
| `quota-ended` | Google's free daily limit is used up; the studio stops reading until it resets. She can paste in the meantime |
| `limited` | Google asks to slow down: try again in a few minutes |
| `other-channel`, `video-not-found` | The Vídeo is not on the channel she connected, or YouTube no longer has it. Do not record anything. For `video-not-found` run `esquecer-leituras` for that Vídeo (`{"projeto": "…", "video": "…"}`), because its numbers can no longer be confirmed |
| `no-data`, `too-early` | YouTube has no numbers yet (it can take days), or the first 7 days are not over: the reminder stands |
| `api-not-enabled`, `forbidden`, `client-rejected`, `missing-client`, `notice-outdated` | Something in her setup (section 3 or 2) is missing: name which and offer to go through it again |
| `not-connected`, `not-youtube`, `unreachable`, `unexpected` | Not connected, not a YouTube address, no network, or an answer nobody expected: the reminder stands and she pastes |

Whatever refuses, the reminder of the Vídeo's numbers stands (`lembretesDeNumeros` of `estado`) and she can paste as before. Warn her before the end she was told: when `youtube_status` answers an `expiresOn` within two days, say so once.

## 6. Disconnecting and deleting

When she wants to leave ("desconectar", "parar de ler"), call `youtube_disconnect`: it revokes the authorization at Google at once and deletes it from the computer. Then run `esquecer-leituras`, which deletes every number that was read and keeps the ones she pasted. Say both in one line, and that deleting here deletes nothing on YouTube. When `revokedAtGoogle` is `false`, Google could not be reached: give her the address of the answer's message so she removes the access herself. Her Google client ID and secret stay in the plugin configuration, and the project stays in her Google account: tell her they are hers to remove.

When she only asks to delete what the studio stored (not to leave), run `esquecer-leituras` and say the same thing about YouTube.

## 7. The 30-day check

A number read is kept only while it can still be confirmed. Once per session, when she is connected, run `conferir-leituras`: each entry of `aConferir` is a Vídeo whose read numbers are 30 days old or older. Read each again with `youtube_read_numbers` and record it with its new date (the same command, `fonte` `lida`): that confirms the authorization and that the Vídeo still exists. `video-not-found` or an ended authorization: run `esquecer-leituras` as the table above says.

## 8. Where a read number never goes

Numbers read from YouTube are hers. Never write one into a Rascunho de issue, the Pacote de provas, the Texto do post, or any file she is going to share or send out. They stay in the Vídeo's own record in her Estúdio, where `historico` reads them.
