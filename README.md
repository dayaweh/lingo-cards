# Lingo Cards

**Português** · [English](README.en.md)

Flashcards para aprender idiomas com as suas próprias frases, ouvindo cada uma em voz neural. É um app para Windows, gratuito e de código aberto. Depois de baixar a voz, funciona sem internet.

![Um cartão: ler a frase, ouvir, repetir em voz alta e virar para ver a tradução](docs/imagens/estudo.gif)

**[Baixar o instalador](https://github.com/dayaweh/lingo-cards/releases/latest)** (13 MB, Windows 11)

## Por que criei

Estou aprendendo inglês, francês e espanhol. Queria um app de flashcards em que eu colocasse as minhas frases e praticasse três coisas no mesmo cartão: **shadowing** (ouvir e repetir em voz alta, imitando a pronúncia), leitura com vocabulário e escuta. Não achei um que fizesse isso do jeito que eu queria.

O Duolingo tem visual e exercícios de que eu gosto, mas não é um app de flashcards com as minhas frases. O Anki é excelente em flashcards e até lê em voz alta, mas é preciso configurar isso no modelo do cartão, e ele usa as vozes instaladas no sistema. Eu queria abrir, colar a frase e ouvir.

O Lingo Cards junta os dois: o que o Duolingo tem de agradável no uso e a repetição espaçada do Anki. Fiz primeiro para mim. O código está aqui para quem quiser usar, copiar ou adaptar.

## No que ajuda

- **Pronúncia:** toda frase tem um botão de áudio, em velocidade normal ou devagar, para repetir quantas vezes quiser.
- **Vocabulário no contexto:** você estuda frases que escolheu, com exemplo e anotações.
- **Escuta:** um modo em que só o áudio aparece.
- **Memória de longo prazo:** o algoritmo FSRS mostra cada cartão perto da hora em que você o esqueceria.
- **Constância:** meta diária, sequência de dias e um lembrete por dia, mesmo com o app fechado.

## O que tem

| | |
|---|---|
| ![Início](docs/imagens/inicio-light.png) | ![Tema escuro](docs/imagens/inicio-dark.png) |
| ![Verso do cartão](docs/imagens/estudo-verso.png) | ![Estatísticas](docs/imagens/estatisticas-light.png) |
| ![Cartões de um baralho](docs/imagens/baralho.png) | ![Vozes](docs/imagens/vozes.png) |

<sub>Telas do app com dados de demonstração.</sub>

- **Baralhos de idioma**, com voz e tradução, e **baralhos gerais** (História, Matemática), só com frente e verso.
- **Quatro modos de estudo**, cada um com a própria agenda de revisão:

  | Modo | Você vê | Você faz |
  |---|---|---|
  | Ler e repetir (padrão) | a frase e o botão de áudio | lê, ouve, repete e vira |
  | Escuta | só o áudio | tenta entender |
  | Produção | a frase em português | fala no idioma |
  | Ditado | só o áudio | escreve, e o app marca as diferenças |

- **150 vozes neurais** no catálogo, em 60 variantes. Cada uma fala só o próprio sotaque: sem voz para o idioma, o app avisa em vez de ler errado.
- **Tradução para o português** com um clique, sempre editável.
- **Entrada rápida:** colar uma lista, uma frase por linha, ou importar CSV com prévia, repetidos e erros por linha.
- **Backup e restauração** de tudo, e exportação em CSV. Os dados são seus.
- **Estatísticas** de cartões por dia, sequência e acertos.
- **Temas claro e escuro** e uso completo pelo teclado.

## Como usar

1. Instale. O programa ainda não tem assinatura digital paga, então o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações** e **Executar assim mesmo**, ou [compile você mesmo](#compilar).
2. Escolha o idioma. A voz (cerca de 63 MB) baixa enquanto você cria os cartões. Também dá para abrir o baralho de exemplo, com 20 frases em inglês.
3. Clique em **Estudar agora**: leia, ouça, repita em voz alta, vire o cartão e diga como foi.

| Tecla | O que faz |
|---|---|
| `Espaço` | mostra a resposta |
| `R` | ouve de novo (`Ctrl + R` enquanto digita) |
| `D` ou `Shift + R` | ouve devagar |
| `1` `2` `3` `4` | Errei, Difícil, Bom, Fácil |
| `Ctrl + Enter` | salva o cartão e abre o próximo |
| `Esc` | sai do estudo |

### CSV

A primeira linha pode ter os nomes das colunas; só a frente é obrigatória. Aceita vírgula, ponto e vírgula ou tabulação, inclusive arquivos salvos pelo Excel em português.

```csv
frente;verso;tags
How have you been?;Como você tem estado?;conversa
```

## Privacidade

Não há conta, anúncio nem coleta de dados. Tudo fica em `%LOCALAPPDATA%\io.github.dayaweh.lingocards`. O app só usa a internet em dois casos, sempre a seu pedido:

- **baixar uma voz**, do Hugging Face;
- **traduzir**, pelo [MyMemory](https://mymemory.translated.net). A frase é enviada e o serviço pode guardá-la, então evite dados pessoais. O app avisa antes da primeira vez.

## Tecnologias e por que cada uma

| Tecnologia | Motivo |
|---|---|
| [Tauri 2](https://tauri.app) e Rust | Usa o WebView2, que já vem no Windows 11, em vez de embutir um navegador. O instalador tem 13 MB, o app ocupa 39 MB e usou cerca de 100 MB de memória nos meus testes. |
| React 19, TypeScript e Vite | Muitas telas com estado (estudo, prévia de CSV, downloads), com os erros de tipo pegos antes de rodar. |
| SQLite | Um arquivo só, sem servidor. A nota e a nova data são gravadas juntas: ou as duas entram, ou nenhuma. |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | O FSRS é um algoritmo aberto de repetição espaçada, também usado pelo Anki. |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) | Voz neural que roda no processador, sem internet e sem custo por uso. |
| Notificações agendadas do Windows | O lembrete chega com o app fechado, sem nada rodando em segundo plano. |
| CSS próprio, Lucide e Bricolage Grotesque | Visual próprio, sem biblioteca de componentes. |
| Vitest, Testing Library e `cargo test` | Cerca de 280 testes, com foco em repetição espaçada, CSV, backup e download. |

### Como as peças se ligam

```
React + TypeScript        telas, atalhos, FSRS, CSV, ditado
      │ comandos do Tauri
Rust  ├─ db/              SQLite: baralhos, cartões, agendas, revisões
      ├─ tts/             Piper, vozes do Windows, downloads, cache de áudio
      ├─ translate.rs     MyMemory
      ├─ reminders.rs     avisos agendados no Windows
      └─ files.rs         CSV, backup e restauração
```

Algumas decisões:

- **O Piper é um processo separado**, aberto só para gerar áudio. Uma falha nele não derruba o app.
- **Uma agenda por cartão e modo.** Entender uma frase escrita não é o mesmo que entendê-la de ouvido.
- **O dia de estudo vira às 4h**, para quem estuda depois da meia-noite não perder a sequência.
- **Restaurar um backup é reversível:** o arquivo é conferido por inteiro e uma cópia dos dados atuais é guardada antes.
- **Vozes conferidas:** cada download vem de uma revisão fixa e tem tamanho e MD5 verificados.
- **O cache de áudio** tem limite de 200 MB e descarta o que não é usado há mais tempo.

## Compilar

Você precisa de Windows 11, [Node 26](https://nodejs.org), [Rust](https://rustup.rs) e do Visual Studio Build Tools 2022 com C++.

```powershell
git clone https://github.com/dayaweh/lingo-cards.git
cd lingo-cards
npm install
powershell -ExecutionPolicy Bypass -File scripts/build-piper.ps1   # só na primeira vez
npm run tauri dev
```

| Comando | O que faz |
|---|---|
| `npm run check` | tipos, lint, formato e todos os testes |
| `npm run installer` | gera o instalador e confere que ele não leva caminhos do seu computador |
| `node scripts/fluxo.mjs` | testa o fluxo principal no app de verdade (precisa do build de teste e da voz Kristin) |

### Adaptar

- **Vozes:** o catálogo é `src-tauri/resources/voices.json`, gerado por `scripts/gerar-vozes.py`.
- **Outra voz neural:** implemente `TtsProvider`, em `src-tauri/src/tts/mod.rs`.
- **Outro tradutor:** a chamada fica isolada em `src-tauri/src/translate.rs`.
- **Cores e tipografia:** `src/ui/tokens.css`.
- **Telas:** o design está em `design/`, com as imagens em `design/telas`.

## Limitações

- Só para Windows, testado no Windows 11. A interface e as traduções são em português do Brasil.
- As vozes são sintéticas e podem errar siglas, nomes e entonação.
- A tradução gratuita aceita 5.000 caracteres por dia e erra às vezes: confira antes de decorar.
- O app não grava nem avalia a sua pronúncia.
- Os lembretes são agendados com duas semanas de antecedência. Depois disso sem abrir o app, eles param.

## Licença

[GPL-3.0-or-later](LICENSE): pode usar, estudar, mudar e distribuir, mantendo o código aberto. Cada voz tem a própria licença, mostrada no app, e algumas não permitem uso comercial. Créditos em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Projeto independente, sem vínculo com o Duolingo ou o Anki.
