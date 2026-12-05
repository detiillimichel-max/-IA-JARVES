# Arquitetura técnica — IA-JARVES

## Decisão

Desenvolver duas trilhas desde o início, mantendo-as desacopladas:

- **Trilha A — Solus Bridge (primeira integração):** PWA conversa com o servidor HTTP local do Solus. O Solus continua sendo um aplicativo independente e executa o Gemma 3 270M já instalado.
- **Trilha B — Jarves Native Engine (pesquisa e prova de conceito):** criar um aplicativo/serviço Android próprio em Kotlin com LiteRT-LM. Esse runtime carregará um modelo compatível baixado separadamente. Não reutilizar APK, código interno, pesos ou componentes do Solus.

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
1. Criar projeto Android separado, em Kotlin, sem alterar Solus.
2. Integrar LiteRT-LM para Android.
3. Selecionar uma distribuição Gemma compatível com o runtime (não presumir que o arquivo usado pelo Solus seja intercambiável).
4. Baixar o modelo no próprio aparelho, com consentimento e indicador de progresso.
5. Armazenar pesos fora do Git e fora do APK; verificar espaço livre, checksum e licença.
6. Implementar uma API local/ponte Android própria, com autenticação local e bind em loopback.
7. Testar CPU/GPU e, se suportado, NPU no Moto G55; medir RAM, latência, temperatura e consumo de bateria.
8. Só depois avaliar se o PWA chama o Solus Bridge ou o Jarves Native Engine.

A documentação oficial do Google apresenta LiteRT-LM para Android e uma biblioteca Web. A via Android/Kotlin será a primeira candidata para independência do Solus. A biblioteca Web poderá ser avaliada em experimento separado, mas não será assumida como compatível com o aparelho antes dos testes.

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
