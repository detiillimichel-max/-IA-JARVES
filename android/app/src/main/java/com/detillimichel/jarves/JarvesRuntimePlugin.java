package com.detillimichel.jarves;

import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Capacitor bridge for the IA-JARVES on-device runtime. */
@CapacitorPlugin(name = "JarvesRuntime")
public class JarvesRuntimePlugin extends Plugin {
    private NativeRuntime nativeRuntime;

    @Override
    public void load() {
        try {
            nativeRuntime = new NativeRuntime();
        } catch (UnsatisfiedLinkError error) {
            nativeRuntime = null;
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("platform", "android");
        result.put("abi", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "unknown");
        result.put("plannedEngine", "llama.cpp");
        result.put("engineIntegrated", false);
        result.put("modelLoaded", false);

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
            result.put("state", "scaffold_ready");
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
}
