// SPDX-License-Identifier: GPL-3.0-only
#include "mentions.c"
#define CHECK(expr) do{if(!(expr))return __LINE__;}while(0)
static const Byte *mapped;
static unsigned count;
static void *plain(void *out,void *t,void *opts,void *n,const Byte *style){
    Hsla fallback={0,0,1,1};memcpy(out,&fallback,sizeof(fallback));return out;
}
static int32_t verify_hook(uintptr_t context,void *address,void *callback,void **orig) {
    if(!orig || !callback || count>=2 || address!=mapped+(count?0xfb85977:0xa0dabd3))return 1;
    if(count==1)atomic_store(&foreground_original,(void*)plain);
    count++;return 0;
}
static void add(RunVec *v,const TextRun *part){if(v->count<v->cap)v->data[v->count++]=*part;}
typedef struct {Byte pad[24];RunVec runs;} Builder;
static uintptr_t append_mock(void *builder,const Byte *text,size_t len,const Byte *style,const uint64_t *link){
    TextRun run={.bytes=len};
    memcpy(run.style,style,sizeof(run.style));
    add(&((Builder*)builder)->runs,&run);
    return 77;
}
__declspec(dllexport) int mentions_check(const wchar_t *path) {
    count=0;
    SunbirdApi api={1,0,NULL,verify_hook};
    CHECK(sunbird_native_init(&api)==1 && !count);
    HANDLE file=CreateFileW(path,GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_DELETE,NULL,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,NULL);
    CHECK(file!=INVALID_HANDLE_VALUE);
    HANDLE image=CreateFileMappingW(file,NULL,PAGE_READONLY|SEC_IMAGE_NO_EXECUTE,0,0,NULL);
    CHECK(image);
    mapped=MapViewOfFile(image,FILE_MAP_READ,0,0,0);CHECK(mapped);
    CHECK(initialize(&api,mapped,false)==0 && count==2 && !started_early);
    CHECK(user_site!=role_site && push_run==append_run && insert_run && insert_location);
    // A row that was cached before the first approval has no identifying
    // mark. Neither repainting nor a palette alone can recover it.
    Byte plain_style[96]={0};plain_style[40]=2;
    const Byte nick[]="@A\xc3\xa9\xe3\x82\xbd";
    const uint64_t user[]={6,123};
    TextRun late[1]={0},early[4]={0},other[1]={0};
    Builder b_late={.runs={1,late,0}},b_early={.runs={4,early,0}},b_other={.runs={1,other,0}};
    CHECK(append_mock(&b_late,nick,sizeof(nick)-1,plain_style,user)==77);
    tag_put(123,1,0x369876,0x71ff9e + 1,0);
    CHECK(!tag_color(late[0].style));
    sunbird_native_unload();count=0;
    CHECK(initialize(&api,mapped,true)==0 && count==1);
    CHECK(initialize(&api,mapped,true)!=0 && count==1);
    SunbirdApi wrong=api;wrong.context++;
    CHECK(initialize(&wrong,mapped,false)!=0 && count==1);
    // Discord can cache the tagged row before the plugin gets the palette.
    push_run=add;
    CHECK(append_at(append_mock,user_site,&b_early,nick,sizeof(nick)-1,plain_style,user)==77);
    CHECK(b_early.runs.count==4 && !tag_color(early[0].style));
    CHECK(append_at(append_mock,0,&b_other,nick,sizeof(nick)-1,plain_style,user)==77);
    CHECK(b_other.runs.count==1 && !memcmp(plain_style,other[0].style,96));
    CHECK(initialize(&api,mapped,false)==0 && count==2 && started_early);
    tag_put(123,1,0x369876,0x71ff9e + 1,0);
    CHECK(tag_color(early[0].style)==0x369876ff && tag_color(early[3].style)==0x71ff9eff);
    CHECK(!tag_color(other[0].style) && !tag_color(late[0].style));
    early[0].style[40]=0;other[0].style[40]=0;
    CHECK(tag_color(early[0].style)==0x369876ff && !tag_color(other[0].style));
    sunbird_native_unload();count=0;
    CHECK(!tag_color(early[0].style));
    CHECK(initialize(&api,mapped,false)==0 && count==2 && !started_early);
    UnmapViewOfFile(mapped);CloseHandle(image);CloseHandle(file);
    clear_tags();
    tag_put(123,1,0x369876,0x71ff9e + 1,0);
    tag_put(124,1,0x9e6bff,0x9fc1ff+1,0);
    Byte normal[96]={0}, raw[96]={0}, copy[96]={0},options[16]={0};
    CHECK(!mark_style(copy,normal,123));
    raw[40]=2;
    CHECK(!mark_style(copy,raw,0));
    CHECK(mark_style(copy,raw,123) && !tag_color(raw) && !tag_color(normal));
    CHECK(tag_color(copy)==0x369876ff);
    Hsla output;
    CHECK(foreground(&output,NULL,options,NULL,normal)==&output && output.l==1);
    CHECK(foreground(&output,NULL,options,NULL,copy)==&output && output.l<1);
    options[8]=1;foreground(&output,NULL,options,NULL,copy);CHECK(output.l==1);
    options[8]=0;copy[0x57]=1;foreground(&output,NULL,options,NULL,copy);CHECK(output.l==1);
    const Byte text[]="@A\xc3\xa9\xe3\x82\xbd";
    TextRun parts[12]={0}; RunVec runs={12,parts,1};parts[0].bytes=sizeof(text)-1;
    CHECK(mark_style(parts[0].style,raw,124));
    split_tag(&runs,0,text,parts[0].bytes,add);
    CHECK(runs.count==4 && parts[0].bytes==1 && parts[1].bytes==1 && parts[2].bytes==2 && parts[3].bytes==3);
    CHECK(tag_color(parts[0].style)==0x9e6bffff && tag_color(parts[3].style)==0x9fc1ffff);
    CHECK(tag_color(parts[1].style)!=tag_color(parts[0].style));
    clear_tags(); CHECK(!tag_color(parts[0].style));
    return 0;
}
