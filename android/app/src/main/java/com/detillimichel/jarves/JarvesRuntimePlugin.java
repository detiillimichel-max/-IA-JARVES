package com.detillimichel.jarves;

import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.FeatureInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.Locale;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.FileReader;
import java.io.IOException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Capacitor bridge for the IA-JARVES on-device runtime and hardware diagnostics. */
@CapacitorPlugin(name = "JarvesRuntime", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") })
public class JarvesRuntimePlugin extends Plugin {
    private NativeRuntime nativeRuntime;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean modelLoaded = false;
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    static final String MODEL_URL = "https://huggingface.co/ggml-org/gemma-3-270m-it-GGUF/resolve/main/gemma-3-270m-it-Q8_0.gguf";
    static final long MODEL_BYTES = 291545600L;
    private File modelFile() { File d = new File(getContext().getFilesDir(), "models"); d.mkdirs(); return new File(d, "gemma-3-270m-it-Q8_0.gguf"); }

    @Override
    public void load() {
        try {
            nativeRuntime = new NativeRuntime();
        } catch (UnsatisfiedLinkError error) {
            nativeRuntime = null;
        }
        try {
            tts = new TextToSpeech(getContext(), status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (ttsReady && tts != null) aplicarVozPtBr();
            });
        } catch (Exception ignored) { tts = null; }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("platform", "android");
        result.put("abi", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown");
        result.put("plannedEngine", "llama.cpp");
        result.put("engineIntegrated", nativeRuntime != null);
        result.put("modelLoaded", modelLoaded);
        result.put("modelDownloaded", modelFile().exists() && modelFile().length() == MODEL_BYTES);
        File partFile = new File(modelFile().getParent(), modelFile().getName() + ".part");
        result.put("modelBytes", Math.max(modelFile().exists() ? modelFile().length() : 0,
                partFile.exists() ? partFile.length() : 0));
        result.put("hardware", collectHardwareDiagnostics());

        if (nativeRuntime == null) {
            result.put("available", false);
            result.put("nativeLibraryLoaded", false);
            result.put("state", "native_library_unavailable");
            result.put("message", "A biblioteca JNI do Jarves não foi carregada.");
            call.resolve(result);
            return;
        }

        try {
            result.put("available", true);
            result.put("nativeLibraryLoaded", true);
            result.put("state", modelLoaded ? "ready" : (modelFile().exists() && modelFile().length() == MODEL_BYTES ? "model_downloaded" : "model_missing"));
            result.put("message", nativeRuntime.nativeScaffoldStatus());
            call.resolve(result);
        } catch (UnsatisfiedLinkError error) {
            result.put("available", false);
            result.put("nativeLibraryLoaded", true);
            result.put("state", "jni_method_unavailable");
            result.put("message", "A biblioteca JNI carregou, mas o método nativo de diagnóstico não está disponível.");
            call.resolve(result);
        }
    }


    @PluginMethod
    public void downloadModel(PluginCall call) {
        executor.execute(() -> {
            File dest = modelFile(); File part = new File(dest.getParent(), dest.getName() + ".part");
            try {
                if (dest.exists() && dest.length() == MODEL_BYTES) { JSObject o=new JSObject(); o.put("downloaded",true); o.put("bytes",dest.length()); call.resolve(o); return; }
                // Arquivo final incompleto vira .part para retomar o download.
                if (dest.exists() && dest.length() < MODEL_BYTES && !part.exists()) dest.renameTo(part);
                if (part.exists() && part.length() > MODEL_BYTES) part.delete();
                HttpURLConnection c = (HttpURLConnection) new URL(MODEL_URL).openConnection();
                c.setInstanceFollowRedirects(true); c.setConnectTimeout(30000); c.setReadTimeout(60000);
                long have = part.exists() ? part.length() : 0;
                if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
                int code = c.getResponseCode();
                boolean append = code == 206 && have > 0;
                if (!append) have = 0;
                if (code != 200 && code != 206) throw new IOException("HTTP " + code);
                long done = have; long last = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part, append)) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) { out.write(buf,0,n); done += n;
                        if (done - last > 1048576) { last = done; JSObject ev=new JSObject(); ev.put("bytes",done); ev.put("total",MODEL_BYTES); ev.put("percent", (int)(done*100/MODEL_BYTES)); notifyListeners("modelProgress", ev); } }
                }
                if (part.length() != MODEL_BYTES) throw new IOException("Tamanho inesperado: " + part.length());
                if (dest.exists()) dest.delete();
                if (!part.renameTo(dest)) throw new IOException("Nao foi possivel finalizar o modelo");
                JSObject o=new JSObject(); o.put("downloaded",true); o.put("bytes",dest.length()); call.resolve(o);
            } catch (Exception e) { call.reject("Falha ao baixar modelo: " + e.getMessage()); }
        });
    }
    @PluginMethod
    public void loadModel(PluginCall call) {
        executor.execute(() -> {
            try {
                if (nativeRuntime == null) { call.reject("Biblioteca nativa indisponivel"); return; }
                File f = modelFile();
                if (!f.exists() || f.length() != MODEL_BYTES) { call.reject("Modelo ainda nao baixado"); return; }
                int threads = Math.max(2, Math.min(6, Runtime.getRuntime().availableProcessors()));
                boolean ok = nativeRuntime.nativeLoadModel(f.getAbsolutePath(), threads);
                modelLoaded = ok;
                if (!ok) { call.reject("llama.cpp nao conseguiu carregar o GGUF"); return; }
                JSObject o=new JSObject(); o.put("loaded",true); o.put("model","Gemma 3 270M Q8_0"); call.resolve(o);
            } catch (Exception e) { call.reject("Erro ao carregar modelo: " + e.getMessage()); }
        });
    }
    @PluginMethod
    public void generate(PluginCall call) {
        String prompt = call.getString("prompt", "");
        int max = call.getInt("maxTokens", 256);
        executor.execute(() -> {
            try {
                if (!modelLoaded) { call.reject("Modelo nao carregado"); return; }
                int requestId = call.getInt("requestId", 0);
                String text = nativeRuntime.nativeGenerate(prompt, max, piece -> {
                    JSObject ev = new JSObject();
                    ev.put("piece", piece);
                    ev.put("requestId", requestId);
                    notifyListeners("generateToken", ev);
                });
                JSObject o=new JSObject(); o.put("text", text == null ? "" : text.trim()); call.resolve(o);
            } catch (Exception e) { call.reject("Erro de geracao: " + e.getMessage()); }
        });
    }
    @PluginMethod public void cancel(PluginCall call) { if (nativeRuntime != null) nativeRuntime.nativeCancel(); call.resolve(); }
    @PluginMethod public void unloadModel(PluginCall call) { executor.execute(() -> { if (nativeRuntime != null) nativeRuntime.nativeUnloadModel(); modelLoaded=false; call.resolve(); }); }


    // ---- Voz nativa (a Web Speech API nao existe no WebView) ----
    @PluginMethod
    public void startSpeech(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }
        startSpeechNow(call);
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            startSpeechNow(call);
        } else {
            call.reject("Permita o microfone nas configurações do app para falar com o IA-JARVES.");
        }
    }

    private void startSpeechNow(PluginCall call) {
        String language = call.getString("language", "pt-BR");
        boolean preferOffline = Boolean.TRUE.equals(call.getBoolean("preferOffline", true));
        mainHandler.post(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    call.reject("Este aparelho não tem serviço de reconhecimento de voz do Android.");
                    return;
                }
                if (speechRecognizer != null) { speechRecognizer.destroy(); speechRecognizer = null; }
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    public void onReadyForSpeech(Bundle params) { notifySpeechState("ready"); }
                    public void onBeginningOfSpeech() { notifySpeechState("speaking"); }
                    public void onRmsChanged(float rmsdB) {
                        JSObject ev = new JSObject(); ev.put("level", Math.max(0, rmsdB));
                        notifyListeners("speechLevel", ev);
                    }
                    public void onBufferReceived(byte[] buffer) {}
                    public void onEndOfSpeech() { notifySpeechState("processing"); }
                    public void onError(int error) {
                        JSObject ev = new JSObject();
                        ev.put("code", error);
                        ev.put("message", speechErrorMessage(error));
                        notifyListeners("speechError", ev);
                    }
                    public void onResults(Bundle results) { emitSpeech(results, "speechResult"); }
                    public void onPartialResults(Bundle partialResults) { emitSpeech(partialResults, "speechPartial"); }
                    public void onEvent(int eventType, Bundle params) {}
                });
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, preferOffline);
                speechRecognizer.startListening(intent);
                JSObject o = new JSObject(); o.put("listening", true); call.resolve(o);
            } catch (Exception e) {
                call.reject("Não foi possível abrir o microfone: " + e.getMessage());
            }
        });
    }

    private void notifySpeechState(String state) {
        JSObject ev = new JSObject(); ev.put("state", state);
        notifyListeners("speechState", ev);
    }

    private void emitSpeech(Bundle results, String event) {
        ArrayList<String> texts = results == null ? null
            : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        JSObject ev = new JSObject();
        ev.put("text", texts != null && !texts.isEmpty() ? texts.get(0) : "");
        notifyListeners(event, ev);
    }

    private String speechErrorMessage(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO: return "Erro de áudio no microfone. Tente de novo.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "Permita o microfone nas configurações do app.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "Sem internet e sem pacote de voz offline em português neste aparelho. Com internet, baixe o pacote: Configurações > Google > Voz > Reconhecimento offline > Português (Brasil).";
            case SpeechRecognizer.ERROR_NO_MATCH: return "Não entendi. Toque no microfone e fale mais perto.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "O microfone já está em uso. Espere um instante e tente de novo.";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "Não ouvi nada. Toque no microfone e fale logo em seguida.";
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED
            case 13: // ERROR_LANGUAGE_UNAVAILABLE
                return "Português offline não está instalado neste aparelho. Com internet, baixe o pacote de voz em Configurações > Google > Voz > Reconhecimento offline.";
            default: return "Não consegui ouvir (erro " + error + "). Tente novamente.";
        }
    }

    @PluginMethod
    public void stopSpeech(PluginCall call) {
        mainHandler.post(() -> {
            try { if (speechRecognizer != null) speechRecognizer.stopListening(); } catch (Exception ignored) {}
            call.resolve();
        });
    }

    private void aplicarVozPtBr() {
        if (tts == null) return;
        Locale ptBr = new Locale("pt", "BR");
        int r = tts.setLanguage(ptBr);
        try {
            if (tts.getVoices() != null) {
                for (android.speech.tts.Voice v : tts.getVoices()) {
                    if (v.getLocale() != null && "pt".equalsIgnoreCase(v.getLocale().getLanguage())
                            && "BR".equalsIgnoreCase(v.getLocale().getCountry())) {
                        tts.setVoice(v);
                        break;
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (tts == null || !ttsReady) { call.reject("Voz de leitura não disponível neste aparelho."); return; }
        aplicarVozPtBr();
        int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "jarves-answer");
        if (r == TextToSpeech.ERROR) call.reject("Não foi possível falar a resposta.");
        else call.resolve();
    }

    @PluginMethod
    public void stopSpeak(PluginCall call) {
        try { if (tts != null) tts.stop(); } catch (Exception ignored) {}
        call.resolve();
    }

    private JSObject collectHardwareDiagnostics() {
        JSObject hardware = new JSObject();
        hardware.put("manufacturer", Build.MANUFACTURER);
        hardware.put("deviceModel", Build.MODEL);
        hardware.put("hardware", Build.HARDWARE);
        hardware.put("board", Build.BOARD);
        hardware.put("architecture", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown");
        hardware.put("supportedAbis", joinAbis());
        hardware.put("androidVersion", Build.VERSION.RELEASE);
        hardware.put("sdkInt", Build.VERSION.SDK_INT);
        hardware.put("cpuCores", detectCpuCores());
        hardware.put("availableProcessors", Runtime.getRuntime().availableProcessors());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            hardware.put("socManufacturer", Build.SOC_MANUFACTURER);
            hardware.put("socModel", Build.SOC_MODEL);
        } else {
            hardware.put("socManufacturer", Build.MANUFACTURER);
            hardware.put("socModel", Build.HARDWARE);
        }

        ActivityManager manager = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        if (manager != null) {
            ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
            manager.getMemoryInfo(memory);
            hardware.put("ramTotalBytes", memory.totalMem);
            hardware.put("ramAvailableBytes", memory.availMem);
            hardware.put("lowMemory", memory.lowMemory);
            hardware.put("memoryThresholdBytes", memory.threshold);
        }

        hardware.put("graphics", collectGraphicsFeatures());
        hardware.put("thermal", collectThermalStatus());
        return hardware;
    }

    private String joinAbis() {
        StringBuilder value = new StringBuilder();
        for (String abi : Build.SUPPORTED_ABIS) {
            if (value.length() > 0) value.append(", ");
            value.append(abi);
        }
        return value.toString();
    }

    private int detectCpuCores() {
        int sysfsCount = countCpuRange("/sys/devices/system/cpu/possible");
        if (sysfsCount > 0) return sysfsCount;
        sysfsCount = countCpuRange("/sys/devices/system/cpu/present");
        if (sysfsCount > 0) return sysfsCount;
        return Runtime.getRuntime().availableProcessors();
    }

    private int countCpuRange(String path) {
        try (BufferedReader reader = new BufferedReader(new FileReader(path))) {
            String value = reader.readLine();
            if (value == null) return 0;
            Matcher matcher = Pattern.compile("(\\d+)-(\\d+)").matcher(value.trim());
            if (matcher.matches()) {
                return Integer.parseInt(matcher.group(2)) - Integer.parseInt(matcher.group(1)) + 1;
            }
            return Integer.parseInt(value.trim()) + 1;
        } catch (IOException | NumberFormatException error) {
            return 0;
        }
    }

    private JSObject collectGraphicsFeatures() {
        JSObject graphics = new JSObject();
        PackageManager packageManager = getContext().getPackageManager();
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        int gles = am != null && am.getDeviceConfigurationInfo() != null
                ? am.getDeviceConfigurationInfo().reqGlEsVersion : 0;
        graphics.put("openGlesRequiredVersion", gles == 0
                ? "não declarada"
                : (gles >> 16) + "." + (gles & 0xffff));

        boolean vulkanLevel = false;
        boolean vulkanVersion = false;
        int vulkanLevelVersion = 0;
        int vulkanApiVersion = 0;
        FeatureInfo[] features = packageManager.getSystemAvailableFeatures();
        if (features != null) {
            for (FeatureInfo feature : features) {
                if ("android.hardware.vulkan.level".equals(feature.name)) {
                    vulkanLevel = true;
                    vulkanLevelVersion = feature.version;
                } else if ("android.hardware.vulkan.version".equals(feature.name)) {
                    vulkanVersion = true;
                    vulkanApiVersion = feature.version;
                }
            }
        }
        graphics.put("vulkanSupported", vulkanLevel || vulkanVersion);
        graphics.put("vulkanHardwareLevel", vulkanLevelVersion);
        graphics.put("vulkanApiVersionCode", vulkanApiVersion);
        graphics.put("openglEsExtensionPack", packageManager.hasSystemFeature(PackageManager.FEATURE_OPENGLES_EXTENSION_PACK));
        graphics.put("note", "Recursos anunciados pelo Android; aceleração efetiva será validada pelo motor.");
        return graphics;
    }

    private JSObject collectThermalStatus() {
        JSObject thermal = new JSObject();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            thermal.put("supported", false);
            thermal.put("status", "unsupported");
            return thermal;
        }

        PowerManager powerManager = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (powerManager == null) {
            thermal.put("supported", false);
            thermal.put("status", "unavailable");
            return thermal;
        }

        int status = powerManager.getCurrentThermalStatus();
        thermal.put("supported", true);
        thermal.put("statusCode", status);
        thermal.put("status", thermalStatusName(status));
        return thermal;
    }

    private String thermalStatusName(int status) {
        switch (status) {
            case PowerManager.THERMAL_STATUS_NONE: return "normal";
            case PowerManager.THERMAL_STATUS_LIGHT: return "light";
            case PowerManager.THERMAL_STATUS_MODERATE: return "moderate";
            case PowerManager.THERMAL_STATUS_SEVERE: return "severe";
            case PowerManager.THERMAL_STATUS_CRITICAL: return "critical";
            case PowerManager.THERMAL_STATUS_EMERGENCY: return "emergency";
            case PowerManager.THERMAL_STATUS_SHUTDOWN: return "shutdown";
            default: return "unknown";
        }
    }
}
