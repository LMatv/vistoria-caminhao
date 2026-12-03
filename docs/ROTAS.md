# Prompt: módulo de Rotas, Entregas e Rastreamento GPS (Vistoria Amazonas)

> Como usar: abra o Claude Code **dentro da pasta do repositório `vistoria-caminhao`** (a do GitHub `lmatv/vistoria-caminhao`) e cole **tudo** que está abaixo da linha. Se preferir, salve este arquivo como `docs/ROTAS.md` no repositório e diga ao Claude Code: "Leia docs/ROTAS.md e execute".

---

Você vai **acrescentar** ao app "Vistoria Amazonas" (este repositório) um módulo de **planejamento de rotas, confirmação de entregas e rastreamento GPS**, integrado ao Google Maps. **Não quebre nada da vistoria que já existe.**

## 0. Contexto: como o app é HOJE (leia o código para confirmar)
- App web (PWA) em **JavaScript puro**, sem framework, na pasta `app/` (`index.html`, `js/app.js`, `js/banco.js`, `js/dados.js`, `js/desenhos.js`, `js/fotos.js`, `js/relatorio.js`, `css/app.css`, `sw.js`). As telas são rotas por `#hash` dentro de `app.js`.
- Publicado no **GitHub Pages**: https://lmatv.github.io/vistoria-caminhao/ (branch `gh-pages` = conteúdo de `app/`). Leia `COMO-USAR.md` para ver como publicar.
- Versão para celular em `celular/` (**Expo**, um `WebView` que abre o `pagina.js`, gerado por `scripts/montar-celular.js`). Hoje roda no **Expo Go**.
- **Não existe servidor.** As vistorias ficam no IndexedDB de cada celular. A lista de motoristas e a senha master ficam no `localStorage` de cada celular (`vc.motoristas`, `vc.master` com SHA-256 + sal). O motorista entra **tocando no próprio nome** e o celular lembra quem é.
- Interface 100% em português, mobile first, botões grandes, fonte Barlow, cores verde `#0F5132` / asfalto. **Mantenha o mesmo visual.**

## 1. O que o dono (Lucas, Amazonas Decorações, Fortaleza-CE, 5 caminhões) quer
1. O **gerente** monta **planos de rota para cada motorista**: digita os **endereços dos clientes** (pode passar de **10 entregas** por rota).
2. A rota deve ser **calculada automaticamente na melhor ordem**, a **mais rápida**, considerando o trânsito.
3. **Toda entrega feita, o motorista avisa no app**, e o app mostra o **tempo de cada entrega** e o **tempo total** da rota.
4. **Rastreador de localização por GPS** dos caminhões, com mapa do **Google Maps** via API.
5. Tudo **dentro do app de vistoria** que já existe.

## 2. Referências de mercado (o que copiar)
- **Circuit for Teams / Spoke:** o gerente planeja e otimiza as rotas de vários motoristas; o motorista recebe a rota no app, navega pelo Google Maps e registra a **prova de entrega (foto e/ou assinatura)** em cada parada; o gerente vê no painel, ao vivo, a posição do motorista, as paradas feitas e as próximas, e o **ETA** atualizado. Ícones de status por parada.
- **OptimoRoute / Routific / Onfleet:** previsão de chegada por parada, comparação entre o tempo planejado e o real, relatório de desempenho por motorista.
- **Apps brasileiros (EntregaWay, Senior Gestão de Entregas, Azapfy):** status de cada entrega, **foto do canhoto/produto como evidência**, registro de **ocorrência** (cliente ausente, endereço errado, recusa), **checklist no início e no fim da rota**, funciona **sem internet** e envia depois.
- **Diferencial nosso:** a rota fica amarrada à **vistoria**. Só começa depois da vistoria de SAÍDA do caminhão e termina pedindo a vistoria de RETORNO.

## 3. Decisões de arquitetura (já tomadas; não trocar sem perguntar)

### 3.1 Precisa de servidor: Supabase
O gerente cria a rota num aparelho e o motorista recebe em outro, e o GPS precisa chegar ao gerente. Por isso o app passa a ter um backend **Supabase** (Postgres + Auth + Realtime + Storage + Edge Functions), no plano gratuito para começar.
- Use `@supabase/supabase-js` carregado como arquivo local em `app/vendor/` (igual ao jsPDF), para continuar sem etapa de build e funcionando offline.
- URL e chave **anon** do Supabase ficam em `app/js/config.js`; isso é público por natureza e a segurança vem do **RLS**. **Nunca** coloque a service key no app.
- A **vistoria continua funcionando offline e local** como hoje. Enviar as vistorias para o servidor fica para depois (deixe preparado, mas fora do escopo).

### 3.2 Motoristas e gerente no servidor
- A lista de motoristas passa a ser **uma só para todos os celulares** (tabela `motoristas`). Isso resolve a limitação atual de uma lista por celular.
- O **gerente** entra com e-mail + senha (Supabase Auth, perfil `gestor`). A tela "Gerenciar motoristas" passa a usar o servidor. Na migração, os nomes que já existem no `localStorage` de cada celular são oferecidos para importar.
- O **motorista continua entrando ao tocar no nome**. Na **primeira vez num celular novo**, o gerente digita a **senha master** para **vincular aquele celular ao motorista** (sessão anônima do Supabase Auth amarrada ao `motorista_id`). Depois o celular lembra sozinho, sempre o mesmo login. Isso impede que alguém entre como outro motorista.

### 3.3 Google Maps Platform (APIs e onde cada uma roda)
| Função | API | Onde chamar |
|---|---|---|
| Digitar o endereço do cliente com sugestões | **Places API (New) – Autocomplete** + Place Details (lat/lng) | navegador, com chave restrita por domínio |
| Mapa do gerente e do motorista, linha da rota, marcadores | **Maps JavaScript API** | navegador, mesma chave restrita |
| Calcular a **melhor ordem** das paradas e o tempo com trânsito (até 25 paradas por rota) | **Routes API `computeRoutes`** com `optimizeWaypointOrder: true`, `routingPreference: TRAFFIC_AWARE`, `travelMode: DRIVE` | **Edge Function do Supabase** (chave secreta no servidor) |
| Mais de 25 paradas, ou dividir automaticamente as entregas entre vários caminhões | **Route Optimization API** (`optimizeTours`) | Edge Function (**fase V2**) |
| Navegação curva a curva | Abrir o **app Google Maps** com link `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG&dir_action=navigate` **uma parada por vez** | no celular |

Regras e limites que a implementação **deve respeitar**:
- No `computeRoutes`, `intermediates` aceita **no máximo 25 paradas**, e pedidos com **11 ou mais paradas são cobrados a um preço maior**. Com `optimizeWaypointOrder`, é obrigatório incluir `routes.optimizedIntermediateWaypointIndex` na `X-Goog-FieldMask`, e nenhuma parada pode ser do tipo `via`. Se uma rota tiver mais de 25 paradas, mostre o aviso: "Divida em duas rotas ou use a otimização avançada (V2)".
- Links do Google Maps com várias paradas são pouco confiáveis no celular (limite de cerca de 3 waypoints em navegador móvel). Por isso a navegação vai **parada por parada**.
- **Duas chaves de API:** (1) chave do navegador, restrita por *HTTP referrer* a `https://lmatv.github.io/*` e `http://localhost:*`, liberada só para Maps JavaScript e Places; (2) chave do servidor, guardada como *secret* da Edge Function e liberada só para Routes (e Route Optimization na V2).
- Guarde o resultado da otimização no banco. Só recalcule quando o gerente pedir ou quando a rota mudar.

### 3.4 Rastreamento GPS: o que é possível e como fazer
- **No navegador/PWA**, o GPS (`navigator.geolocation.watchPosition`) **só funciona com o app aberto e a tela ligada**. Implemente isso primeiro: envio a cada **20 s ou 50 m** (o que vier primeiro) enquanto a rota estiver **em andamento**, com fila offline.
- **Rastreio em segundo plano** (tela desligada ou app minimizado) **só no app de celular** (`celular/`), com `expo-location` (`startLocationUpdatesAsync`) + `expo-task-manager` e notificação fixa no Android ("Vistoria Amazonas está registrando a rota"). Isso **não funciona no Expo Go**, então será preciso gerar um **development build / APK com EAS** (`eas build -p android --profile preview`). No iOS é preciso `UIBackgroundModes: location`. A WebView avisa o lado nativo (`postMessage`) quando a rota começa e termina; o lado nativo envia os pontos direto ao Supabase com o token do motorista.
- **LGPD e confiança:** rastrear **somente entre "Iniciar rota" e "Encerrar rota"**, com um indicador visível "📍 Localização ativa". Nada fora do expediente. Na primeira vez, mostrar um termo e pedir o aceite.

## 4. Banco de dados (migration inicial; ajuste o que for preciso)
```sql
create table motoristas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  telefone text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table perfis (               -- quem está logado (Supabase Auth)
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('gestor','motorista')),
  motorista_id uuid references motoristas(id)
);
create table caminhoes (
  id uuid primary key default gen_random_uuid(),
  placa text unique not null, modelo text, apelido text, ativo boolean default true
);
create table clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null, telefone text,
  endereco text not null, complemento text, referencia text,
  place_id text, lat double precision not null, lng double precision not null,
  criado_em timestamptz default now()
);
create table rotas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  motorista_id uuid not null references motoristas(id),
  caminhao_id uuid references caminhoes(id),
  origem_lat double precision not null, origem_lng double precision not null,   -- padrão: a loja
  volta_para_loja boolean not null default true,
  status text not null default 'planejada'
    check (status in ('planejada','otimizada','em_andamento','concluida','cancelada')),
  otimizada_em timestamptz,
  distancia_prevista_m int, duracao_prevista_s int, polyline text,
  iniciada_em timestamptz, encerrada_em timestamptz,
  distancia_real_m int,
  vistoria_saida_ref text, vistoria_retorno_ref text,   -- id local da vistoria (por enquanto)
  criada_por uuid references auth.users(id),
  criada_em timestamptz default now()
);
create table entregas (               -- cada parada da rota
  id uuid primary key default gen_random_uuid(),
  rota_id uuid not null references rotas(id) on delete cascade,
  cliente_id uuid references clientes(id),
  ordem int,                          -- ordem otimizada (1..n)
  descricao text,                     -- o que entregar / nº do pedido
  tempo_servico_min int default 10,   -- tempo previsto parado no cliente
  janela_inicio time, janela_fim time,              -- opcional (V2 respeita)
  eta_prevista timestamptz,
  status text not null default 'pendente'
    check (status in ('pendente','a_caminho','no_local','entregue','nao_entregue')),
  saiu_para_em timestamptz,           -- começou o deslocamento até esta parada
  chegou_em timestamptz,              -- "Cheguei" (manual ou automático por distância)
  concluida_em timestamptz,           -- "Entregue" / "Não entregue"
  recebedor_nome text, assinatura_url text, foto_url text,
  motivo_nao_entrega text,            -- cliente ausente, endereço errado, recusou, outro
  observacao text,
  lat_conclusao double precision, lng_conclusao double precision
);
create table posicoes (               -- rastro GPS
  id bigint generated always as identity primary key,
  rota_id uuid references rotas(id) on delete cascade,
  motorista_id uuid not null references motoristas(id),
  registrada_em timestamptz not null,  -- hora do celular no momento da leitura
  recebida_em timestamptz not null default now(),
  lat double precision not null, lng double precision not null,
  precisao_m real, velocidade_kmh real, bateria int
);
create index on posicoes (rota_id, registrada_em);
create table configuracoes (chave text primary key, valor jsonb not null);
-- loja: Av. Heráclito Graça, 111 - Fortaleza/CE (lat/lng obtidos uma vez pelo Geocoding);
-- raio_chegada_m: 150; intervalo_gps_s: 20; senha_master_hash (sha256+sal)
```
- **Tempos calculados (views ou colunas geradas):** deslocamento = `chegou_em − saiu_para_em`; **tempo da entrega (no cliente)** = `concluida_em − chegou_em`; **tempo total da rota** = `encerrada_em − iniciada_em`; atraso = `chegou_em − eta_prevista`.
- **RLS:** o gestor lê e escreve tudo. O motorista lê **só as próprias rotas e entregas**, atualiza **só os campos de execução** das próprias entregas (status, horários, foto, assinatura, recebedor, motivo) e insere posições **só na própria rota em andamento**.
- **Realtime** ligado em `entregas`, `rotas` e `posicoes` para o painel do gerente.
- **Storage:** bucket privado `entregas/` para fotos e assinaturas.

## 5. Telas

### 5.1 Gerente (novo item "Rotas" no app, visível só para o perfil gestor; funciona no celular e no computador)
1. **Rotas do dia:** cards por motorista/caminhão com status, progresso ("6 de 12 entregues"), previsão de término e atraso em cor.
2. **Nova rota:** data → motorista → caminhão → adicionar entregas:
   - campo de endereço com **autocomplete do Google**; salva o cliente para reaproveitar depois (busca por nome);
   - nº do pedido/descrição, tempo previsto no cliente, telefone;
   - colar uma lista de endereços (um por linha) para cadastrar em lote;
   - reordenar ou remover; mapa com os marcadores.
3. **Otimizar rota:** botão "Calcular melhor rota". Mostra a nova ordem, **distância total, tempo total previsto com trânsito, horário de cada chegada (ETA)** e a linha no mapa. O gerente pode travar uma parada como "primeira" ou "última". Depois, **Enviar para o motorista**.
4. **Mapa ao vivo:** os caminhões em rota no mapa (ícone com a placa), o rastro do dia, as paradas coloridas por status, o "visto há X min" e a velocidade. Tocar no caminhão mostra a próxima parada, o ETA e o telefone do motorista.
5. **Detalhe da rota:** a linha do tempo de cada entrega (saiu → chegou → concluiu), as fotos e assinaturas, o **tempo de cada entrega**, o **tempo total**, o planejado x real e o km previsto x km do GPS. Botões para exportar **PDF** (usar o jsPDF que já existe) e **CSV**.
6. **Clientes:** a lista de endereços salvos (editar e corrigir o ponto no mapa).

### 5.2 Motorista
1. Na tela inicial, o card **"Sua rota de hoje"**: número de entregas, previsão de término e o botão **Iniciar rota**.
2. **Iniciar rota** só é liberado se existir uma **vistoria de SAÍDA finalizada hoje** para o caminhão da rota. Se não houver, o botão leva direto para a vistoria. Ao iniciar, o GPS liga e a primeira entrega fica "a caminho".
3. **Lista de paradas** em ordem: nome, endereço, ETA, status e um **mapa** com a rota. A parada atual fica em destaque com botões grandes:
   - **Navegar** (abre o Google Maps nessa parada);
   - **Ligar para o cliente**;
   - **Cheguei**: fica disponível ao tocar, e também é marcado **automaticamente** quando o GPS chega a menos de 150 m;
   - **Entregue**: pede **foto** (obrigatória), **nome de quem recebeu** e **assinatura com o dedo** (opcional, configurável);
   - **Não entregue**: pede o motivo (lista) + foto + observação.
4. Ao concluir uma entrega: um aviso curto ("Entrega 4 concluída em 12 min"), a próxima parada passa a "a caminho" e o **gerente recebe na hora** (Realtime + notificação).
5. **Encerrar rota:** depois da última parada (ou de volta à loja), mostra o **resumo** (entregues, não entregues, tempo total, km) e leva para a **vistoria de RETORNO**.
6. **Sem internet:** tudo continua funcionando. Ações e posições vão para uma fila no IndexedDB (uma store nova no `banco.js`) e sobem quando o sinal voltar, **com o horário real de quando aconteceram**.

## 6. Regras de negócio
- Uma rota em andamento por motorista. Um caminhão não pode estar em duas rotas em andamento.
- Paradas entregues não podem ser reordenadas. O gerente pode **adicionar ou remover paradas pendentes** com a rota em andamento e reotimizar só as pendentes, a partir da posição atual do caminhão.
- Recalcular o ETA das próximas paradas a cada entrega concluída (atraso acumulado + tempos previstos; reconsultar o Routes API no máximo a cada 15 min por rota).
- Alertas ao gerente: caminhão **parado há mais de 20 min fora de uma parada**; **sem sinal de GPS há mais de 10 min** durante a rota; **atraso maior que 30 min** na previsão; entrega marcada como "Entregue" a **mais de 300 m** do endereço (suspeita).
- Toda ação grava data, hora, motorista e GPS, igual à vistoria.

## 7. Custos (para mostrar ao dono na tela de configuração)
- A Google cobra por uso, mas cada SKU tem **cota mensal gratuita** (Essentials 10 mil, Pro 5 mil e Enterprise mil chamadas por mês). Para 5 caminhões (~22 dias × 1 a 3 otimizações por dia + algumas centenas de endereços), o uso estimado fica **dentro das cotas gratuitas**. Mesmo assim, é preciso uma **conta de faturamento com cartão**.
- Configure **cotas diárias e alerta de orçamento** no Google Cloud (ex.: alerta em US$ 10).
- O Supabase gratuito atende no começo. Os pontos de GPS a cada 20 s geram cerca de 1.500 linhas por caminhão por dia: apague posições com mais de 90 dias (job agendado), guardando só o resumo da rota.

## 8. Fases (siga em ordem; ao fim de cada fase, pare, me mostre como testar e espere meu OK)
**Fase 1 — Servidor e logins**
Supabase (migrations + RLS + seed com a loja e os 5 caminhões), `config.js`, login do gestor, motoristas no servidor, vínculo do celular com a senha master, importação dos nomes locais.
*Aceite:* cadastro um motorista no computador e ele aparece no celular. Um celular novo só entra como motorista depois da senha master. A vistoria continua funcionando sem internet.

**Fase 2 — Planejar e otimizar rotas (gerente)**
Telas 5.1 (1, 2, 3, 6), Edge Function `otimizar-rota` (Routes API), mapa com Maps JS e Places Autocomplete.
*Aceite:* crio uma rota com 12 endereços de Fortaleza, toco em "Calcular melhor rota" e vejo a nova ordem, o km total, o tempo total e o ETA de cada parada. Com 26 paradas, aparece o aviso. A chave do servidor não aparece em nenhum arquivo do app.

**Fase 3 — Execução pelo motorista**
Telas 5.2, ligação com a vistoria de saída e de retorno, foto/assinatura no Storage, fila offline, Realtime para o gerente.
*Aceite:* faço a rota inteira simulando um celular; cada entrega registra os horários e o gerente vê o status mudar em menos de 5 s. Sem internet, as entregas ficam na fila e sobem depois com o horário certo.

**Fase 4 — Rastreamento GPS**
`watchPosition` no web; no `celular/`, `expo-location` + `expo-task-manager` em segundo plano + `eas.json` e o passo a passo do APK; mapa ao vivo (5.1-4); alertas da seção 6.
*Aceite:* no APK, com a tela desligada, o caminhão continua se movendo no mapa do gerente. Ao encerrar a rota, o GPS para.

**Fase 5 — Relatórios e acabamento**
Tela 5.1-5, PDF/CSV, limpeza de posições antigas, testes, `COMO-USAR.md` atualizado (incluindo o passo a passo para criar as chaves no Google Cloud e o projeto no Supabase).

**V2 (não fazer agora):** Route Optimization API para distribuir entregas entre caminhões e rotas com mais de 25 paradas; janelas de horário; link de rastreio por WhatsApp para o cliente ("seu pedido chega em ~20 min").

## 9. Regras de trabalho
- Trabalhe numa **branch nova** (`rotas-gps`). **Não publique no GitHub Pages** (`gh-pages`) sem eu pedir.
- Não quebre a vistoria: antes de terminar cada fase, faça uma vistoria completa de teste e confira que o PDF continua saindo.
- Mantenha o padrão do código atual (JS puro, telas por `#hash`, `$()` e `toast()` que já existem, textos em português).
- Atualize a lista de arquivos do `sw.js` (cache) e regenere `celular/pagina.js` (`npm run montar` dentro de `celular/`) quando mexer no `app/`.
- Antes da Fase 1, **me diga exatamente o que eu preciso criar** (projeto Supabase, projeto no Google Cloud com faturamento, as duas chaves e as restrições) e espere eu te mandar os dados. **Nunca peça para eu colar a chave secreta no código**; ela vai em `supabase secrets set`.
- Se algo desta especificação conflitar com o código real, me explique e proponha a solução mais simples.

Comece lendo o código do repositório e me responda com: (1) um resumo do que entendeu, (2) até 5 dúvidas que realmente bloqueiem o trabalho, (3) a lista do que eu preciso criar no Google Cloud e no Supabase.
