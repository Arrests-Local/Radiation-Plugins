// SPDX-License-Identifier: GPL-3.0-only
// Off-screen Win32 controls in this test process only. Never inspect other apps.
#include "RadiationInterface/radiation-interface.c"
typedef int (*Init)(const uint32_t *);
typedef void (*Unload)(void);
typedef void (*Call)(const uint8_t *, size_t, Reply, void *);
// Exercise the production inset calculation against a simulated maximized
// monitor. Keep this harness off-screen and never maximize a user's window.
static bool maximized, minimized;
static RECT bounds_test, work_test, proposed;
static unsigned moves, flags_test;
static void record_move(int x, int y, int width, int height, UINT flags) {
    ++moves;
    proposed = (RECT){x, y, x + width, y + height};
    flags_test = flags;
}
#define GetMonitorInfoW(m,info) ((info)->rcWork = work_test, TRUE)
#define GetWindowRect(w,bounds) (*(bounds) = bounds_test, TRUE)
#define IsZoomed(w) (maximized)
#define IsIconic(w) (minimized)
#define SetWindowPos(w,after,x,y,width,height,flags) record_move(x,y,width,height,flags)
#include "RadiationWindowControls/fit.h"
#undef GetMonitorInfoW
#undef GetWindowRect
#undef IsZoomed
#undef IsIconic
#undef SetWindowPos
static int check_fit(HWND w) {
    work_test = (RECT){-1920,-100,0,940};
    bounds_test = work_test;
    fit_window(w);
    if (moves) return 30;
    maximized = minimized = true;
    fit_window(w);
    if (moves) return 31;
    minimized = false;
    fit_window(w);
    RECT expected = {-1919,-99,-1,939};
    if (moves != 1 || !EqualRect(&proposed, &expected) ||
        flags_test != (SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS)) return 32;
    bounds_test = proposed;
    if (lstrcmpA(fit_window(w),"inset") || moves != 1) return 33;
    bounds_test = work_test;
    for (int i=0; i<6; ++i) fit_window(w);
    if (moves != 4 || lstrcmpA(fit_window(w),"paused")) return 34;
    work_test = (RECT){0,0,3840,2160};
    fit_window(w);
    if (moves != 5 || proposed.right != 3839 || proposed.bottom != 2159) return 35;
    return 0;
}
static HWND fixture, zoom, video, media, forward, browser;
static volatile LONG progress;
static volatile LONG outcome;
static HWND test_button(const WCHAR *name, int y) {
    return CreateWindowW(L"BUTTON",name,WS_CHILD|WS_VISIBLE,0,y,130,22,
                         fixture,NULL,GetModuleHandleW(NULL),NULL);
}
static void answer(void *slot,const uint8_t *arg,size_t length) {
    if (command_is(arg,length,slot)) outcome = 1;
}
static DWORD WINAPI verify(void *unused) {
    Viewer v={0};
    int failed = check_fit(fixture);
    if (failed) return failed;
    progress=10;
    if (FAILED(CoInitializeEx(NULL, COINIT_MULTITHREADED)) || !create_viewer(&v)) return 10;
    progress=11;
    if (image_viewer(&v, fixture)) return 11;
    SetWindowTextW(zoom,L"Zoom In");
    progress=12;
    if (!zoom || !image_viewer(&v, fixture)) return 12;
    SetWindowTextW(video,L"Play");
    progress=13;
    if (!video || image_viewer(&v, fixture)) return 13;
    SetWindowTextW(video,L"Pause");
    progress=14;
    if (image_viewer(&v, fixture)) return 14;
    SetWindowTextW(video,L"Other");
    SetWindowTextW(zoom,L"Reset Zoom");
    progress=15;
    if (!image_viewer(&v, fixture)) return 15;
    SetWindowTextW(media,L"Add to Favorites");
    if (image_viewer(&v, fixture)) return 41; // favorites alone is ambiguous
    SetWindowTextW(forward,L"Forward");
    SetWindowTextW(browser,L"Open in Browser");
    if (!image_viewer(&v, fixture)) return 43;
    SetWindowTextW(zoom,L"Zoom Out");
    SetWindowTextW(media,L"Remove from Favorites");
    if (!image_viewer(&v, fixture)) return 44;
    SetWindowTextW(video,L"Save Video");
    if (image_viewer(&v, fixture)) return 45;
    release_viewer(&v);
    CoUninitialize();
    HMODULE dll=LoadLibraryW(L".\\RadiationWindowControls\\radiation-window-controls.dll");
    progress=16;
    if (!dll) return 16;
    Init init=(Init)GetProcAddress(dll,"sunbird_native_init");
    Unload unload=(Unload)GetProcAddress(dll,"sunbird_native_unload");
    Call call=(Call)GetProcAddress(dll,"radiation_frame");
    uint32_t bad=2, good=1;
    progress=17;
    if (!init || !unload || !call || !init(&bad) || init(&good) || !init(&good)) return 17;
    call((const uint8_t *)"caption+fit",11,answer,"queued");
    progress=18;
    if (!outcome) return 18;
    for (int i=0; i<50 && (GetWindowLongPtrW(fixture,GWL_STYLE)&WS_CAPTION); ++i) Sleep(20);
    progress=19;
    if (GetWindowLongPtrW(fixture,GWL_STYLE)&WS_CAPTION) return 19;
    Sleep(100);
    outcome=0;
    call((const uint8_t *)"fit-status",10,answer,"ready");
    progress=20;
    if (!outcome) return 20;
    unload();
    for (int i=0; i<50 && !(GetWindowLongPtrW(fixture,GWL_STYLE)&WS_CAPTION); ++i) Sleep(20);
    progress=21;
    if ((GetWindowLongPtrW(fixture,GWL_STYLE)&WS_CAPTION)!=WS_CAPTION) return 21;
    progress=22;
    if (init(&good)) return 22;
    unload();
    return 0;
}
void entry(void) {
    WNDCLASSW wc={0};
    wc.hInstance=GetModuleHandleW(NULL);
    wc.lpfnWndProc=DefWindowProcW;
    wc.lpszClassName=L"Zed::Window";
    if (!RegisterClassW(&wc)) ExitProcess(1);
    fixture=CreateWindowExW(WS_EX_NOACTIVATE,wc.lpszClassName,L"Fixture",WS_OVERLAPPEDWINDOW,
                            -30000,-30000,260,220,NULL,NULL,wc.hInstance,NULL);
    if (!fixture || !(media=test_button(L"Save Image",5)) || !test_button(L"Close",30)) ExitProcess(2);
    zoom = test_button(L"Other",55);
    video = test_button(L"Other",80);
    forward = test_button(L"Other",105);
    browser = test_button(L"Other",130);
    if (!forward || !browser) ExitProcess(42);
    ShowWindow(fixture,SW_SHOWNOACTIVATE);
    HANDLE thread=CreateThread(NULL,0,verify,NULL,0,NULL);
    if (!thread) ExitProcess(3);
    MSG msg;
    DWORD end=GetTickCount()+15000;
    while (MsgWaitForMultipleObjects(1,&thread,FALSE,50,QS_ALLINPUT)!=WAIT_OBJECT_0) {
        if ((LONG)(GetTickCount()-end)>0) ExitProcess(100+progress);
        for (int i = 0; i < 100 && PeekMessageW(&msg,NULL,0,0,PM_REMOVE); ++i) DispatchMessageW(&msg);
    }
    DWORD code;
    GetExitCodeThread(thread,&code);
    DestroyWindow(fixture);
    ExitProcess(code);
}
