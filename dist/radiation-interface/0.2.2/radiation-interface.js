// @name Radiation Interface
// @description Hide Inbox in voice chat, hide dots on images and automatically update Radiation Glass CSS and fonts from GitHub. Requires Sunbird 0.8.6+.
// @version 0.2.2
// @platform windows-x86_64
// @permissions gateway native http
// @enabled false
// SPDX-License-Identifier: GPL-3.0-only

(() => {
    const api = phoenix.themes;
    if (!api?.params || !api?.setParam || !api?.list) {
        phoenix.log.warn("Radiation Interface requires Sunbird's desktop theme parameters.");
        return;
    }
    const libraryUrl = "https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/radiation-interface/0.2.2/radiation-interface.dll";
    const pin = "637074f6a69473b03c1482ecd19e8a5f3c0bf122fc6805d8094fd399990abab2";
    const settings = phoenix.settings.define({
        hideInbox: {type:"switch", title:"Hide Inbox while viewing a voice channel", default:true},
        hidePhoto: {type:"switch", title:"Hide window dots in the image viewer", default:true},
        autoUpdate: {type:"switch", title:"Automatically update Radiation Glass", default:true,
            description:"Check GitHub for CSS and font updates at startup and every 30 minutes while the theme is active.",
            onChange(){ cancelUpdate(); nextTheme=0; }},
        checkNow: {type:"button",title:"Check for theme updates now",onPress(){ startCheck(true); }}
    });
    // Only themes explicitly declaring this complete interface opt in.
    const fields = {
        radiation_dots: ["14px","-200px"],
        radiation_inbox: ["21px","-200px"],
        radiation_left: ["48px","14px"],
        radiation_right: ["202px","162px"]
    };
    const channelType = "SELECT json_extract(CAST(v AS TEXT),'$.type') AS kind FROM channels WHERE k LIKE ? LIMIT 1";
    let stopped = false, epoch = 0, lastChannel, voice = false, image = false;
    let theme, values, nextTheme = 0, nextChannel = 0, checking = false;
    let library, loading, watching = false, reported;
    const viewer = cmd => phoenix.native.call(library, "radiation_viewer", cmd);
    function report(state) {
        if (state === reported) return;
        reported = state;
        try { phoenix.storage.set("status", state); } catch {}
    }
    function update(id, current, isVoice, isImage) {
        for (const name of Object.keys(fields)) {
            const target = fields[name][(name === "radiation_dots" ? isImage : isVoice) ? 1 : 0];
            if (current[name] === target) continue;
            api.setParam(id, name, target);
            current[name] = target;
        }
    }
    function restore() {
        if (theme && values) {
            try { update(theme, values, false, false); } catch {}
        }
    }
    function inspectTheme() {
        const id = api.list().find(t => t.active)?.id;
        if (id !== theme) {
            cancelUpdate();
            restore();
            image = voice = false;
            lastChannel = undefined;
            nextChannel = 0;
            epoch++;
        }
        theme = values = undefined;
        if (!id) return;
        const params = api.params(id);
        const current = {};
        for (const name of Object.keys(fields)) {
            const field = params.find(p => p.name === name);
            if (field?.kind !== "select" || !fields[name].every(v => field.options?.includes(v))) return;
            current[name] = field.value;
        }
        theme = id;
        values = current;
    }
    // Navigation is independent of connecting to voice. Never retain message
    // contents or identifiers in storage. Reject late replies after navigation.
    function selected() {
        const id = phoenix.here?.()?.channelId;
        return typeof id === "string" && /^[1-9][0-9]{0,19}$/.test(id) ? id : null;
    }
    async function navigate(session) {
        checking = true;
        try {
            const id = selected();
            if (id === lastChannel) return;
            if (!id) { voice = false; lastChannel = null; return; }
            const [row] = await phoenix.stores.sql(channelType, "%:" + id.padStart(20, "0"));
            if (session !== epoch || stopped || selected() !== id) return;
            voice = Number(row?.kind) === 2;
            if (row?.kind != null) lastChannel = id;
            else { lastChannel = undefined; nextChannel = Date.now() + 1200; }
        } catch {
            if (session === epoch) {
                lastChannel = undefined;
                voice = false;
                nextChannel = Date.now() + 2000;
            }
        } finally { checking = false; }
    }
    // Only check the fixed public Radiation Glass feed. Never transmit local
    // file contents, settings, theme IDs, or Discord identifiers.
    const base = "https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/";
    const layouts = ["RadiationGlass.theme.css","Radiation-Transparent-for-Sunbird.theme.css",
                     "Manic-Transparent-for-Sunbird.theme.css"];
    const expectedPaths = ["OFL-Figtree.txt", ...["Regular","Medium","SemiBold","Bold","ExtraBold"]
        .map(w => "RadiationFit-"+w+".ttf")].map(p => "fonts/radiation-glass/"+p);
    expectedPaths.push(layouts[0]);
    const glass = cmd => phoenix.native.call(library, "radiation_glass", cmd);
    const versionPattern = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
    let nextUpdate=0, updateTask, generation=0;
    function toast(message) {
        try { phoenix.ui.toast("Radiation Glass · "+message); } catch {}
    }
    function cancelUpdate() {
        ++generation;
        nextUpdate=0;
        if (updateTask && library!==undefined) {
            try { glass("cancel"); } catch {}
        }
    }
    function validRelease(r) {
        return r?.name==="Radiation Glass" && r.schema===1 &&
            typeof r.version==="string" && versionPattern.test(r.version) &&
            Array.isArray(r.files) && r.files.length===expectedPaths.length &&
            r.files.every((f,i)=>f?.path===expectedPaths[i] && Number.isInteger(f.size) &&
                f.size>0 && f.size<=1048576 && typeof f.sha256==="string" && /^[0-9a-f]{64}$/.test(f.sha256));
    }
    function older(tag, version) {
        if (!versionPattern.test(tag)) return false;
        const a=tag.split(".").map(Number), b=version.split(".").map(Number);
        for (let i=0;i<3;++i) if (a[i]!==b[i]) return a[i]<b[i];
        return false;
    }
    async function getReleaseData(path) {
        const response=await phoenix.fetch(base+path,{redirectHosts:[]});
        if (!response.ok) throw Error("http "+response.status);
        const body=response.text();
        if (body.length>1048576) throw Error("oversize");
        return JSON.parse(body);
    }
    function active(task) {
        return !stopped && task.generation===generation && theme===task.id &&
            (task.manual || settings.autoUpdate);
    }
    async function fileJob(task,command) {
        let state=glass(command);
        for (let i=0;state==="pending" && i<300;++i) {
            await phoenix.sleep(50);
            if (!active(task)) return "cancelled";
            state=glass("poll");
        }
        if (state==="pending") { glass("cancel"); throw Error("timeout"); }
        return state;
    }
    async function checkRelease(task) {
        if (library===undefined) await requestLibrary();
        if (!active(task)) return;
        if (library===undefined) return "Native library unavailable. Check Sunbird permissions.";
        const index=layouts.indexOf(task.id);
        const local=await fileJob(task,"P"+index);
        if (!active(task)) return;
        if (local==="unsupported") return "Check the theme location or migrate the old Photo and Voice Inbox helpers first.";
        if (!/^[0-9a-f]{448}$/.test(local)) throw Error("read");
        const release=await getReleaseData("RadiationGlass/release.json");
        if (!active(task)) return;
        if (!validRelease(release)) throw Error("manifest");
        const latest=release.files.map(f=>f.sha256).join("");
        const css=local.slice(-64);
        if (local===latest) return "Up to date · "+release.version;
        if (css!==latest.slice(-64) && !Object.entries(release.previous || {}).some(
            ([tag,digest])=>digest===css && older(tag,release.version)))
            return "Kept your local theme. It may be edited or newer than the published release.";
        const payload=await getReleaseData("dist/radiation-glass/"+release.version+"/assets.json");
        if (!active(task)) return;
        if (!Array.isArray(payload) || payload.length!==release.files.length) throw Error("assets");
        const lines=payload.map((part,i)=>{
            const file=release.files[i];
            if (typeof part!=="string" || part.length!==4*Math.ceil(file.size/3) ||
                /[^a-zA-Z0-9+/=]/.test(part)) throw Error("encoding");
            // Replacing CSS last also refreshes newly installed fonts.
            return i===6 || local.slice(i*64,(i+1)*64)!==file.sha256 ? part : "";
        });
        if (api.list().find(t=>t.active)?.id!==task.id) return "Theme changed. Update cancelled.";
        const result=await fileJob(task,"W"+index+local+latest+lines.join("\n")+"\n");
        if (!active(task)) return;
        if (result==="updated") return "Updated to "+release.version;
        if (result==="changed") return "Files changed during the check. Kept your changes.";
        if (result==="rollback") {
            task.manual=true;
            nextUpdate=Infinity;
            return "Restore needed. Check the RadiationGlassBackups folder before retrying.";
        }
        throw Error("install");
    }
    function startCheck(manual) {
        if (stopped) return;
        if (manual) inspectTheme();
        if (!layouts.includes(theme)) {
            if (manual) toast("Activate Radiation Glass 1.2.0 or later first.");
            return;
        }
        if (updateTask) {
            if (manual) toast("A check is already running.");
            return;
        }
        if (!manual && (!settings.autoUpdate || Date.now()<nextUpdate)) return;
        const task=updateTask={id:theme,manual,generation};
        nextUpdate=Date.now()+30*60*1000;
        checkRelease(task).catch(error=>{
            if (!active(task)) return;
            nextUpdate=Date.now()+5*60*1000;
            if (error?.message==="http 404") return "Release files are not available on GitHub yet. Try again later.";
            return "Could not complete the update. Try again later.";
        }).then(message=>{
            updateTask=undefined;
            if (!message || !active(task)) return;
            try {
                if (phoenix.storage.get("themeUpdate")!==message) phoenix.storage.set("themeUpdate",message);
            } catch {}
            if (task.manual) toast(message);
        });
    }
    function requestLibrary() {
        if (loading || !phoenix.native) return loading;
        return loading = phoenix.native.load(libraryUrl, pin).then(handle => {
            if (!stopped) library = handle;
        }).catch(() => {
            if (!stopped) phoenix.log.warn("Image detection and theme updates unavailable. Voice Inbox remains independent.");
        });
    }
    function stopViewer() {
        image = false;
        if (watching) {
            watching = false;
            try { viewer("stop"); } catch {}
        }
    }
    phoenix.onAccountSwitch(() => {
        ++epoch;
        lastChannel = undefined;
        nextChannel = nextTheme = 0;
        voice = false;
        cancelUpdate();
        // Allow the account's theme and plugin settings to settle first.
        nextUpdate=Date.now()+5000;
        stopViewer();
        restore();
    });
    phoenix.onUnload(() => {
        stopped = true;
        ++epoch;
        cancelUpdate();
        stopViewer();
        restore();
    });

    async function run() {
        await phoenix.sleep(800);
        while (!stopped) {
            try {
                const now = Date.now();
                if (now >= nextTheme) {
                    inspectTheme();
                    nextTheme = now + 4000;
                    startCheck(false);
                }
                if (theme && settings.hideInbox && phoenix.stores?.sql && phoenix.here) {
                    if (!checking && now >= nextChannel) {
                        nextChannel = now + 300;
                        navigate(epoch);
                    }
                } else if (voice || lastChannel !== undefined || checking) {
                    ++epoch;
                    voice = false;
                    lastChannel = undefined;
                    nextChannel = 0;
                }
                let state = "off";
                if (theme && settings.hidePhoto) {
                    if (library === undefined) {
                        requestLibrary();
                        state = "pending";
                    } else {
                        state = viewer(watching ? "state" : "start");
                        watching = true;
                    }
                } else stopViewer();
                image = state === "image";
                if (theme) update(theme, values, voice, image);
                report(theme ? (voice ? "voice/" : "normal/") + state : "inactive");
            } catch {
                stopViewer();
                restore();
                theme = values = undefined;
                nextTheme = Date.now() + 1500;
                report("retrying");
            }
            // The fast path reads a cached bit. No file scan or write per tick.
            await phoenix.sleep(watching ? 50 : 300);
        }
    }
    run().catch(() => { stopViewer(); restore(); report("stopped"); });
})();
