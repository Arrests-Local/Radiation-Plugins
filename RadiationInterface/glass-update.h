// SPDX-License-Identifier: GPL-3.0-only
// Data-only theme operations for the Windows build. No network, launch, arbitrary
// filenames or scripts. All paths come from our own Sunbird native cache location.
#pragma once
#include <windows.h>
#include <wincrypt.h>
#include <stdint.h>
#include <stdbool.h>
#include "../window-api.h"

enum { ASSETS=7, CSS=6, HEX=64, DIGESTS=ASSETS*HEX, CAP=1024, MAX_PACKET=1048576 };
static const WCHAR *const layouts[] = {
    L"RadiationGlass.theme.css", L"Radiation-Transparent-for-Sunbird.theme.css",
    L"Manic-Transparent-for-Sunbird.theme.css"
};
static const WCHAR *const assets[CSS] = {
    L"OFL-Figtree.txt", L"RadiationFit-Regular.ttf", L"RadiationFit-Medium.ttf",
    L"RadiationFit-SemiBold.ttf", L"RadiationFit-Bold.ttf", L"RadiationFit-ExtraBold.ttf"
};
static SRWLOCK glass_lock = SRWLOCK_INIT;
static bool glass_live, glass_busy;
static unsigned glass_generation;
static char glass_result[DIGESTS+1] = "idle";

typedef struct {
    WCHAR target[CAP], previous[CAP], stage[CAP];
    bool change, existed, committed;
} Asset;
typedef struct {
    unsigned generation;
    size_t length;
    WCHAR home[CAP], themes[CAP], folder[CAP], backup[CAP], scratch[CAP];
    Asset assets[ASSETS];
    char hashes[DIGESTS+1];
    BYTE data[];
} GlassJob;

static bool join(WCHAR *dst, const WCHAR *base, const WCHAR *part) {
    if (lstrlenW(base)+lstrlenW(part)+2 > CAP) return false;
    lstrcpyW(dst, base);
    lstrcatW(dst, L"\\");
    lstrcatW(dst, part);
    return true;
}
static WCHAR *trim_file(WCHAR *path) {
    int i = lstrlenW(path);
    while (i && path[i-1] != L'\\') --i;
    if (i <= 3) return NULL;
    path[i-1] = 0;
    return path+i;
}
static bool plain_dir(const WCHAR *name, bool create) {
    DWORD a = GetFileAttributesW(name);
    if (a == INVALID_FILE_ATTRIBUTES && create && GetLastError() == ERROR_FILE_NOT_FOUND) {
        if (!CreateDirectoryW(name,NULL) && GetLastError() != ERROR_ALREADY_EXISTS) return false;
        a = GetFileAttributesW(name);
    }
    return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_DIRECTORY) && !(a & FILE_ATTRIBUTE_REPARSE_POINT);
}
static bool absent(const WCHAR *name) {
    if (GetFileAttributesW(name) != INVALID_FILE_ATTRIBUTES) return false;
    DWORD why = GetLastError();
    return why == ERROR_FILE_NOT_FOUND || why == ERROR_PATH_NOT_FOUND;
}
static bool prepare_paths(GlassJob *j, unsigned which) {
    HMODULE self;
    if (which >= ARRAYSIZE(layouts) || !GetModuleHandleExW(
        GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS|GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
        (LPCWSTR)&glass_lock,&self)) return false;
    DWORD n = GetModuleFileNameW(self, j->scratch, CAP);
    if (n<4 || n+4>=CAP) return false;
    // Backups have a longer path than the installed CSS. Use extended-length
    // local paths even for hosts without a longPathAware manifest.
    if (j->scratch[1]==L':' && j->scratch[2]==L'\\') lstrcpyW(j->home,L"\\\\?\\");
    else if (n<7 || j->scratch[0]!=L'\\' || j->scratch[1]!=L'\\' ||
             j->scratch[2]!=L'?' || j->scratch[3]!=L'\\' || j->scratch[5]!=L':') return false;
    lstrcatW(j->home,j->scratch);
    if (!trim_file(j->home) || !plain_dir(j->home,false)) return false;
    WCHAR *last = trim_file(j->home);
    if (!last || lstrcmpiW(last,L"native") || !plain_dir(j->home,false)) return false;
    if (!join(j->themes,j->home,L"themes") || !plain_dir(j->themes,false)) return false;
    const WCHAR *old[] = { L"themes\\Radiation-Voice-for-Sunbird.theme.css",
        L"themes\\Manic-Voice-for-Sunbird.theme.css", L"plugins\\radiation-photo.js",
        L"plugins\\radiation-voice-inbox.js", L"plugins\\manic-voice-inbox.js" };
    for (unsigned i=0;i<ARRAYSIZE(old);++i)
        if (!join(j->scratch,j->home,old[i]) || !absent(j->scratch)) return false;
    if (!join(j->scratch,j->themes,L"fonts") ||
        (!absent(j->scratch) && !plain_dir(j->scratch,false)) ||
        !join(j->folder,j->scratch,L"radiation-glass") ||
        (!absent(j->folder) && !plain_dir(j->folder,false))) return false;
    for (unsigned i=0;i<ASSETS;++i) {
        if (!join(j->assets[i].target, i==CSS ? j->themes : j->folder,
                  i==CSS ? layouts[which] : assets[i])) return false;
    }
    return true;
}
static bool sha256(const BYTE *data, DWORD size, char out[HEX]) {
    BYTE raw[32];
    DWORD length = sizeof(raw);
    const char digits[] = "0123456789abcdef";
    if (!CryptHashCertificate2(L"SHA256",0,NULL,data,size,raw,&length) || length != 32) return false;
    for (unsigned i=0;i<32;++i) {
        out[2*i]=digits[raw[i]>>4];
        out[2*i+1]=digits[raw[i]&15];
    }
    return true;
}
static bool same(const char *a, const char *b, unsigned n) {
    for (unsigned i=0;i<n;++i) if (a[i]!=b[i]) return false;
    return true;
}
static bool fingerprint(const WCHAR *path, char out[HEX], bool *exists) {
    *exists = false;
    if (absent(path)) {
        for (unsigned i=0;i<HEX;++i) out[i]='0';
        return true;
    }
    HANDLE file=CreateFileW(path,GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,
                            FILE_FLAG_OPEN_REPARSE_POINT,NULL);
    if (file==INVALID_HANDLE_VALUE) return false;
    BY_HANDLE_FILE_INFORMATION info;
    bool ok=false;
    if (GetFileInformationByHandle(file,&info) && info.nNumberOfLinks==1 &&
        !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT)) &&
        !info.nFileSizeHigh && info.nFileSizeLow<=MAX_PACKET) {
        DWORD read=0, size=info.nFileSizeLow;
        BYTE *data=HeapAlloc(GetProcessHeap(),0,size+1);
        if (data) {
            ok=ReadFile(file,data,size,&read,NULL) && read==size && sha256(data,size,out);
            HeapFree(GetProcessHeap(),0,data);
        }
    }
    CloseHandle(file);
    *exists=ok;
    return ok;
}
static bool matches(const WCHAR *path,const char *expected) {
    char actual[HEX];
    bool exists;
    return fingerprint(path,actual,&exists) && same(actual,expected,HEX);
}
static bool contains_text(const BYTE *data, DWORD size, const char *token) {
    unsigned length=(unsigned)lstrlenA(token);
    if (size<length) return false;
    for (DWORD i=0;i<=size-length;++i)
        if (same((const char *)data+i,token,length)) return true;
    return false;
}
static bool validate_asset(unsigned i, const BYTE *data, DWORD size) {
    if (!size) return false;
    if (i==0) return contains_text(data,size,"SIL OPEN FONT LICENSE");
    if (i!=CSS) return size>=12 && !data[0] && data[1]==1 && !data[2] && !data[3];
    if (!MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,(const char *)data,(int)size,NULL,0))
        return false;
    for (DWORD k=0;k<size;++k) if (!data[k]) return false;
    const char *required[]={"@name Radiation Glass", "@version ", "@param radiation_dots select ",
        "@param radiation_inbox select ", "@param radiation_left select ", "@param radiation_right select "};
    for (unsigned k=0;k<ARRAYSIZE(required);++k) if (!contains_text(data,size,required[k])) return false;
    return !contains_text(data,size,"@import") && !contains_text(data,size,"Radiation:photo");
}
static bool stage_payload(GlassJob *j,unsigned which,const char *expected) {
    if (!join(j->scratch,j->home,L"RadiationGlassBackups") || !plain_dir(j->scratch,true)) return false;
    GUID guid;
    WCHAR key[48];
    if (FAILED(CoCreateGuid(&guid)) || !StringFromGUID2(&guid,key,ARRAYSIZE(key)) ||
        !join(j->backup,j->scratch,key) || !CreateDirectoryW(j->backup,NULL)) return false;
    size_t pos=2+2*DIGESTS;
    for (unsigned i=0;i<ASSETS;++i) {
        size_t start=pos;
        while (pos<j->length && j->data[pos]!='\n') ++pos;
        if (pos==j->length) return false;
        DWORD encoded=(DWORD)(pos-start);
        ++pos;
        Asset *a=&j->assets[i];
        if (!a->change) { if(encoded) return false; continue; }
        if (!encoded || encoded%4 || !join(a->previous,j->backup,i==CSS ? layouts[which] : assets[i]) ||
            lstrlenW(a->previous)+5>CAP) return false;
        lstrcpyW(a->stage,a->previous);
        lstrcatW(a->stage,L".new");
        DWORD size=encoded;
        BYTE *data=HeapAlloc(GetProcessHeap(),0,encoded);
        if (!data) return false;
        char hash[HEX];
        bool ok=CryptStringToBinaryA((const char *)j->data+start,encoded,CRYPT_STRING_BASE64|CRYPT_STRING_STRICT,
                                      data,&size,NULL,NULL) && sha256(data,size,hash) &&
                same(hash,expected+i*HEX,HEX) && validate_asset(i,data,size);
        if (ok) {
            HANDLE file=CreateFileW(a->stage,GENERIC_WRITE,0,NULL,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,NULL);
            ok=file!=INVALID_HANDLE_VALUE;
            if (ok) {
                DWORD written=0;
                ok=WriteFile(file,data,size,&written,NULL) && written==size && FlushFileBuffers(file);
                CloseHandle(file);
            }
        }
        HeapFree(GetProcessHeap(),0,data);
        if (!ok || !matches(a->stage,expected+i*HEX)) return false;
    }
    return pos==j->length;
}

static bool active_job(const GlassJob *j) {
    AcquireSRWLockShared(&glass_lock);
    bool active=glass_live && j->generation==glass_generation;
    ReleaseSRWLockShared(&glass_lock);
    return active;
}

static const char *apply_files(GlassJob *j,unsigned which,const char *expected) {
    if (!stage_payload(j,which,expected)) return "invalid";
    if (!join(j->scratch,j->themes,L"fonts") || !plain_dir(j->scratch,true) ||
        !plain_dir(j->folder,true)) return "failed";
    // Snapshot originals before any replacements. Keep these copies for recovery.
    for (unsigned i=0;i<ASSETS;++i) {
        Asset *a=&j->assets[i];
        if (a->change && a->existed && (!CopyFileW(a->target,a->previous,TRUE) ||
            !matches(a->previous,j->hashes+i*HEX))) return "failed";
    }
    // The CSS timestamp triggers Sunbird's file watcher. Install it last.
    for (unsigned i=0;i<ASSETS;++i) {
        Asset *a=&j->assets[i];
        if (!active_job(j) || !matches(a->target,j->hashes+i*HEX)) goto undo;
        if (!a->change) continue;
        DWORD flags=MOVEFILE_WRITE_THROUGH | (a->existed ? MOVEFILE_REPLACE_EXISTING : 0);
        if (!MoveFileExW(a->stage,a->target,flags)) goto undo;
        a->committed=true;
        if (!matches(a->target,expected+i*HEX)) goto undo;
    }
    if (active_job(j)) return "updated";
undo: ;
    bool restored=true;
    for (int i=CSS;i>=0;--i) {
        Asset *a=&j->assets[i];
        if (!a->committed) continue;
        // Never overwrite another writer's edit during rollback.
        if (!matches(a->target,expected+i*HEX) ||
            !(a->existed ? CopyFileW(a->previous,a->target,FALSE)
                         : MoveFileExW(a->target,a->stage,MOVEFILE_WRITE_THROUGH)) ||
            !matches(a->target,j->hashes+i*HEX)) restored=false;
    }
    return restored ? "failed" : "rollback";
}
static const char *process_job(GlassJob *j) {
    unsigned which=j->data[1]-'0';
    if (!prepare_paths(j,which)) return "unsupported";
    for (unsigned i=0;i<ASSETS;++i)
        if (!fingerprint(j->assets[i].target,j->hashes+i*HEX,&j->assets[i].existed)) return "failed";
    if (!j->assets[CSS].existed) return "unsupported";
    if (j->data[0]=='P') return j->hashes;
    const char *original=(const char *)j->data+2;
    const char *expected=original+DIGESTS;
    if (!same(original,j->hashes,DIGESTS) || !active_job(j)) return "changed";
    for (unsigned i=0;i<ASSETS;++i)
        j->assets[i].change=i==CSS || !same(original+i*HEX,expected+i*HEX,HEX);
    const char *result=apply_files(j,which,expected);
    // Only clean up our own scratch files. Retain every successful backup.
    if (j->backup[0]) {
        for (unsigned i=0;i<ASSETS;++i)
            if (j->assets[i].stage[0]) DeleteFileW(j->assets[i].stage);
        RemoveDirectoryW(j->backup); // succeeds only for an empty directory
    }
    return result;
}
static DWORD WINAPI glass_worker(void *ctx) {
    GlassJob *job=(GlassJob *)ctx;
    const char *result=process_job(job);
    AcquireSRWLockExclusive(&glass_lock);
    if (job->generation==glass_generation) lstrcpyA(glass_result,result);
    glass_busy=false;
    ReleaseSRWLockExclusive(&glass_lock);
    HeapFree(GetProcessHeap(),0,job);
    return 0;
}
static void glass_enable(bool enabled) {
    AcquireSRWLockExclusive(&glass_lock);
    glass_live=enabled;
    ++glass_generation;
    lstrcpyA(glass_result,"idle");
    ReleaseSRWLockExclusive(&glass_lock);
}
// P<layout> reads the local hashes. W<layout> carries two consecutive lists of
// hashes (observed, expected), then seven LF-terminated base64 strings. An empty
// string is allowed only for an unchanged font or notice. No paths from callers.
__declspec(dllexport) void radiation_glass(const uint8_t *arg,size_t length,Reply reply,void *slot) {
    char answer[DIGESTS+1];
    const char *result="invalid";
    AcquireSRWLockExclusive(&glass_lock);
    if (!glass_live) result="stopped";
    else if (command_is(arg,length,"cancel")) {
        ++glass_generation;
        lstrcpyA(glass_result,"idle");
        result="cancelled";
    } else if (command_is(arg,length,"poll")) result=glass_busy ? "pending" : glass_result;
    else if (glass_busy) result="busy";
    else if (arg && length>=2 && length<=MAX_PACKET && arg[1]>='0' && arg[1]<='2' &&
             ((arg[0]=='P' && length==2) || (arg[0]=='W' && length>=2+2*DIGESTS+ASSETS))) {
        result="failed";
        GlassJob *j=HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(GlassJob)+length);
        if (j) {
            j->length=length;
            j->generation=glass_generation;
            for (size_t i=0;i<length;++i) j->data[i]=arg[i];
            glass_busy=QueueUserWorkItem(glass_worker,j,WT_EXECUTEDEFAULT)!=0;
            if (glass_busy) result="pending";
            else HeapFree(GetProcessHeap(),0,j);
        }
    }
    lstrcpyA(answer,result);
    ReleaseSRWLockExclusive(&glass_lock);
    reply(slot,(const uint8_t *)answer,lstrlenA(answer));
}
