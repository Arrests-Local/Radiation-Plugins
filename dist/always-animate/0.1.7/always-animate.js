// SPDX-License-Identifier: GPL-3.0-only
// @description Play server icons and banners without hovering and synchronize matching loops in Phoenix.
// @version 0.1.7
// @platform windows-x86_64
// @permissions native
// @enabled false
// Native code. Use at your own risk. No warranty. See LICENSE sections 15-17.

if (phoenix.native) {
    const sha256 = "ecc832c10f09f98c600ad0cd89c0ae47b6247a48fec7fb383cde33019532e767";
    const libraryUrl = "https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/always-animate/0.1.7/always-animate.dll";
    phoenix.native.load(libraryUrl, sha256).catch(error => {
        phoenix.log.error("AlwaysAnimate could not load its native preview.", String(error));
    });
}
