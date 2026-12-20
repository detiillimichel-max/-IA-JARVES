(() => {
  const $ = id => document.getElementById(id);
  const state = {adapter:null,connected:false,history:[],busy:false,queue:[],recognition:null,listening:false,nativeReady:false,nativeLoading:null,currentAnswerEl:null,currentRequestId:0,streamedText:"",cancelled:false,currentFromVoice:false};
  const nativePlugin=()=>window.Capacitor?.Plugins?.JarvesRuntime;
  const messages = $("messages"), prompt = $("prompt");
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function engineStatus(text){ const el=$("engineStatus"); if(el) el.textContent=text; }
  function status(connected,message){
    state.connected=connected;
    $("connectionPill").textContent=connected?"Conectado":"Desconectado";
    $("connectionPill").className="status-pill "+(connected?"online":"offline");
    $("connectionMessage").textContent=message;
    $("connectButton").disabled=connected;
    $("disconnectButton").disabled=!connected;
    engineStatus(message);
  }
  async function refreshNativeRuntimeStatus(){
    const output=$("nativeRuntimeStatus");
    if(!output)return;
    const plugin=nativePlugin();
    if(!plugin||typeof plugin.getStatus!=="function"){
      output.textContent="Runtime Android: ponte nativa disponível somente no APK; esta sessão parece ser o PWA do navegador.";
      return;
    }
    output.textContent="Runtime Android: verificando biblioteca nativa…";
    try{
      const result=await plugin.getStatus();
      if(result.modelLoaded) state.nativeReady=true;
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
        "llama.cpp: "+(result.engineIntegrated?"integrado":"ainda não integrado")+"; modelo: "+(result.modelLoaded?"carregado":result.modelDownloaded?"baixado, aguardando carregar":(result.modelBytes>0?"incompleto ("+Math.round(result.modelBytes/1048576)+" de 291 MB) — toque em baixar para continuar de onde parou":"não baixado"))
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
    $("voiceButton").hidden=hasText||state.busy;
    $("micButton").hidden=hasText||state.busy;
    const stop=$("stopButton"); if(stop) stop.hidden=!state.busy;
    if(state.busy) engineStatus(state.queue.length?("Respondendo offline… "+state.queue.length+" na fila. Toque ■ para parar."):"Respondendo offline… toque ■ para parar.");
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

  // Garante o motor offline pronto ANTES de recusar a pergunta:
  // se o modelo ja foi baixado, carrega (uma vez) e so entao envia.
  async function ensureNativeReady(){
    if(state.nativeReady) return true;
    const pl=nativePlugin(); if(!pl) return false;
    if(state.nativeLoading) return state.nativeLoading;
    state.nativeLoading=(async()=>{
      try{
        const st=await pl.getStatus();
        if(st.modelLoaded){state.nativeReady=true;status(true,"IA offline pronta: Gemma 3 270M no aparelho");return true;}
        if(st.modelDownloaded){ await loadNativeModel(); return state.nativeReady; }
        return false;
      }catch(_){ return false; }
      finally{ state.nativeLoading=null; }
    })();
    return state.nativeLoading;
  }

  let streamListenerReady=null;
  function ensureStreamListener(){
    const pl=nativePlugin(); if(!pl?.addListener) return Promise.resolve();
    if(!streamListenerReady){
      streamListenerReady=Promise.resolve(pl.addListener("generateToken",e=>{
        if(!state.currentAnswerEl) return;
        if(e.requestId && e.requestId!==state.currentRequestId) return;
        state.streamedText+=e.piece||"";
        state.currentAnswerEl.textContent=state.streamedText;
        if(state.currentFromVoice)showVoiceAnswer(state.streamedText);
        messages.scrollTop=messages.scrollHeight;
      })).catch(()=>{});
    }
    return streamListenerReady;
  }


  const normText=t=>(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
  function isEcho(answer,question){
    const a=normText(answer),q=normText(question);
    if(!a||!q)return true;
    return a===q||a===q.replace(/^(o que e|oque e) /,"")||(a.length<q.length+12&&a.includes(q));
  }
  function cleanPairs(){
    // Historico contaminado (resposta = eco da pergunta) ensina o modelo
    // pequeno a repetir. So pares limpos entram no prompt.
    const pairs=[];const h=state.history.slice(0,-1);
    for(let i=0;i+1<h.length;i+=2){
      const u=h[i],a=h[i+1];
      if(u.role==="user"&&a.role==="assistant"&&!isEcho(a.content,u.content)&&normText(a.content).length>15&&!a.content.startsWith("Não consegui responder"))pairs.push([u,a]);
    }
    return pairs.slice(-3);
  }
  function offlinePrompt(question,withHistory){
    const hist=withHistory?cleanPairs().map(([u,a])=>"<start_of_turn>user\n"+u.content+"<end_of_turn>\n<start_of_turn>model\n"+a.content+"<end_of_turn>\n").join(""):"";
    return "<bos>"+hist+"<start_of_turn>user\nResponda em português brasileiro, de forma simples e direta. Não repita a pergunta.\n\n"+question+"<end_of_turn>\n<start_of_turn>model\n";
  }
  function showVoiceAnswer(text){const el=$("voiceAnswer");if(el){el.textContent=text;el.scrollTop=el.scrollHeight;}}

  async function askNow(question,fromVoice,alreadyShown=false){
    if(!alreadyShown)addMessage("user",question);state.history.push({role:"user",content:question});
    state.busy=true;state.cancelled=false;updateComposer();
    const started=Date.now();
    const answerEl=addMessage("assistant","Pensando offline… 0s");
    state.currentAnswerEl=answerEl;state.streamedText="";state.currentRequestId++;state.currentFromVoice=!!fromVoice;
    const timer=setInterval(()=>{ if(!state.streamedText) answerEl.textContent="Pensando offline… "+Math.round((Date.now()-started)/1000)+"s"; },1000);
    if(fromVoice){$("voiceStatus").textContent="Pensando…";showVoiceAnswer("");}
    try{
      let answer;
      if(state.nativeReady){
        await ensureStreamListener();
        const runOffline=async(promptText)=>{
          state.streamedText="";answerEl.textContent="Pensando offline…";if(fromVoice)showVoiceAnswer("");
          state.currentRequestId++;
          const r=await nativePlugin().generate({prompt:promptText,maxTokens:256,requestId:state.currentRequestId});
          return (r.text||state.streamedText||"").trim();
        };
        answer=await runOffline(offlinePrompt(question,true));
        if(!state.cancelled&&isEcho(answer,question)){
          // Eco detectado: tenta de novo SEM historico e com ordem direta.
          if(fromVoice)$("voiceStatus").textContent="Tentando de novo…";
          answer=await runOffline("<bos><start_of_turn>user\nExplique com suas palavras, em português brasileiro, sem repetir a pergunta: "+question+"<end_of_turn>\n<start_of_turn>model\n");
        }
        if(!state.cancelled&&isEcho(answer,question))answer="Não consegui responder isso agora. Tente perguntar de outro jeito, por exemplo: “Explique "+question.replace(/[?.!]+$/,"")+" de forma simples”.";
      } else {
        const result=await state.adapter.chat([{role:"system",content:"Você é o IA-JARVES. Responda sempre somente em português brasileiro, simples e direto. Nunca responda em inglês."},...state.history.slice(-12)]);
        answer=result.choices?.[0]?.message?.content;
      }
      if(state.cancelled){ answerEl.textContent=(state.streamedText.trim()||"Resposta interrompida."); if(state.streamedText.trim())state.history.push({role:"assistant",content:state.streamedText.trim()}); }
      else{
        if(typeof answer!=="string"||!answer.trim())throw new Error("O motor não retornou texto. Toque em ☰ e confira se o modelo está carregado.");
        answerEl.textContent=answer;state.history.push({role:"assistant",content:answer});
        if(fromVoice){showVoiceAnswer(answer);$("voiceStatus").textContent="Falando a resposta…";await speak(answer);$("voiceStatus").textContent="Resposta pronta. Toque no microfone para falar de novo";}
      }
    }catch(error){
      if(state.cancelled){answerEl.textContent=state.streamedText.trim()||"Resposta interrompida.";}
      else{answerEl.textContent=friendly(error);state.history.pop();if(fromVoice)$("voiceStatus").textContent="Não foi possível responder";}
    }
    finally{
      clearInterval(timer);state.busy=false;state.currentAnswerEl=null;state.currentFromVoice=false;updateComposer();
      if(!state.busy&&!state.queue.length) engineStatus(state.nativeReady?"IA offline pronta: Gemma 3 270M no aparelho":(state.adapter?"Conectado ao Solus":"Motor não conectado — toque em ☰"));
      const next=state.queue.shift();
      if(next) askNow(next.text,next.fromVoice,true);
    }
  }

  async function ask(text,fromVoice=false){
    const question=(text||"").trim();if(!question)return;
    // Ocupado: entra na fila visivel, nunca some nem volta para o composer.
    if(state.busy){
      state.queue.push({text:question,fromVoice});
      addMessage("user",question+"  (na fila)");
      updateComposer();
      if(fromVoice)$("voiceStatus").textContent="Na fila, respondo em seguida…";
      return;
    }
    if(!state.adapter && !state.nativeReady){
      engineStatus("Preparando a IA offline…");
      const ready=await ensureNativeReady();
      if(!ready && !state.adapter){
        $("connectionPanel").hidden=false;
        const pl=nativePlugin();
        $("connectionMessage").textContent=pl
          ?"O modelo offline ainda não foi baixado. Toque em “Baixar modelo offline (291 MB)” uma vez com internet. Sua pergunta ficou guardada abaixo."
          :"Antes de conversar, conecte ao Solus ou instale o APK com o modelo offline. Sua pergunta ficou guardada abaixo.";
        if(fromVoice){$("voiceView").hidden=true;$("homeView").hidden=false;}
        prompt.value=question;updateComposer();prompt.focus();
        engineStatus("Modelo offline não baixado — toque em ☰");
        return;
      }
    }
    askNow(question,fromVoice);
  }

  async function speak(text){
    const pl=nativePlugin();
    if(pl?.speak){ try{ await pl.speak({text}); return; }catch(_){} }
    if(!("speechSynthesis" in window)){$("voiceStatus").textContent="Resposta pronta (sem voz neste aparelho)";return;}
    speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang="pt-BR";utterance.rate=1;utterance.pitch=1;const vozPt=speechSynthesis.getVoices().find(v=>/^pt[-_]BR/i.test(v.lang))||speechSynthesis.getVoices().find(v=>/^pt/i.test(v.lang));if(vozPt)utterance.voice=vozPt;
    speechSynthesis.speak(utterance);
  }
  const MIC_ICON='<svg class="lucide-icon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';
  const STOP_ICON='<svg class="lucide-icon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect width="14" height="14" x="5" y="5" rx="2"/></svg>';
  function setListeningUI(on){
    state.listening=on;
    $("voiceMuteButton").classList.toggle("active",on);
    $("voiceOrb").classList.toggle("listening",on);
    $("voiceMuteButton").innerHTML=on?STOP_ICON:MIC_ICON;
    $("voiceMuteButton").setAttribute("aria-label",on?"Parar de ouvir":"Falar");
  }
  function stopListening(){
    const pl=nativePlugin();
    if(pl?.stopSpeech) pl.stopSpeech().catch(()=>{});
    if(state.recognition){try{state.recognition.stop()}catch(_){}}
    setListeningUI(false);
  }
  let speechListenersReady=null;
  function ensureSpeechListeners(targetRef){
    const pl=nativePlugin(); if(!pl?.addListener) return Promise.resolve(false);
    if(!speechListenersReady){
      speechListenersReady=(async()=>{
        await pl.addListener("speechPartial",e=>{
          const text=e.text||"";
          $("voiceTranscript").textContent=text;
          $("voiceStatus").textContent="Estou ouvindo…";
          if(targetRef.current==="text"){prompt.value=text;updateComposer();}
          else $("voicePrompt").value=text;
        });
        await pl.addListener("speechResult",e=>{
          const text=(e.text||"").trim(); setListeningUI(false);
          $("voiceTranscript").textContent=text;
          if(!text){$("voiceStatus").textContent="Não entendi. Toque no microfone e fale de novo.";return;}
          if(targetRef.current==="voice"){$("voicePrompt").value="";$("voiceStatus").textContent="Você disse: "+text;ask(text,true);}
          else{prompt.value=text;updateComposer();prompt.focus();$("voiceStatus").textContent="Toque no microfone para falar";}
        });
        await pl.addListener("speechError",e=>{
          setListeningUI(false);
          $("voiceStatus").textContent=e.message||"Não consegui ouvir. Tente novamente.";
        });
        await pl.addListener("speechLevel",e=>{
          const level=Math.max(0,Math.min(1,(e.level||0)/10));
          $("voiceOrb").style.setProperty("--level",level.toFixed(2));
        });
        return true;
      })().catch(()=>false);
    }
    return speechListenersReady;
  }
  const speechTarget={current:"voice"};
  async function startListening(target){
    speechTarget.current=target;
    if(state.listening){stopListening();$("voiceStatus").textContent="Toque no microfone para falar";return;}
    const pl=nativePlugin();
    // No APK: reconhecimento NATIVO do Android (a Web Speech API nao
    // existe no WebView e exige internet). Offline depende do pacote
    // de voz em portugues do aparelho; o erro diz isso sem fingir.
    if(pl?.startSpeech){
      $("voiceStatus").textContent="Abrindo o microfone…";
      $("voiceTranscript").textContent="";
      try{
        await ensureSpeechListeners(speechTarget);
        await pl.startSpeech({language:"pt-BR",preferOffline:true});
        setListeningUI(true);
        $("voiceStatus").textContent="Estou ouvindo… fale agora";
      }catch(error){
        setListeningUI(false);
        $("voiceStatus").textContent=friendly(error);
      }
      return;
    }
    if(!SpeechRecognition){$("voiceStatus").textContent="Reconhecimento de voz não disponível neste navegador. No APK ele é nativo.";return;}
    const recognition=new SpeechRecognition();state.recognition=recognition;
    recognition.lang="pt-BR";recognition.interimResults=true;recognition.maxAlternatives=1;
    recognition.onstart=()=>{setListeningUI(true);$("voiceStatus").textContent="Estou ouvindo…";};
    recognition.onresult=event=>{
      let text=""; for(const r of event.results) text+=r[0]?.transcript||"";
      $("voiceTranscript").textContent=text;
      if(event.results[event.results.length-1]?.isFinal){
        if(target==="voice"){$("voicePrompt").value="";ask(text,true);}
        else{prompt.value=text;updateComposer();prompt.focus();}
      } else if(target==="text"){prompt.value=text;updateComposer();}
      else $("voicePrompt").value=text;
    };
    recognition.onerror=event=>$("voiceStatus").textContent=event.error==="not-allowed"?"Permita o acesso ao microfone.":event.error==="network"?"Sem internet o reconhecimento do navegador não funciona. No APK ele é nativo.":"Não consegui ouvir. Tente novamente.";
    recognition.onend=()=>setListeningUI(false);
    try{recognition.start()}catch(error){$("voiceStatus").textContent="Não foi possível iniciar o microfone.";}
  }

  $("settingsToggle").addEventListener("click",()=>{$("connectionPanel").hidden=!$("connectionPanel").hidden;if(!$("connectionPanel").hidden)refreshNativeRuntimeStatus();});
  $("voiceSettingsButton").addEventListener("click",()=>{$("connectionPanel").hidden=false;$("voiceView").hidden=true;$("homeView").hidden=false;refreshNativeRuntimeStatus();});
  $("voiceMenuButton").addEventListener("click",()=>{$("connectionPanel").hidden=!$("connectionPanel").hidden;if(!$("connectionPanel").hidden)refreshNativeRuntimeStatus();});
  $("connectButton").addEventListener("click",connect);
  $("disconnectButton").addEventListener("click",()=>{state.adapter=null;$("token").value="";status(state.nativeReady,state.nativeReady?"IA offline pronta: Gemma 3 270M no aparelho":"Desconectado. O token foi removido da memória da sessão.");});
  $("newChatButton").addEventListener("click",async()=>{ if(state.busy){state.cancelled=true;state.queue=[];try{await nativePlugin()?.cancel();}catch(_){}} state.history=[];messages.replaceChildren();$("welcomeActions").hidden=false;prompt.value="";updateComposer();});
  $("chatForm").addEventListener("submit",event=>{event.preventDefault();const text=prompt.value;if(!text.trim())return;prompt.value="";updateComposer();ask(text,false);});
  $("stopButton")?.addEventListener("click",async()=>{state.cancelled=true;state.queue=[];engineStatus("Parando…");try{await nativePlugin()?.cancel();}catch(_){}});
  prompt.addEventListener("input",updateComposer);
  prompt.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();$("chatForm").requestSubmit();}});
  document.querySelectorAll("[data-prompt]").forEach(button=>button.addEventListener("click",()=>ask(button.dataset.prompt,false)));
  $("voiceButton").addEventListener("click",()=>{$("homeView").hidden=true;$("voiceView").hidden=false;$("voiceStatus").textContent="Toque no microfone ou na bola azul para falar";});
  $("closeVoiceButton").addEventListener("click",()=>{stopListening();const pl=nativePlugin();if(pl?.stopSpeak)pl.stopSpeak().catch(()=>{});if("speechSynthesis"in window)speechSynthesis.cancel();$("voiceView").hidden=true;$("homeView").hidden=false;});
  $("voiceMuteButton").addEventListener("click",()=>startListening("voice"));
  $("voiceOrb").addEventListener("click",()=>startListening("voice"));
  $("micButton").addEventListener("click",()=>{ $("homeView").hidden=true;$("voiceView").hidden=false;startListening("text"); });
  const sendVoiceText=()=>{const text=$("voicePrompt").value;$("voicePrompt").value="";if(text.trim())ask(text,true);};
  $("voicePrompt").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();sendVoiceText();}});
  $("voiceSendButton")?.addEventListener("click",sendVoiceText);
  $("voicePlusButton").addEventListener("click",()=>$("voicePrompt").focus());
  $("plusButton").addEventListener("click",()=>{prompt.focus();});
  $("downloadModelButton")?.addEventListener("click",async()=>{ const pl=nativePlugin(); if(!pl){$("modelProgress").textContent="Download do modelo funciona dentro do APK.";return;}
    $("downloadModelButton").disabled=true; $("modelProgress").textContent="Baixando Gemma 3 270M (291 MB)…";
    try{ await pl.addListener?.("modelProgress",e=>{$("modelProgress").textContent="Baixando… "+(e.percent||0)+"%";});
      await pl.downloadModel(); $("modelProgress").textContent="Modelo baixado. Carregando…"; await loadNativeModel();
    }catch(e){ $("modelProgress").textContent="Falha no download: "+(e.message||e)+". Toque de novo para continuar de onde parou."; }
    finally{ $("downloadModelButton").disabled=false; } });
  async function loadNativeModel(){ const pl=nativePlugin(); if(!pl)return;
    $("modelProgress").textContent="Carregando modelo na memória…";engineStatus("Carregando a IA offline…");
    try{ await pl.loadModel(); state.nativeReady=true; status(true,"IA offline pronta: Gemma 3 270M no aparelho"); $("modelLabel").textContent="Gemma 3 270M (offline)"; $("modelProgress").textContent="Pronto. Pode desligar a internet e conversar."; $("connectionPanel").hidden=true; }
    catch(e){ state.nativeReady=false; $("modelProgress").textContent="Não carregou: "+(e.message||e); engineStatus("Modelo não carregou — toque em ☰"); } }
  $("loadModelButton")?.addEventListener("click",loadNativeModel);
  updateComposer();
  engineStatus(nativePlugin()?"Preparando a IA offline…":"Motor não conectado — toque em ☰");
  (async()=>{ const pl=nativePlugin(); if(!pl)return; try{ const st=await pl.getStatus();
    if(st.modelLoaded){state.nativeReady=true;status(true,"IA offline pronta: Gemma 3 270M no aparelho");}
    else if(st.modelDownloaded){ $("modelProgress").textContent="Modelo já baixado. Carregando…"; await loadNativeModel(); }
    else if(st.modelBytes>0) engineStatus("Modelo incompleto ("+Math.round(st.modelBytes/1048576)+" de 291 MB) — toque em ☰ para continuar o download");
    else engineStatus("Modelo offline não baixado — toque em ☰");
  }catch(_){engineStatus("Toque em ☰ para ver o motor");} })();
  if("serviceWorker"in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
})();
