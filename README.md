# IA-JARVES

PWA de inteligência artificial com arquitetura híbrida: integração local com Solus/Gemma e trilha independente para um runtime Android próprio.

## Estado atual

- Interface PWA inicial.
- Adaptador HTTP para o servidor OpenAI-compatible do Solus.
- Token local mantido apenas em memória durante a sessão.
- Estrutura preparada para desenvolver um runtime Android independente com LiteRT-LM.
- Nenhum peso de modelo, APK ou segredo é armazenado neste repositório.

## Executar

Publique a raiz deste repositório no GitHub Pages (HTTPS) ou sirva os arquivos por um servidor local. Abra o IA-JARVES, informe o token gerado pelo Solus e toque em **Conectar ao Solus**.

No Solus, ative o servidor Local OpenAI-Compatible API, mantenha LAN desativada e confirme a porta 11434. O endereço padrão do PWA é `http://127.0.0.1:11434/v1`.

> O navegador pode solicitar permissão de acesso à rede de loopback. A conexão deve partir do toque do usuário. A compatibilidade depende da versão do Chrome/Android e será validada no aparelho real.

## Estrutura

- `index.html`: interface e acessibilidade.
- `assets/css/app.css`: aparência responsiva.
- `assets/js/config.js`: configurações não secretas.
- `assets/js/solus-adapter.js`: comunicação com a API local.
- `assets/js/app.js`: estado da tela, chat e eventos.
- `manifest.webmanifest`: metadados de instalação PWA.
- `sw.js`: cache somente do shell do aplicativo.
- `docs/ARQUITETURA.md`: plano das duas trilhas.

## Segurança

Nunca coloque tokens de Solus, Gemini, Groq, Qwen ou Hugging Face no código, no GitHub ou em arquivos públicos. O token do Solus é solicitado na tela e mantido somente na memória da aba. O servidor LAN do Solus deve permanecer desligado.

## Licenças

O IA-JARVES não redistribui Solus, Gemma nem outros modelos. Consulte as licenças e condições oficiais de cada runtime e modelo antes de distribuir qualquer componente.
