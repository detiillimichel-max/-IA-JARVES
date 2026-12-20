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

import java.io.BufferedReader;
import java.io.FileReader;
import java.io.IOException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Capacitor bridge for the IA-JARVES on-device runtime and hardware diagnostics. */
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
        try {
            ApplicationInfo appInfo = packageManager.getApplicationInfo(getContext().getPackageName(), 0);
            int gles = appInfo.reqGlEsVersion;
            graphics.put("openGlesRequiredVersion", gles == 0
                    ? "não declarada"
                    : (gles >> 16) + "." + (gles & 0xffff));
        } catch (PackageManager.NameNotFoundException error) {
            graphics.put("openGlesRequiredVersion", "indisponível");
        }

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
