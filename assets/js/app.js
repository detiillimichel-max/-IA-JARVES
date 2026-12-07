(() => {
  const $ = (id) => document.getElementById(id);
  const state = { adapter: null, connected: false, history: [], busy: false };
  const messages = $("messages");
  const connectButton = $("connectButton");
  const disconnectButton = $("disconnectButton");
  const sendButton = $("sendButton");
  const tokenInput = $("token");
  const endpointInput = $("endpoint");
  const promptInput = $("prompt");

  function setStatus(connected, message) {
    state.connected = connected;
    $("connectionPill").textContent = connected ? "Conectado" : "Desconectado";
    $("connectionPill").className = "status-pill " + (connected ? "online" : "offline");
    $("headerStatus").textContent = connected ? "Conectado ao Gemma local" : "Seu assistente pessoal";
    document.querySelector(".brand-avatar i").style.background = connected ? "var(--green)" : "#8795a4";
    $("connectionMessage").textContent = message;
    connectButton.disabled = connected;
    disconnectButton.disabled = !connected;
    updateSendState();
  }
  function updateSendState() {
    sendButton.disabled = !state.connected || state.busy || !promptInput.value.trim();
  }
  function addMessage(role, text) {
    $("welcome").hidden = true;
    const article = document.createElement("article");
    article.className = "message " + role;
    const label = document.createElement("span");
    label.className = "message-role";
    label.textContent = role === "user" ? "VOCÊ" : "JARVES";
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    article.append(label, paragraph);
    messages.append(article);
    messages.scrollTop = messages.scrollHeight;
    return paragraph;
  }
  function friendlyError(error) {
    if (error && error.name === "AbortError") return "O motor demorou além do limite. Confira se o Gemma terminou de carregar no Solus.";
    const message = error && error.message ? error.message : String(error);
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return "Não consegui alcançar o Solus. Confira se o servidor está ativo e permita o acesso à rede local quando o Chrome solicitar.";
    return message;
  }

  $("settingsToggle").addEventListener("click", () => {
    const panel = $("connectionPanel");
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    $("settingsToggle").setAttribute("aria-expanded", String(willOpen));
    if (willOpen) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  connectButton.addEventListener("click", async () => {
    const token = tokenInput.value.trim();
    if (!token) {
      $("connectionMessage").textContent = "Informe o token Bearer criado pelo servidor local do Solus. Não é o token do Hugging Face.";
      tokenInput.focus();
      return;
    }
    connectButton.disabled = true;
    $("connectionMessage").textContent = "Conectando ao motor local…";
    try {
      const adapter = new SolusAdapter(endpointInput.value.trim(), token);
      const result = await adapter.connect();
      state.adapter = adapter;
      setStatus(true, "Conectado ao modelo: " + result.model);
      $("modelLabel").textContent = result.model;
      $("connectionPanel").hidden = true;
      $("settingsToggle").setAttribute("aria-expanded", "false");
      addMessage("assistant", "Pronto! Já estou conectado ao Gemma no seu celular. O que vamos fazer juntos?");
      promptInput.focus();
    } catch (error) {
      state.adapter = null;
      setStatus(false, friendlyError(error));
      connectButton.disabled = false;
    }
  });

  disconnectButton.addEventListener("click", () => {
    state.adapter = null;
    tokenInput.value = "";
    setStatus(false, "Desconectado. O token foi apagado da memória desta sessão.");
    $("modelLabel").textContent = "Gemma 3 270M";
  });

  promptInput.addEventListener("input", updateSendState);
  promptInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("chatForm").requestSubmit();
    }
  });

  document.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      promptInput.value = button.dataset.prompt;
      updateSendState();
      promptInput.focus();
    });
  });

  $("chatForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const prompt = promptInput.value.trim();
    if (!prompt || !state.adapter || state.busy) return;
    promptInput.value = "";
    addMessage("user", prompt);
    state.history.push({ role: "user", content: prompt });
    state.busy = true;
    updateSendState();
    const pending = addMessage("assistant", "Estou pensando…");
    try {
      const result = await state.adapter.chat(state.history);
      const answer = result.choices?.[0]?.message?.content;
      if (typeof answer !== "string" || !answer.trim()) throw new Error("O motor não retornou uma resposta de texto.");
      pending.textContent = answer;
      state.history.push({ role: "assistant", content: answer });
    } catch (error) {
      pending.textContent = "Não consegui responder: " + friendlyError(error);
      state.history.pop();
    } finally {
      state.busy = false;
      updateSendState();
      promptInput.focus();
    }
  });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }
})();