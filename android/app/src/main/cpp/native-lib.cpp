
#include <jni.h>
#include <string>
#include <vector>
#include <mutex>
#include <atomic>
#include "llama.h"
static llama_model* g_model=nullptr;
static llama_context* g_ctx=nullptr;
static std::mutex g_mu;
static std::atomic<bool> g_cancel{false};
static std::string jstr(JNIEnv* e,jstring s){ if(!s) return ""; const char* c=e->GetStringUTFChars(s,nullptr); std::string r=c?c:""; if(c)e->ReleaseStringUTFChars(s,c); return r; }

static size_t utf8CompletePrefix(const std::string& s){
  size_t i=0,last=0;
  while(i<s.size()){ unsigned char c=(unsigned char)s[i]; size_t len=c<0x80?1:(c&0xE0)==0xC0?2:(c&0xF0)==0xE0?3:(c&0xF8)==0xF0?4:1;
    if(i+len>s.size()) break; i+=len; last=i; }
  return last;
}
extern "C" JNIEXPORT jstring JNICALL Java_com_detillimichel_jarves_NativeRuntime_nativeScaffoldStatus(JNIEnv* e,jobject){
  return e->NewStringUTF(g_model?"llama.cpp integrado, modelo carregado":"llama.cpp integrado, aguardando modelo GGUF"); }
extern "C" JNIEXPORT jboolean JNICALL Java_com_detillimichel_jarves_NativeRuntime_nativeLoadModel(JNIEnv* e,jobject,jstring path,jint threads){
  std::lock_guard<std::mutex> lock(g_mu);
  if(g_ctx){llama_free(g_ctx);g_ctx=nullptr;} if(g_model){llama_model_free(g_model);g_model=nullptr;}
  llama_backend_init();
  auto mp=llama_model_default_params(); mp.n_gpu_layers=0;
  g_model=llama_model_load_from_file(jstr(e,path).c_str(),mp);
  if(!g_model) return JNI_FALSE;
  auto cp=llama_context_default_params();
  cp.n_ctx=2048; cp.n_batch=512; cp.n_threads=threads>0?threads:4; cp.n_threads_batch=cp.n_threads;
  g_ctx=llama_init_from_model(g_model,cp);
  if(!g_ctx){llama_model_free(g_model);g_model=nullptr;return JNI_FALSE;}
  return JNI_TRUE; }
extern "C" JNIEXPORT void JNICALL Java_com_detillimichel_jarves_NativeRuntime_nativeUnloadModel(JNIEnv*,jobject){
  std::lock_guard<std::mutex> lock(g_mu);
  if(g_ctx){llama_free(g_ctx);g_ctx=nullptr;} if(g_model){llama_model_free(g_model);g_model=nullptr;} }
extern "C" JNIEXPORT void JNICALL Java_com_detillimichel_jarves_NativeRuntime_nativeCancel(JNIEnv*,jobject){ g_cancel=true; }
extern "C" JNIEXPORT jstring JNICALL Java_com_detillimichel_jarves_NativeRuntime_nativeGenerate(JNIEnv* e,jobject,jstring prompt,jint maxTokens,jobject listener){
  std::lock_guard<std::mutex> lock(g_mu);
  if(!g_model||!g_ctx) return e->NewStringUTF("");
  g_cancel=false;
  llama_memory_clear(llama_get_memory(g_ctx),true);
  const llama_vocab* vocab=llama_model_get_vocab(g_model);
  std::string p=jstr(e,prompt);
  int n=-llama_tokenize(vocab,p.c_str(),(int)p.size(),nullptr,0,true,true);
  if(n<=0) return e->NewStringUTF("");
  std::vector<llama_token> toks(n);
  if(llama_tokenize(vocab,p.c_str(),(int)p.size(),toks.data(),n,true,true)<0) return e->NewStringUTF("");
  auto batch=llama_batch_get_one(toks.data(),(int)toks.size());
  if(llama_decode(g_ctx,batch)!=0) return e->NewStringUTF("");
  auto sp=llama_sampler_chain_default_params();
  llama_sampler* smp=llama_sampler_chain_init(sp);
  llama_sampler_chain_add(smp,llama_sampler_init_top_k(40));
  llama_sampler_chain_add(smp,llama_sampler_init_top_p(0.95f,1));
  llama_sampler_chain_add(smp,llama_sampler_init_temp(0.7f));
  llama_sampler_chain_add(smp,llama_sampler_init_dist(LLAMA_DEFAULT_SEED));
  std::string out; int limit=maxTokens>0?maxTokens:256;
  jclass listenerCls=nullptr; jmethodID onToken=nullptr; std::string pending;
  if(listener){ listenerCls=e->GetObjectClass(listener); if(listenerCls) onToken=e->GetMethodID(listenerCls,"onToken","(Ljava/lang/String;)V"); if(e->ExceptionCheck()) e->ExceptionClear(); }
  for(int i=0;i<limit&&!g_cancel;i++){
    llama_token tok=llama_sampler_sample(smp,g_ctx,-1);
    if(llama_vocab_is_eog(vocab,tok)) break;
    char buf[256]; int m=llama_token_to_piece(vocab,tok,buf,sizeof(buf),0,true);
    if(m>0){ out.append(buf,m); pending.append(buf,m);
      if(listener&&onToken){ size_t cut=utf8CompletePrefix(pending);
        if(cut>0){ jstring piece=e->NewStringUTF(pending.substr(0,cut).c_str()); pending.erase(0,cut);
          if(piece){ e->CallVoidMethod(listener,onToken,piece); e->DeleteLocalRef(piece); } if(e->ExceptionCheck()) e->ExceptionClear(); } }
    }
    auto b=llama_batch_get_one(&tok,1);
    if(llama_decode(g_ctx,b)!=0) break;
  }
  llama_sampler_free(smp);
  return e->NewStringUTF(out.c_str()); }
