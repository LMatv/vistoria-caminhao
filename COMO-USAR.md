# Vistoria Amazonas — como usar

App de vistoria de caminhão (saída e retorno) que abre no navegador do celular.
Foi feito a partir do protótipo `vistoria-caminhao.html`.

## O que o app faz

1. **Entrar**: o motorista **toca no próprio nome** numa lista (não digita). O celular lembra: das próximas vezes o app já abre com o nome dele, sempre escrito igual. "Trocar" volta para a lista.
   - **Gerenciar motoristas (senha master)**: link embaixo da lista. Na primeira vez o gestor cria a senha master; depois, com ela, adiciona e exclui nomes.
   - A senha não pode ser recuperada (anote). A lista e a senha ficam em cada celular: cadastre os motoristas em cada aparelho que for usado.
   - Quem for excluído sai do app e precisa escolher outro nome; as vistorias antigas dele continuam no histórico.
2. **Início**: botões "Vistoria de saída" e "Vistoria de retorno", mais o **histórico** de vistorias feitas nesse celular.
3. **Vistoria**: igual ao protótipo. Desenho do caminhão em 6 vistas, pontos numerados, 63 itens (OK / Atenção / Defeito, ou nível OK / Baixo / Completei).
   - Foto obrigatória em pneus, extintor e limpeza, e em qualquer item com problema. A foto sai com data, hora e placa carimbadas.
   - Tudo é salvo na hora. Se fechar o app no meio, aparece "Continuar" no início.
4. **Resultado**: verde (liberado) ou vermelho (defeito em item crítico = não sair).
5. **Relatório**: abre na tela e gera um **PDF com fotos** para mandar no WhatsApp ao gestor.

Os dados ficam **só no celular** (não tem servidor nem nuvem). Se apagar os dados do navegador, as vistorias somem.

## Abrir no Expo Go (app gratuito)

1. No PC, abra o PowerShell e rode estes dois comandos, um de cada vez (deixe a janela aberta):

```powershell
cd C:\Users\Usuario\Documents\vistoria-caminhao\celular
```

```powershell
npm start
```

2. No celular (mesmo Wi-Fi do PC), abra o **Expo Go** e digite o endereço: `exp://192.168.1.244:8082`
   (o Meu Dia continua no `:8081`; a vistoria usa o `:8082`).
3. Na primeira vez o Expo Go demora um pouco para carregar. A câmera pede permissão na primeira foto: toque em **Permitir**.

No Expo Go o botão **Compartilhar PDF** abre o menu do celular (WhatsApp, e-mail, Drive…).
As vistorias ficam guardadas dentro do Expo Go, separadas das feitas pelo site.

Para quem mexe no código: a pasta `celular/` é o app Expo. Ele mostra o mesmo app da pasta `app/`, juntado num arquivo só
(`celular/pagina.js`, gerado por `npm run montar` — o `npm start` já faz isso sozinho).

## Abrir no celular (endereço oficial)

**https://lmatv.github.io/vistoria-caminhao/**

1. No celular Android, abra esse endereço no **Chrome**.
2. Toque nos **três pontinhos** (canto de cima) → **Adicionar à tela inicial** → **Instalar**.
3. Pronto: aparece o ícone verde "Vistoria" junto com os outros apps. Depois da primeira abertura ele funciona **mesmo sem internet**.
4. No iPhone: abra no **Safari** → botão **Compartilhar** → **Adicionar à Tela de Início**.

Cada celular guarda as próprias vistorias. O motorista manda o PDF ao gestor pelo botão **Compartilhar PDF** (abre o WhatsApp direto).

## Abrir no celular (teste em casa, mesmo Wi-Fi)

1. No PC, abra o PowerShell e rode:

```powershell
cd C:\Users\Usuario\Documents\vistoria-caminhao
```

```powershell
node servidor.js
```

2. No celular (mesmo Wi-Fi do PC), abra o Chrome e digite: `http://192.168.1.244:8080`
3. Se o Windows perguntar sobre o firewall do "Node.js", clique em **Permitir**.

Nesse modo de teste o botão "Compartilhar PDF" **baixa** o PDF (vai para Downloads); daí é só mandar pelo WhatsApp como documento.
Para compartilhar direto e instalar, use o endereço oficial acima.

## Aba Rotas (só o gerente)

Na tela de entrada tem o botão **Rotas** (com cadeado). Só entra quem souber a **senha master** (depois que o servidor for ligado, passa a ser o login de gestor).

1. **Rotas do dia**: use ‹ › ou toque na data para trocar o dia. Cada cartão mostra o motorista, a placa e quantas entregas.
2. **Nova rota**: escolha o dia, o horário de saída da loja, o **motorista** e o **caminhão** (placa).
3. **Entregas**: preencha cliente, endereço, telefone, pedido e o tempo previsto no cliente, e toque em **Adicionar entrega**.
   - **Colar vários endereços**: cole uma lista, um por linha. Pode ser só o endereço, ou `Cliente; Endereço; Telefone; Pedido`.
   - Toque numa entrega para corrigir, **ver no mapa** ou remover. Use ▲ ▼ para mudar a ordem.
4. Tudo é **salvo na hora**, sozinho.
5. **⚡ Calcular melhor rota** (precisa de internet): acha cada endereço no mapa e coloca as entregas na **ordem mais rápida**, saindo da loja e voltando para ela. Mostra:
   - a **distância** total, o **tempo total** (dirigindo + parado nos clientes) e a hora de **volta à loja**;
   - o horário previsto de **chegada em cada cliente** (muda sozinho se você trocar o horário de saída ou o tempo num cliente);
   - quanto a rota **economizou** em relação à ordem que estava.
   - Endereço que o mapa não achou aparece com **⚠**: corrija (rua, número e bairro) e calcule de novo. "Ponto aproximado" quer dizer que o mapa achou a rua, mas não o número.
   - Se mudar a ordem na mão ou incluir/tirar entregas, calcule de novo.

O cálculo hoje usa o **OpenStreetMap** (grátis, sem cartão), **sem trânsito em tempo real**, com 30% de margem para caminhão. Quando o Google for configurado no servidor, o mesmo botão passa a considerar o trânsito.

Por enquanto as rotas ficam salvas **no aparelho do gerente**. Quando o servidor (Supabase) for ligado, elas sobem e chegam ao celular de cada motorista.

## Servidor: motoristas para todos os celulares (rotas e GPS — fase 1)

> Esta parte está na branch `rotas-gps`. Enquanto `app/js/config.js` estiver em branco, o app funciona exatamente como antes (tudo só no celular).

Com o servidor ligado:
- A lista de motoristas é **uma só para todos os celulares**. O gestor cadastra no computador e o nome aparece no celular.
- O gestor entra em **Área do gestor** com **e-mail e senha** (motoristas, caminhões e senha master).
- O motorista continua **tocando no próprio nome**. Na **primeira vez num celular**, o gestor digita a **senha master** para vincular aquele celular ao motorista. Depois o celular lembra sozinho. Assim ninguém entra com o nome de outro.
- Celular perdido? Área do gestor → Motoristas → abra o nome → **Desvincular celulares**.
- A vistoria continua no celular e funciona **sem internet**. O celular só precisa de internet na primeira vez (para buscar a lista e vincular).

### 1. Criar o projeto no Supabase (grátis)
1. Entre em https://supabase.com → **New project**. Nome: `vistoria-amazonas`. Região: **South America (São Paulo)**. Anote a senha do banco num lugar seguro.
2. **Authentication → Sign In / Providers**: deixe **Email** ligado e ligue **Allow anonymous sign-ins** (é o login invisível do celular do motorista).
3. **SQL Editor → New query**: cole todo o conteúdo de `supabase/migrations/20261203000001_inicial.sql` e clique **Run**. Deve aparecer "Success".
4. **Authentication → Users → Add user → Create new user**: e-mail e senha do gestor (marque *Auto Confirm User*).
5. De volta ao **SQL Editor**, rode (trocando o e-mail):
   ```sql
   insert into perfis (user_id, papel) select id, 'gestor' from auth.users where email = 'EMAIL-DO-GESTOR';
   ```
6. **Project Settings → API**: copie a **Project URL** e a chave **anon public** e me mande (ou cole em `app/js/config.js`). Essas duas são públicas.
   **Nunca** mande nem cole no app a chave **service_role** (secreta).
7. A localização da loja (Av. Heráclito Graça, 111) está **aproximada** no banco; ela será conferida no mapa na fase 2.

### 2. Criar o projeto no Google Cloud (para a fase 2; pode fazer já)
1. https://console.cloud.google.com → **Novo projeto** `vistoria-amazonas`.
2. **Faturamento**: vincule uma conta com cartão (o uso previsto fica dentro da cota grátis, mas o Google exige).
   Em **Faturamento → Orçamentos e alertas**, crie um alerta de **US$ 10**.
3. **APIs e serviços → Biblioteca**: ative **Maps JavaScript API**, **Places API (New)** e **Routes API**.
4. **APIs e serviços → Credenciais → Criar credenciais → Chave de API**, duas vezes:
   - **Chave do navegador** — Restrições de aplicativo: *Sites* → `https://lmatv.github.io/*` e `http://localhost:*`. Restrições de API: só **Maps JavaScript API** e **Places API (New)**. Esta pode me mandar (vai em `config.js`).
   - **Chave do servidor** — Restrições de API: só **Routes API**. Esta **não** vai no app nem no chat: na fase 2 você roda no PC
     `npx supabase secrets set GOOGLE_ROUTES_KEY=a-chave` (eu passo o comando completo).
5. Em **APIs e serviços → Cotas**, limite cada API por dia (ex.: Routes 300/dia, Places 500/dia) para nunca ter surpresa.

### 3. Primeiro uso
1. No computador, abra o app → **Área do gestor** → entre com o e-mail e a senha.
2. Crie a **senha master** (o app pede logo na primeira vez).
3. **Motoristas**: cadastre os nomes (ou toque em **Importar** para trazer os nomes que já estavam neste celular).
4. **Caminhões**: cadastre as placas dos 5 caminhões.
5. No celular do motorista: toque no nome → você digita a senha master → pronto.

### Testes automáticos (para quem mexe no código)
```bash
npm test
```
Roda a vistoria completa no navegador (com e sem servidor, inclusive sem internet) e os testes de segurança do banco num Postgres temporário.

## Para quem for mexer no código

- `app/` é o app inteiro (HTML, CSS e JavaScript puro, sem compilação).
  - `js/dados.js`: lista de itens do checklist, vistas, pontos, frota (placas cadastradas), modelos e `MOTORISTAS` (nomes que já vêm cadastrados num celular novo; opcional).
  - `js/config.js`: endereço e chave pública do servidor (Supabase) e chave do navegador do Google. Em branco = sem servidor.
  - `js/nuvem.js`: conversa com o servidor e guarda no celular o que precisa para funcionar sem internet. `js/gestor.js`: telas da Área do gestor.
  - `supabase/migrations/`: o banco (tabelas, regras de acesso). `tests/`: testes automáticos.
  - `js/app.js`: telas e regras. `js/relatorio.js`: relatório e PDF. `js/banco.js`: banco no celular (IndexedDB). `js/fotos.js`: reduz e carimba as fotos.
  - `sw.js` + `manifest.webmanifest`: funciona sem internet e pode ser instalado (só em https).
- `servidor.js`: servidor local simples.
- Para cadastrar mais caminhões, edite `FROTA` em `app/js/dados.js`.
- Ao mudar arquivos do app, aumente o número em `CACHE = "vistoria-v2"` dentro de `app/sw.js` para os celulares pegarem a versão nova.

## Publicar uma versão nova

Código em https://github.com/LMatv/vistoria-caminhao (branch `main`). O site é a branch `gh-pages`, que contém só a pasta `app/`.
Depois de mudar e fazer commit na `main`:

```powershell
npm run publicar
```

Em 1 ou 2 minutos o endereço oficial mostra a versão nova (lembre de aumentar `CACHE` em `app/sw.js`).
