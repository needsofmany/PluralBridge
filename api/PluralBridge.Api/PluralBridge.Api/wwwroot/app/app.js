window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.diagnostics = window.PluralBridge.diagnostics || {};
// Off unless enabled for this page with diagnostics["log-urls"] = true. This page does not store the flag.
window.PluralBridge.diagnostics["log-urls"] = false;

/**
 * Writes one URL construction line when log-urls is enabled.
 * Data and blob URLs are omitted. The constructed path is not changed.
 * @param {string} operation Function or step that built the URL.
 * @param {string} constructed Path or URL before browser resolution.
 * @param {string} [method] HTTP method for a request. Omitted for a script or image path.
 * @returns {void}
 */
window.PluralBridge.diagnostics.logUrl = function (operation, constructed, method) {
    if (window.PluralBridge.diagnostics["log-urls"] !== true) {
        return;
    }

    const path = String(constructed);
    if (path.indexOf("data:") === 0 || path.indexOf("blob:") === 0) {
        return;
    }

    let resolved = path;
    try {
        resolved = new URL(path, document.baseURI).href;
    } catch (error) {
        resolved = path;
    }

    console.info("[log-urls] " + operation + " " + path + " " + resolved + (method ? " " + method : ""));
};

(() => {
    const scripts = [
        "js/bootstrap.js",
        "js/account-timezone.js",
        "js/api-client.js",
        "js/avatars.js",
        "js/add-object-dialog.js",
        "js/add-member-view.js",
        "js/add-member-dialog.js",
        "js/relationship-dialog.js",
        "js/policy-dropdown.js",
        "js/dialog-tree.js",
        "js/member-toolbar.js",
        "js/members.js",
        "js/developer-tools.js",
        "js/navigator.js",
        "js/member-change-tracking.js",
        "js/member-notes.js",
        "js/member-card.js",
        "js/demo-member-cards.js",
        "js/navigator-demo.js",
        "js/legacy-app.js",
        "js/session-screen.js",
        "js/account-profile.js",
        "js/account-authentication.js",
        "js/account-security.js",
        "js/account-settings.js",
        "js/account-screens.js",
        "js/settings-demo-dialog.js",
        "js/user-settings-demo.js",
        "js/account-settings-demo.js",
        "js/fronting-demo.js",
        "js/shell.js"
    ];

    const loadScript = (src) => new Promise((resolve, reject) => {
        window.PluralBridge.diagnostics.logUrl("loadScript", src);
        const script = document.createElement("script");
        script.src = src;
        script.async = false;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Failed to load " + src));
        document.head.appendChild(script);
    });

    if (window.PluralBridge.diagnostics["log-urls"] === true) {
        console.info("[log-urls] loadScripts page " + window.location.href + " base " + document.baseURI);
    }

    function startSessionHeartbeat() {
        if (window.PluralBridge.sessionHeartbeat) {
            return;
        }

        const heartbeatIntervalMs = 60000;
        let timer = null;
        let pending = null;
        let stopped = false;

        function pause() {
            if (timer !== null) {
                window.clearInterval(timer);
                timer = null;
            }
            if (pending !== null) {
                const request = pending;
                pending = null;
                request.abort();
            }
        }

        function stop() {
            stopped = true;
            pause();
        }

        async function heartbeat() {
            if (stopped || timer === null || pending !== null) {
                return;
            }

            const request = new AbortController();
            pending = request;
            const timeout = window.setTimeout(() => request.abort(), 30000);
            try {
                await window.PluralBridge.apiClient.fetchJson("/api/account/session/heartbeat", {
                    method: "POST",
                    signal: request.signal,
                    onResponse: (response) => {
                        if (pending === request) {
                            if (response.status === 401) {
                                stop();
                                window.location.replace("/login");
                            } else if (response.status === 403) {
                                stop();
                            }
                        }
                    }
                });
            } catch (error) {
                if (!request.signal.aborted && !stopped) {
                    console.warn("PluralBridge session heartbeat failed.", error);
                }
            } finally {
                window.clearTimeout(timeout);
                if (pending === request) {
                    pending = null;
                }
            }
        }

        function resume() {
            if (stopped || timer !== null) {
                return;
            }
            timer = window.setInterval(heartbeat, heartbeatIntervalMs);
            void heartbeat();
        }

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") {
                void heartbeat();
            }
        });
        window.addEventListener("pagehide", pause);
        window.addEventListener("pageshow", (event) => {
            if (event.persisted) {
                resume();
            }
        });

        window.PluralBridge.sessionHeartbeat = { stop };
        resume();
    }

    scripts.reduce((chain, src) => chain.then(() => loadScript(src)), Promise.resolve())
        .then(startSessionHeartbeat)
        .catch((error) => {
            console.error("PluralBridge browser app failed to start.", error);
        });
})();
