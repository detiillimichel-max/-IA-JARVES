# IA-JARVES

PWA de inteligência artificial com interface web preservada e trilha independente para um runtime Android offline.

## Estado atual

- Interface PWA inicial publicada pelo GitHub Pages.
- Integração Solus mantida como trilha antiga de testes, não como dependência do runtime final.
- Arquitetura Android independente planejada com Capacitor + Kotlin + llama.cpp para modelos GGUF.
- Nenhum peso de modelo, APK ou segredo é armazenado neste repositório.

## PWA no GitHub Pages

A publicação web continua usando os arquivos da raiz do repositório. A preparação Android copia esses arquivos para `www/`, sem mover nem modificar a versão publicada.

## Compilação Android

O projeto usa Capacitor 8.7.1. Para preparar e compilar localmente:

```bash
npm install
npm run build:web
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

Também existe o workflow **Build Android APK** em GitHub Actions. Ele gera um APK de depuração e publica o arquivo como artefato da execução por 14 dias. O workflow gera a pasta `android/` durante a compilação; ela não é necessária no repositório nesta etapa.

O APK desta etapa apenas empacota a interface atual. Ainda não contém o motor de IA nativo nem a ponte Kotlin.

## Estrutura

- `index.html`: interface e acessibilidade.
- `assets/css/app.css`: aparência responsiva, preservada nesta etapa.
- `assets/js/`: lógica da interface e adaptadores existentes.
- `manifest.webmanifest` e `sw.js`: instalação PWA e cache web.
- `package.json`: dependências e comandos npm.
- `capacitor.config.ts`: identidade do aplicativo e pasta web usada pelo Capacitor.
- `scripts/copy-web.mjs`: copia a PWA para `www/` para o APK sem alterar a raiz.
- `.github/workflows/android.yml`: compilação automática do APK de teste.
- `docs/ARQUITETURA.md` e `docs/RUNTIME-ANDROID.md`: decisões técnicas do runtime offline.

## Segurança

Nunca coloque tokens de Solus, Gemini, Groq, Qwen ou Hugging Face no código, no GitHub ou em arquivos públicos. O servidor LAN do Solus deve permanecer desligado durante os testes da integração antiga.

## Licenças

O IA-JARVES não redistribui Solus, Gemma nem outros modelos. Consulte as licenças e condições oficiais de cada runtime e modelo antes de distribuir qualquer componente.
