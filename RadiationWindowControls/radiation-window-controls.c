// SPDX-License-Identifier: GPL-3.0-only
#define _WIN32_WINNT 0x0A00
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdbool.h>
#include <stdint.h>

#include "../window-api.h"

struct WindowSearch {
    DWORD process_id;
    HWND hwnd;
    bool ambiguous;
};

static const wchar_t frame_property[] = L"ManicWindowControls.PreviewFrame";
static struct {
    HWND hwnd;
    LONG_PTR mask;
    LONG_PTR original_bits;
} frame;

static BOOL CALLBACK find_workspace(HWND hwnd, LPARAM argument) {
    struct WindowSearch *search = (struct WindowSearch *)argument;
    DWORD process_id = 0;
    GetWindowThreadProcessId(hwnd, &process_id);
    if (process_id != search->process_id || !IsWindowVisible(hwnd) ||
        GetWindow(hwnd, GW_OWNER) || (GetWindowLongPtrW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW)) {
        return TRUE;
    }

    wchar_t class_name[32];
    const LONG_PTR required = WS_CAPTION | WS_THICKFRAME | WS_SYSMENU;
    if ((GetWindowLongPtrW(hwnd, GWL_STYLE) & required) != required ||
        !GetClassNameW(hwnd, class_name, ARRAYSIZE(class_name)) ||
        lstrcmpW(class_name, L"Zed::Window") != 0) {
        return TRUE;
    }
    if (search->hwnd) {
        search->ambiguous = true;
        return FALSE;
    }
    search->hwnd = hwnd;
    return TRUE;
}

static bool refresh_frame(HWND hwnd) {
    return SetWindowPos(hwnd, NULL, 0, 0, 0, 0,
                       SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE |
                       SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS) != 0;
}

static bool change_style(HWND hwnd, LONG_PTR style, LONG_PTR *previous) {
    SetLastError(ERROR_SUCCESS);
    *previous = SetWindowLongPtrW(hwnd, GWL_STYLE, style);
    return *previous != 0 || GetLastError() == ERROR_SUCCESS;
}

static bool owns_frame(void) {
    return frame.hwnd && GetPropW(frame.hwnd, frame_property) == (HANDLE)&frame;
}

static bool restore_frame(void) {
    if (!owns_frame()) {
        frame.hwnd = NULL;
        return true;
    }
    const LONG_PTR style = GetWindowLongPtrW(frame.hwnd, GWL_STYLE);
    const LONG_PTR restored = (style & ~frame.mask) | frame.original_bits;
    LONG_PTR previous;
    if (!change_style(frame.hwnd, restored, &previous) || !refresh_frame(frame.hwnd)) {
        return false;
    }
    RemovePropW(frame.hwnd, frame_property);
    frame.hwnd = NULL;
    return true;
}

static const char *apply_frame(LONG_PTR mask) {
    if (owns_frame() && frame.mask == mask &&
        !(GetWindowLongPtrW(frame.hwnd, GWL_STYLE) & mask)) {
        return "applied";
    }
    if (!restore_frame()) return "Could not restore the Windows frame.";
    if (!mask) return "restored";

    struct WindowSearch search = { .process_id = GetCurrentProcessId() };
    EnumWindows(find_workspace, (LPARAM)&search);
    if (search.ambiguous) return "More than one Discord workspace is open.";
    if (!search.hwnd) return "waiting";

    HWND hwnd = search.hwnd;
    const LONG_PTR style = GetWindowLongPtrW(hwnd, GWL_STYLE);
    if (GetPropW(hwnd, frame_property) || !(style & mask) || !SetPropW(hwnd, frame_property, (HANDLE)&frame)) {
        return "Could not track the Windows frame.";
    }
    LONG_PTR previous;
    if (!change_style(hwnd, style & ~mask, &previous)) {
        RemovePropW(hwnd, frame_property);
        return "Windows rejected the caption change.";
    }
    frame.hwnd = hwnd;
    frame.mask = mask;
    frame.original_bits = previous & mask;

    if (!refresh_frame(hwnd)) {
        return restore_frame() ? "Windows could not refresh the caption." :
                                 "Could not restore the Windows frame.";
    }
    return "applied";
}

#include "fit.h"

// Sunbird retains loaded DLLs. A single worker sleeps between sessions. Never
// wait on the UI thread or hold this lock while Windows delivers frame messages.
static SRWLOCK lock = SRWLOCK_INIT;
static HANDLE wake;
static bool loaded, fit;
static LONG_PTR requested;
static const char *result = "restored";
static const char *fit_result = "off";

static DWORD WINAPI worker(void *event) {
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    DWORD wait = INFINITE;
    for (;;) {
        if (WaitForSingleObject(event, wait) == WAIT_FAILED) return 1;
        AcquireSRWLockShared(&lock);
        LONG_PTR mask = requested;
        bool enable_fit = fit;
        ReleaseSRWLockShared(&lock);
        const char *state = apply_frame(mask);
        const char *adjust = "off";
        wait = mask ? 2000 : INFINITE;
        if (enable_fit) {
            HWND target = owns_frame() ? frame.hwnd : NULL;
            if (!mask && !target) {
                struct WindowSearch search = { .process_id = GetCurrentProcessId() };
                EnumWindows(find_workspace, (LPARAM)&search);
                if (!search.ambiguous) target = search.hwnd;
            }
            adjust = target ? fit_window(target) : "waiting";
            wait = !target ? 1500 : attempts ? 450 : 250;
        } else attempts = 0;
        AcquireSRWLockExclusive(&lock);
        if (requested == mask && enable_fit == fit) {
            result = state;
            fit_result = adjust;
        }
        ReleaseSRWLockExclusive(&lock);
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
    if (ready) loaded = true;
    ReleaseSRWLockExclusive(&lock);
    return ready ? 0 : 1;
}

__declspec(dllexport) void sunbird_native_unload(void) {
    AcquireSRWLockExclusive(&lock);
    loaded = fit = false;
    requested = 0;
    if (wake) SetEvent(wake);
    ReleaseSRWLockExclusive(&lock);
}

__declspec(dllexport) void radiation_frame(const uint8_t *arg, size_t length, Reply reply, void *slot) {
    const char *state = "unknown";
    AcquireSRWLockExclusive(&lock);
    if (!loaded) state = "stopped";
    else if (command_is(arg, length, "status")) state = result;
    else if (command_is(arg, length, "fit-status")) state = fit_result;
    else {
        LONG_PTR mask = 0;
        bool enable = length > 4 && command_is(arg + length - 4, 4, "+fit");
        if (enable) length -= 4;
        if (command_is(arg, length, "buttons")) mask = WS_SYSMENU;
        else if (command_is(arg, length, "caption")) mask = WS_CAPTION;
        else if (!command_is(arg, length, "off")) goto done;
        requested = mask;
        fit = enable;
        result = "busy";
        SetEvent(wake);
        state = "queued";
    }
done:
    ReleaseSRWLockExclusive(&lock);
    reply(slot, (const uint8_t *)state, lstrlenA(state));
}
