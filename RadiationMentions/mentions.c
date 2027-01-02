// SPDX-License-Identifier: GPL-3.0-only
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdatomic.h>
#include <string.h>

typedef uint8_t Byte;
typedef void (*Reply)(void *, const Byte *, size_t);

typedef struct {
    uint32_t version;
    uintptr_t context;
    void (*log)(uintptr_t, uint32_t, const char *, size_t);
    int32_t (*hook)(uintptr_t, void *, void *, void **);
} SunbirdApi;

typedef struct {uint32_t rgba,second,third;} Participant;

static uint32_t gradient(const Participant *p,unsigned pos){
    if(!p->second || !p->rgba) return p->rgba;
    if(pos>=1024) return p->third?p->third:p->second;
    uint32_t stops[]={p->rgba,p->second,p->third};
    unsigned phase=pos*(p->third?2:1), i=phase/1024,t=phase%1024;
    t=t*t*(3072-2*t)>>20;
    uint32_t result=255;
    for(unsigned s=8;s<=24;s+=8) {
        unsigned a=(stops[i]>>s)&255, b=(stops[i+1]>>s)&255;
        result|=((a*(1024-t)+b*t+512)>>10)<<s;
    }
    return result;
}

int _fltused=0;
typedef struct {float h,s,l,a;} Hsla;
static float mag(float n){return n<0?-n:n;}
static Hsla hsla(uint32_t rgb){
    float r=(rgb>>24)/255.f,g=((rgb>>16)&255)/255.f,b=((rgb>>8)&255)/255.f;
    float hi=r>g?r:g,lo=r<g?r:g;
    if(b>hi) hi=b;
    if(b<lo) lo=b;
    float d=hi-lo,l=(hi+lo)*.5f,h=0,s=0;
    if(d>0){
        h=(hi==r?(g-b)/d:hi==g?2+(b-r)/d:4+(r-g)/d)/6;
        if(h<0) h+=1;
        s=d/(1-mag(2*l-1));
    }
    return (Hsla){h,s,l,(rgb&255)/255.f};
}
typedef struct {uint64_t id,guild; uint32_t rgb;Participant palette;} Mention;
static Mention tags[256];
static unsigned next_tag;
static SRWLOCK tag_lock=SRWLOCK_INIT;
static void clear_tags(void) {
    AcquireSRWLockExclusive(&tag_lock);
    memset(tags,0,sizeof(tags)); next_tag=0;
    ReleaseSRWLockExclusive(&tag_lock);
}
static _Atomic unsigned used_tags; static void tag_put(uint64_t id,uint64_t guild,uint32_t rgb,uint32_t second,uint32_t third) {
    Participant palette={.rgba=(rgb<<8)|255,.second=second?((second-1)<<8)|255:0,.third=third?((third-1)<<8)|255:0};
    if(rgb)used_tags++;
    AcquireSRWLockExclusive(&tag_lock);
    for(unsigned i=0;i<256;i++) if(tags[i].id==id){
        tags[i].palette=palette;tags[i].rgb=tags[i].guild==guild?rgb:0;
        if(tags[i].guild!=guild)tags[i].guild=0;
        ReleaseSRWLockExclusive(&tag_lock);return;
    }
    tags[next_tag++%256]=(Mention){id,guild,rgb,palette};
    ReleaseSRWLockExclusive(&tag_lock);
}


static _Atomic unsigned tag_glyphs, plain_draws, role_draws;

typedef void *(*Foreground)(void *,void *,void *,void *,const Byte *);
static _Atomic(void*) foreground_original;
static _Atomic(void*) append_original;
static uintptr_t user_site,role_site;
typedef uintptr_t (*Append)(void*,const Byte*,size_t,const Byte*,const uint64_t*);
static _Atomic unsigned links,marked,painted,matched,updates;
static const uint32_t marker=0x52434532;
static bool mark_style(Byte *out,const Byte *style,uint64_t id){
    uint32_t kind;
    memcpy(&kind,style+0x28,4);
    if(kind!=2||!id)return false;
    // Variant 2 has no role payload. Phoenix copies 96 bytes into each run.
    memcpy(out,style,96);
    memcpy(out+0x2c,&marker,4);
    memcpy(out+0x30,&id,8);memset(out+56,0,4);
    return true;
}
typedef struct {size_t bytes;Byte style[96];} TextRun;
typedef struct {size_t cap;TextRun *data;size_t count;} RunVec;
_Static_assert(sizeof(TextRun)==104,"layout");
typedef void (*PushRun)(RunVec*,const TextRun*);
static PushRun push_run;
// Use the rich-text builder’s 104-byte run
// insertion routine at the vector end, with its own source location.
typedef void (*InsertRun)(RunVec*, size_t, const TextRun*, const void*);
static InsertRun insert_run;
static const void *insert_location;
static void append_run(RunVec *runs, const TextRun *part) {
    insert_run(runs,runs->count,part,insert_location);
}
static void split_tag(RunVec *v,size_t before,const Byte *text,size_t len,PushRun push){
    if(len<2||len>256||v->count!=before+1||v->count>v->cap||!v->data)return;
    TextRun part=v->data[before];
    uint32_t stamp;
    memcpy(&stamp,part.style+44,4);
    if(part.bytes!=len||stamp!=marker||text[0]!='@')return;
    unsigned starts[66],n=0;
    for(unsigned i=0;i<len;i++){
        if((text[i]&192)==128)continue;
        if(n>=64)return;
        starts[n++]=i;
    }
    if(n<2 || v->count > SIZE_MAX-n)return;
    starts[n]=(unsigned)len;
    // Preserve the text, action range and total byte length. Only subdivide its style.
    for(unsigned i=0;i<n;i++){
        part.bytes=starts[i+1]-starts[i];
        uint32_t pos=i*1024/(n-1);
        memcpy(part.style+56,&pos,4);
        if(i==0)v->data[before]=part;
        else push(v,&part);
    }
}

static uintptr_t append_at(Append fn,uintptr_t site,void *builder,const Byte *text,size_t len,const Byte *style,const uint64_t *link){
    _Alignas(16) Byte copy[96];
    if((site==user_site || site==role_site) && style&&link&&text&&len&&len<=256&&text[0]=='@'){
        links++;
        uint64_t id=0;
        if(site==user_site && link[0]==6)id=link[1];
        if(site==role_site && link[0]==7 && link[1]==1)id=link[2];
        if(mark_style(copy,style,id)){marked++;style=copy;}
    }
    if(style!=copy||!builder||len>256)return fn(builder,text,len,style,link);
    Byte saved[256];memcpy(saved,text,len);
    RunVec *runs=(RunVec*)((Byte*)builder+24);
    size_t before=runs->count;
    uintptr_t result=fn(builder,text,len,style,link);
    split_tag(runs,before,saved,len,push_run);
    return result;
}
static uintptr_t append_link(void *builder,const Byte *text,size_t len,const Byte *style,const uint64_t *link){
    Append fn=(Append)atomic_load_explicit(&append_original,memory_order_acquire);
    return append_at(fn,(uintptr_t)__builtin_return_address(0),builder,text,len,style,link);
}
static uint32_t tag_color(const Byte *style){
    uint32_t kind,stamp;uint64_t id;
    memcpy(&kind,style+40,4);
    if(kind==2)plain_draws++;
    else if(kind==0)role_draws++;
    else return 0;
    // Sunbird may promote a plain user mention to a role on a copy of the
    // style. Only our own marked links qualify, never an unrelated role.
    memcpy(&stamp,style+44,4);
    if(stamp!=marker)return 0;
    painted++;
    memcpy(&id,style+48,8);
    uint32_t rgb=0;
    AcquireSRWLockShared(&tag_lock);
    for(unsigned i=0;i<256;i++)if(tags[i].id==id){uint32_t pos;memcpy(&pos,style+56,4);
        if(tags[i].rgb){
            rgb=gradient(&tags[i].palette,pos);
            if(pos&&tags[i].palette.second)tag_glyphs++;
        }break;}
    ReleaseSRWLockShared(&tag_lock);
    if(rgb)matched++;
    return rgb;
}

static void *foreground(void *out,void *theme,void *options,void *normal,const Byte *style) {
    Foreground fn=(Foreground)atomic_load_explicit(&foreground_original,memory_order_acquire);
    void *result=fn(out,theme,options,normal,style);
    if(result==out && out && style){
        uint32_t rgb=tag_color(style);
        if(rgb && !style[0x57] && !style[0x54] && !style[0x55] && !style[0x53] && !style[0x4a] && options && !((Byte*)options)[8]){ updates++; Hsla color=hsla(rgb); memcpy(out,&color,sizeof(color)); }
    }
    return result;
}

static bool verified(const Byte *image){
    const IMAGE_DOS_HEADER *dos = (const IMAGE_DOS_HEADER *)image;
    if (!image || dos->e_magic != IMAGE_DOS_SIGNATURE ||
        dos->e_lfanew < (LONG)sizeof(*dos) || dos->e_lfanew > 4096) return false;
    const IMAGE_NT_HEADERS64 *pe = (const IMAGE_NT_HEADERS64 *)(image + dos->e_lfanew);
    if (pe->Signature != IMAGE_NT_SIGNATURE || pe->FileHeader.Machine != IMAGE_FILE_MACHINE_AMD64 ||
        pe->OptionalHeader.Magic != IMAGE_NT_OPTIONAL_HDR64_MAGIC) return false;
    return pe->FileHeader.TimeDateStamp==0xcd130163 && pe->OptionalHeader.SizeOfImage==0x21f0d000
        && pe->OptionalHeader.CheckSum==0x21f0b8cc
        && !memcmp(image+0xfb85977, "\x41\x57\x41\x56\x56\x57\x53\x48\x83\xec\x50\x48\x89\xd7\x48\x89\xce\x4c\x8b\xbc\x24\xa0\x00\x00\x00\x41\x80\x7f\x57\x00\x74\x10\x8b\x97\xbc", 35)
        && !memcmp(image+0xa0dabd3, "\x55\x41\x56\x56\x57\x53\x48\x81\xec\x80\x00\x00\x00\x48\x8d\xac\x24\x80\x00\x00\x00\x48\xc7\x45\xf8\xfe\xff\xff\xff\x48\x89\xcb\x48\x8b\x71\x10\xc6\x45\xf7", 39)
        && !memcmp(image+0xe08d82c, "\x41\x57\x41\x56\x56\x57\x53\x48\x83\xec\x20\x49\x89\xd7\x48\x8b\x59\x10\x48\x39\xd3\x72\x4e\x4c\x89\xc6\x49\x89\xce\x48\x3b\x19\x75\x08\x4c\x89\xf1\xe8\x7a\x00\x15\xf3\x49\x6b\xff\x68\x49", 47)
        && !memcmp(image+0xe08afb2, "\x40\x01\x00\x00\x06\x00\x00\x00\x48\x8d\x85\x40\x01\x00\x00\x48\x89\x44\x24\x20\x4c\x89\xe9\xe8\x05\xfc\x04\xfc", 28)
        && !memcmp(image+0xe08b15a, "\x40\x01\x00\x00\x07\x00\x00\x00\x48\x89\x7c\x24\x20\x48\x8b\x8d\xb0\x05\x00\x00\x4c\x89\xf2\x4d\x89\xe0\xe8\x5a\xfa\x04\xfc", 31);
}
// Sunbird supplies the same owner to the early callback and the ordinary
// init that follows it. Register each callback once, even on a reload.
static const Byte *early_image;
static uintptr_t early_owner;
static bool started_early;
static int initialize(const SunbirdApi *api,const Byte *image,bool early){
    if(!api || api->version!=1 || !api->hook || !image)return 1;
    if(early_image){
        if(early || early_image!=image || early_owner!=api->context)return 1;
        early_image=NULL;
        started_early=true;
    }else{
        if(!verified(image))return 1;
        started_early=false;
        insert_run=(InsertRun)(image+0xe08d82c);
        insert_location=image+0x181518f0;
        push_run=append_run;
        user_site=(uintptr_t)(image+0xe08afc9+5);
        role_site=(uintptr_t)(image+0xe08b174+5);
        if(api->hook(api->context,(void*)(image+0xa0dabd3),(void*)append_link,(void**)&append_original))return 1;
        // On previously approved starts tag runs before Phoenix caches
        // them. Palette lookup and coloring wait for the ordinary plugin.
        if(early){early_owner=api->context;early_image=image;return 0;}
    }
    return api->hook(api->context,(void*)(image+0xfb85977),(void*)foreground,(void**)&foreground_original);
}
static size_t append_number(Byte *output, uint64_t value) {
    Byte digits[20];
    size_t count = 0;
    do {
        digits[count++] = '0' + value % 10;
        value /= 10;
    } while (value);
    for (size_t i = 0; i < count; i++) output[i] = digits[count - i - 1];
    return count;
}

static bool read_number(const Byte **input, const Byte *end, uint64_t *value) {
    const Byte *cursor = *input;
    if (cursor == end || *cursor < '0' || *cursor > '9') return false;
    *value = 0;
    while (cursor != end && *cursor >= '0' && *cursor <= '9') {
        const uint64_t digit = *cursor++ - '0';
        if (*value > (UINT64_MAX - digit) / 10) return false;
        *value = *value * 10 + digit;
    }
    *input = cursor;
    return true;
}

__declspec(dllexport) void mention_stats(const Byte *arg,size_t length,Reply reply,void *slot){
    (void)arg;(void)length;
    Byte out[128]; size_t n=0;
    unsigned data[]={links,marked,painted,matched,updates,used_tags,tag_glyphs,plain_draws,role_draws,started_early};
    for(unsigned i=0;i<sizeof(data)/sizeof(data[0]);i++){n+=append_number(out+n,data[i]);out[n++]=58;}
    reply(slot,out,n-1);
}
__declspec(dllexport) void mention_set(const Byte *arg,size_t length,Reply reply,void *slot){
    if(!length){clear_tags();reply(slot,(const Byte*)"1",1);return;}
    const Byte *end=arg+length;
    uint64_t id,guild,rgb,second,third;
    bool ok=read_number(&arg,end,&id)&&id&&arg<end&&*arg++==':'&&
        read_number(&arg,end,&guild)&&guild&&arg<end&&*arg++==':'&&
        read_number(&arg,end,&rgb)&&rgb<=0xffffff&&arg<end&&*arg++==':'&&
        read_number(&arg,end,&second)&&second<=0x1000000&&arg<end&&*arg++==':'&&
        read_number(&arg,end,&third)&&third<=0x1000000&&arg==end;
    if(ok)tag_put(id,guild,(uint32_t)rgb,(uint32_t)second,(uint32_t)third);
    reply(slot,(const Byte*)(ok?"1":"0"),1);
}

__declspec(dllexport) int sunbird_native_early(const SunbirdApi *api){return initialize(api,(const Byte*)GetModuleHandleW(NULL),true);}
__declspec(dllexport) int sunbird_native_init(const SunbirdApi *api){return initialize(api,(const Byte*)GetModuleHandleW(NULL),false);}
__declspec(dllexport) void sunbird_native_unload(void){early_image=NULL;early_owner=0;started_early=false;clear_tags();}
BOOL WINAPI DllMain(HINSTANCE instance,DWORD reason,LPVOID reserved){return TRUE;}
