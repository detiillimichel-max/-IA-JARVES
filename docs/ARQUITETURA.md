# Arquitetura técnica — IA-JARVES

## Decisão

Desenvolver duas trilhas desde o início, mantendo-as desacopladas:

- **Trilha A — Solus Bridge (primeira integração):** PWA conversa com o servidor HTTP local do Solus. O Solus continua sendo um aplicativo independente e executa o Gemma 3 270M já instalado.
- **Trilha B — Jarves Native Engine (pesquisa e prova de conceito):** criar um APK Android próprio com Capacitor + plugin Kotlin e runtime llama.cpp via JNI para modelos GGUF. LiteRT-LM fica como alternativa futura para modelos .litertlm. Não reutilizar APK, código interno, pesos ou componentes do Solus.

## Trilha A — integração Solus

Base URL padrão: `http://127.0.0.1:11434/v1`

Endpoints usados:
- `GET /models`
- `POST /chat/completions`

O token Bearer é gerado/configurado no Solus. O PWA solicita o token na tela e o mantém somente em memória. Não salvar em LocalStorage, IndexedDB, arquivos, URL ou repositório. Nunca compartilhar o token no chat.

Requisitos:
1. No Solus, iniciar Local OpenAI-Compatible API Server.
2. Manter LAN desativada; bind loopback.
3. Fazer a conexão apenas após toque explícito do usuário.
4. Servir o PWA por HTTPS.
5. Tratar permissão de loopback do Chrome, CORS, indisponibilidade do servidor e timeout.
6. Validar no Moto G55 real; não presumir que a permissão ou a conexão funcionará em todas as versões do Chrome.

O adaptador declara `targetAddressSpace: "loopback"` no fetch, conforme a orientação atual de Local Network Access do Chrome. O suporte e a UX de permissão devem ser testados no dispositivo.

## Trilha B — runtime independente

Prova de conceito proposta:
1. Empacotar o PWA existente em APK Android via Capacitor, sem redesenhar a interface.
2. Criar plugin nativo Kotlin JarvesRuntimePlugin.
3. Integrar llama.cpp via JNI para executar GGUF localmente; começar pelo SmolLM2 360M Instruct GGUF Q4_K_M já conhecido no projeto.
4. Não presumir que modelos baixados pelo Solus sejam compatíveis com llama.cpp; validar formato, template e licença.
5. Importar modelos com seletor Android, verificar espaço livre e checksum e armazenar no diretório privado do app, fora do APK e do Git.
6. Chamar o runtime diretamente pela ponte Capacitor/JNI, sem servidor HTTP local, token Bearer, CORS ou porta de rede.
7. Testar CPU ARM64 primeiro; avaliar GPU/NPU somente após benchmark no Moto G55.
8. Manter LiteRT-LM como alternativa futura para modelos no formato .litertlm; não é intercambiável com GGUF.
9. Medir RAM, latência, temperatura e bateria; só então decidir a configuração padrão.

A documentação oficial do Capacitor permite plugins nativos Kotlin/Java acessíveis ao JavaScript; o llama.cpp documenta uma aplicação Android que carrega modelos GGUF locais. A integração inicial proposta é Capacitor + Kotlin + JNI + llama.cpp. LiteRT-LM permanece como alternativa para modelos .litertlm. Nenhuma aceleração GPU/NPU será presumida antes dos testes no aparelho.

## Seleção de motores futura

Uma interface comum de provedores permitirá adicionar:
- Solus local
- Jarves Native Engine
- Gemini
- Groq
- Qwen
- Hugging Face / provedores compatíveis

Os provedores em nuvem serão opcionais. Chaves de serviços online nunca podem ficar em JavaScript público; integração futura deverá usar backend/proxy seguro ou credenciais fornecidas pelo usuário em armazenamento apropriado.

## Limites desta primeira versão

- Sem pesos de modelo no repositório.
- Sem APK do Solus no repositório.
- Sem chaves de API.
- Sem voz nesta primeira entrega.
- Sem promessa de funcionamento offline do PWA inteiro: o shell pode ser armazenado em cache, mas o motor Solus precisa estar instalado e ativo no aparelho.
- O chat atual usa resposta JSON não-streaming; streaming/SSE será uma melhoria posterior.

## Critérios de aceite

- PWA abre em HTTPS e pode ser instalado.
- Service worker armazena somente arquivos do shell.
- Com Solus ativo e token correto, `/models` retorna um modelo.
- Uma pergunta chega a `/chat/completions` e a resposta aparece no chat.
- Com Solus desligado, a tela informa o problema sem travar.
- Token não aparece em arquivos, console, URL ou armazenamento persistente.
- Testes de loopback são concluídos no Moto G55 com a versão real do Chrome.
