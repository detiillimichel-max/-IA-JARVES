# IA-JARVES

PWA de inteligência artificial com interface web preservada e runtime Android offline em construção.

## Estado atual

- Interface PWA publicada pelo GitHub Pages.
- Capacitor 8.7.1 empacota a interface para Android.
- Estrutura Android nativa persistida no repositório pela automação **Persist Android Native Project**.
- CMake + Android NDK preparados para compilar a biblioteca C++ em `arm64-v8a`.
- llama.cpp (b6139, fixado) integrado via JNI, compilado para arm64-v8a.
- Botão no painel baixa o Gemma 3 270M Q8_0 GGUF (291 MB, ggml-org no Hugging Face) para a pasta privada do app, com progresso e retomada; depois carrega e conversa offline, sem Solus.
- Permissão de microfone (RECORD_AUDIO) declarada e pedida ao tocar no microfone.
- Solus permanece independente e não será dependência obrigatória do runtime final.

## PWA no GitHub Pages

A publicação web continua usando os arquivos da raiz do repositório. A preparação Android copia esses arquivos para `www/`, sem mover nem modificar a versão publicada.

## Preparação inicial do Android

O workflow **Persist Android Native Project** é executado manualmente uma vez para:

1. gerar a plataforma Android do Capacitor;
2. configurar CMake e NDK para `arm64-v8a`;
3. compilar o scaffold nativo;
4. gravar a pasta `android/` na branch `main`;
5. publicar um APK de validação como artefato.

Depois que a pasta `android/` estiver persistida, o workflow **Build Android APK** apenas sincroniza a PWA e compila o projeto existente. Ele não executa novamente `npx cap add android`.

## Compilação Android

Requisitos de desenvolvimento: Node.js 22, Java 21, Android SDK, Android NDK 27.2.12479018 e CMake 3.22.1.

Comandos locais, depois da primeira geração:

```bash
npm install
npm run build:web
sdkmanager "ndk;27.2.12479018" "cmake;3.22.1"
npx cap sync android
cd android
./gradlew assembleDebug
```

## Estrutura principal

- `index.html`: interface web.
- `assets/css/app.css`: aparência da PWA; não alterar nesta etapa.
- `assets/js/`: lógica da interface e adaptadores.
- `manifest.webmanifest` e `sw.js`: instalação e cache da PWA.
- `capacitor.config.ts`: identidade e configuração do Capacitor.
- `scripts/copy-web.mjs`: copia a PWA para `www/`.
- `scripts/prepare-android-native.mjs`: adiciona a configuração CMake/NDK ao projeto Android gerado.
- `android/`: projeto Android nativo persistente, Gradle, Kotlin/Java, CMake e código C++.
- `android/app/src/main/cpp/CMakeLists.txt`: define a biblioteca nativa.
- `android/app/src/main/cpp/native-lib.cpp`: função JNI de teste, ainda sem inferência de IA.
- `.github/workflows/persist-android.yml`: geração inicial e commit da plataforma Android.
- `.github/workflows/android.yml`: sincronização e compilação contínua do APK.

## Segurança e distribuição

Não colocar tokens, chaves privadas, pesos GGUF ou arquivos pessoais no repositório. Modelos serão importados pelo usuário para o armazenamento privado do aplicativo. Antes de distribuir o app, verificar licenças do runtime e de cada modelo.

O APK atual é de depuração. A assinatura de lançamento será tratada separadamente.
