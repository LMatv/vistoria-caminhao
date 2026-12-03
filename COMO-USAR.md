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

## Para quem for mexer no código

- `app/` é o app inteiro (HTML, CSS e JavaScript puro, sem compilação).
  - `js/dados.js`: lista de itens do checklist, vistas, pontos, frota (placas cadastradas), modelos e `MOTORISTAS` (nomes que já vêm cadastrados num celular novo; opcional).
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
