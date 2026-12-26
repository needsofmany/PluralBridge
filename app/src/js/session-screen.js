/**
 * Session screen. It paints the signed-in account, the selected anchor, and the account-scoped counts.
 * This file does not own the page frame, the output element, theme storage, Members navigation, or the workspace context.
 * Depends on createAppPage, clearOutput, updateSessionStatus, and output from legacy-app.js. Those run when render is called.
 * It reads window.PluralBridge.developerTools for the two switches and window.PluralBridge.navigator for the selected anchor.
 * The navigator keeps that anchor. Counts, the account, the API, and the database text come from the /api/me/session payload. The production route supplies them; the demo reads the same endpoint.
 */
window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the Session screen.
 * The caller passes the /api/me/session payload. The production render uses its existing payload; the preview reads the same endpoint.
 * @returns {render: function(object): void} The Session screen API.
 */
window.PluralBridge.sessionScreen = (function () {
    /**
     * Reads one numeric count from the session payload.
     * @param {object} counts Count object. A missing object yields zero.
     * @param {string} key Count name.
     * @returns {number} The finite number, or zero.
     */
    function sessionCount(counts, key) {
        const value = counts && counts[key];
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
    }

    /**
     * Reads the developer workspace switch.
     * @returns {string} Enabled when workspaceTreeEnabled is strictly true. Otherwise Disabled.
     */
    function sessionWorkspaceLabel() {
        const tools = window.PluralBridge && window.PluralBridge.developerTools
            ? window.PluralBridge.developerTools
            : null;
        return tools && tools.workspaceTreeEnabled === true ? "Enabled" : "Disabled";
    }

    /**
     * Reads the developer database-write switch.
     * Writes are enabled only when databaseWritesDisabled is strictly false.
     * @returns {string} Enabled or Disabled. This is the switch, not permission to edit every object.
     */
    function sessionDatabaseWritesLabel() {
        const tools = window.PluralBridge && window.PluralBridge.developerTools
            ? window.PluralBridge.developerTools
            : null;
        return tools && tools.databaseWritesDisabled === false ? "Enabled" : "Disabled";
    }

    /** Builds the same continuous Session form for the main page and preview. */
    function buildSessionPresentation(payload, failed) {
        const shared = window.PluralBridge.settingsDemoDialog;
        const { createElement, makeRows, makeGroup, makeDisclosure, makeJson } = shared;
        const pages = [
            { title: "Workspace", description: "The signed-in account and current workspace." },
            { title: "Record counts", description: "Distinct records for this signed-in account. Repeated tree rows are not counted again." },
            { title: "Import records", description: "Import ledger counts for the signed-in account." },
            { title: "Settings", description: "The current API, database and diagnostic information." }
        ];
        const counts = payload && payload.counts;
        function count(key) { return String(sessionCount(counts, key)); }

        function renderPage(page) {
            const article = createElement("div", "settings-demo-page");
            article.append(createElement("h3", "settings-demo-page-title", page.title),
                createElement("p", "settings-demo-description", page.description));
            if (failed) {
                const error = createElement("p", "settings-demo-description", "The current session could not be loaded. Try loading the Session screen again.");
                error.setAttribute("role", "alert");
                article.append(error);
                return article;
            }
            if (page.title === "Workspace") {
                const account = payload.currentAccount;
                const name = account && (account.displayName || account.DisplayName) || "";
                const rows = makeRows([["Account", name], ["Workspace", sessionWorkspaceLabel()],
                    ["Database writes", sessionDatabaseWritesLabel()]]);
                rows.lastElementChild.title = "This is the developer write switch. It does not grant permission to edit every object.";
                article.append(makeGroup("Workspace information", rows));
                const navigatorView = window.PluralBridge.navigator;
                const anchor = navigatorView && typeof navigatorView.getSelectedAnchor === "function"
                    ? navigatorView.getSelectedAnchor() : null;
                if (anchor) {
                    const typeName = anchor.objectType === "group" ? "Group" : anchor.objectType === "place" ? "Place" : "System";
                    const details = makeDisclosure(typeName + ": " + (anchor.name || "(unnamed)"), "Details",
                        makeRows([["Object ID", anchor.objectId]]), false);
                    article.append(makeGroup("Current anchor", details));
                } else {
                    article.append(makeGroup("Current anchor", makeRows([["Selection", "No anchor is selected."]])));
                }
            } else if (page.title === "Record counts") {
                const total = sessionCount(counts, "systems") + sessionCount(counts, "groups") + sessionCount(counts, "places");
                article.append(makeGroup("Anchors (" + total + ")", makeRows([["Systems", count("systems")],
                    ["Groups", count("groups")], ["Places", count("places")]])));
                article.append(makeGroup("Other records", makeRows([["Members", count("members")],
                    ["Custom Fields", count("customFields")], ["Fronting history", count("frontHistory")]])));
            } else if (page.title === "Import records") {
                article.append(makeGroup("Import ledger", makeRows([["Source systems", count("sourceSystems")],
                    ["Import batches", count("importBatches")], ["Source records", count("sourceRecords")],
                    ["Source ID mappings", count("sourceIdMappings")]])));
            } else if (page.title === "Settings") {
                article.append(makeGroup("Connection information", makeRows([["API", payload.api || ""],
                    ["Database", payload.database || ""]])));
                article.append(makeDisclosure("Raw JSON", "", makeJson(payload), false));
            }
            return article;
        }

        return { pages: failed ? [pages[0]] : pages, renderPage };
    }

    function render(payload) {
        clearOutput();
        const screen = createAppPage("Session");
        screen.page.classList.add("session-screen");
        const heading = screen.page.querySelector(".output-heading");
        if (heading) heading.classList.add("session-page-title");
        screen.body.classList.add("session-form");
        const presentation = buildSessionPresentation(payload, !payload);
        presentation.pages.forEach(function (page) {
            const section = presentation.renderPage(page);
            if (section) screen.body.appendChild(section);
        });
        output.appendChild(screen.page);
        updateSessionStatus();
    }

    /**
     * Read-only preview of the current Session screen in the settings layout.
     * Shares the production form renderer; does not navigate the main page.
     */
    let demoOpening = false;

    async function openDemo(trigger) {
        if (demoOpening || document.querySelector(".settings-demo-dialog")) return false;
        const shared = window.PluralBridge.settingsDemoDialog;
        demoOpening = true;
        const originalText = trigger ? trigger.textContent : "";
        if (trigger) {
            trigger.disabled = true;
            trigger.setAttribute("aria-busy", "true");
            trigger.textContent = "Session (loading…)";
        }
        let payload = null;
        let failed = false;
        try {
            payload = await window.PluralBridge.apiClient.fetchJson("/api/me/session");
            if (!payload) failed = true;
        } catch (error) {
            failed = true;
        } finally {
            demoOpening = false;
            if (trigger) {
                trigger.disabled = false;
                trigger.removeAttribute("aria-busy");
                trigger.textContent = originalText;
            }
        }
        const presentation = buildSessionPresentation(payload, failed);
        return shared.open({
            kind: "user", title: "Session", sampleLabel: failed ? "Unavailable" : "Live data",
            closeLabel: "Close session demo", navigationLabel: "Session categories",
            continuous: true, pages: presentation.pages, renderPage: presentation.renderPage
        });
    }

    return {
        render: render,
        openDemo: openDemo
    };
})();
