cmake_minimum_required(VERSION 3.22.1)
project(jarves_native LANGUAGES C CXX)

add_library(jarves_native SHARED native-lib.cpp)

find_library(android-log log)

target_compile_features(jarves_native PRIVATE cxx_std_17)
target_link_libraries(jarves_native PRIVATE ${android-log})
