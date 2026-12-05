(() => {
  const $ = (id) => document.getElementById(id);
  const state = { adapter: null, connected: false, history: [] };
  const messages = $("messages");
  const connectButton = $("connectButton");
  const disconnectButton = $("disconnectButton");
  const sendButton = $("sendButton");
  const tokenInput = $("token");
  const endpointInput = $("endpoint");

  function status(connected, message) {
    state.connected = connected;
    $("connectionPill").textContent = connected ? "Solus conectado" : "Desconectado";
    $("connectionPill").className = "pill " + (connected ? "online" : "offline");
    document.querySelector(".engine-dot").classList.toggle("online", connected);
    $("connectionMessage").textContent = message;
    connectButton.disabled = connected;
    disconnectButton.disabled = !connected;
    sendButton.disabled = !connected;
  }
  function addMessage(role, text) {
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
    if (error && error.name === "AbortError") return "O Solus demorou mais que o limite configurado. Verifique se o modelo terminou de carregar.";
    const message = error && error.message ? error.message : String(error);
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return "Não foi possível alcançar o Solus. Confira se o servidor está ativo, se a permissão de loopback foi concedida no Chrome e se o endereço está correto. Tente novamente tocando em Conectar.";
    return message;
  }
  connectButton.addEventListener("click", async () => {
    const token = tokenInput.value.trim();
    if (!token) { status(false, "Informe o token Bearer gerado pelo próprio Solus. Não use tokens do Hugging Face aqui."); tokenInput.focus(); return; }
    connectButton.disabled = true;
    status(false, "Solicitando conexão ao servidor local…");
    try {
      const adapter = new SolusAdapter(endpointInput.value.trim(), token);
      const result = await adapter.connect();
      state.adapter = adapter;
      status(true, "Conectado. Modelo informado pelo Solus: " + result.model);
      addMessage("assistant", "Conexão estabelecida com o Solus. Modelo disponível: " + result.model + ". Pode enviar sua pergunta.");
    } catch (error) {
      state.adapter = null;
      status(false, friendlyError(error));
      connectButton.disabled = false;
    }
  });
  disconnectButton.addEventListener("click", () => {
    state.adapter = null;
    tokenInput.value = "";
    status(false, "Desconectado. O token não é salvo no navegador.");
  });
  $("chatForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const prompt = $("prompt").value.trim();
    if (!prompt || !state.adapter || sendButton.disabled) return;
    $("prompt").value = "";
    addMessage("user", prompt);
    state.history.push({ role: "user", content: prompt });
    sendButton.disabled = true;
    const pending = addMessage("assistant", "Pensando no motor local…");
    try {
      const result = await state.adapter.chat(state.history);
      const answer = result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
      if (typeof answer !== "string" || !answer.trim()) throw new Error("O Solus não retornou texto de resposta.");
      pending.textContent = answer;
      state.history.push({ role: "assistant", content: answer });
    } catch (error) {
      pending.textContent = "Falha: " + friendlyError(error);
      state.history.pop();
    } finally {
      sendButton.disabled = !state.connected;
    }
  });
  $("clearButton").addEventListener("click", () => {
    state.history = [];
    messages.replaceChildren();
    addMessage("assistant", "Conversa limpa. O motor conectado permanece disponível.");
  });
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }
})();
