package com.detillimichel.jarves;

/** Small JNI entry point used to verify that the native library is packaged and loadable. */
public final class NativeRuntime {
    static {
        System.loadLibrary("jarves_native");
    }

    public native String nativeScaffoldStatus();
}
