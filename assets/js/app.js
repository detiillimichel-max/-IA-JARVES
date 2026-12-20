(() => {
  const $ = id => document.getElementById(id);
  const state = {adapter:null,connected:false,history:[],busy:false,recognition:null,listening:false,nativeReady:false};
  const nativePlugin=()=>window.Capacitor?.Plugins?.JarvesRuntime;
  const messages = $("messages"), prompt = $("prompt");
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function status(connected,message){
    state.connected=connected;
    $("connectionPill").textContent=connected?"Conectado":"Desconectado";
    $("connectionPill").className="status-pill "+(connected?"online":"offline");
    $("connectionMessage").textContent=message;
    $("connectButton").disabled=connected;
    $("disconnectButton").disabled=!connected;
  }
  async function refreshNativeRuntimeStatus(){
    const output=$("nativeRuntimeStatus");
    if(!output)return;
    const plugin=window.Capacitor?.Plugins?.JarvesRuntime;
    if(!plugin||typeof plugin.getStatus!=="function"){
      output.textContent="Runtime Android: ponte nativa disponível somente no APK; esta sessão parece ser o PWA do navegador.";
      return;
    }
    output.textContent="Runtime Android: verificando biblioteca nativa…";
    try{
      const result=await plugin.getStatus();
      const abi=result.abi||"ABI desconhecida";
      const hw=result.hardware||{};
      const graphics=hw.graphics||{};
      const thermal=hw.thermal||{};
      const gib=value=>typeof value==="number"?(value/1073741824).toFixed(2)+" GB":"não informado";
      const details=[
        "JNI: "+(result.nativeLibraryLoaded?"carregado":"indisponível")+" ("+abi+").",
        "Aparelho: "+[hw.manufacturer,hw.deviceModel].filter(Boolean).join(" ")+"; SoC: "+(hw.socModel||hw.hardware||"não informado"),
        "CPU: "+(hw.cpuCores||"?")+" núcleos; "+(hw.architecture||abi)+"; Android "+(hw.androidVersion||"?")+" (API "+(hw.sdkInt||"?")+")",
        "RAM: "+gib(hw.ramAvailableBytes)+" disponível / "+gib(hw.ramTotalBytes)+" total",
        "Gráficos: OpenGL ES exigido pelo app "+(graphics.openGlesRequiredVersion||"?")+"; Vulkan "+(graphics.vulkanSupported?"detectado":"não anunciado"),
        "Temperatura: "+(thermal.supported?(thermal.status||"desconhecida"):"não suportada"),
        "llama.cpp: "+(result.engineIntegrated?"integrado":"ainda não integrado")+"; modelo: "+(result.modelLoaded?"carregado":"não carregado")
      ];
      output.textContent=details.join(" | ");
    }catch(error){
      output.textContent="Runtime Android: não foi possível consultar a ponte nativa ("+(error?.message||"erro") +").";
    }
  }
  function addMessage(role,text){
    $("welcomeActions").hidden=true;
    const el=document.createElement("article");
    el.className="message "+role;
    el.textContent=text;
    messages.append(el);messages.scrollTop=messages.scrollHeight;
    return el;
  }
  function updateComposer(){
    const hasText=!!prompt.value.trim();
    $("sendButton").hidden=!hasText;
    $("voiceButton").hidden=hasText;
    $("micButton").hidden=hasText;
  }
  function friendly(error){
    if(error?.name==="AbortError")return "O motor demorou demais para responder. Confira se o Gemma terminou de carregar.";
    if(/Failed to fetch|NetworkError|Load failed/i.test(error?.message||""))return "Não consegui alcançar o Solus. Confira o servidor local e a permissão de rede do navegador.";
    return error?.message||String(error);
  }
  async function connect(){
    const token=$("token").value.trim();
    if(!token){$("connectionMessage").textContent="Informe o token Bearer criado pelo servidor local do Solus. Não é o token Hugging Face.";return;}
    $("connectButton").disabled=true;$("connectionMessage").textContent="Conectando…";
    try{
      const adapter=new SolusAdapter($("endpoint").value.trim(),token);
      const result=await adapter.connect();state.adapter=adapter;
      status(true,"Conectado ao modelo "+result.model);$("modelLabel").textContent=result.model;
      $("connectionPanel").hidden=true;
    }catch(error){state.adapter=null;status(false,friendly(error));$("connectButton").disabled=false;}
  }
  async function ask(text,fromVoice=false){
    const question=text.trim();if(!question)return;if(state.busy){prompt.value=question;updateComposer();return;}
    if(!state.adapter && !state.nativeReady){
      $("connectionPanel").hidden=false;
      $("connectionMessage").textContent="Antes de conversar, conecte o IA-JARVES ao servidor local do Solus. Informe o Bearer Token do Solus e toque em Conectar. Sua mensagem foi preservada.";
      if(fromVoice){$("voiceView").hidden=true;$("homeView").hidden=false;}
      prompt.value=question;updateComposer();prompt.focus();
      return;
    }
    addMessage("user",question);state.history.push({role:"user",content:question});
    state.busy=true;
    const answerEl=addMessage("assistant","…");
    if(fromVoice)$("voiceStatus").textContent="Pensando…";
    try{
      let answer;
      if(state.nativeReady){
        const hist=state.history.slice(-8).map(m=>"<start_of_turn>"+(m.role==="assistant"?"model":"user")+"\n"+m.content+"<end_of_turn>\n").join("");
        const result=await nativePlugin().generate({prompt:"<bos>\n"+hist+"<start_of_turn>model\n",maxTokens:256});
        answer=result.text;
      } else {
        const result=await state.adapter.chat(state.history.slice(-12));
        answer=result.choices?.[0]?.message?.content;
      }
      if(typeof answer!=="string"||!answer.trim())throw new Error("O motor não retornou texto.");
      answerEl.textContent=answer;state.history.push({role:"assistant",content:answer});
      if(fromVoice){$("voiceStatus").textContent="Resposta pronta";speak(answer);}
    }catch(error){answerEl.textContent=friendly(error);state.history.pop();if(fromVoice)$("voiceStatus").textContent="Não foi possível responder";}
    finally{state.busy=false;}
  }
  function speak(text){
    if(!("speechSynthesis" in window))return;
    speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang="pt-BR";utterance.rate=1;utterance.pitch=1;
    speechSynthesis.speak(utterance);
  }
  function stopListening(){
    if(state.recognition){try{state.recognition.stop()}catch(_){}}
    state.listening=false;
    $("voiceMuteButton").classList.remove("active");
    $("voiceOrb").classList.remove("listening");
  }
  async function ensureMic(){ try{ if(navigator.mediaDevices?.getUserMedia){ const st=await navigator.mediaDevices.getUserMedia({audio:true}); st.getTracks().forEach(t=>t.stop()); } return true; }catch(_){ $("voiceStatus").textContent="Permita o acesso ao microfone nas configuracoes do app."; return false; } }
  async function startListening(target){ if(!(await ensureMic()))return;
    if(!SpeechRecognition){$("voiceStatus").textContent="Reconhecimento de voz não disponível neste navegador.";return;}
    if(state.listening){stopListening();return;}
    const recognition=new SpeechRecognition();state.recognition=recognition;
    recognition.lang="pt-BR";recognition.interimResults=false;recognition.maxAlternatives=1;
    recognition.onstart=()=>{state.listening=true;$("voiceMuteButton").classList.add("active");$("voiceOrb").classList.add("listening");$("voiceStatus").textContent="Estou ouvindo…";};
    recognition.onresult=event=>{
      const text=event.results?.[0]?.[0]?.transcript||"";
      if(target==="voice"){$("voicePrompt").value=text;$("voiceStatus").textContent=text;ask(text,true);}
      else{prompt.value=text;updateComposer();prompt.focus();}
    };
    recognition.onerror=event=>$("voiceStatus").textContent=event.error==="not-allowed"?"Permita o acesso ao microfone.":"Não consegui ouvir. Tente novamente.";
    recognition.onend=()=>{state.listening=false;$("voiceMuteButton").classList.remove("active");$("voiceOrb").classList.remove("listening");};
    try{recognition.start()}catch(error){$("voiceStatus").textContent="Não foi possível iniciar o microfone.";}
  }

  $("settingsToggle").addEventListener("click",()=>{$("connectionPanel").hidden=!$("connectionPanel").hidden;if(!$("connectionPanel").hidden)refreshNativeRuntimeStatus();});
  $("voiceSettingsButton").addEventListener("click",()=>{$("connectionPanel").hidden=false;$("voiceView").hidden=true;$("homeView").hidden=false;refreshNativeRuntimeStatus();});
  $("voiceMenuButton").addEventListener("click",()=>{$("connectionPanel").hidden=!$("connectionPanel").hidden;if(!$("connectionPanel").hidden)refreshNativeRuntimeStatus();});
  $("connectButton").addEventListener("click",connect);
  $("disconnectButton").addEventListener("click",()=>{state.adapter=null;$("token").value="";status(false,"Desconectado. O token foi removido da memória da sessão.");});
  $("newChatButton").addEventListener("click",()=>{state.history=[];messages.replaceChildren();$("welcomeActions").hidden=false;prompt.value="";updateComposer();});
  $("chatForm").addEventListener("submit",event=>{event.preventDefault();const text=prompt.value;if(!text.trim())return;if(!state.adapter){ask(text,false);return;}prompt.value="";updateComposer();ask(text,false);});
  prompt.addEventListener("input",updateComposer);
  prompt.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();$("chatForm").requestSubmit();}});
  document.querySelectorAll("[data-prompt]").forEach(button=>button.addEventListener("click",()=>{prompt.value=button.dataset.prompt;updateComposer();prompt.focus();}));
  $("voiceButton").addEventListener("click",()=>{$("homeView").hidden=true;$("voiceView").hidden=false;$("voiceStatus").textContent="Toque no microfone para falar";});
  $("closeVoiceButton").addEventListener("click",()=>{stopListening();if("speechSynthesis"in window)speechSynthesis.cancel();$("voiceView").hidden=true;$("homeView").hidden=false;});
  $("voiceMuteButton").addEventListener("click",()=>startListening("voice"));
  $("micButton").addEventListener("click",()=>startListening("text"));
  $("voicePrompt").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();const text=$("voicePrompt").value;$("voicePrompt").value="";ask(text,true);}});
  $("voicePlusButton").addEventListener("click",()=>$("voicePrompt").focus());
  $("plusButton").addEventListener("click",()=>{prompt.focus();});
  $("downloadModelButton")?.addEventListener("click",async()=>{ const pl=nativePlugin(); if(!pl){$("modelProgress").textContent="Download do modelo funciona dentro do APK.";return;}
    $("downloadModelButton").disabled=true; $("modelProgress").textContent="Baixando Gemma 3 270M (291 MB)…";
    try{ await pl.addListener?.("modelProgress",e=>{$("modelProgress").textContent="Baixando… "+(e.percent||0)+"%";});
      await pl.downloadModel(); $("modelProgress").textContent="Modelo baixado. Tocando em Carregar modelo…"; await loadNativeModel();
    }catch(e){ $("modelProgress").textContent="Falha no download: "+(e.message||e)+". Toque de novo para continuar de onde parou."; }
    finally{ $("downloadModelButton").disabled=false; } });
  async function loadNativeModel(){ const pl=nativePlugin(); if(!pl)return;
    $("modelProgress").textContent="Carregando modelo na memoria…";
    try{ await pl.loadModel(); state.nativeReady=true; status(true,"IA offline pronta: Gemma 3 270M no aparelho"); $("modelLabel").textContent="Gemma 3 270M (offline)"; $("modelProgress").textContent="Pronto. Pode desligar a internet e conversar."; $("connectionPanel").hidden=true; }
    catch(e){ $("modelProgress").textContent="Nao carregou: "+(e.message||e); } }
  $("loadModelButton")?.addEventListener("click",loadNativeModel);
  updateComposer();
  (async()=>{ const pl=nativePlugin(); if(!pl)return; try{ const st=await pl.getStatus();
    if(st.modelDownloaded){ $("modelProgress").textContent="Modelo ja baixado. Carregando…"; await loadNativeModel(); }
  }catch(_){} })();
  if("serviceWorker"in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
})();
