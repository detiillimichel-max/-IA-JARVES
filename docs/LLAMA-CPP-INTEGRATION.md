# Integração llama.cpp — preparação Android

## Estado verificado em 2026-12-20

- O projeto Android persistido em `android/` compila com CMake/NDK para `arm64-v8a`.
- A biblioteca JNI `libjarves_native.so` atual é somente um smoke test.
- O plugin Capacitor `JarvesRuntime` está registrado em `MainActivity` e expõe `getStatus()`.
- O diagnóstico informa plataforma, ABI, disponibilidade da biblioteca nativa, estado do scaffold e se o motor/modelo estão integrados/carregados.
- O JavaScript consulta o diagnóstico quando o painel de configurações é aberto.
- **llama.cpp ainda não está incluído nem vinculado ao CMake. Nenhum GGUF é carregado nesta etapa.**

## Próxima integração técnica

1. Fixar uma versão/tag específica do repositório oficial llama.cpp; não usar branch móvel em build reproduzível.
2. Incorporar a fonte como dependência nativa controlada (submodule ou checkout fixado no workflow), sem copiar pesos de modelos para Git.
3. Atualizar `android/app/src/main/cpp/CMakeLists.txt` para adicionar o alvo de llama.cpp e vincular apenas os componentes necessários ao `jarves_native`.
4. Compilar primeiro somente `arm64-v8a`, CPU, sem presumir Vulkan, GPU ou NPU.
5. Implementar JNI para inicializar backend, abrir um caminho de GGUF privado, criar contexto, gerar texto, cancelar e liberar memória.
6. Manter a inferência fora da thread principal do Android e retornar resultados/eventos pela ponte Capacitor.
7. Validar arquivo, tamanho, checksum, espaço livre e licença antes de importar modelo.
8. Testar com um GGUF compatível e pequeno no Moto G55, medindo RAM, tempo até primeiro token, tokens/segundo e temperatura.

## Contrato de status

Estados esperados, sem simular disponibilidade:

- `native_library_unavailable`: a biblioteca JNI não carregou.
- `scaffold_ready`: JNI de teste carregou, mas llama.cpp ainda não está integrado.
- `engine_ready`: biblioteca llama.cpp vinculada e backend inicializável.
- `model_missing`: runtime pronto, sem modelo local.
- `loading`: modelo em carregamento.
- `ready`: modelo carregado e apto a gerar.
- `generating`: inferência em andamento.
- `error`: falha reportada com código técnico.

O estado `scaffold_ready` nunca deve ser apresentado como IA offline pronta.

## Limites

A consulta de status não prova inferência. O aceite de IA offline só ocorre quando um modelo GGUF local gera uma resposta com o aparelho em modo avião, sem Solus, sem rede e sem tráfego externo.
