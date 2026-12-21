// SPDX-License-Identifier: GPL-3.0-only
#pragma once
// Apply the one-physical-pixel inset without taking focus or leaving maximized mode.
static unsigned attempts;
static HWND last_window;
static RECT last_work;
static const char *fit_window(HWND hwnd) {
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (!hwnd || pid != GetCurrentProcessId() || !IsWindowVisible(hwnd) ||
        IsIconic(hwnd) || !IsZoomed(hwnd)) {
        attempts = 0;
        return "ready";
    }
    MONITORINFO info;
    info.cbSize = sizeof(info);
    RECT bounds;
    if (!GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &info) ||
        !GetWindowRect(hwnd, &bounds)) return "waiting";
    RECT r = info.rcWork;
    if (!EqualRect(&last_work, &r) || last_window != hwnd) {
        last_window = hwnd;
        last_work = r;
        attempts = 0;
    }
    if (r.right - r.left <= 2 || r.bottom - r.top <= 2) return "waiting";
    InflateRect(&r, -1, -1);
    if (EqualRect(&bounds, &r)) {
        attempts = 0;
        return "inset";
    }
    if (attempts >= 3) return "paused";
    if (IsZoomed(hwnd) && !IsIconic(hwnd)) {
        ++attempts;
        SetWindowPos(hwnd, NULL, r.left, r.top, r.right - r.left, r.bottom - r.top,
                     SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS);
    }
    return "adjusting";
}
