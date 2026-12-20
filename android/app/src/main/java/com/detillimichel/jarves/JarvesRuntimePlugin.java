package com.detillimichel.jarves;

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
        if (nativeRuntime == null) {
            result.put("available", false);
            result.put("state", "native_library_unavailable");
            call.resolve(result);
            return;
        }

        try {
            result.put("available", true);
            result.put("state", "scaffold_ready");
            result.put("message", nativeRuntime.nativeScaffoldStatus());
            call.resolve(result);
        } catch (UnsatisfiedLinkError error) {
            result.put("available", false);
            result.put("state", "jni_method_unavailable");
            call.resolve(result);
        }
    }
}
