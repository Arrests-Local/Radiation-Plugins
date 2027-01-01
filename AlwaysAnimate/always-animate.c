// SPDX-License-Identifier: GPL-3.0-only
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <string.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stddef.h>

// Initial fields of Sunbird's version 1 native API.
typedef struct {
    uint32_t version;
    uintptr_t context;
    void (*log)(uintptr_t, uint32_t, const char *, size_t);
    int32_t (*hook)(uintptr_t, void *, void *, void **);
} SunbirdApi;

typedef const unsigned char *Bytes;
typedef void *(*Avatar)(void *, Bytes, uint64_t, Bytes, size_t, Bytes, size_t, Bytes);
typedef void *(*Picture)(void *, Bytes, uint64_t, Bytes, size_t, Bytes);
typedef void *(*ImagePlayback)(void *, uint8_t);
typedef uint8_t (*RailAnimationSource)(void *, void *, void *);

enum { NANOSECONDS = 1000000000, FRAME_LIMIT = 4096, CLOCK_COUNT = 32 };
typedef struct {
    uint64_t seconds;
    uint32_t nanos, reserved;
    uint8_t render_frame;
} PaintTime;
typedef struct { uint64_t image, seconds; uint32_t nanos; } Frame;
typedef struct { size_t capacity; const Frame *frames; size_t count; } Frames;
typedef struct { size_t index; uint64_t seconds; uint32_t nanos; } FrameChoice;
typedef enum { SERVER_ICON, SERVER_BANNER } ServerSurface;
typedef void *(*DrawAnimation)(void *, Bytes, uint32_t, void *, void *);
typedef PaintTime *(*ReadPaintTime)(PaintTime *, void *);
typedef FrameChoice *(*ChooseFrame)(FrameChoice *, size_t, uint64_t, uint32_t,
                                   uint64_t, uint32_t, size_t, const Frames *);

_Static_assert(offsetof(PaintTime, render_frame) == 16 && sizeof(PaintTime) == 24, "Phoenix paint time");
_Static_assert(sizeof(Frame) == 24 && sizeof(Frames) == 24 && sizeof(FrameChoice) == 24,
               "Phoenix decoded animation");

typedef struct {
    uint64_t guild;
    ServerSurface surface;
    uint64_t now;
} ServerPaint;

typedef struct {
    uint64_t guild, epoch, last_used;
    uint64_t period[2];
} ServerClock;

static ServerClock clocks[CLOCK_COUNT];
static SRWLOCK clocks_lock = SRWLOCK_INIT;
static DWORD paint_slot = TLS_OUT_OF_INDEXES;
static ReadPaintTime read_paint_time;
static SunbirdApi clock_api;
static _Atomic(void *) draw_animation_original, choose_frame_original;
static uintptr_t server_animation_draw_return, decoded_frame_return;
static _Atomic(void *) avatar_original, user_banner_original, group_icon_original;
static _Atomic(void *) image_playback_original;
static _Atomic(void *) rail_animation_source_original;
static uintptr_t server_banner_playback_return;
static uintptr_t server_icon_playback_return;
static uintptr_t server_icon_source_return;

enum { PICTURE_OPTIONS_SIZE = 12, ANIMATION_ALLOWED = 8 };

static Bytes animation_options(Bytes options, unsigned char copy[PICTURE_OPTIONS_SIZE]) {
    if (!options) return NULL;
    memcpy(copy, options, PICTURE_OPTIONS_SIZE);
    copy[ANIMATION_ALLOWED] = 1;
    return copy;
}

static void *avatar(void *out, Bytes config, uint64_t user, Bytes hash, size_t len,
                    Bytes discriminator, size_t discriminator_len, Bytes options) {
    _Alignas(4) unsigned char copy[PICTURE_OPTIONS_SIZE];
    Avatar original = (Avatar)atomic_load_explicit(&avatar_original, memory_order_acquire);
    return original(out, config, user, hash, len, discriminator, discriminator_len,
                    animation_options(options, copy));
}

static void *user_banner(void *out, Bytes config, uint64_t user, Bytes hash,
                         size_t len, Bytes options) {
    _Alignas(4) unsigned char copy[PICTURE_OPTIONS_SIZE];
    Picture original = (Picture)atomic_load_explicit(&user_banner_original, memory_order_acquire);
    return original(out, config, user, hash, len, animation_options(options, copy));
}

static void *group_icon(void *out, Bytes config, uint64_t channel, Bytes hash,
                         size_t len, Bytes options) {
    _Alignas(4) unsigned char copy[PICTURE_OPTIONS_SIZE];
    Picture original = (Picture)atomic_load_explicit(&group_icon_original, memory_order_acquire);
    return original(out, config, channel, hash, len, animation_options(options, copy));
}

// Mode 2 retains the native animated player and selects its non-hover path.
static uint8_t playback_mode(uintptr_t caller, uint8_t mode) {
    return (caller == server_banner_playback_return || caller == server_icon_playback_return)
        ? 2 : mode;
}

static void *image_playback(void *image, uint8_t mode) {
    ImagePlayback original = (ImagePlayback)atomic_load_explicit(&image_playback_original, memory_order_acquire);
    return original(image, playback_mode((uintptr_t)__builtin_return_address(0), mode));
}

static uint8_t request_rail_animation(uintptr_t caller, uint8_t original) {
    return caller == server_icon_source_return ? 1 : original;
}

// The rail normally prepares the alternate URL only for an active hover target.
// The original still records view state, and Phoenix checks whether the icon animates.
static uint8_t rail_animation_source(void *key, void *window, void *context) {
    RailAnimationSource original = (RailAnimationSource)atomic_load_explicit(
        &rail_animation_source_original, memory_order_acquire);
    uint8_t requested = original(key, window, context);
    return request_rail_animation((uintptr_t)__builtin_return_address(0), requested);
}

// Phoenix's asset key begins with its compact string. Remote URLs use the
// borrowed or refcounted representation, with their length stored separately.
static bool server_asset(Bytes key, ServerPaint *paint) {
    if (key[0] != 24 && key[0] != 25) return false;
    Bytes url;
    size_t length;
    memcpy(&url, key + 8, sizeof(url));
    memcpy(&length, key + 16, sizeof(length));
    if (!url || length < 30 || length > 4096) return false;
    if (key[0] == 25) url += 16;

    static const char *const cdn[] = {
        "https://cdn.discordapp.com", "https://media.discordapp.net",
    };
    const unsigned char *end = url + length;
    Bytes path = NULL;
    for (size_t i = 0; i < sizeof(cdn) / sizeof(*cdn); i++) {
        size_t prefix = strlen(cdn[i]);
        if (length >= prefix + 10 && !memcmp(url, cdn[i], prefix)) {
            path = url + prefix;
            break;
        }
    }
    if (!path) return false;
    if (!memcmp(path, "/icons/", 7)) {
        paint->surface = SERVER_ICON;
        path += 7;
    } else if (!memcmp(path, "/banners/", 9)) {
        paint->surface = SERVER_BANNER;
        path += 9;
    } else {
        return false;
    }

    uint64_t guild = 0;
    while (path < end && *path >= '0' && *path <= '9') {
        uint64_t digit = *path++ - '0';
        if (guild > (UINT64_MAX - digit) / 10) return false;
        guild = guild * 10 + digit;
    }
    if (!guild || end - path < 2 || *path != '/') return false;
    paint->guild = guild;
    return true;
}

static void *draw_animation(void *out, Bytes key, uint32_t mode, void *window, void *context) {
    DrawAnimation original = (DrawAnimation)atomic_load_explicit(&draw_animation_original,
                                                                memory_order_acquire);
    ServerPaint paint;
    if ((uintptr_t)__builtin_return_address(0) != server_animation_draw_return ||
        !server_asset(key, &paint)) {
        return original(out, key, mode, window, context);
    }

    PaintTime time;
    read_paint_time(&time, context);
    if (time.nanos >= NANOSECONDS || time.seconds > (UINT64_MAX - time.nanos) / NANOSECONDS) {
        return original(out, key, mode, window, context);
    }
    paint.now = time.seconds * NANOSECONDS + time.nanos;
    void *previous = TlsGetValue(paint_slot);
    if (!TlsSetValue(paint_slot, &paint)) return original(out, key, mode, window, context);
    void *result = original(out, key, mode, window, context);
    TlsSetValue(paint_slot, previous);
    return result;
}

// Each guild has one epoch. An icon can animate on its own until a matching
// banner is ready. A view that next appears joins its guild's current phase.
static bool server_phase(const ServerPaint *paint, uint64_t period, uint64_t *phase) {
    AcquireSRWLockExclusive(&clocks_lock);
    ServerClock *clock = &clocks[0];
    for (size_t i = 0; i < CLOCK_COUNT; i++) {
        if (clocks[i].guild == paint->guild) {
            clock = &clocks[i];
            break;
        }
        if (!clocks[i].guild || clocks[i].last_used < clock->last_used) clock = &clocks[i];
    }
    if (clock->guild != paint->guild) *clock = (ServerClock){.guild = paint->guild};
    clock->last_used = paint->now;
    bool changed = clock->period[paint->surface] != period;
    if (changed) {
        clock->epoch = paint->now;
        clock->period[paint->surface] = period;
    }
    bool paired = clock->period[SERVER_ICON] == clock->period[SERVER_BANNER];
    bool compared = changed && clock->period[SERVER_ICON] && clock->period[SERVER_BANNER];
    uint64_t elapsed = paint->now >= clock->epoch ? paint->now - clock->epoch : 0;
    ReleaseSRWLockExclusive(&clocks_lock);
    if (compared) {
        static const char matched[] = "AlwaysAnimate synchronized a server icon and banner.";
        static const char mismatch[] = "AlwaysAnimate found different decoded icon and banner loop lengths.";
        clock_api.log(clock_api.context, 2, paired ? matched : mismatch,
                      (paired ? sizeof(matched) : sizeof(mismatch)) - 1);
    }
    if (paired) *phase = elapsed % period;
    return paired;
}

static uint64_t frame_duration(const Frame *frame) {
    if (frame->nanos >= NANOSECONDS || frame->seconds > (UINT64_MAX - frame->nanos) / NANOSECONDS) {
        return 0;
    }
    return frame->seconds * NANOSECONDS + frame->nanos;
}

static bool synced_frame(FrameChoice *out, const ServerPaint *paint, size_t count, const Frames *decoded) {
    if (!decoded || count < 2 || count > FRAME_LIMIT || decoded->count != count ||
        decoded->capacity < count || !decoded->frames) return false;
    uint64_t period = 0;
    for (size_t i = 0; i < count; i++) {
        uint64_t delay = frame_duration(&decoded->frames[i]);
        if (!delay || UINT64_MAX - period < delay) return false;
        period += delay;
    }
    uint64_t phase;
    if (!server_phase(paint, period, &phase)) return false;

    uint64_t start = 0;
    size_t index = 0;
    for (; index < count - 1; index++) {
        uint64_t next = start + frame_duration(&decoded->frames[index]);
        if (phase < next) break;
        start = next;
    }
    uint64_t frame_start = paint->now - (phase - start);
    *out = (FrameChoice){index, frame_start / NANOSECONDS, frame_start % NANOSECONDS};
    return true;
}

static FrameChoice *choose_frame(FrameChoice *out, size_t index, uint64_t start_seconds,
                                uint32_t start_nanos, uint64_t target_seconds, uint32_t target_nanos,
                                size_t count, const Frames *decoded) {
    ChooseFrame original = (ChooseFrame)atomic_load_explicit(&choose_frame_original, memory_order_acquire);
    if ((uintptr_t)__builtin_return_address(0) == decoded_frame_return) {
        const ServerPaint *paint = TlsGetValue(paint_slot);
        if (paint && synced_frame(out, paint, count, decoded)) return out;
    }
    return original(out, index, start_seconds, start_nanos, target_seconds, target_nanos, count, decoded);
}

typedef enum { BUILD_100825, BUILD_101321, BUILD_101652, BUILD_102170, BUILD_COUNT } PhoenixBuild;

static const struct {
    uint32_t rva[BUILD_COUNT];
    const char *entry;
    const char *updated_entry;
    const char *entry_101652;
    const char *entry_102170;
    void *detour;
    _Atomic(void *) *original;
} pictures[] = {
    {{0x0ca94117, 0x0c855b61, 0x0dd5b273, 0x0f3e6aa7},
     "\x55\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x53\x48\x81\xec\xa8\x00\x00\x00\x48\x8d\xac\x24\x80",
     NULL, NULL,
     NULL,
     (void *)avatar, &avatar_original},
    {{0x0ca942bc, 0x0c855d06, 0x0dd5b418, 0x0f3e6c4c},
     "\x55\x41\x57\x41\x56\x56\x57\x53\x48\x81\xec\xc8\x00\x00\x00\x48\x8d\xac\x24\x80\x00\x00\x00\x48",
     NULL, NULL,
     NULL,
     (void *)user_banner, &user_banner_original},
    {{0x0ca9445b, 0x0c855ea5, 0x0dd5b5b7, 0x0f3e6deb},
     "\x55\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x53\x48\x81\xec\xc8\x00\x00\x00\x48\x8d\xac\x24\x80",
     NULL, NULL,
     NULL,
     (void *)group_icon, &group_icon_original},
    {{0x0972d390, 0x097c4760, 0x0a32d7b0, 0x0b289650},
     "\x55\x53\x48\x83\xec\x38\x48\x8d\x6c\x24\x30\x48\xc7\x45\x00\xfe\xff\xff\xff\x88\xd3\x48\x89\x4d",
     NULL, NULL,
     NULL,
     (void *)image_playback, &image_playback_original},
    {{0x097d4450, 0x095bc1b0, 0x0a1341c0, 0x0b72f980},
     "\x48\x83\xec\x28\x49\x89\xc9\x8b\x8a\xa0\x36\x00\x00\x8b\x92\xa4\x36\x00\x00\xe8\xe8\x3c\xec\xff",
     "\x48\x83\xec\x28\x49\x89\xc9\x8b\x8a\x80\x37\x00\x00\x8b\x92\x84\x37\x00\x00\xe8\xe8\x2c\xed\xff",
     "\x48\x83\xec\x28\x49\x89\xc9\x8b\x8a\x80\x37\x00\x00\x8b\x92\x84\x37\x00\x00\xe8\xc8\xfe\xec\xff",
     "\x48\x83\xec\x28\x49\x89\xc9\x8b\x8a\x58\x39\x00\x00\x8b\x92\x5c\x39\x00\x00\xe8\xf8\x81\xeb\xff",
     (void *)rail_animation_source, &rail_animation_source_original},
    {{0x0cd983d8, 0x0ad23fed, 0x0b200a55, 0x0d2d1b9f},
     "\x55\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x53\x48\x81\xec\x68\x06\x00\x00\x48\x8d\xac\x24\x80",
     "\x55\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x53\x48\x81\xec\x58\x06\x00\x00\x48\x8d\xac\x24\x80",
     "\x55\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x53\x48\x81\xec\xc8\x06\x00\x00\x48\x8d\xac\x24\x80",
     "\x55\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x53\x48\x81\xec\xd8\x06\x00\x00\x48\x8d\xac\x24\x80",
     (void *)draw_animation, &draw_animation_original},
    {{0x0cd4846e, 0x0acd2b2a, 0x0b19ecf2, 0x0d26f77b},
     "\x41\x57\x41\x56\x41\x55\x41\x54\x56\x57\x55\x53\x48\x83\xec\x68\x44\x89\xcd\x4d\x89\xc7\x48\x89",
     NULL, NULL,
     NULL,
     (void *)choose_frame, &choose_frame_original},
};

typedef struct {
    uint32_t rva;
    unsigned char bytes[5];
} CallSite;

static const struct {
    CallSite sites[BUILD_COUNT];
    uintptr_t *return_address;
} animation_calls[] = {
    {{{0x040dc837, {0xe8, 0x54, 0x0b, 0x65, 0x05}},
      {0x0403128f, {0xe8, 0xcc, 0x34, 0x79, 0x05}},
      {0x045557c8, {0xe8, 0xe3, 0x7f, 0xdd, 0x05}},
      {0x03c6d01b, {0xe8, 0x30, 0xc6, 0x61, 0x07}}}, &server_banner_playback_return},
    {{{0x02bfa684, {0xe8, 0x07, 0x2d, 0xb3, 0x06}},
      {0x02a640b3, {0xe8, 0xa8, 0x06, 0xd6, 0x06}},
      {0x02ddcaa4, {0xe8, 0x07, 0x0d, 0x55, 0x07}},
      {0x026b0e9e, {0xe8, 0xad, 0x87, 0xbd, 0x08}}}, &server_icon_playback_return},
    {{{0x02bfa478, {0xe8, 0xd3, 0x9f, 0xbd, 0x06}},
      {0x02a63ea7, {0xe8, 0x04, 0x83, 0xb5, 0x06}},
      {0x02ddc88e, {0xe8, 0x2d, 0x79, 0x35, 0x07}},
      {0x026b0c9a, {0xe8, 0xe1, 0xec, 0x07, 0x09}}}, &server_icon_source_return},
    {{{0x0cd62991, {0xe8, 0x42, 0x5a, 0x03, 0x00}},
      {0x0acefcf5, {0xe8, 0xf3, 0x42, 0x03, 0x00}},
      {0x0b1c10cb, {0xe8, 0x85, 0xf9, 0x03, 0x00}},
      {0x0d28f771, {0xe8, 0x29, 0x24, 0x04, 0x00}}}, &server_animation_draw_return},
    {{{0x0cd98ade, {0xe8, 0x8b, 0xf9, 0xfa, 0xff}},
      {0x0ad24701, {0xe8, 0x24, 0xe4, 0xfa, 0xff}},
      {0x0b201464, {0xe8, 0x89, 0xd8, 0xf9, 0xff}},
      {0x0d2d2575, {0xe8, 0x01, 0xd2, 0xf9, 0xff}}}, &decoded_frame_return},
};

static const struct {
    uint32_t timestamp, size, checksum, paint_rva;
    char paint_entry[25];
} builds[BUILD_COUNT] = {
    [BUILD_100825] = {0x41eb6d15, 0x1e0c2000, 0x1e0bad1e, 0x0cd95109,
        "\x56\x57\x48\x83\xec\x28\x48\x89\xd7\x48\x89\xce\x48\x89\xd1\xe8\xbd\x35\xe0\xff\x48\x85\xc0\x74"},
    [BUILD_101321] = {0x8ba1fa0c, 0x1df38000, 0x1df2e928, 0x0ad20549,
        "\x56\x57\x48\x83\xec\x28\x48\x89\xd7\x48\x89\xce\x48\x89\xd1\xe8\x08\x59\xc8\x00\x48\x85\xc0\x74"},
    [BUILD_101652] = {0x72ee2e38, 0x1fe42000, 0x1fe3e97c, 0x0b1fbf63,
        "\x56\x57\x48\x83\xec\x28\x48\x89\xd7\x48\x89\xce\x48\x89\xd1\xe8\xf0\x9b\x7f\x01\x48\x85\xc0\x74"},
    [BUILD_102170] = {0xcd130163, 0x21f0d000, 0x21f0b8cc, 0x0d2cc830,
        "\x56\x57\x48\x83\xec\x28\x48\x89\xd7\x48\x89\xce\x48\x89\xd1\xe8\x34\x7c\x7a\x01\x48\x85\xc0\x74"},
};

static PhoenixBuild supported_build(Bytes image) {
    const IMAGE_DOS_HEADER *dos = (const IMAGE_DOS_HEADER *)image;
    if (!image || dos->e_magic != IMAGE_DOS_SIGNATURE ||
        dos->e_lfanew < (LONG)sizeof(*dos) || dos->e_lfanew > 4096) return BUILD_COUNT;

    const IMAGE_NT_HEADERS64 *pe = (const IMAGE_NT_HEADERS64 *)(image + dos->e_lfanew);
    if (pe->Signature != IMAGE_NT_SIGNATURE ||
        pe->FileHeader.Machine != IMAGE_FILE_MACHINE_AMD64 ||
        pe->OptionalHeader.Magic != IMAGE_NT_OPTIONAL_HDR64_MAGIC) return BUILD_COUNT;

    for (PhoenixBuild build = BUILD_100825; build < BUILD_COUNT; build++) {
        if (pe->FileHeader.TimeDateStamp == builds[build].timestamp &&
            pe->OptionalHeader.SizeOfImage == builds[build].size &&
            pe->OptionalHeader.CheckSum == builds[build].checksum) return build;
    }
    return BUILD_COUNT;
}

static int init_for_image(const SunbirdApi *api, Bytes image) {
    if (!api || api->version != 1) return 1;

    static const char unsupported[] =
        "AlwaysAnimate supports Discord Phoenix 2.0.100825, 2.0.101321, 2.0.101652 and 2.0.102170 on Windows x64.";
    const PhoenixBuild build = supported_build(image);
    if (build == BUILD_COUNT) {
        api->log(api->context, 0, unsupported, sizeof(unsupported) - 1);
        return 1;
    }
    for (size_t i = 0; i < sizeof(animation_calls) / sizeof(*animation_calls); i++) {
        const CallSite *site = &animation_calls[i].sites[build];
        const size_t size = sizeof(site->bytes);
        Bytes call = image + site->rva;
        if (memcmp(call, site->bytes, size)) {
            static const char message[] = "A server image playback caller changed.";
            api->log(api->context, 0, message, sizeof(message) - 1);
            return 1;
        }
        *animation_calls[i].return_address = (uintptr_t)(call + size);
    }

    const Bytes paint_time = image + builds[build].paint_rva;
    if (memcmp(paint_time, builds[build].paint_entry, sizeof(builds[build].paint_entry) - 1) ||
        paint_slot == TLS_OUT_OF_INDEXES) {
        static const char message[] = "Could not initialize the shared server animation clock.";
        api->log(api->context, 0, message, sizeof(message) - 1);
        return 1;
    }
    read_paint_time = (ReadPaintTime)paint_time;
    clock_api = *api;
    for (size_t i = 0; i < sizeof(pictures) / sizeof(*pictures); i++) {
        const char *entry = pictures[i].entry;
        if ((build == BUILD_101321 || build == BUILD_101652) && pictures[i].updated_entry) entry = pictures[i].updated_entry;
        if (build == BUILD_101652 && pictures[i].entry_101652) entry = pictures[i].entry_101652;
        if (build == BUILD_102170 && pictures[i].entry_102170) entry = pictures[i].entry_102170;
        if (memcmp(image + pictures[i].rva[build], entry, 24)) {
            static const char message[] = "An image builder changed. AlwaysAnimate applied no hooks.";
            api->log(api->context, 0, message, sizeof(message) - 1);
            return 1;
        }
    }
    for (size_t i = 0; i < sizeof(pictures) / sizeof(*pictures); i++) {
        if (api->hook(api->context, (void *)(image + pictures[i].rva[build]), pictures[i].detour,
                      (void **)pictures[i].original)) {
            static const char message[] = "Could not attach a picture hook. Sunbird will undo the partial load.";
            api->log(api->context, 0, message, sizeof(message) - 1);
            return 1;
        }
    }
    return 0;
}

__declspec(dllexport) int sunbird_native_init(const SunbirdApi *api) {
    return init_for_image(api, (Bytes)GetModuleHandleW(NULL));
}

BOOL WINAPI DllMain(HINSTANCE instance, DWORD reason, LPVOID reserved) {
    if (reason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(instance);
        paint_slot = TlsAlloc();
        return paint_slot != TLS_OUT_OF_INDEXES;
    }
    if (reason == DLL_PROCESS_DETACH && !reserved && paint_slot != TLS_OUT_OF_INDEXES) {
        TlsFree(paint_slot);
    }
    return TRUE;
}
