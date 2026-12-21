// SPDX-License-Identifier: GPL-3.0-only
// @description Play server icons and banners without hovering and synchronize matching loops in Phoenix.
// @version 0.1.6
// @platform windows-x86_64
// @permissions native
// @enabled false
// Native code. Use at your own risk. No warranty. See LICENSE sections 15-17.

if (phoenix.native) {
    const sha256 = "bb238a8dec4841e4ef69f2074ee220890a5d9728e6d94722905618068133faba";
    // Sunbird requires an HTTPS locator even when using only its local library cache.
    const localOnly = "https://always-animate.invalid/always-animate.dll";
    phoenix.native.load(localOnly, sha256).catch(error => {
        phoenix.log.error("AlwaysAnimate could not load its native preview.", String(error));
    });
}
