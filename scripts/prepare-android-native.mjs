import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const appGradle = resolve('android/app/build.gradle');
let gradle = await readFile(appGradle, 'utf8');

if (!gradle.includes('externalNativeBuild')) {
  const defaultConfig = /defaultConfig\s*\{/;
  if (!defaultConfig.test(gradle)) {
    throw new Error('Não foi encontrado defaultConfig em android/app/build.gradle');
  }
  gradle = gradle.replace(defaultConfig, match => `${match}
        ndk {
            abiFilters 'arm64-v8a'
        }`);
  const androidBlockEnd = gradle.lastIndexOf('}');
  if (androidBlockEnd < 0) throw new Error('Bloco android não encontrado no Gradle');
  gradle = gradle.slice(0, androidBlockEnd) + `
    externalNativeBuild {
        cmake {
            path file('src/main/cpp/CMakeLists.txt')
        }
    }
` + gradle.slice(androidBlockEnd);
  await writeFile(appGradle, gradle);
}

const cppDir = resolve('android/app/src/main/cpp');
await mkdir(cppDir, { recursive: true });
await writeFile(resolve(cppDir, 'CMakeLists.txt'), `cmake_minimum_required(VERSION 3.22.1)
project(jarves_native LANGUAGES C CXX)

add_library(jarves_native SHARED native-lib.cpp)

find_library(android-log log)

target_compile_features(jarves_native PRIVATE cxx_std_17)
target_link_libraries(jarves_native PRIVATE \${android-log})
`);
await writeFile(resolve(cppDir, 'native-lib.cpp'), `#include <jni.h>

extern "C"
JNIEXPORT jstring JNICALL
Java_com_detillimichel_jarves_NativeRuntime_nativeScaffoldStatus(
    JNIEnv* env,
    jobject /* thiz */) {
    return env->NewStringUTF("IA-JARVES native scaffold: CMake + NDK ready");
}
`);

console.log('Estrutura CMake/NDK criada para arm64-v8a.');
