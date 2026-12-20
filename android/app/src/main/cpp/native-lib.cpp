#include <jni.h>

extern "C"
JNIEXPORT jstring JNICALL
Java_com_detillimichel_jarves_NativeRuntime_nativeScaffoldStatus(
    JNIEnv* env,
    jobject /* thiz */) {
    return env->NewStringUTF("IA-JARVES native scaffold: CMake + NDK ready");
}
