// @name Radiation Window Controls
// @description Hide duplicate Windows caption buttons and preserve maximized glass with Auto Fit. Disable legacy window helpers first.
// @version 0.2.0
// @platform windows-x86_64
// @permissions native
// @enabled false
// SPDX-License-Identifier: GPL-3.0-only

(() => {
    const native = phoenix.native;
    if (!native || !phoenix.themes?.list) return;
    const libraryUrl = "https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/radiation-window-controls/0.2.0/radiation-window-controls.dll";
    const pin = "3eae14507c685ff4aba0fab678d21d2a1dab27182458f01d08b5269a93cba562";
    const settings = phoenix.settings.define({
        frame: {
            type: "select", title: "Windows caption", default: "caption",
            options: [
                {value:"caption", label:"Hide the Windows caption"},
                {value:"buttons", label:"Hide Windows buttons"},
                {value:"off", label:"Keep the original frame"}
            ]
        },
        autoFit: {type:"switch", title:"Inset maximized glass by one physical pixel", default:true},
        otherThemes: {type:"switch", title:"Use Auto Fit on other themes too", default:false}
    });
    let stopped = false, library, requested, reported;
    const call = command => native.call(library, "radiation_frame", command);
    phoenix.onUnload(() => {
        stopped = true;
        if (library !== undefined) { try { call("off"); } catch {} }
    });

    async function run() {
        library = await native.load(libraryUrl, pin);
        while (!stopped) {
            let glass = false;
            try {
                glass = phoenix.themes.list().some(t => t.active &&
                    /^(Radiation|Manic) Glass( Voice)?$/.test(t.name));
            } catch {}
            const frame = glass && ["caption","buttons"].includes(settings.frame) ? settings.frame : "off";
            const fit = settings.autoFit && (glass || settings.otherThemes);
            const mode = frame + (fit ? "+fit" : "");
            if (mode !== requested && call(mode) === "queued") requested = mode;
            const state = call("status") + "/" + call("fit-status");
            if (state !== reported && !state.startsWith("busy/")) {
                reported = state;
                try { phoenix.storage.set("status", state); } catch {}
                if (!/^(applied|waiting|restored)\//.test(state)) phoenix.log.warn("Window Controls", state);
            }
            await phoenix.sleep(requested && state.startsWith("busy/") ? 300 : 2500);
        }
    }
    run().catch(error => {
        if (library !== undefined) { try { call("off"); } catch {} }
        if (!stopped) phoenix.log.error("Radiation Window Controls", String(error));
    });
})();
