// SPDX-License-Identifier: GPL-3.0-only
// Read-only viewer detection. All Windows accessibility work stays on the MTA thread.
#define COBJMACROS
#define INITGUID
#include <windows.h>
#include <ole2.h>
#include <uiautomationclient.h>
#include "../window-api.h"
#include "glass-update.h"

typedef struct {
    IUIAutomation *uia;
    IUIAutomationCondition *button, *zoom;
    IUIAutomationTreeWalker *walker;
} Viewer;

#define RELEASE(p) do { if (p) (p)->lpVtbl->Release(p); } while (0)
static void release_viewer(Viewer *v) {
    RELEASE(v->walker);
    RELEASE(v->zoom);
    RELEASE(v->button);
    RELEASE(v->uia);
}

static bool create_viewer(Viewer *v) {
    if (FAILED(CoCreateInstance(&CLSID_CUIAutomation, NULL, CLSCTX_INPROC_SERVER,
            &IID_IUIAutomation, (void **)&v->uia))) return false;
    VARIANT value;
    VariantInit(&value);
    V_VT(&value) = VT_I4;
    V_I4(&value) = UIA_ButtonControlTypeId;
    if (FAILED(IUIAutomation_CreatePropertyCondition(v->uia, UIA_ControlTypePropertyId, value, &v->button)))
        return false;
    // Attached files and embedded images share the zoom controls. Embedded
    // media can have a favorites button in place of the download button.
    const WCHAR *names[]={L"Zoom In",L"Zoom Out",L"Reset Zoom"};
    IUIAutomationCondition *items[3]={0}, *any=NULL;
    HRESULT hr=S_OK;
    V_VT(&value) = VT_BSTR;
    for (unsigned i=0; i<ARRAYSIZE(names); ++i) {
        V_BSTR(&value)=SysAllocString(names[i]);
        if (!V_BSTR(&value)) { hr=E_OUTOFMEMORY; break; }
        hr=IUIAutomation_CreatePropertyCondition(v->uia,UIA_NamePropertyId,value,&items[i]);
        SysFreeString(V_BSTR(&value));
        if (FAILED(hr)) break;
    }
    if (SUCCEEDED(hr))
        hr=IUIAutomation_CreateOrConditionFromNativeArray(v->uia,items,ARRAYSIZE(items),&any);
    for (unsigned i=0; i<ARRAYSIZE(items); ++i) RELEASE(items[i]);
    if (SUCCEEDED(hr)) hr=IUIAutomation_CreateAndCondition(v->uia,v->button,any,&v->zoom);
    RELEASE(any);
    return SUCCEEDED(hr) && SUCCEEDED(IUIAutomation_get_ControlViewWalker(v->uia, &v->walker));
}

static bool workspace(HWND w) {
    DWORD pid = 0;
    WCHAR cls[32];
    return w && GetWindowThreadProcessId(w, &pid) && pid == GetCurrentProcessId() &&
           !GetWindow(w, GW_OWNER) && IsWindowVisible(w) && !IsIconic(w) &&
           GetClassNameW(w, cls, ARRAYSIZE(cls)) && !lstrcmpW(cls, L"Zed::Window");
}

static bool image_viewer(Viewer *v, HWND hwnd) {
    IUIAutomationElement *root = NULL, *anchor = NULL, *bar = NULL;
    IUIAutomationElementArray *buttons = NULL;
    bool zoom = false, close = false, video = false, image = false;
    bool download=false, favorite=false, forward=false, browser=false;
    int count = 0;
    if (!workspace(hwnd) ||
        FAILED(IUIAutomation_ElementFromHandle(v->uia, hwnd, &root)) || !root ||
        FAILED(IUIAutomationElement_FindFirst(root, TreeScope_Descendants, v->zoom, &anchor)) || !anchor ||
        FAILED(IUIAutomationTreeWalker_GetParentElement(v->walker, anchor, &bar)) || !bar ||
        FAILED(IUIAutomationElement_FindAll(bar, TreeScope_Children, v->button, &buttons)) || !buttons ||
        FAILED(IUIAutomationElementArray_get_Length(buttons, &count)) || count > 32) goto cleanup;

    // Only read button labels in the matching toolbar. The native window's
    // close button cannot substitute for the viewer's own close action.
    for (int i = 0; i < count; ++i) {
        IUIAutomationElement *b = NULL;
        BSTR name = NULL;
        if (FAILED(IUIAutomationElementArray_GetElement(buttons, i, &b)) || !b) goto cleanup;
        if (SUCCEEDED(IUIAutomationElement_get_CurrentName(b, &name)) && name) {
            if (!lstrcmpW(name,L"Zoom In") || !lstrcmpW(name,L"Zoom Out") ||
                !lstrcmpW(name,L"Reset Zoom")) zoom = true;
            if (!lstrcmpW(name,L"Save Image")) download=true;
            if (!lstrcmpW(name,L"Add to Favorites") || !lstrcmpW(name,L"Remove from Favorites")) favorite=true;
            if (!lstrcmpW(name,L"Forward")) forward=true;
            if (!lstrcmpW(name,L"Open in Browser")) browser=true;
            if (!lstrcmpW(name,L"Save Video") || !lstrcmpW(name,L"Play") ||
                !lstrcmpW(name,L"Pause")) video = true;
            if (!lstrcmpW(name,L"Close")) {
                BSTR id = NULL;
                if (SUCCEEDED(IUIAutomationElement_get_CurrentAutomationId(b, &id)) &&
                    (!id || lstrcmpW(id,L"win-close"))) close = true;
                SysFreeString(id);
            }
        }
        SysFreeString(name);
        RELEASE(b);
    }
    image = zoom && close && !video && (download || (favorite && forward && browser));
cleanup:
    RELEASE(buttons);
    RELEASE(bar);
    RELEASE(anchor);
    RELEASE(root);
    return image;
}

static SRWLOCK lock = SRWLOCK_INIT;
static HANDLE wake;
static bool loaded, running;
static unsigned epoch;
static const char *status = "off";
static void report(unsigned session, const char *next) {
    AcquireSRWLockExclusive(&lock);
    if (session == epoch && running) status = next;
    ReleaseSRWLockExclusive(&lock);
}

static DWORD WINAPI worker(void *event) {
    DWORD delay = INFINITE;
    for (;;) {
        if (WaitForSingleObject(event, delay) == WAIT_FAILED) return 1;
        AcquireSRWLockShared(&lock);
        bool start = running;
        unsigned session = epoch;
        ReleaseSRWLockShared(&lock);
        delay = INFINITE;
        if (!start) continue;
        bool com = SUCCEEDED(CoInitializeEx(NULL, COINIT_MULTITHREADED));
        Viewer v = {0};
        if (com && create_viewer(&v)) {
            HWND last_image = NULL;
            for (;;) {
                HWND front = GetForegroundWindow();
                bool foreground = workspace(front);
                HWND target = foreground ? front : last_image;
                bool image = target && image_viewer(&v, target);
                last_image = image ? target : NULL;
                report(session, image ? "image" : "normal");
                if (WaitForSingleObject(event, foreground ? 55 : 250) != WAIT_TIMEOUT) {
                    delay = 0;
                    break;
                }
            }
        } else {
            report(session, "unavailable");
            delay = 5000;
        }
        release_viewer(&v);
        if (com) CoUninitialize();
    }
}

__declspec(dllexport) int sunbird_native_init(const uint32_t *version) {
    if (!version || *version != 1) return 1;
    AcquireSRWLockExclusive(&lock);
    if (!wake) {
        wake = CreateEventW(NULL, FALSE, FALSE, NULL);
        if (wake) {
            HANDLE thread = CreateThread(NULL, 0, worker, wake, 0, NULL);
            if (thread) CloseHandle(thread);
            else { CloseHandle(wake); wake = NULL; }
        }
    }
    bool ready = wake && !loaded;
    if (ready) { loaded = true; glass_enable(true); }
    ReleaseSRWLockExclusive(&lock);
    return ready ? 0 : 1;
}

static void watch(bool next) {
    if (running == next) return;
    ++epoch;
    running = next;
    status = running ? "starting" : "off";
    SetEvent(wake);
}

__declspec(dllexport) void sunbird_native_unload(void) {
    AcquireSRWLockExclusive(&lock);
    loaded = false;
    glass_enable(false);
    watch(false);
    ReleaseSRWLockExclusive(&lock);
}

__declspec(dllexport) void radiation_viewer(const uint8_t *arg, size_t length, Reply reply, void *slot) {
    const char *result = "unknown";
    AcquireSRWLockExclusive(&lock);
    if (!loaded) result = "stopped";
    else if (command_is(arg, length, "start")) { watch(true); result = status; }
    else if (command_is(arg, length, "stop")) { watch(false); result = status; }
    else if (command_is(arg, length, "state")) result = status;
    ReleaseSRWLockExclusive(&lock);
    reply(slot, (const uint8_t *)result, lstrlenA(result));
}
