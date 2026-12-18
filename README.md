# Estúdio

**Um estúdio de edição de vídeo dentro do Claude.** O `estudio` é um plugin do Claude para quem grava vídeos curtos e edita sozinha, no pouco tempo que sobra: você grava, abre sua pasta no Claude e conversa com o **Diretor**. Ele lembra quem você é e como cada conta sua deve parecer (o **Kit de marca**), pergunta só o que falta, monta a edição por cima da sua gravação e para em cada etapa para você aprovar.

| | | |
|---|---|---|
| ![Estilo vertical com legendas](plugin/estudio/skills/estudio/references/style-gallery/VerticalLegendas.jpg) | ![Estilo vertical com print](plugin/estudio/skills/estudio/references/style-gallery/VerticalPrint.jpg) | ![Estilo vertical com dados](plugin/estudio/skills/estudio/references/style-gallery/VerticalDados.jpg) |

**Para quem é:** qualquer pessoa que cria vídeos, com ou sem formação técnica. O exemplo que guia o estúdio é a **Criadora**: publica em mais de uma conta (a da empresa, a pessoal), usa o Claude Desktop no Mac ou no Windows e nunca abre um terminal nem clona um repositório. Toda configuração é guiada pelo Diretor, em conversa.

## Como um vídeo anda pelo estúdio

Cada vídeo passa pela **Esteira**, sempre na mesma ordem. Nos pontos marcados com ✋ o Diretor para e espera a sua aprovação (ou registra uma aprovação automática, se você deu essa **Autonomia** a ele).

```mermaid
flowchart LR
  A["Primeira vez:<br/>Perfil e Projeto,<br/>Kit de marca ✋"] --> B["Briefing<br/>do vídeo"]
  B --> C["Pré-corte<br/>(opcional) ✋"]
  C --> D["Plano e<br/>Quadros de estilo ✋"]
  D --> E["Construção<br/>no Remotion"]
  E --> F["QC interno<br/>(três Críticos)"]
  F --> G["Suas Rodadas<br/>de revisão ✋"]
  G --> H["Render e<br/>QC técnico"]
  H --> I["Entrega"]
  G -.->|pedir mudanças| E

  classDef ela fill:#FFE8A3,stroke:#B58A00,color:#111
  classDef estudio fill:#DCEBFF,stroke:#2A6FDB,color:#111
  classDef fim fill:#D6F5DD,stroke:#2E8B57,color:#111
  class A,C,D,G ela
  class B,E,F,H estudio
  class I fim
```

- **Amarelo:** etapas em que você decide. **Azul:** trabalho do estúdio. **Verde:** o vídeo pronto na pasta `entrega/`.
- A gravação original nunca é alterada: a edição é feita **por cima** dela, com o áudio original do começo ao fim.
- Formato padrão: **vertical 9:16** (Reels, TikTok, Shorts). Horizontal 16:9 só se você pedir.

## Quem trabalha em cada etapa

O estúdio é uma equipe. **Só o Diretor fala com você**; as outras **personas** trabalham entre os Gates e nunca te perguntam nada. Toda peça de trabalho passa por um **Crítico** que não é o Autor dela antes de chegar até você, e os Críticos só aprovam ou reprovam: nunca editam. Há seis Críticos: o QC técnico, o Guardião da marca, o Revisor de plataforma, o Verificador de fatos, o Crítico de roteiro e o Crítico do espectador.

### Quem é quem

Duas personas trabalham na conversa com você (são *skills*, rodando na thread principal do Claude) e dezessete são agentes que o Diretor chama e que devolvem um relatório. A coluna **Nível** diz se a persona trabalha no Nível 1, no Nível 2 ou nos dois.

| Persona | Tipo | Etapa da Esteira | O que faz | Quem chama | O que devolve | Se aprova | Se reprova ou falha | Nível |
|---|---|---|---|---|---|---|---|---|
| **Diretor** | skill `estudio` (e as skills `novo-video`, `plano` e `edicao`, que são o mesmo Diretor em cada etapa) | todas, da abertura à Entrega | conversa com você em português, roda cada Gate, conta as Rodadas e junta as suas notas numa lista só; lê o **Caderno** no começo de cada sessão e é o único que escreve nele; também escreve os **Rascunhos de issue** (problemas do próprio estúdio, sem as suas falas, nomes e pastas) e só os publica se você disser sim | você, com `/estudio:estudio` | perguntas curtas, o estado do Vídeo e o próximo passo | registra a aprovação e passa o Vídeo para a etapa seguinte | devolve o trabalho a quem o fez, com as suas notas ou os motivos do Crítico; depois de 3 reprovações seguidas de um Crítico, pergunta a você | 1 e 2 |
| **Entrevistador** | skill `perfil` (e as skills `novo-projeto` e `editar-projeto`, além do briefing de cada Vídeo) | primeira vez (Perfil, Projeto e Kit de marca) e briefing de cada Vídeo | faz o Grilling: as perguntas que definem quem você é, como cada conta deve parecer e o que cada Vídeo pede | você, ou o Diretor quando falta o Perfil ou o Projeto | `perfil.md`, `projeto.md` e o Kit de marca, ou `video.md` | o Kit passa pelo Gate e o Projeto fica pronto para receber Vídeos | se um documento não valida, corrige o próprio arquivo; no Gate do Kit, volta aos tópicos que você aponta | 1 e 2 |
| **Assistente de edição** | agente `assistente-de-edicao` | Briefing (assistir e transcrever) | transcreve a fala com o tempo de cada palavra, assiste à sua gravação e mede a Zona do rosto | o Diretor, em segundo plano, enquanto você responde o briefing | a transcrição, a Zona do rosto e a lista de Prints que ajudariam | sem Gate: o Diretor confere no `estado` que a transcrição e a Zona do rosto existem e passa o Vídeo ao Plano | para no primeiro passo que falha e relata o erro exato; o que já foi feito fica, e o Diretor avisa você e oferece tentar de novo | 1 e 2 |
| **Editor de pré-corte** | agente `editor-de-pre-corte` | Briefing (opcional) | propõe quais silêncios, repetições e tropeços cortar, sempre entre duas palavras, sem cortar nada | o Diretor, só se você aceitar o Pré-corte ou pedir | a proposta de cortes, com o tempo e o motivo de cada um | o Diretor mostra a lista, você aprova e só então o estúdio corta: o resultado vira o novo Master | se você cancela, nada é cortado e o Original segue como Master; se você tira algum corte, o trecho volta ao Vídeo | 1 e 2 |
| **Roteirista-estrategista** | agente `roteirista-estrategista` | Planejamento | escreve o Plano: duas ou três direções (uma recomendada) e cenas que começam cada uma numa Palavra-gatilho, com o tempo esperado e, no Nível 2, os créditos (num Projeto Narrado, o custo em dólares, e as cenas viram uma lista de planos que cobre a Narração inteira, cada plano numa palavra dela e na cadência do modelo do canal) | o Diretor | o Plano (`plano.json`) e um relatório | o Guardião da marca e o Revisor de plataforma julgam o Plano; se aprovam, ele segue para os Quadros e para o seu Gate | refaz sozinho quando a checagem do estúdio ou um Crítico reprova, sem incomodar você; refaz também com as suas notas quando você pede mudanças | 1 e 2 |
| **Diretor de arte** | agente `diretor-de-arte` | Planejamento (Quadros de estilo) | renderiza dois ou três Quadros de estilo: quadros reais do seu vídeo com as cores, fontes e legendas do Kit por cima (num Projeto Narrado, quadros da composição longa em 16:9) | o Diretor | os Quadros, registrados no Plano | o Guardião da marca e o Revisor de plataforma julgam os Quadros; se aprovam, você os vê no Gate | refaz o que a checagem ou um Crítico reprova, sem incomodar você | 1 e 2 |
| **Motion designer** | agente `motion-designer` | Construção e Ajustes | monta a edição no Remotion por cima do seu Master, com o áudio original uma vez só, e renderiza a versão completa e os stills de cada versão (v01, v02…); num Projeto Narrado renderiza a composição 16:9 em partes sem som e as junta, sem recodificar a imagem, ao áudio já misturado (a Narração e a música no volume-alvo do Kit), e só começa quando a busca de arquivo, as imagens de IA e o mix de áudio terminaram | o Diretor | o render completo e os stills da versão, e um relatório | os três Críticos aprovam a versão e só então você vê os stills | corrige o que os Críticos reprovam sem avisar você; em Ajustes, aplica todas as suas notas e nada além delas | 1 e 2 |
| **Guardião da marca** (Crítico) | agente `guardiao-da-marca` | QC interno: Plano, Quadros de estilo, cada versão e, num Vídeo Narrado, as miniaturas | confere cores, fontes, logo, legendas, movimento e a lista de fazer e evitar contra o Kit; numa miniatura, a letra contra o estilo de miniatura do Kit (sem estilo no Kit, rejeita qualquer letra) | o Diretor | veredito `aprovado` ou `reprovado`, com um motivo por problema | com os outros Críticos aprovando, o trabalho avança até você | os motivos voltam, palavra por palavra, ao Autor do trabalho; nunca conserta nada | 1 e 2 |
| **Revisor de plataforma** (Crítico) | agente `revisor-de-plataforma` | QC interno: Plano, Quadros de estilo, cada versão, o Texto do post e, num Vídeo longo, a embalagem | confere se o texto fica na Área livre, se os primeiros segundos prendem quem assiste e se a legenda é legível no celular; na **embalagem** do Vídeo longo (os títulos, o resumo, as palavras-chave e a frase de cada miniatura), só a afirmação que o roteiro e o Dossiê não sustentam, a promessa que o roteiro não cumpre e as palavras-chave enganosas, e nunca o gosto; no **Texto do post**, só as regras oficiais das plataformas: pedido de curtida, comentário, compartilhamento ou marcação, afirmação que você não disse no vídeo, primeira linha sem a palavra-chave e qualquer falha da checagem `texto-do-post` (o que só vem de blog ou estudo nunca reprova) | o Diretor | veredito `aprovado` ou `reprovado`, com um motivo por problema | com os outros Críticos aprovando, o trabalho avança até você | os motivos voltam, palavra por palavra, ao Autor do trabalho; nunca conserta nada | 1 e 2 |
| **QC técnico** (Crítico) | agente `qc-tecnico` | QC interno (cada versão renderizada) e antes da Entrega (cada arquivo) | mede o render contra o Master (num Projeto Narrado, contra a Narração e o volume-alvo do Kit): duração, resolução, 30 quadros por segundo, uma só faixa de áudio, volume, quadros pretos e congelados; depois faz a Prova: escuta e olha o render (a fala contra a transcrição do Master, ou contra o roteiro aprovado num Vídeo Narrado, volume absoluto, som estourado, silêncios longos e um quadro por cena do Plano numa folha de contato, que ele julga; num Vídeo Narrado, também cada insert contra a palavra que o dispara, medido por um segundo reconhecedor de fala, o Vosk, que não é o que cronometrou a Narração) e grava o Pacote de provas ao lado do render; num Vídeo Narrado cujo Kit liga a segunda opinião, quando nem o Antigravity CLI (`agy`, conectado no seu computador, sem custo de API) nem a chave do Gemini podem assistir, dá essa segunda opinião no lugar dele | o Diretor | veredito `aprovado` ou `reprovado`, com cada checagem que falhou; o que a Prova não conseguiu checar aparece como inconclusivo, nunca como aprovado; o teste de flashes fica para uma pessoa | a versão segue para a sua revisão (que só abre com um Pacote de provas sem checagem reprovada), ou os arquivos seguem para a Entrega | na versão, os motivos voltam ao Motion designer; nos arquivos da Entrega, um render refazível volta ao Finalizador e um problema na edição volta ao Motion designer | 1 e 2 |
| **Verificador de fatos** (Crítico) | agente `verificador-de-fatos` | Roteiro de um Vídeo Narrado, antes da narração | primeiro roda a checagem `dossie` do estúdio (cada fato com uma fonte primária ou duas fontes secundárias independentes, nenhuma enciclopédia ou blog como fonte, divergências ditas no texto, nenhuma frase com número, nome ou citação sem fonte); depois abre as fontes e confere se dizem o que o roteiro diz, se as duas secundárias são mesmo independentes e se o drama respeita a regra: nenhuma fala de pessoa real sem fonte e nenhum fato novo disfarçado de cena | o Diretor, depois de escrever o roteiro e o Dossiê de fontes, na mesma mensagem que chama o Crítico de roteiro | veredito `aprovado`, `reprovado` (um motivo por problema) ou `duvidas`: o que ele não decide sozinho, em forma de pergunta para você; o Diretor registra cada veredito com o que custou, e o estúdio o prende ao texto exato do roteiro e do Dossiê que ele julgou e à promessa da Aposta | o roteiro e o Dossiê vão juntos para o seu Gate, e o estúdio só os aprova com o `aprovado` desse texto e com o veredito do Crítico de roteiro sobre o mesmo texto: sem veredito de um dos dois, com uma rejeição que não foi cedida, com dúvidas em aberto ou com um veredito de um texto mais antigo ele recusa, com qualquer Autonomia | os motivos voltam, palavra por palavra, ao Diretor, que corta o fato sem fonte, acrescenta fontes ou diz o que as fontes dizem; nunca conserta nada; as dúvidas viram perguntas suas, uma de cada vez; na terceira rejeição seguida o Diretor para e pergunta a você, e o Verificador nunca cede | 1 e 2 |
| **Crítico de roteiro** (Crítico) | agente `critico-de-roteiro` | Roteiro de um Vídeo Narrado, e o roteiro próprio de um Short, antes da narração, ao lado do Verificador de fatos | julga se o roteiro prende quem assiste, sem olhar os fatos: a abertura tem um gancho, o roteiro promete cedo o que quem assiste vai saber ou ver, e o final paga essa promessa; num Vídeo com Aposta, a promessa que ele cobra é a da Aposta que você escolheu (o Diretor a entrega a ele, com os títulos e a frase da miniatura) e ele nunca julga a Aposta em si, só se o roteiro a cumpre, e num Vídeo de antes da Aposta cobra a promessa do tema e do ângulo, como sempre; usa as medidas do template do Kit quando você mediu um e julga do mesmo jeito sem ele; ritmo e novos ganchos ao longo do roteiro são comentários e nunca reprovam; num Short com roteiro próprio julga pelas regras de um Short (um gancho nos 2 primeiros segundos, uma ideia só e um final que paga a abertura), com os mesmos três códigos, e como esse Short nunca passa pelo Gate do roteiro o estúdio recusa montar a narração dele sem os dois vereditos sobre o texto atual | o Diretor, na mesma mensagem que chama o Verificador de fatos, sobre o mesmo texto | veredito `aprovado` ou `reprovado`; cada motivo começa com o código da falha (`sem-gancho`, `sem-promessa` ou `promessa-nao-paga`) e cita a frase; o Diretor registra cada veredito com o que custou, e o estúdio o prende ao texto exato do roteiro e do Dossiê que ele julgou e à promessa da Aposta | com o Verificador de fatos aprovando, o roteiro e o Dossiê vão para o seu Gate, e o estúdio só os aprova com o `aprovado` dele sobre esse texto ou com a cedência dele (ao lado), com qualquer Autonomia | os motivos voltam, palavra por palavra, ao Diretor, que faz uma só correção para os dois Críticos (quando o fato e o gancho brigam, o fato vence) e manda o novo texto aos dois de novo; nunca conserta nada; na segunda reprovação seguida ele cede: o roteiro segue com o ponto em aberto registrado, mostrado junto do roteiro no Gate (com Autonomia alta, na lista "Decisões que tomei"), e ele só comenta daí em diante | 1 e 2 |
| **Crítico do espectador** (Crítico) | agente `critico-do-espectador` | Planejamento de um Vídeo Narrado longo, depois que o Guardião da marca e o Revisor de plataforma aprovam o Plano e antes de gastar com imagens; e, na Construção, a **prévia** do primeiro minuto, antes da render completa; e, com a versão pronta, a **render completa**, antes da sua revisão; e, num **Short**, logo que ele existe e antes de gastar com qualquer imagem dele | julga, como quem clicou e está assistindo, se vale ficar: lê a lista de planos com as palavras da Narração por cima de cada plano, o tema, a promessa da Aposta e o modelo do Kit; quatro códigos reprovam, cada um com a cena a que se refere (`trecho-parado`, `promessa-atrasada`, `repeticao` e `sem-valor`), e qualquer outra coisa é comentário e nunca reprova; roda no Antigravity CLI (`agy`, na sua conta de lá, sem custo de API) e nunca na API do Gemini; quando o Antigravity não responde, o próprio Claude julga a partir do texto, marcado como **sem assistir**, e esse veredito só aconselha; num Short ele lê a promessa e a entrega do Short, o roteiro dele (ou as palavras do trecho da Narração do Vídeo longo de onde foi cortado) e o tema do Vídeo longo, sem a Aposta, e julga como quem nunca viu o Vídeo longo, com os mesmos quatro códigos e o segundo do Short a que cada motivo se refere, e `sem-valor` é também o código do Short que só manda ver o Vídeo longo ou não entrega nada | o Diretor, pela ferramenta `judge_as_viewer` do servidor de serviços | veredito `aprovado` ou `reprovado`, com um motivo por problema (código, cena e uma frase) e comentários; o Diretor registra cada veredito com o que custou, e o estúdio o prende à lista de planos exata que ele julgou | com o `aprovado` dele sobre exatamente essa lista de planos, ou com a cedência dele (ao lado), o Plano segue para os Quadros e para o seu Gate; o estúdio recusa o Gate depois de uma reprovação que não foi cedida e depois de um veredito sobre uma lista de planos mais antiga; num Short, o estúdio recusa o custo das imagens, e cada imagem, sem um veredito dele sobre o roteiro ou o trecho como estão agora e depois de uma primeira reprovação, e uma mudança no roteiro ou no trecho pede um veredito novo, mas uma mudança numa imagem não | os motivos voltam, palavra por palavra, ao Roteirista-estrategista, com os números das cenas; nunca conserta nada; na segunda reprovação seguida ele cede: o Plano segue com o ponto em aberto registrado, mostrado junto do Plano no Gate (com Autonomia alta, na lista "Decisões que tomei"); um veredito sem assistir nunca bloqueia nem conta como reprovação. Na prévia ele assiste ao primeiro minuto renderizado com o som (a prévia, no `agy`, ou quadros, as palavras e medidas do som, no Claude), cada motivo diz o **segundo** a que se refere, e a reprovação vai ao Motion designer, que ajusta só a edição; a render completa fica recusada enquanto uma reprovação da prévia não foi cedida. Na render completa ele só aconselha: assiste a versão inteira e aponta os segundos em que quem assiste sairia, cada um com o código, o segundo, a cena e uma frase, e nunca reprova a versão nem conta como turno do loop interno. Num Short ele cede na segunda reprovação seguida, e o custo das imagens segue com o ponto em aberto registrado | 1 e 2 |
| **Finalizador** | agente `finalizador` | Entrega | renderiza o MP4 (vertical 9:16 por padrão) e, se você pediu, o 16:9, o quadrado e as sobreposições em MOV; num Projeto Narrado, copia o render da versão aprovada em vez de renderizar de novo | o Diretor, depois que você aprova uma versão | os arquivos na pasta `entrega/` | o QC técnico aprova cada arquivo, o estúdio confere todos contra o Master e o Vídeo vira Entregue | refaz uma vez o que é dele (render que parou, Formato errado); se o problema está na edição, é do Motion designer | 1 e 2 |
| **Social media** | agente `social-media` | Entrega, ao lado do Finalizador | escreve o **Texto do post** de cada plataforma em que o Projeto posta (Reels, TikTok, Shorts): primeira linha com a palavra-chave, um texto curto e honesto com no máximo uma pergunta de verdade, hashtags específicas dentro das regras de cada plataforma e, nos Shorts, o título; nada que você não disse no vídeo, sem pedir curtida ou comentário e sem hashtags genéricas como `#fyp` | o Diretor, junto com o Finalizador, depois que você aprova uma versão; de novo quando o Revisor de plataforma reprova o texto; e quando você pede o texto de um Vídeo já entregue ou arquivado | `texto-do-post.md` na pasta `entrega/`, um relatório e, se houver, propostas para o Caderno | a checagem `texto-do-post` do estúdio confere as regras que dá para medir (as plataformas do Kit, no máximo 5 hashtags no Instagram e 60 em qualquer uma, título de Shorts com até 100 caracteres e sem hashtag, nenhuma hashtag genérica); o **Revisor de plataforma** julga o texto antes de você ver, e o Diretor só mostra na mensagem final o que ele aprovou | corrige sozinho o que a checagem aponta e roda de novo, até 3 vezes; quando o Revisor reprova, corrige só o que ele apontou, em até 3 turnos; o arquivo não trava a Entrega, que só confere MP4 e MOV | 1 e 2 |
| **Estrategista de embalagem** | agente `estrategista-de-embalagem` | Ideia de um Vídeo Narrado, antes do Gate do tema; depois, durante a construção do Vídeo longo (depois do Gate de custo, nunca antes) e de novo na Entrega | escreve a **Aposta** de cada tema da lista, a embalagem com que ele chega a quem assiste: a promessa do Vídeo em uma frase, dois ou três títulos (até 100 caracteres, todos diferentes), a frase da miniatura (de duas a quatro palavras, nunca igual a um título) e a cena da miniatura em palavras, no idioma do canal; um tema para o qual não acha uma boa embalagem não entra na lista, que tem no máximo três; confere o que escreveu com a checagem `conferir-apostas` do estúdio, nunca julga o próprio trabalho, nunca desenha a miniatura e nunca fala com você; quando a pesquisa mostra que as fontes não pagam a promessa que você escolheu, escreve a Aposta que a substitui, para o mesmo tema; durante a construção escreve a **embalagem** do Vídeo longo, que é o que o Diretor não escreve mais: os três títulos (os da Aposta que você escolheu primeiro), o resumo que abre a descrição, as palavras-chave, a categoria e, para cada miniatura, o layout, a frase e a cena, sem dizer nada que o roteiro e o Dossiê não sustentem, e escolhe os layouts com os resultados dos testes do YouTube do canal à vista, dizendo em quantos testes a escolha se apoia; na Entrega relê tudo ao lado do Vídeo que foi feito e muda só o que deixou de valer | o Diretor, depois que os dados de outliers, o volume e a concorrência foram conferidos com você e a lista passou pelo histórico do canal | até três Apostas, a mais forte primeiro, cada uma com o motivo da recomendação e do que ela se apoia, e os temas que ficaram de fora, cada um com o motivo; na construção, a embalagem em um JSON que o Diretor registra com `registrar-embalagem`, sem mudar uma palavra; na Entrega, a mesma embalagem e o que mudou (`mudou`) | sem Gate próprio: o Diretor mostra as Apostas no Gate do tema, diz que uma Aposta é uma aposta e não uma previsão de visualizações, e você escolhe uma | quando a checagem reprova uma Aposta, o Diretor devolve as palavras dela à persona e nada chega a você; quando nenhum tema tem uma boa embalagem, o Diretor te diz e volta ao brainstorm; quando o estúdio recusa a embalagem (`registrar-embalagem`) ou o Revisor de plataforma a reprova, os motivos voltam a ela, palavra por palavra, sem avisar você; a miniatura já feita com o mesmo layout, a mesma frase e a mesma cena fica e não é paga de novo | 1 e 2 |
| **Pesquisador de arquivo** | agente `pesquisador-de-arquivo` | Construção, nos planos de arquivo, ao mesmo tempo que o Artista generativo e o mix de áudio | procura, para cada plano `arquivo` do Plano aprovado, uma foto ou um clipe de licença livre que mostre o que o plano pede, lendo a licença na página da própria fonte: nenhuma licença não comercial, nenhum arquivo só para incorporar, e uma pessoa real só por uma foto real de licença livre, nunca por um rosto de IA; olha cada candidato, corta o clipe no trecho que o plano precisa e trabalha só numa pasta temporária fora do Vídeo; roda no Antigravity (`agy`), sem limite de tempo, quando ele está instalado e com a sua conta, e como agente do Claude, na mesma pasta, quando não está | o Diretor, pelas ferramentas `start_archive_search`, `poll_archive_search` e `conclude_archive_search` do estúdio, só depois que você aprova o Plano e junto com o Artista generativo e o mix de áudio | a Lista de arquivo: uma entrada por plano, com o arquivo, a fonte, o autor, a licença e por que serve, ou `nenhum` com cada fonte tentada e o que falhou | o estúdio confere a Lista (todo plano respondido, cada arquivo abre, cada licença permitida) e guarda os arquivos no Vídeo; o Diretor relê a página da licença de cinco planos de cada Lista, e um só comando registra as licenças e escreve o arquivo, a fonte e a busca de cada plano no Plano | se uma busca falha, o estúdio diz o motivo e o Diretor refaz só aquele trecho de planos, e se ela falha de novo no `agy` o trecho vai para o agente do Claude; uma Lista recusada volta ao Pesquisador só com os planos a corrigir; um plano sem fonte livre vira um cartão com o nome, o lugar ou a data da narração, sem Gate, e a mensagem final lista cada cartão com o texto e o motivo (uma imagem de IA no lugar dele é uma mudança do Plano que você aprova); o Pesquisador nunca gera imagem, nunca mexe no Plano, nunca registra licença e nunca fala com você; se ele falha ou para, as imagens e o mix seguem e só a busca é refeita | 1 e 2 |
| **Artista generativo** | agente `artista-generativo` | Construção, antes da primeira versão (num Vídeo Narrado, ao mesmo tempo que a busca de arquivo e o mix de áudio) | gera as imagens e os clipes que o Plano pede na Higgsfield (num Projeto Narrado, as imagens pela API da Gemini, em dólares), sem texto dentro (a frase da miniatura quem desenha é o estúdio, e a arte deixa livre a área escura do estilo), cada geração liberada pelo estúdio antes de ser paga; as miniaturas, só a cena que recebe do Estrategista de embalagem, sem inventar nenhuma | o Diretor, só depois do Gate de créditos (ou de custo, no Projeto Narrado): nenhuma imagem é gerada antes dele | os arquivos em `gerados/` e o gasto contra o estimado; só o Diretor escreve esses arquivos no Plano, com `receber-imagens-geradas` | o Motion designer monta a edição com eles (num Vídeo Narrado, só quando a busca de arquivo, as imagens e o mix de áudio terminaram) | para quando o gasto passaria de 20% acima do aprovado (o Diretor pergunta a você) e para, relatando, quando o saldo não cobre; quando a Gemini limita os pedidos, espera o limite por minuto passar e, no limite do dia, desenha o resto das imagens daquele Vídeo com o Nano Banana 2.1, pelo mesmo preço, e o Diretor avisa você numa linha; a busca e o mix seguem, e o Diretor o chama de novo só para as imagens que faltam | 2 |
| **Montador Higgsedit** | agente `montador-higgsedit` | Construção, só a pedido | monta no Higgsedit (o editor da Higgsfield) o trecho, ou o Vídeo inteiro, que você pediu por um efeito que só ele tem | o Diretor, só depois do seu pedido e do Gate de custo do Higgsedit | o arquivo em `higgsedit/` e o gasto contra o estimado | passa pelos mesmos Críticos e pelo mesmo QC técnico de qualquer versão | para no limite de +20% e o Diretor pergunta a você; se o Higgsedit não faz o que você pediu, diz isso e propõe o mais parecido no Remotion | 2 |

### Como o trabalho anda entre eles

O diagrama mostra a cadeia de chamadas: quem chama quem, cada Gate (losango amarelo com ✋), o caminho de aprovar e o de reprovar. Amarelo é você decidindo, azul é trabalho do estúdio e verde é a Entrega.

```mermaid
flowchart TD
  C(["Criadora"]) -->|"/estudio:estudio"| D["Diretor<br/>fala com você e roda cada Gate"]

  D --> GP{"Preparação do computador ✋"}
  GP -->|"agora não"| SEM["Segue sem preparar e oferece<br/>de novo na hora de editar"]
  SEM --> GE
  GP -->|"sim"| GE{"Criar o Estúdio ✋"}
  GE -->|"agora não"| PARA["Para aqui: você volta<br/>com /estudio:estudio"]
  GE -->|"sim"| ENT["Entrevistador<br/>Perfil, Projeto e Kit de marca"]
  ENT --> GK{"Kit de marca ✋"}
  GK -->|"pedir mudanças"| ENT
  GK -->|"aprovar"| BRF["Diretor e Entrevistador<br/>briefing do Vídeo e Nível"]
  GK -->|"aprovar"| ASS["Assistente de edição<br/>transcreve e mede a Zona do rosto"]
  GK -->|"Projeto Narrado"| EMB["Estrategista de embalagem<br/>escreve a Aposta de cada tema,<br/>no máximo três"]
  EMB --> TM{"Tema e Aposta ✋<br/>fora do nicho é sempre seu"}
  TM -->|"Autonomia alta e Aposta do estúdio"| AUTOT["Diretor escolhe por você,<br/>conta e registra"]
  AUTOT --> ESCR
  TM -->|"escolhe"| ESCR["Diretor<br/>pesquisa, escreve o Dossiê<br/>e o roteiro"]
  ESCR --> CR{"Verificador de fatos e<br/>Crítico de roteiro<br/>aprovam o roteiro?"}
  CR -->|"reprovam: motivos<br/>sem avisar você"| ESCR
  CR -->|"3 reprovações seguidas<br/>do Verificador"| ESC5{"Diretor pergunta a você ✋<br/>cortar o que não tem fonte<br/>ou outro tema"}
  ESC5 -->|"cortar ou outro tema"| ESCR
  ESCR -->|"a pesquisa derruba a promessa"| PRM["Nova promessa: sua, ou do Diretor<br/>com Aposta do estúdio;<br/>a antiga fica no registro"]
  PRM --> ESCR
  CR -->|"aprovam, ou o Crítico de roteiro<br/>cede na 2ª reprovação seguida"| GR{"Roteiro e Dossiê ✋<br/>com o ponto em aberto, se houver"}
  GR -->|"Autonomia alta"| AUTOR["Diretor aprova por você,<br/>conta e registra o ponto em aberto"]
  GR -->|"pedir mudanças"| ESCR
  GR -->|"aprovar"| NAR{"Narração ✋<br/>você ouve e trava"}
  AUTOR --> NAR
  NAR -->|"travada"| RP

  BRF --> GPC{"Pré-corte ✋<br/>opcional, padrão não"}
  ASS --> GPC
  GPC -->|"sim"| EPC["Editor de pré-corte<br/>propõe os cortes"]
  EPC --> GPA{"Cortes ✋"}
  GPA -->|"aprova, todos ou alguns"| NM["Corte feito: novo Master<br/>Original guardado"]
  GPA -->|"cancela"| MO["Master = Original"]
  GPC -->|"não"| MO

  NM --> RP["Roteirista-estrategista<br/>escreve o Plano"]
  MO --> RP
  RP --> CP{"Guardião da marca e<br/>Revisor de plataforma<br/>aprovam o Plano?"}
  CP -->|"reprovam: motivos<br/>sem avisar você"| RP
  CP -->|"3 reprovações seguidas"| ESC1{"Diretor pergunta a você ✋<br/>ver o Plano assim mesmo ou<br/>seguir uma direção sua"}
  ESC1 -->|"uma direção sua"| RP
  ESC1 -->|"ver assim mesmo"| DA
  CP -->|"aprovam"| VE{"Crítico do espectador<br/>aprova o Plano?<br/>só num Vídeo Narrado longo"}
  VE -->|"reprova: motivos<br/>sem avisar você"| RP
  VE -->|"aprova, ou cede na 2ª<br/>reprovação seguida"| DA["Diretor de arte<br/>renderiza os Quadros de estilo"]
  DA --> CQ{"Guardião da marca e<br/>Revisor de plataforma<br/>aprovam os Quadros?"}
  CQ -->|"reprovam: motivos<br/>sem avisar você"| DA
  CQ -->|"3 reprovações seguidas"| ESC2{"Diretor pergunta a você ✋<br/>ver os Quadros assim mesmo ou<br/>seguir uma direção sua"}
  ESC2 -->|"uma direção sua"| DA
  ESC2 -->|"ver assim mesmo"| GPL
  CQ -->|"aprovam"| GPL{"Plano e Quadros ✋<br/>dois Gates se o Kit deixou<br/>o estilo em aberto"}
  GPL -->|"Autonomia alta"| AUTO["Diretor aprova por você,<br/>conta e registra"]
  GPL -->|"pedir mudanças<br/>com as suas notas"| RP
  GPL -->|"aprovar"| NV{"Nível do Vídeo"}
  AUTO --> NV

  NV -->|"Nível 1"| MD
  NV -->|"Vídeo Narrado"| PAR3["Ao mesmo tempo: Pesquisador de arquivo,<br/>Artista generativo e mix de áudio<br/>(só o Diretor escreve o Plano)"]
  PAR3 -.->|"ao mesmo tempo, depois do Gate de custo"| EMB2["Estrategista de embalagem<br/>escreve títulos, resumo, palavras-chave<br/>e as três miniaturas; o Revisor de plataforma<br/>e o Guardião da marca julgam,<br/>sem segurar a montagem"]
  EMB2 -.->|"a Folha de publicação sai<br/>por último, na Entrega"| ENTR
  PAR3 -->|"os três prontos"| PV["Prévia: o primeiro minuto<br/>renderizado com o som<br/>(sem Gate, só num Vídeo longo)"]
  PV --> VP{"Crítico do espectador<br/>aprova a prévia?"}
  VP -->|"reprova: motivos com o segundo<br/>sem avisar você"| FX["Motion designer<br/>ajusta o primeiro minuto"]
  FX --> PV
  VP -->|"aprova, ou cede na 2ª reprovação<br/>seguida: a render completa começa<br/>e você vê a prévia sem esperar"| MD
  NV -->|"Nível 2"| GC{"Créditos ✋<br/>custo, saldo e orçamento"}
  GC -->|"aprovar"| AG["Artista generativo<br/>gera imagens e clipes"]
  GC -->|"saldo curto ou acima<br/>do orçamento: cortar<br/>cenas geradas"| RP
  AG -->|"passaria de +20%"| GO{"Novo total de créditos ✋"}
  GO -->|"aprovar novo total"| AG
  GO -->|"seguir sem o que falta"| MD
  GO -->|"parar"| PAR["Geração parada:<br/>nada mais é gerado"]
  AG --> MD

  MD["Motion designer<br/>monta no Remotion e<br/>renderiza a versão vNN"] --> QI{"QC técnico, Guardião da marca<br/>e Revisor de plataforma<br/>aprovam a versão?"}
  QI -->|"algum reprova, até 3 turnos:<br/>motivos sem avisar você"| MD
  QI -->|"3 reprovações seguidas"| ESC{"Diretor pergunta a você ✋<br/>ver assim mesmo ou<br/>seguir uma direção sua"}
  ESC -->|"uma direção sua"| MD
  ESC -->|"ver assim mesmo"| OP
  QI -->|"os três aprovam"| OP["Crítico do espectador assiste<br/>a render completa e aponta onde<br/>alguém sairia (só aconselha, sem Gate,<br/>só num Vídeo Narrado longo)"]
  OP -->|"os pontos aparecem na sua revisão,<br/>depois dos Críticos"| REV{"Sua revisão ✋<br/>Rodada N, sempre sua"}
  REV -->|"pedir mudanças<br/>notas numa lista, nova Rodada"| MD

  PED["Você pede um efeito<br/>só do Higgsedit"] --> GH{"Custo do Higgsedit ✋"}
  GH -->|"aprovar"| MH["Montador Higgsedit<br/>monta o trecho ou o Vídeo"]
  GH -->|"manter no Remotion"| MD
  MH -->|"um trecho"| MD
  MH -->|"o Vídeo inteiro"| QI

  REV -->|"aprovar ou aprovar<br/>com pequenos ajustes"| FIN["Finalizador<br/>renderiza os arquivos"]
  REV -->|"ao mesmo tempo"| SM["Social media<br/>escreve o Texto do post"]
  SM --> RT{"Revisor de plataforma<br/>aprova o Texto do post?"}
  RT -->|"reprova"| SM
  RT -->|"3 reprovações seguidas"| ESC4{"Diretor pergunta a você ✋<br/>ver assim mesmo ou<br/>seguir uma direção sua"}
  ESC4 -->|"uma direção sua"| SM
  ESC4 -->|"ver assim mesmo"| TXT
  RT -->|"aprova"| TXT(["Texto do post<br/>em entrega/ e na mensagem final"])
  PT["Você pede o texto de um<br/>Vídeo Entregue ou Arquivado"] --> SM
  FIN --> QCE{"QC técnico<br/>aprova cada arquivo?"}
  QCE -->|"render refazível"| FIN
  QCE -->|"problema na edição"| MD
  QCE -->|"3 reprovações seguidas"| ESC3{"Diretor pergunta a você ✋<br/>seguir uma direção sua"}
  ESC3 -->|"uma direção sua"| MD
  QCE -->|"aprova"| ENTR(["Entrega<br/>pasta entrega/"])
  ENTR --> GL{"Aprendizados do Kit ✋"}
  ENTR --> GI{"Rascunhos de issue ✋<br/>nunca automático"}
  GI -->|"os que você aprovar, ou nenhum"| ISS(["issue em rodrigorjsf/studio<br/>ou fica na sua pasta issues"])
  GL -->|"os que você aprovar, ou nenhum"| ARQ(["Vídeo arquivado"])

  classDef ela fill:#FFE8A3,stroke:#B58A00,color:#111
  classDef estudio fill:#DCEBFF,stroke:#2A6FDB,color:#111
  classDef fim fill:#D6F5DD,stroke:#2E8B57,color:#111
  class C,GP,GE,GK,GPC,GPA,GPL,GC,GO,ESC,ESC1,ESC2,ESC3,ESC4,ESC5,REV,GH,GL,GI,PED,PT,TM,GR,NAR ela
  class D,SEM,PARA,PAR,PAR3,ENT,BRF,ASS,EPC,NM,MO,RP,CP,DA,CQ,AUTO,NV,AG,MD,QI,OP,MH,FIN,QCE,SM,RT,ESCR,CR,AUTOR,AUTOT,EMB,EMB2 estudio
  class ENTR,ARQ,ISS,TXT fim
```

- **Loop interno dos Críticos.** Antes de você ver qualquer coisa, os Críticos julgam o trabalho. Se algum reprova, os motivos voltam ao Autor e você não é avisada. No roteiro de um Vídeo Narrado cada Crítico tem a sua própria contagem: o Crítico de roteiro **cede** na 2ª reprovação seguida (o roteiro segue com o ponto em aberto registrado e ele só comenta daí em diante) e o Verificador de fatos nunca cede. No Plano de um Vídeo Narrado longo, o Crítico do espectador também tem a sua contagem e também **cede** na 2ª reprovação seguida; um veredito dele marcado como **sem assistir** só aconselha e não entra na contagem. Depois de **3 reprovações seguidas** o loop desiste: o Diretor te faz uma pergunta em uma frase, com duas opções (ver assim mesmo, ou seguir uma direção sua), e uma direção sua abre três turnos novos.
- **Short que vale sozinho.** Quem vê um Short pode nunca ter visto o Vídeo longo, então cada Short nasce com a sua própria **promessa** e a sua **entrega**, uma frase cada: o `novo-curto` recusa um Short sem uma delas, e os três Shorts de um tema fazem três promessas diferentes. Antes de gastar com qualquer imagem do Short, o Crítico do espectador o julga, pelo roteiro dele ou pelo trecho escolhido da Narração, ao lado dos dois Críticos do roteiro quando o Short tem roteiro próprio: o custo das imagens fica recusado sem um veredito dele sobre o texto de agora e depois de uma primeira reprovação, e segue depois da segunda seguida, com o ponto em aberto registrado. Mudar o roteiro ou o trecho pede um veredito novo; mudar uma imagem não, e um veredito **sem assistir** nunca bloqueia. Um Short criado antes disso continua como estava.
- **Os Shorts nascem durante a construção do Vídeo longo.** Os três Shorts de um tema não começam do zero quando o Vídeo longo termina: enquanto a busca no arquivo, as imagens e a mixagem do áudio correm, o Diretor escreve os roteiros dos Shorts e os Críticos os julgam. Um Short com roteiro próprio escolhe cenas do Plano longo cujas imagens ele mostra, e o roteiro só começa quando essas cenas têm os seus arquivos (o `novo-curto` recusa uma cena sem arquivo, com `cenas-without-file`); o veredito do Crítico do espectador sobre um Short cortado da Narração longa pode ser pedido assim que o trecho é escolhido. Nenhum Short é narrado antes dos vereditos que o seu tipo pede (os dois Críticos do roteiro e o do espectador, para o roteiro próprio; o do espectador, para a frase de gancho: a narração é recusada até lá), e a voz é paga pela regra de custo de sempre. A render de um Short nunca começa enquanto o Vídeo longo renderiza, nem enquanto outro Short renderiza: duas renders nunca rodam ao mesmo tempo. Quando a sua revisão muda um fato ou uma cena que um Short usa, só esse Short é refeito e julgado de novo; os outros ficam como estão.
- **Prévia do primeiro minuto.** Antes da render completa de um Vídeo Narrado longo, o estúdio renderiza só os primeiros 60 segundos (ou o Vídeo inteiro, se for mais curto) com o áudio já mixado, na pasta `previa/` do Vídeo: ela nunca é uma versão e nunca é a Entrega. O Crítico do espectador a assiste e pode devolvê-la, apontando o segundo; depois da 2ª reprovação seguida ele cede e o ponto em aberto fica registrado e te é mostrado. **A prévia não é um Gate e nunca deixa o estúdio esperando por você:** o Diretor te mostra a prévia e segue com a render completa. Uma nota sua sobre o primeiro minuto, a qualquer momento, **para a render completa** e vira uma mudança para o Motion designer; ficam o que já foi pago ou feito (a Narração, o mix de áudio, os arquivos e as imagens, as cópias das fotos e o modelo do Remotion), e só as partes já renderizadas são renderizadas de novo, depois de uma prévia nova do primeiro minuto novo. Você vê a prévia uma vez por versão que muda o primeiro minuto: uma versão cujo primeiro minuto não mudou não ganha prévia nova. Duas renders nunca rodam ao mesmo tempo.
- **Opinião do espectador sobre a render.** Com a versão pronta de um Vídeo Narrado longo, depois dos três Críticos e antes da sua revisão, o Crítico do espectador assiste a render completa e aponta os segundos em que quem assiste sairia, cada um com o código (`trecho-parado`, `promessa-atrasada`, `repeticao` ou `sem-valor`), a cena a que o segundo pertence e uma frase. **É só conselho:** nunca reprova a versão, não conta como turno do loop interno, não abre Gate e não atrasa a sua revisão, que abre do mesmo jeito com muitos pontos, com nenhum e sem opinião nenhuma. Você vê os pontos quando a revisão abre, depois do que os Críticos disseram, como uma opinião à parte da segunda opinião do Pacote de provas (essa continua julgando se a render está correta), com o minuto e o segundo de cada um; uma opinião de quem não assistiu o vídeo (só quadros, palavras e medidas do som) vem marcada como **sem assistir**. A opinião segue os bytes da render: uma versão nova precisa de uma nova opinião, e uma cópia byte a byte da render de uma versão anterior mantém a dela. Uma render maior do que o Antigravity abre chega a ele pela cópia reduzida que a segunda opinião já usa. Os pontos ficam guardados com a versão, para serem comparados depois com o que o público fez.
- **Autonomia.** Com a Autonomia **alta**, o Diretor aprova por você o Gate do Plano e dos Quadros e, num Projeto Narrado, o do roteiro e o da Narração, e sempre te conta e deixa registrado; o ponto em aberto que o Crítico de roteiro deixou, e o que o Crítico do espectador deixou no Plano, entram na lista "Decisões que tomei". O **tema** e a Aposta dele continuam sendo seus por padrão, também com a Autonomia alta: o Perfil tem uma opção, `aposta`, que o Diretor só deixa de te perguntar se você a trocar por `do estúdio` (com `/estudio:perfil`); um Perfil de antes dela vale como `minha`, e a pergunta só é feita a quem escolhe a Autonomia alta. A promessa que substitui uma que a pesquisa derrubou segue a mesma opção: com `minha` ela também é sua, e a que o Diretor escolhe com `do estúdio` entra na lista "Decisões que tomei". Um tema **fora do nicho** do canal é sempre seu: o Diretor nunca o escolhe sozinho, nem com a opção em `do estúdio`. Créditos, Higgsedit, Pré-corte, Kit de marca, a sua revisão da edição, os aprendizados do Kit, a sua resposta a uma Hipótese de desempenho e os Rascunhos de issue **nunca** são aprovados automaticamente.
- **Caderno.** O estúdio lembra como trabalhar com você. Cada Estúdio tem um **Caderno** (sobre você e o seu computador) e cada Projeto tem o seu (sobre aquela conta), cada um com três seções: **Elogios** (o que você gostou, para continuar fazendo), **Queixas** (o que você não gostou, para parar de fazer) e **Soluções** (um problema já resolvido no seu computador, para não travar de novo). É texto em português que você pode abrir: `caderno.md` na pasta do Estúdio e na pasta de cada Projeto. **Só o Diretor escreve**: quando você diz o que gostou ou não, ele anota e te conta em uma linha; quando algo novo contradiz uma anotação antiga, ele pergunta qual fica; se uma Queixa contradiz o seu Kit de marca, ele oferece um aprendizado do Kit. Toda persona recebe os dois Cadernos junto com o Kit e lê antes de trabalhar, e pode propor anotações no relatório que devolve, que o Diretor decide. O Caderno nunca muda o Kit de marca.
- **Texto do post.** Quando você aprova a edição, o **Social media** escreve, ao mesmo tempo que o Finalizador renderiza, o texto que você cola em cada app: só para as plataformas em que o Projeto posta (`plataformas` no Kit de marca), com a primeira linha na palavra-chave do vídeo, um texto curto, hashtags específicas e, nos Shorts, o título. Ele chega no arquivo `texto-do-post.md` da pasta `entrega/` e na mensagem final, um bloco pronto para copiar por plataforma, com o lembrete de conferir cada hashtag no app (as plataformas têm uma lista de hashtags restritas que não publicam); se as regras de plataforma do estúdio tiverem mais de 6 meses, o Diretor avisa. Antes de você ver, o **Revisor de plataforma** confere o texto, só pelas regras oficiais das plataformas (pedir curtida, comentário, compartilhamento ou marcação; afirmar o que você não disse no vídeo; primeira linha sem a palavra-chave; qualquer falha da checagem `texto-do-post`): se reprova, o Social media corrige e ele julga de novo, em até 3 turnos, e depois de 3 reprovações seguidas o Diretor te pergunta, em uma frase, se você quer ver assim mesmo ou seguir uma direção sua. Você também pode pedir o texto de um Vídeo que já foi entregue ou arquivado: o Social media e o Revisor trabalham do mesmo jeito, o arquivo vai para a pasta `entrega/` desse Vídeo e o Status dele não muda. Não tem Gate de aprovação: o estúdio não chama isso de "legenda", que é a legenda queimada no vídeo.
- **Embalagem durante a construção.** Os títulos, a descrição e as três miniaturas de um Vídeo Narrado longo ficam prontos junto com o Vídeo, e contam a mesma história da Aposta que você escolheu. Quando o Gate de custo passa (um Vídeo de Nível 1 não tem esse Gate: a embalagem começa com a construção), e nunca antes, o **Estrategista de embalagem** escreve, ao mesmo tempo que a busca de arquivo, as imagens e a mixagem, os três títulos, o resumo da descrição, as palavras-chave, a categoria e, para cada miniatura, o layout, a frase e a cena; o Diretor só registra o que ele escreveu (`registrar-embalagem`, que recusa uma embalagem antes do Gate de custo, fora da construção, com uma frase igual a um título ou com um layout repetido) e nunca escreve um título. O **Revisor de plataforma** confere a embalagem, em até 3 turnos, e só reprova o que o roteiro e o Dossiê não sustentam, uma promessa que o roteiro não cumpre ou palavras-chave enganosas; o **Artista generativo** só desenha a cena que recebe, dentro do custo que você aprovou com o Plano, e o **Guardião da marca** julga as miniaturas no mesmo laço de sempre (3 rodadas e, depois delas, uma pergunta para você), sem segurar a montagem: a prévia, as versões e a sua revisão não esperam por elas, e o estúdio só desenha a frase entre as renders, nunca com duas rodando ao mesmo tempo. Uma versão que você manda de volta não refaz a embalagem: as miniaturas aprovadas ficam, e as já pagas não são pagas de novo, e uma miniatura só é feita outra vez quando a entrada dela muda (o layout, a frase ou a cena), o que só o Estrategista faz. Na Entrega ele relê a embalagem ao lado do Vídeo que foi feito e muda só o que deixou de valer, e a **Folha de publicação** é gerada por último, com os títulos e as miniaturas feitos durante a construção, sem que o Diretor escreva nenhuma palavra dela: `folha-de-publicacao` recusa um pedido de títulos, resumo, palavras-chave ou categoria diferente do registrado (`packaging-differs`) e a Entrega continua recusando tudo o que recusava.
- **Miniatura com a frase.** Quando o Kit do Projeto Narrado tem um **estilo de miniatura** (`canal.miniatura`: a fonte, as cores, a caixa, a moldura, a inclinação, a área escura e os layouts que você aprovou), o comando `miniatura` recebe um **layout**, uma **frase** (os dois vêm da embalagem que o Estrategista escreveu durante a construção, e nunca do Diretor) e, em dois layouts, um **detalhe** além da imagem, e o modelo de imagem continua proibido de escrever letras: quem desenha a frase, com a fonte e as cores do Kit, é o template Remotion do estúdio, por cima da arte, num still de 1280 por 720 em JPEG com menos de 2 MB. O primeiro layout é a **colagem**: duas linhas inclinadas -2,5°, a primeira clara com contorno escuro e a segunda dentro de uma caixa na cor de destaque, numa moldura de 10 px na mesma cor. Quatro outros layouts entram na colagem: **objeto gigante** (um só objeto enorme, com a frase no alto à esquerda), **antes e depois** (a metade esquerda da imagem sem cor, a direita como está, e um divisor com uma seta entre elas), **documento** (um documento real do arquivo, inteiro num cartão, com um detalhe circulado; uma imagem gerada nunca é o documento) e **mapa** (um mapa com um anel e um ponto sobre o lugar). Os três do Vídeo usam três layouts diferentes, e a colagem que você aprovou está sempre entre eles, para o teste do YouTube comparar ideias diferentes. Um layout novo só entra no seu Kit depois que você aprova um **exemplo** desenhado com as suas cores e a sua fonte, que o `/estudio:novo-projeto` e o `/estudio:editar-projeto` te mostram; nenhuma Autonomia aprova isso por você. Um Kit com menos de três layouts ainda entrega, com uma miniatura para cada layout, e a Entrega diz quais layouts faltam. O comando recusa, sem deixar arquivo, uma frase fora de duas a quatro palavras, uma igual a um título do Vídeo, um texto que não cabe na moldura, um layout que o Kit não tem e um layout que outra miniatura do Vídeo já usa; uma foto de arquivo continua entrando pelo Registro de licenças, e o crédito dela chega à descrição. Sem estilo no Kit, as miniaturas saem como sempre, sem texto, e o Guardião da marca rejeita qualquer letra nelas.
- **Lembrete dos números.** Num Projeto Narrado, 7 e 28 dias depois de você publicar um Vídeo, o Diretor lembra, em uma linha e depois do que você veio fazer, de colar as visualizações daquele marco; o Vídeo longo e os seus Shorts vêm num lembrete só. Você cola os números, deixa para depois ou dispensa o marco (dispensar o de 7 dias não dispensa o de 28), e depois dos 28 dias só o marco de 28 dias é lembrado. O lembrete aparece uma vez por sessão, nunca conta como um Vídeo esperando por você e nunca muda o próximo passo.
- **Comparação com o canal.** Cada Vídeo com números colados é comparado com a mediana dos outros Vídeos do próprio canal: as visualizações aos 28 dias, ou aos 7 dias enquanto não há as de 28, contra as de mesmo prazo e mesmo formato (Vídeo longo e Short nunca se misturam, nem 7 com 28 dias). O Diretor diz em quantos Vídeos a comparação se apoia e mostra a retenção e a CTR ao lado dela; não há nota combinada, e um número nunca é apresentado como causa. Com menos de 5 Vídeos medidos de um formato, os números são só hipóteses; a partir de 5 podem pesar no tema recomendado, e a lista de temas diz o que cada um aprendeu do canal.
- **Hipótese de desempenho.** Depois que você cola os números de um Vídeo Narrado, o Diretor propõe, em uma linha, por que ele foi melhor ou pior que a mediana do canal, a partir dos números, do gancho, do título e da miniatura, e te faz uma única pergunta: você **confirma**, **corrige** (com as suas palavras, que ficam guardadas como você disse) ou **rejeita**. Só vale com a sua resposta e só para um Vídeo com números; nenhuma Autonomia responde por você. Ela fica no Vídeo sempre como hipótese, nunca como causa, e o próximo brainstorm lê as que você confirmou ou corrigiu (as rejeitadas ficam marcadas e não entram). Um padrão que aparece em pelo menos 3 Vídeos medidos do mesmo formato vira uma proposta de mudança no seu Kit, pelos aprendizados do Kit de sempre, com os Vídeos em que ela se apoia nomeados, e só entra no Kit com o seu sim.
- **Resultado do teste do YouTube.** Quando você cola os números de um Vídeo Narrado longo que ainda não tem o resultado do teste, o Diretor pergunta, uma vez só, se você rodou o teste de miniaturas ou de títulos no YouTube Studio e qual venceu, ou se o YouTube não apontou nenhuma (uma resposta válida) ou se você não rodou teste. Nenhuma API devolve esse resultado, então é você quem diz, e ele só vale entre as miniaturas e os títulos do próprio Vídeo, já publicado; se você deixar para depois, o Diretor não insiste. O Vídeo guarda a vencedora com o layout dela e os layouts que disputaram, e o histórico mostra, para cada layout, em quantos testes ele entrou, em quantos ganhou e em quantos o YouTube não apontou ninguém, desde o primeiro teste; um Short nunca conta, e um Vídeo sem resultado não muda nada. Com menos de 5 testes de um layout, as vitórias dele são só hipótese; a partir de 5 elas podem pesar na escolha dos layouts, que o Estrategista de embalagem faz dizendo em quantos testes a escolha se apoia. A colagem continua entre as três miniaturas, qualquer que seja o resultado.
- **Nível 2.** O Gate de créditos vem depois do Plano e antes de qualquer geração; num Projeto Narrado, as imagens vêm da API da Gemini e o Gate é de custo em dólares. O Higgsedit só entra se você pedir, com um Gate de custo próprio.

### Os Gates

Um **Gate** é um ponto em que o trabalho para até você (ou a sua Autonomia) aprovar.

| Gate | O que você vê | O que a aprovação libera | O que a rejeição faz | A Autonomia aprova? |
|---|---|---|---|---|
| **Preparação do computador** | a pergunta "Posso preparar seu computador para editar vídeos? (~2 GB, ~15 min, grátis)", com "sim" e "agora não" | o estúdio baixa, uma única vez, os programas de edição e o modelo de fala (cerca de 2 GB) para uma pasta reservada do plugin, sem senha e sem abrir janelas, em segundo plano: você já responde ao Perfil e ao Projeto enquanto ele baixa, e o estúdio só espera o fim do download quando o vídeo precisa de um programa que ainda está chegando; depois disso, transcrever um vídeo não precisa de internet | "agora não": todo o resto continua funcionando; a pergunta volta quando você for editar um Vídeo e na próxima sessão | Não |
| **Criar o Estúdio** | a pergunta se a pasta aberta pode virar o seu Estúdio (um arquivo marcador, a pasta `projetos` e os arquivos do Remotion), dizendo que os seus arquivos ficam como estão | cria o Estúdio e segue para o Perfil e o Projeto | "agora não": o Diretor diz que você volta com `/estudio:estudio` quando quiser e para | Não |
| **Kit de marca** | um resumo em português simples do Kit: Formato, cores, fontes, legendas, movimento, música, entregáveis, orçamento de créditos, referências e o que fazer e evitar | o Projeto fica pronto para receber Vídeos; até lá nenhum Vídeo começa nele | "pedir mudanças" volta aos tópicos que você nomeia; "aprovar com pequenos ajustes" aplica e mostra só o que mudou. Mudar um Kit já aprovado (`/estudio:editar-projeto`) também só vale com o seu "aplicar" | Não |
| **Pré-corte** | primeiro o aviso, só quando a gravação parece sem cortes (quantas pausas e quantos segundos), com "não" como padrão; se você aceitar, a lista de cortes com tempo, motivo e o que é dito | os cortes aprovados viram um novo Master; o Original fica guardado intacto | "não" ou "cancelar": nada é cortado; se você tira um corte, o trecho volta ao Vídeo | Não |
| **Tema** (Projeto Narrado) | o que o estúdio leu dos dados de outliers do vidIQ que você colou (um print, texto ou CSV: título, canal, visualizações, multiplicador e idade de cada vídeo, o tamanho do canal quando os dados trazem os inscritos, e as linhas que ele recusou) para você conferir, e o volume de busca e a concorrência de cada tema da lista: com o seu vidIQ conectado, o estúdio lê os dois sozinho (no máximo 4 consultas por Vídeo, cada uma liberada antes de ser feita, e só volume e concorrência, nunca a nota de um título ou de uma miniatura); sem o vidIQ, sem créditos ou com um erro, ele diz isso em uma linha e usa o que você colar, que é conferido com você antes de valer; depois a lista de temas, no máximo três, cada um com o ângulo, a **Aposta** (a promessa, dois ou três títulos, a frase e a cena da miniatura, escritas pelo Estrategista de embalagem), o motivo da recomendação, que uma Aposta é uma aposta e não uma previsão de visualizações, se está dentro, na borda ou fora do nicho do canal e por quê, se está validado, parcial ou sem validação e o que falta, com a origem (lido do vidIQ ou colado por você) e o dia de cada número, o outlier que o inspirou com o tamanho do canal dele e pelo menos duas fontes com endereço, sem nenhum tema que o canal já cobriu | o Vídeo passa de Ideia para Pesquisa, e o tema, o ângulo, a Aposta, as fontes, a classe de nicho com o motivo e as evidências, cada uma com a sua origem e o seu dia, com a validação do tema entram no histórico do canal; tema validado é evidência de demanda, nunca uma promessa de visualizações, e um tema sem validação segue em frente do mesmo jeito | "corrigir": o estúdio corrige a leitura e mostra de novo; você pede outra lista (o Estrategista de embalagem escreve as Apostas de novo) e o Gate abre outra vez; um tema que o canal já cobriu só entra se você disser que quer mesmo assim, e um tema fora do nicho só entra se você confirmar: um sim a um não vale pelo outro | Sim, só com Autonomia alta e a opção `aposta` do Perfil em `do estúdio` (por padrão o tema é seu), e só para um tema dentro ou na borda do nicho: um tema fora do nicho é sempre seu |
| **Roteiro e Dossiê de fontes** (Projeto Narrado) | o roteiro inteiro e, em português simples, quantos fatos ele afirma, quais têm fonte primária, onde as fontes divergem e como o roteiro diz isso, e o que você respondeu às dúvidas do Verificador de fatos; quando o Crítico de roteiro cedeu depois de duas reprovações seguidas, também o ponto em aberto dele, ao lado do roteiro; num Vídeo com Aposta, também a promessa que o roteiro tem de cumprir, em uma linha, e que aprovar o roteiro a confirma | o Vídeo passa de Roteiro para Narração, e o Dossiê guarda o carimbo da aprovação; o estúdio só aprova com o `aprovado` do Verificador de fatos e o `aprovado` ou a cedência do Crítico de roteiro sobre exatamente esse texto, e uma vírgula mudada, ou a promessa trocada, pede dois novos vereditos; aprovar o roteiro confirma a promessa da Aposta e o registro do Vídeo mostra quando | você pede mudanças: o Diretor corrige o roteiro e o Dossiê, o Verificador de fatos e o Crítico de roteiro julgam de novo e o Gate abre outra vez | Sim, só com Autonomia alta: o Diretor aprova, te conta e registra, os mesmos dois vereditos são exigidos, e o ponto em aberto, se houver, fica na lista "Decisões que tomei" |
| **Narração** (Projeto Narrado) | o arquivo `narracao.wav` do Vídeo para você ouvir, com a duração e as palavras que o modelo de fala ouviu diferente do roteiro (quase sempre nomes e números: são onde prestar atenção) | a narração é travada, e nunca mais é cortada, reordenada nem gerada de novo; o tempo de cada palavra vira as Palavras-gatilho e o Vídeo passa de Narração para Planejamento | você aponta um trecho (um nome, uma frase): só ele é narrado de novo, a narração é montada outra vez e o Gate abre de novo; depois de travada, nada muda | Sim, só com Autonomia alta: o Diretor aprova, te conta e registra |
| **Plano e Quadros** (Gate único, quando o Kit já define o estilo) | as direções (a recomendada primeiro), a tabela de cenas com a palavra que dispara cada uma, os seus pedidos, o tempo esperado e os Quadros de estilo; num Vídeo Narrado longo, também o ponto em aberto que o Crítico do espectador deixou ao ceder, se deixou | o Vídeo passa a Construção e a edição começa | "pedir mudanças": as suas notas, numa lista só, voltam ao Roteirista-estrategista, a checagem e os Críticos rodam de novo e o Gate reabre; uma ideia nova, e não um ajuste, custa mais tempo e o Diretor avisa | Sim, só com Autonomia alta: o Diretor aprova, te conta e registra |
| **Plano, depois Quadros** (dois Gates, quando o Kit deixou o estilo em aberto) | primeiro o Plano (num Vídeo Narrado longo, com o ponto em aberto que o Crítico do espectador deixou ao ceder, se deixou); depois dois ou três Quadros, cada um propondo uma opção do estilo em aberto | o Plano libera os Quadros; os Quadros liberam a Construção, e o look que você escolheu vai para "O que muda do Kit" | as suas notas voltam ao trabalho, os Críticos julgam de novo e o Gate reabre | Sim, só com Autonomia alta, um Gate de cada vez |
| **Créditos** (Nível 2) | o custo estimado ao lado do seu saldo na Higgsfield, junto do Plano | o Artista generativo pode gerar imagens e clipes | o saldo não cobre (o Diretor diz quantos créditos faltam) ou o custo passa do orçamento do Kit: nada muda, e ou o Roteirista-estrategista corta cenas geradas, ou você recarrega, ou sobe o orçamento com `/estudio:editar-projeto`. Recusar o custo faz parte do "pedir mudanças" do Gate do Plano. Nada é gerado sem aprovação | Não |
| **Custo em dólares** (Nível 2, Projeto Narrado) | o custo estimado em dólares da voz, das imagens, dos clipes e da revisão, junto do Plano, ao lado do gasto do mês e dos tetos do Kit; com o aviso de que toda estimativa é aproximada quando a tabela de preços do estúdio tem mais de três meses | o Artista generativo pode gerar as imagens pela API da Gemini | o custo passa do teto do Kit por Vídeo ou por mês: nada muda, e ou o Roteirista-estrategista corta imagens, ou você sobe o teto com `/estudio:editar-projeto`. Se a geração parar no limite de +20%, o Gate reabre com o que já foi gasto e o novo total. Nada é gerado sem aprovação. Num Short, o custo das imagens só passa com o veredito do Crítico do espectador, e o ponto em aberto que ele deixou ao ceder aparece junto | Não |
| **Novo total de créditos** (Nível 2) | o que já foi gerado, o que falta e quanto custa, quando a geração parou no limite de +20% | a geração continua com o novo total aprovado | "seguir sem o que falta" fecha o Gate e o Motion designer monta sem aquelas imagens, com a geração parada; "parar" encerra | Não |
| **Custo do Higgsedit** (Nível 2, só a pedido) | o custo estimado ao lado do seu saldo, e o aviso de que é uma mudança de escopo | o Montador Higgsedit monta o trecho ou o Vídeo que você pediu | "manter no Remotion": a edição continua no Remotion, sem custo | Não |
| **Escalada dos Críticos** | uma frase com o que os Críticos e o Autor não conseguiram resolver, e duas opções: ver assim mesmo ou seguir uma direção sua | "ver assim mesmo" abre a sua revisão (ou mostra o Plano ou os Quadros como estão); "uma direção sua" passa o que você disse ao Autor | uma direção sua reabre o loop com três turnos novos. A mesma regra vale no Plano, nos Quadros, na versão e no QC técnico da Entrega | Não |
| **Sua revisão** (Rodadas) | os stills da versão vNN, com o momento e o que cada um mostra; num Vídeo Narrado longo, a opinião do Crítico do espectador (os pontos em que alguém sairia, com minuto e segundo, como conselho); nas Rodadas seguintes, como cada nota anterior foi aplicada | "aprovar" ou "aprovar com pequenos ajustes" (aplicados antes do render, sem nova Rodada) libera o render final e a Entrega | "pedir mudanças": as suas notas viram uma lista só, uma ideia nova entra como mudança de escopo, e o Motion designer faz uma nova versão numa nova Rodada. É sempre sua: com Autonomia alta o Diretor para aqui para você ver o vídeo antes do final | Não |
| **Aprendizados do Kit** (depois da Entrega) | até três aprendizados do Vídeo, cada um com "antes → depois" (um padrão dos resultados do canal, visto em pelo menos 3 Vídeos medidos do mesmo formato, vem por aqui, com os Vídeos em que ele se apoia nomeados), mais a opção "nenhum" | só os que você aprova entram no Kit, valendo para os próximos Vídeos | "nenhum" (ou "decide você"): o Kit não muda e o Vídeo é arquivado do mesmo jeito | Não |
| **Rascunhos de issue** (depois da Entrega, junto dos aprendizados do Kit) | os problemas do próprio estúdio que o Diretor anotou para o mantenedor, cada um com o título e uma linha do que diz; você pode pedir para ler o texto inteiro antes. O texto não leva as suas falas, nomes, marca nem pastas, e o estúdio recusa um rascunho que ainda leve o caminho do seu Estúdio ou o nome de um Projeto ou Vídeo | só os que você aprova saem do seu computador, para `rodrigorjsf/studio`: abertos com o `gh` se ele estiver conectado, ou por um link pronto do GitHub | "nenhum" (ou "decide você"): nada é publicado e os rascunhos recusados ficam na pasta `issues` do seu Estúdio | Não, com nenhuma Autonomia |

## Dois níveis

| | **Nível 1: gratuito** | **Nível 2: com IA** |
|---|---|---|
| O que faz | legendas, textos animados, prints com zoom e marca-texto, tela dividida, gráficos, transições | tudo do Nível 1, mais imagens e vídeos gerados por IA: B-roll, ilustrações, metáforas visuais |
| Motor | [Remotion](https://www.remotion.dev), no seu computador | Remotion para montar; [Higgsfield](https://higgsfield.ai) para gerar imagens e vídeos (num Projeto Narrado, a API da Gemini gera as imagens) |
| Custo | zero | créditos da sua conta Higgsfield. **Nada é gerado sem você aprovar o custo** (o portão de créditos), e o estúdio para se o gasto passar ~20% do estimado. Num Projeto Narrado o custo é em dólares: o estúdio registra cada gasto por Vídeo e por mês, contra os tetos do Kit, e avisa quando a sua tabela de preços tem mais de três meses |
| Editor Higgsedit | não se aplica | só quando você pede, com aprovação de custo própria |
| Melhor para | dicas, tutoriais, bastidores, notícias | vídeos que pedem imagem de cinema ou ilustração |

## Instalar (passo a passo)

Você vai instalar o plugin uma vez. Ele só se atualiza sozinho se a **atualização automática** do marketplace estiver ligada (em `/plugin`, aba **Marketplaces**, você vê e muda isso); para marketplaces como este ela costuma vir desligada. Com ela desligada, você atualiza quando quiser, na mesma aba, em **Update marketplace**. Uma sessão aberta continua com a versão que carregou até você digitar `/reload-plugins` ou abrir uma sessão nova.

**Antes de começar:** você precisa do **Claude Desktop** (baixe em [claude.ai/download](https://claude.ai/download)) e de uma conta Claude com acesso ao **Claude Code** (plano Pro ou Max). O estúdio roda na aba **Code** do Claude Desktop, numa sessão **local**; ele não funciona no chat comum nem no Cowork.

### 1. Adicione o marketplace e instale o `estudio`

1. Abra o Claude Desktop e entre na aba **Code**.
2. Abra **Personalizar → Plugins** (em algumas versões, **Configurações → Plugins**).
3. Clique em **Adicionar marketplace** e cole o nome:

   ```text
   rodrigorjsf/studio
   ```

4. Na lista do marketplace **studio**, encontre **estudio** e clique em **Instalar**.

Os nomes dos menus podem mudar um pouco entre versões do Claude Desktop. Se não encontrar, procure a palavra **Plugins** nas configurações.

### 2. Crie a pasta do seu Estúdio

Escolha uma pasta **sua**, onde os vídeos vão morar. Uma pasta vazia é o ideal.

- **No Mac:** abra o **Finder**, entre em **Documentos**, clique com o botão direito → **Nova pasta** e dê o nome `Estúdio`.
- **No Windows:** abra o **Explorador de Arquivos**, entre em **Documentos**, clique com o botão direito → **Novo → Pasta** e dê o nome `Estúdio`.

Evite pastas sincronizadas com iCloud, OneDrive ou Google Drive: vídeos grandes sincronizando atrapalham a edição.

### 3. Abra a pasta e chame o Diretor

1. Na aba **Code**, escolha **abrir pasta** e selecione a pasta `Estúdio` que você criou. Deixe a sessão como **local**.
   - **No Windows:** use uma sessão local do Windows, não uma sessão dentro do WSL (lá os plugins não aparecem).
2. Digite:

   ```text
   /estudio:estudio
   ```

3. O Diretor cumprimenta você e pergunta se pode **preparar o seu computador** (baixa uma única vez os programas de edição e o modelo de fala, cerca de 2 GB e 15 minutos, grátis). Não pede senha nem abre janelas; tudo fica guardado dentro do próprio plugin, e o download roda em segundo plano enquanto a conversa continua. Se preferir, responda "agora não" e volte depois.
4. Em seguida ele prepara a pasta e conduz duas conversas curtas, uma vez só: sobre **você** (Perfil) e sobre **cada conta** em que você publica (Projeto e Kit de marca). O computador termina de ser preparado enquanto você responde; só na hora de transcrever o primeiro vídeo o Diretor espera o que ainda falta.

Pronto: a partir daí, para cada vídeo novo, abra a mesma pasta e digite `/estudio:estudio` (ou `/estudio:novo-video`).

**Se o Claude não reconhecer `/estudio:estudio`:** o plugin não está carregado nesta sessão.

1. Em **Personalizar → Plugins**, confira se o `estudio` está instalado e **ativado**.
2. Confirme que a sessão é **local** (no Windows, uma sessão do Windows, não do WSL).
3. Abra uma **sessão nova** na mesma pasta: plugins instalados com uma sessão aberta só aparecem na próxima.

### 4. (Opcional) Conecte a Higgsfield para o Nível 2

1. No Claude Desktop, abra **Configurações → Conectores** (em algumas versões, **Personalizar → Conectores**).
2. Clique em **Adicionar conector personalizado**.
3. Nome: `Higgsfield`. URL: `https://mcp.higgsfield.ai/mcp`.
4. Clique em **Conectar** e entre na sua conta Higgsfield.

Não existe chave para copiar: o estúdio usa a sua conta pelo conector e nunca pede nem guarda senhas ou chaves.

### 5. (Opcional) Conecte o Notion

Se você já planeja no Notion, o Diretor pode **ler** as páginas que você indicar (nunca escreve nada lá). Em **Configurações → Conectores**, encontre **Notion**, clique em **Conectar** e entre com a sua conta.

### 6. (Opcional) Conecte o vidIQ

Se você tem o vidIQ, o Diretor pode ler o **volume de busca** e a **concorrência** dos temas que chegam à lista, sem você colar os números. Em **Configurações → Conectores**, encontre **vidIQ**, clique em **Conectar** e entre com a sua conta. Cada consulta gasta créditos do seu plano, então o estúdio libera no máximo **4 consultas por Vídeo**, conta cada uma e recusa a quinta; uma consulta que falhou sem gastar crédito é devolvida à conta. Ele só pergunta volume, concorrência e os outliers de um tema: nunca pede ao vidIQ a nota de um título ou de uma miniatura. Sem o conector, sem créditos ou com um erro, o estúdio diz isso em uma linha e segue com o que você colar.

### Manter uma versão enquanto um vídeo está em produção

Um vídeo leva dias, e o plugin pode mudar no meio. Cada vídeo guarda as versões do plugin com que foi feito, e o Diretor avisa numa linha quando a versão mudou desde a última conversa: o resto daquele vídeo segue as regras da versão nova.

Para segurar uma versão até o vídeo terminar:

- **O jeito simples:** confira em `/plugin`, aba **Marketplaces**, que a **atualização automática** do marketplace **studio** está desligada (ela costuma vir assim) e não clique em **Update marketplace** enquanto o vídeo não for entregue. Assim nada muda sozinho.
- **Fixar uma versão exata:** cada versão publicada tem um tag `v<versão>` no repositório. Ao adicionar o marketplace pela primeira vez, cole o nome com o tag, por exemplo:

  ```text
  rodrigorjsf/studio#v0.8.0
  ```

  Assim o plugin fica nessa versão mesmo quando você pede para atualizar.

**Atenção:** para trocar o tag de uma instalação que já existe, ou voltar para a versão mais nova, é preciso **remover o marketplace e adicioná-lo de novo**. Remover o marketplace desinstala o plugin e apaga o que ele guardou: os programas que a preparação baixou (o Diretor prepara o computador de novo, cerca de 2 GB) e as chaves que você colou na configuração. Os seus vídeos e a pasta do Estúdio não mudam. Para voltar à versão mais nova, adicione `rodrigorjsf/studio` sem o tag e instale o **estudio**.

### Desinstalar

Em **Personalizar → Plugins**, desinstale o **estudio**. Os programas que ele baixou para o computador saem junto. A pasta do seu Estúdio continua onde está, com seus vídeos e os arquivos do Remotion que ele colocou nela (a pasta `node_modules`, que você pode apagar se quiser liberar espaço).

## Comandos que você pode digitar

| Comando | Para quê |
|---|---|
| `/estudio:estudio` | começar ou continuar de onde parou |
| `/estudio:novo-video` | editar um vídeo novo |
| `/estudio:projetos` | ver seus Projetos, o que está em andamento e as métricas de cada um |
| `/estudio:editar-projeto` | mudar o briefing ou o Kit de marca de um Projeto |
| `/estudio:perfil` | mudar o seu Perfil e a sua Autonomia |

## Créditos

- Este projeto começou como um fork de [mackswendhell/studio](https://github.com/mackswendhell/studio), de Macks Wendhell (MIT), e diverge dele livremente. Os guias, a persona do diretor de vídeo e os exemplos de estilo vêm de lá.
- As imagens da galeria de estilos que vêm de vídeos do canal **Macks Wendhell | Inteligência Aplicada** são referência visual; não as reutilize como material próprio.
- O amostrador de quadros (`plugin/estudio/scripts/frames/`) é copiado do projeto [claude-video](https://github.com/bradautomates/claude-video), de Bradley Bonanno (MIT).
- As regras do Remotion do plugin foram escritas com base nas orientações de boas práticas do próprio [Remotion](https://github.com/remotion-dev/remotion) (`packages/skills`), sem copiar o texto.
- [Remotion](https://www.remotion.dev): gratuito para pessoas físicas, organizações sem fins lucrativos e empresas com até 3 pessoas; empresas maiores precisam de [licença](https://www.remotion.dev/license).
- Transcrição local: [faster-whisper](https://github.com/SYSTRAN/faster-whisper).
- Higgsfield, Notion e vidIQ: serviços de terceiros, sujeitos aos próprios termos e preços.

O detalhe de cada peça de terceiros, com commit e licença, está em [plugin/estudio/THIRD_PARTY.md](plugin/estudio/THIRD_PARTY.md). Licença do repositório: [MIT](LICENSE).

## Para quem mantém o plugin

O guia de desenvolvimento (estrutura do repositório, testes, convenções e como publicar uma versão) está em **[docs/developer-guide.md](docs/developer-guide.md)**.
