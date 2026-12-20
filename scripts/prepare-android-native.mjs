import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const appGradle = resolve('android/app/build.gradle');
let gradle = await readFile(appGradle, 'utf8');

function findBlockBounds(source, marker) {
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) throw new Error(`Bloco ${marker} não encontrado no Gradle`);
  const open = source.indexOf('{', markerIndex);
  if (open < 0) throw new Error(`Abertura do bloco ${marker} não encontrada`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) return { open, close: i };
  }
  throw new Error(`Bloco ${marker} não foi fechado corretamente`);
}

const androidBlock = findBlockBounds(gradle, 'android');
const defaultConfigBlock = findBlockBounds(gradle.slice(androidBlock.open, androidBlock.close + 1), 'defaultConfig');
const defaultConfigClose = androidBlock.open + defaultConfigBlock.close;

if (!gradle.includes('abiFilters')) {
  gradle = gradle.slice(0, defaultConfigClose) + `
        ndk {
            abiFilters 'arm64-v8a'
        }` + gradle.slice(defaultConfigClose);
}

if (!gradle.includes('externalNativeBuild')) {
  const updatedAndroidBlock = findBlockBounds(gradle, 'android');
  gradle = gradle.slice(0, updatedAndroidBlock.close) + `
    externalNativeBuild {
        cmake {
            path file('src/main/cpp/CMakeLists.txt')
        }
    }
` + gradle.slice(updatedAndroidBlock.close);
}

await writeFile(appGradle, gradle);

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
