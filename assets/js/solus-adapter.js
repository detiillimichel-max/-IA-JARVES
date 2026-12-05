/* Adaptador do servidor local OpenAI-compatible do Solus. */
(() => {
  class SolusAdapter {
    constructor(baseUrl, token) {
      this.baseUrl = baseUrl.replace(/\/+$/, "");
      this.token = token;
      this.model = null;
    }
    async request(path, options = {}) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), window.JARVES_CONFIG.requestTimeoutMs);
      try {
        const response = await fetch(this.baseUrl + path, {
          ...options,
          mode: "cors",
          signal: controller.signal,
          targetAddressSpace: "loopback",
          headers: {
            "Authorization": "Bearer " + this.token,
            "Content-Type": "application/json",
            ...(options.headers || {})
          }
        });
        const body = await response.text();
        if (!response.ok) throw new Error("Solus respondeu HTTP " + response.status + (body ? ": " + body.slice(0, 240) : ""));
        return body ? JSON.parse(body) : {};
      } finally {
        clearTimeout(timeout);
      }
    }
    async connect() {
      const result = await this.request("/models", { method: "GET" });
      const models = Array.isArray(result.data) ? result.data : [];
      if (!models.length || !models[0].id) throw new Error("Servidor respondeu, mas não informou nenhum modelo em /v1/models.");
      this.model = models[0].id;
      return { model: this.model, models };
    }
    async chat(messages) {
      if (!this.model) throw new Error("Conecte ao Solus antes de enviar mensagens.");
      return this.request("/chat/completions", {
        method: "POST",
        body: JSON.stringify({ model: this.model, messages, stream: false, temperature: 0.7 })
      });
    }
  }
  window.SolusAdapter = SolusAdapter;
})();
