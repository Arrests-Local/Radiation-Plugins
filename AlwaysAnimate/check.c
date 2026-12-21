#include "always-animate.c"
static int failure;
#define assert(x) do {if (!(x)){ failure=__LINE__; return 0; }}while(0)
#include <stdio.h>

static const unsigned char still[] = {8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 6, 3};
static const char hash[] = "a_test";
static size_t hooked;
static int reported, invoked, synchronized;
static Bytes mapped;
static PhoenixBuild mapped_build;

static void *check_picture(void *out, Bytes config, uint64_t id, Bytes arg, size_t len,
                           Bytes options) {
    assert(out == &invoked && config == still && id == 24);
    assert(arg == (Bytes)hash && len == sizeof(hash) - 1);
    if (invoked == 3) {
        assert(options == NULL);
    } else {
        unsigned char expected[sizeof still];
        memcpy(expected, still, sizeof still);
        expected[8] = 1;
        assert(options != still && memcmp(options, expected, sizeof expected) == 0);
    }
    invoked++;
    return out;
}

static void *check_avatar(void *out, Bytes config, uint64_t id, Bytes arg, size_t len,
                          Bytes discriminator, size_t discriminator_len, Bytes options) {
    assert(discriminator == still && discriminator_len == 4);
    return check_picture(out, config, id, arg, len, options);
}

static int32_t check_hook(uintptr_t context, void *target, void *detour, void **original) {
    assert(context == 99 && hooked < sizeof(pictures) / sizeof(*pictures));
    assert(target == mapped + pictures[hooked].rva[mapped_build] && detour == pictures[hooked].detour);
    void *builders[] = {(void *)check_avatar, (void *)check_picture, (void *)check_picture,
                        NULL, NULL, NULL, NULL};
    atomic_store_explicit((_Atomic(void *) *)original, builders[hooked++], memory_order_release);
    return 0;
}

static void check_log(uintptr_t context, uint32_t level, const char *line, size_t length) {
    if (!(context == 99 && line && length > 0)) {failure=__LINE__; return;}
    if (level == 2) {
        if (!(length >= 26 && !memcmp(line + 14, "synchronized", 12))) {failure=__LINE__;return;}
        synchronized++;
    } else {
        if(level!=0) {failure=__LINE__;return;}
        reported++;
    }
}

static int check_clock(void) {
    static const char url[] = "https://cdn.discordapp.com/banners/123/a_hash.gif?size=256";
    unsigned char key[24] = {24};
    Bytes data = (Bytes)url;
    size_t length = sizeof(url) - 1;
    memcpy(key + 8, &data, sizeof(data));
    memcpy(key + 16, &length, sizeof(length));
    const uint64_t start = 100 * (uint64_t)NANOSECONDS;
    ServerPaint banner = {.now = start};
    assert(server_asset(key, &banner) && banner.guild == 123 && banner.surface == SERVER_BANNER);
    ServerPaint icon = {123, SERVER_ICON, start - 30 * 1000000};
    ServerPaint other = {124, SERVER_ICON, start};
    const Frame banner_frames[] = {{0, 0, 20000000}, {0, 0, 80000000}};
    const Frame icon_frames[] = {{0, 0, 20000000}, {0, 0, 30000000}, {0, 0, 50000000}};
    const Frames banner_loop = {2, banner_frames, 2}, icon_loop = {3, icon_frames, 3};
    FrameChoice choice;
    assert(!synced_frame(&choice, &icon, icon_loop.count, &icon_loop));
    assert(!synced_frame(&choice, &other, icon_loop.count, &icon_loop));
    assert(synced_frame(&choice, &banner, banner_loop.count, &banner_loop));
    assert(choice.index == 0 && choice.seconds == 100 && choice.nanos == 0);
    icon.now = banner.now = start + 1234 * 100000000ULL + 60000000;
    assert(synced_frame(&choice, &banner, banner_loop.count, &banner_loop));
    assert(choice.index == 1 && choice.seconds == 223 && choice.nanos == 420000000);
    assert(synced_frame(&choice, &icon, icon_loop.count, &icon_loop));
    assert(choice.index == 2 && choice.seconds == 223 && choice.nanos == 450000000);
    icon.now = banner.now = start + 1235 * 100000000ULL;
    assert(synced_frame(&choice, &icon, icon_loop.count, &icon_loop) && choice.index == 0);
    assert(synced_frame(&choice, &banner, banner_loop.count, &banner_loop) && choice.index == 0);
    assert(!synced_frame(&choice, &icon, banner_loop.count, &icon_loop));
    assert(!server_asset((Bytes)"\x01", &other));
    assert(synchronized == 1); return 1;
}

__declspec(dllexport) int check_plugin(const char *discord_path) {
    failure=hooked=reported=invoked=synchronized=0; memset(clocks,0,sizeof(clocks));
    const SunbirdApi api = {1, 99, check_log, check_hook};
    assert(sunbird_native_init(&api) == 1 && hooked == 0 && reported == 1);
    HANDLE file = CreateFileA(discord_path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE,
                              NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    assert(file != INVALID_HANDLE_VALUE);
    HANDLE mapping = CreateFileMappingW(file, NULL, PAGE_READONLY | SEC_IMAGE_NO_EXECUTE, 0, 0, NULL);
    assert(mapping);
    mapped = MapViewOfFile(mapping, FILE_MAP_READ, 0, 0, 0);
    assert(mapped);
    mapped_build = supported_build(mapped);
    assert(mapped_build < BUILD_COUNT);
    assert(init_for_image(&api, mapped) == 0 && hooked == sizeof(pictures) / sizeof(*pictures));
    const uintptr_t banner_call = (uintptr_t)mapped + animation_calls[0].sites[mapped_build].rva;
    const uintptr_t icon_call = (uintptr_t)mapped + animation_calls[1].sites[mapped_build].rva;
    const uintptr_t source_call = (uintptr_t)mapped + animation_calls[2].sites[mapped_build].rva;
    assert(playback_mode(banner_call + 5, 3) == 2);
    assert(playback_mode(icon_call + 5, 1) == 2);
    assert(playback_mode(banner_call + 6, 3) == 3);
    assert(request_rail_animation(source_call + 5, 0) == 1);
    assert(request_rail_animation(source_call + 6, 0) == 0);

    const size_t len = sizeof(hash) - 1;
    assert(avatar(&invoked, still, 24, (Bytes)hash, len, still, 4, still) == &invoked);
    assert(user_banner(&invoked, still, 24, (Bytes)hash, len, still) == &invoked);
    assert(group_icon(&invoked, still, 24, (Bytes)hash, len, still) == &invoked);
    assert(user_banner(&invoked, still, 24, (Bytes)hash, len, NULL) == &invoked);
    assert(invoked == 4 && still[8] == 0);
    check_clock();
    UnmapViewOfFile(mapped);
    CloseHandle(mapping);
    CloseHandle(file);
    return 0;
}

__declspec(dllexport) int animation_test(const char *path){ check_plugin(path);return failure;}