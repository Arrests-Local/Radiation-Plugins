// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
typedef void (*Reply)(void *slot, const uint8_t *bytes, size_t length);
static bool command_is(const uint8_t *arg, size_t length, const char *command) {
    if (!arg) return false;
    for (size_t i = 0; i < length; ++i) {
        if (!command[i] || arg[i] != (uint8_t)command[i]) return false;
    }
    return !command[length];
}

BOOL WINAPI DllMain(HINSTANCE instance, DWORD reason, LPVOID reserved) {
    (void)instance; (void)reason; (void)reserved;
    return TRUE;
}
