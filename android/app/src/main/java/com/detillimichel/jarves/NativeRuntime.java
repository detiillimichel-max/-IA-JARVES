package com.detillimichel.jarves;

/**
 * JNI entry point for the IA-JARVES Android runtime.
 *
 * The current native library is only a smoke-test scaffold.
 * llama.cpp bindings and model lifecycle methods are not integrated yet.
 */
public final class NativeRuntime {
    static {
        System.loadLibrary("jarves_native");
    }

    /** Confirms that the CMake-built JNI library and symbol are callable. */
    public native String nativeScaffoldStatus();
}
