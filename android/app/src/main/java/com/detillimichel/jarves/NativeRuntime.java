package com.detillimichel.jarves;
public final class NativeRuntime {
    static { System.loadLibrary("jarves_native"); }
    public native String nativeScaffoldStatus();
    public native boolean nativeLoadModel(String path, int threads);
    public native void nativeUnloadModel();
    public native String nativeGenerate(String prompt, int maxTokens);
    public native void nativeCancel();
}
