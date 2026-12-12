# Projeto do Runtime Android e Ponte Segura — IA-JARVES

**Status:** arquitetura proposta para implementação incremental  
**Objetivo:** executar modelos de linguagem no próprio Android, sem Solus obrigatório, sem backend de IA e sem internet durante as conversas.

## 1. Princípios que não podem ser quebrados

1. Preservar a interface atual do PWA: HTML, CSS, layout, composer, mensagens e experiência visual.
2. Separar interface, ponte nativa e motor de inferência.
3. Não enviar prompts, histórico ou pesos do modelo para a Vercel.
4. Não expor tokens do motor no JavaScript, HTML, URLs, LocalStorage, IndexedDB ou GitHub.
5. Não incluir pesos de modelos dentro do APK ou do repositório.
6. Baixar/importar modelos somente com ação e consentimento do usuário; depois, permitir uso sem rede.
7. Se o runtime não estiver disponível, informar claramente e não simular respostas.

## 2. Arquitetura proposta

```text
IA-JARVES (PWA dentro do APK Capacitor)
        |
        | API JavaScript tipada
        v
JarvesRuntimePlugin (Capacitor / Kotlin)
        |
        | chamadas JNI
        v
Jarves Inference Adapter
        |
        v
llama.cpp (primeiro runtime GGUF)
        |
        v
Modelo local no armazenamento privado do app
```

A Vercel/GitHub Pages pode distribuir o PWA e disponibilizar informações públicas de versões/modelos. Não participa do caminho de uma conversa offline.

## 3. Escolha inicial do runtime

### Primeira implementação: llama.cpp para Android

Motivo: já existe no histórico do projeto um modelo SmolLM2 360M Instruct em formato GGUF. O llama.cpp trabalha diretamente com GGUF e possui exemplo Android que carrega o modelo de um arquivo local. Isso permite começar com um artefato de modelo que já conhecemos, sem exigir que o usuário instale o Solus.

O runtime será compilado para Android ARM64 e integrado por JNI. A aplicação Kotlin será dona do ciclo de vida do modelo e da inferência. Não será criado um servidor HTTP aberto em localhost.

**Importante:** compatibilidade do arquivo GGUF, template de chat, ABI, memória e desempenho precisam ser testados no Moto G55. Não presumir que todo modelo baixado pelo Solus seja GGUF ou compatível com llama.cpp.

### Alternativa futura: LiteRT-LM

LiteRT-LM permanece como candidato para modelos distribuídos no formato `.litertlm`, especialmente variantes Gemma preparadas para esse runtime. Não é substituto direto de GGUF: o formato e o pacote do modelo precisam ser compatíveis. A adoção depende de benchmark e validação no aparelho-alvo.

## 4. Ponte Capacitor: contrato JavaScript

Nome lógico do plugin: `JarvesRuntime`.

Métodos iniciais:

| Método | Responsabilidade |
|---|---|
| `getStatus()` | Informar runtime disponível, modelo carregado e estado atual. |
| `listModels()` | Listar modelos instalados e metadados locais. |
| `importModel()` | Abrir seletor Android de arquivos e copiar um modelo permitido para a pasta privada do app. |
| `loadModel({ modelId })` | Carregar o modelo e validar memória/arquivo. |
| `unloadModel()` | Liberar memória e recursos nativos. |
| `generate({ requestId, messages, options })` | Iniciar geração local. |
| `cancel({ requestId })` | Cancelar geração em andamento. |
| `removeModel({ modelId })` | Apagar um modelo após confirmação explícita. |

Eventos emitidos pelo plugin:

- `token`: fragmento incremental da resposta.
- `generationComplete`: geração concluída.
- `generationError`: erro legível e código técnico.
- `modelProgress`: progresso de importação/carregamento, quando aplicável.
- `runtimeState`: mudança de estado do motor.

O contrato deve usar IDs de requisição, limites de tamanho e validação de parâmetros. O histórico completo permanece no estado local do PWA; o plugin recebe apenas o contexto necessário para a geração atual.

## 5. Segurança da ponte

- O plugin só existe dentro do APK assinado do Jarves; não expor uma porta HTTP de rede.
- Não aceitar chamadas de páginas externas ou origens arbitrárias.
- Não usar `addJavascriptInterface` manual como atalho; usar a ponte oficial de plugins Capacitor.
- Não transportar Bearer Token do Solus para o runtime nativo.
- Não registrar prompts, respostas ou caminhos privados em logs de produção.
- Guardar modelos em diretório privado do aplicativo; importar via Storage Access Framework.
- Validar extensão, tamanho, metadados e checksum quando houver manifesto confiável.
- Não executar arquivos de modelo como código.
- Cancelar geração e liberar recursos ao sair da conversa ou quando o Android exigir memória.
- Exibir claramente quando o usuário está usando o motor local.

Como o motor será chamado diretamente por JNI, não há necessidade de token HTTP local. A ponte nativa reduz a superfície de ataque e elimina o problema de CORS/loopback do navegador.

## 6. Armazenamento e modelos

Estrutura lógica privada do app:

```text
files/
  models/
    <model-id>/
      model.gguf
      model.json
  runtime/
  logs/        (somente diagnósticos sem conteúdo de conversa)
```

O modelo não fica em `assets/`, no APK, no Git ou no cache do Service Worker. A importação deve verificar espaço livre, tamanho e integridade antes de mover o arquivo. O usuário pode remover modelos pela tela de gerenciamento.

Um manifesto de modelo deve informar: ID, nome, formato, tamanho, checksum, licença, template de conversa, contexto recomendado e requisitos mínimos conhecidos. Não publicar um modelo sem verificar licença e origem.

## 7. Estados de interface sem redesenho

A interface atual continua a mesma. O JavaScript passa a usar um adaptador de provedor:

- `available`: runtime instalado.
- `model_missing`: runtime existe, mas falta modelo.
- `loading`: carregando modelo.
- `ready`: pronto para conversar.
- `generating`: gerando resposta.
- `error`: falha recuperável com explicação.

O painel de conexão atual será adaptado para mostrar estado do motor e gerenciamento de modelo. O campo de endpoint e o campo de token do Solus deixam de fazer parte do fluxo padrão do Jarves. A integração Solus poderá ficar como ferramenta de desenvolvimento separada, nunca como requisito do usuário final.

## 8. Plano de implementação em fases

### Fase 0 — congelar a interface
- Registrar baseline visual e funcional.
- Manter `index.html` e `assets/css/app.css` sem mudanças cosméticas.
- Separar chamadas do chat atrás de uma interface `AIProvider`.

### Fase 1 — prova de conceito Android
- Criar projeto Capacitor Android mantendo os arquivos web existentes.
- Criar plugin Kotlin `JarvesRuntimePlugin`.
- Integrar llama.cpp por JNI para ARM64.
- Testar primeiro com SmolLM2 GGUF já conhecido.
- Validar carga, uma pergunta, resposta, cancelamento e liberação de memória.

### Fase 2 — gerenciamento de modelos
- Importar modelo com seletor Android.
- Verificar espaço, checksum, metadados e licença.
- Armazenar no diretório privado do app.
- Criar seleção e remoção de modelos.

### Fase 3 — integração com o chat atual
- Trocar somente o adaptador de IA do PWA.
- Implementar streaming de tokens sem alterar o desenho do composer.
- Persistir conversas localmente com opção de apagar/exportar.
- Garantir que o chat funcione em modo avião após modelo carregado.

### Fase 4 — validação e distribuição
- Medir RAM, tempo até primeiro token, velocidade, temperatura e bateria.
- Testar em aparelhos de capacidades diferentes.
- Gerar APK/AAB em build automatizado; o build Android exige toolchain Android/NDK.
- Publicar APK e metadados de atualização; downloads de modelos são opcionais e separados.

## 9. Critérios de aceite

1. Jarves abre sem internet depois da instalação.
2. Um modelo importado e carregado responde em modo avião.
3. Nenhum prompt é enviado à Vercel ou a serviços externos.
4. Não existe campo de token Solus no fluxo normal.
5. A interface visual atual permanece preservada.
6. O usuário consegue cancelar geração e descarregar o modelo.
7. Erros de memória, modelo incompatível e falta de espaço são explicados.
8. A conversa não é perdida silenciosamente quando o runtime não está pronto.

## 10. Limites conhecidos

- O PWA instalado pelo navegador, sozinho, não consegue carregar uma biblioteca JNI. Para o runtime nativo é necessário distribuir o Jarves como APK Android via Capacitor.
- A instalação do PWA e a instalação do APK são experiências distintas; o APK será o caminho de acesso ao runtime offline.
- A aceleração GPU/NPU não será prometida antes de benchmarks no aparelho. A primeira prova de conceito deve funcionar em CPU ARM64, se o modelo couber na memória.
- O modelo SmolLM2 GGUF existente é um candidato de teste, não uma garantia de qualidade ou velocidade.
- A versão atual do Jarves ainda não contém esse runtime; este documento é o projeto técnico, não uma implementação concluída.
