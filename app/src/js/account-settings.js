// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Production account settings: read-only account identity and privacy guidance. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountSettings = (function () {
    function createElement(tagName, className, textContent) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        if (textContent !== undefined && textContent !== null) element.textContent = textContent;
        return element;
    }

    function makeGroup(heading, child) {
        const section = createElement("section", "account-settings-group");
        section.append(createElement("h4", "account-settings-group-title", heading), child);
        return section;
    }

    const preferenceKeys = ["languageCode", "appearance", "timeZoneId", "showArchivedMembers"];
    const languageChoices = [["de", "Deutsch"], ["en", "English"], ["es", "Español"],
        ["fr", "Français"], ["it", "Italiano"], ["pt", "Português"], ["ko", "한국어"],
        ["ja", "日本語"], ["zh-Hans", "简体中文"], ["zh-Hant", "繁體中文"]];
    const appearanceChoices = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];
    function timeZoneChoices() {
        const zones = new Map([["UTC", "UTC"], ["America/Los_Angeles", "Pacific Time"],
            ["America/Denver", "Mountain Time"], ["America/Phoenix", "Arizona Time"],
            ["America/Chicago", "Central Time"], ["America/New_York", "Eastern Time"],
            ["America/Anchorage", "Alaska Time"], ["Pacific/Honolulu", "Hawaii Time"]]);
        if (typeof Intl.supportedValuesOf === "function") {
            Intl.supportedValuesOf("timeZone").forEach(zone => {
                if (!zones.has(zone)) zones.set(zone, zone.replaceAll("_", " "));
            });
        }
        return Array.from(zones);
    }

    function buildPreferences(article, signal) {
        const savedProfile = {};
        const draftProfile = {};
        const labels = new Map();
        const controls = new Map();
        let saving = false;
        let loaded = false;
        let reloadRequired = false;
        let disposed = false;
        const preferences = createElement("div", "account-settings-preference-card");
        const application = createElement("div", "account-settings-preference-card");
        const actions = createElement("div", "member-add-dialog-actions account-settings-preference-actions");
        const indicator = createElement("span", "member-card-unsaved-indicator", "Unsaved changes");
        indicator.setAttribute("role", "status");
        const cancel = createElement("button", "member-add-dialog-cancel", "Cancel");
        const save = createElement("button", "member-add-dialog-save", "Save");
        const saveStatus = createElement("p", "account-settings-preference-status");
        saveStatus.setAttribute("role", "alert");
        cancel.type = save.type = "button";
        actions.append(indicator, cancel, save);
        function dirty(key) { return draftProfile[key] !== savedProfile[key]; }
        function syncDirty() {
            labels.forEach((label, key) => label.classList.toggle("is-profile-field-dirty", dirty(key)));
            const anyDirty = loaded && preferenceKeys.some(dirty);
            indicator.classList.toggle("is-visible", anyDirty);
            indicator.setAttribute("aria-hidden", String(!anyDirty));
            cancel.disabled = saving || reloadRequired || !anyDirty;
            save.disabled = saving || reloadRequired || !anyDirty;
            save.textContent = saving ? "Saving…" : "Save";
            save.setAttribute("aria-busy", String(saving));
            controls.forEach(select => { select.disabled = !loaded || saving || reloadRequired; });
        }
        function row(parent, key, name, choices, fromValue = value => value) {
            const item = createElement("label", "account-settings-preference-row");
            const label = createElement("span", "account-settings-preference-label", name);
            const select = createElement("select", "account-settings-preference-control");
            select.setAttribute("aria-label", name);
            select.dataset.preference = key;
            choices.forEach(([value, title]) => {
                const option = createElement("option", "", title);
                option.value = value;
                option.disabled = key === "languageCode" && value !== "en";
                select.append(option);
            });
            labels.set(key, label);
            controls.set(key, select);
            select.addEventListener("change", function () {
                if (!loaded || saving || reloadRequired || disposed) return;
                if (key === "languageCode" && select.value !== "en") {
                    select.value = String(draftProfile[key]);
                    return;
                }
                draftProfile[key] = fromValue(select.value);
                saveStatus.textContent = "";
                syncDirty();
            });
            item.append(label, select);
            parent.append(item);
        }
        row(preferences, "languageCode", "Language", languageChoices);
        row(preferences, "appearance", "Appearance", appearanceChoices);
        row(preferences, "timeZoneId", "Timezone", timeZoneChoices());
        row(application, "showArchivedMembers", "Archived members",
            [["false", "Hidden"], ["true", "Shown"]], value => value === "true");
        article.append(makeGroup("Preferences", preferences), makeGroup("Application", application), actions, saveStatus);
        function paint() {
            controls.forEach((select, key) => {
                const value = String(draftProfile[key]);
                if (!Array.from(select.options).some(option => option.value === value)) {
                    const option = createElement("option", "", value);
                    option.value = value;
                    option.disabled = key === "languageCode" && value !== "en";
                    select.append(option);
                }
                select.value = value;
            });
            syncDirty();
        }
        function acceptProfile(account) {
            if (!account || typeof account.languageCode !== "string" || !account.languageCode ||
                !appearanceChoices.some(choice => choice[0] === account.appearance) ||
                typeof account.timeZoneId !== "string" || !account.timeZoneId ||
                typeof account.showArchivedMembers !== "boolean") {
                throw new Error("The stored account preferences could not be read.");
            }
            preferenceKeys.forEach(key => {
                savedProfile[key] = account[key];
                draftProfile[key] = account[key];
            });
            loaded = true;
            paint();
        }
        cancel.addEventListener("click", function () {
            if (!loaded || saving || reloadRequired || disposed) return;
            preferenceKeys.forEach(key => { draftProfile[key] = savedProfile[key]; });
            saveStatus.textContent = "";
            paint();
        });
        save.addEventListener("click", async function () {
            if (!loaded || saving || reloadRequired || disposed || signal.aborted) return;
            const payload = {};
            preferenceKeys.forEach(key => { if (dirty(key)) payload[key] = draftProfile[key]; });
            if (!Object.keys(payload).length) return;
            saving = true;
            saveStatus.textContent = "";
            syncDirty();
            let requestSent = false;
            let responseStatus = null;
            try {
                requestSent = true;
                const result = await window.PluralBridge.apiClient.fetchJson("/api/me/profile", {
                    method: "PUT", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload), signal,
                    onResponse: function (response) { responseStatus = response.status; }
                });
                if (disposed || signal.aborted) return;
                acceptProfile(result);
                window.PluralBridge.shell?.updateAccountProfile?.(result);
                if (Object.hasOwn(payload, "appearance")) {
                    const effectiveTheme = result.appearance === "system"
                        ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
                        : result.appearance;
                    window.PluralBridge.theme.set(effectiveTheme);
                }
            } catch (error) {
                if (disposed || signal.aborted) return;
                if (!requestSent) {
                    saveStatus.textContent = error.message || "The preferences could not be prepared.";
                } else if (responseStatus === null || responseStatus === 409 || responseStatus >= 500 ||
                    (responseStatus >= 200 && responseStatus < 300)) {
                    reloadRequired = true;
                    saveStatus.textContent = "The save outcome could not be confirmed. Reopen Settings to reload before retrying.";
                } else if (responseStatus === 401 || responseStatus === 403) {
                    reloadRequired = true;
                    saveStatus.textContent = "The signed-in account is unavailable. Sign in again before retrying.";
                } else {
                    saveStatus.textContent = "The preferences could not be saved (HTTP " + responseStatus + "). Your changes are still unsaved.";
                }
            } finally {
                if (!disposed) { saving = false; syncDirty(); }
            }
        });
        syncDirty();
        return { acceptProfile, dispose: function () { disposed = true; } };
    }

    function buildSettings() {
        const article = createElement("div", "account-settings-content");
        article.append(createElement("p", "account-settings-description",
            "Manage your account details and review our approach to privacy."));

        const rows = createElement("dl", "account-settings-rows");
        const row = createElement("div", "account-settings-row");
        const accountName = createElement("dd", "", "Loading…");
        accountName.setAttribute("aria-live", "polite");
        row.append(createElement("dt", "", "Account name"), accountName);
        rows.append(row);
        article.append(makeGroup("Account details", rows));

        const card = createElement("div", "account-settings-privacy");
        const copy = createElement("div", "account-settings-privacy-copy");
        copy.append(createElement("h5", "account-settings-privacy-title", "Privacy and data ownership"),
            createElement("p", "account-settings-privacy-description",
                "Your data belongs to you. PluralBridge is designed to keep your sensitive information under your control and to let you choose who can view or change it."));
        const review = createElement("a", "account-settings-privacy-link", "Review");
        review.href = "https://thepluralbridge.org/safety";
        review.target = "_blank";
        review.rel = "noopener noreferrer";
        review.setAttribute("aria-label", "Review PluralBridge safety and privacy guidance (opens in a new tab)");
        const icon = createElement("span", "account-settings-privacy-external", "↗");
        icon.setAttribute("aria-hidden", "true");
        review.append(icon);
        card.append(copy, review);
        article.append(makeGroup("Privacy and data", card));
        return { article, accountName };
    }

    function render() {
        const host = document.getElementById("appOutput");
        if (!host || host.querySelector(":scope > .account-settings-screen")) return;
        // An earlier Session request must not replace this page.
        if (typeof contractRenderGeneration === "number") contractRenderGeneration += 1;
        clearOutput();
        const frame = createAppPage("Settings");
        frame.page.classList.add("account-settings-screen");
        frame.page.dataset.shellScreen = "settings";
        frame.body.classList.add("account-settings-form");
        const settings = buildSettings();
        frame.body.append(settings.article);
        host.appendChild(frame.page);

        const controller = new AbortController();
        const preferences = buildPreferences(settings.article, controller.signal);
        window.PluralBridge.apiClient.fetchJson("/api/me/profile", { signal: controller.signal })
            .then(function (account) {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                preferences.acceptProfile(account);
                window.PluralBridge.shell?.updateAccountProfile?.(account);
            })
            .catch(function () {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                const error = document.createElement("p");
                error.className = "account-settings-preference-status";
                error.setAttribute("role", "alert");
                error.textContent = "The account preferences could not be loaded.";
                settings.article.append(error);
            });
        const observer = new MutationObserver(function () {
            if (frame.page.isConnected) return;
            observer.disconnect();
            controller.abort();
        });
        observer.observe(host, { childList: true });

        // Use the same signed-in identity read already used by the production Profile page.
        window.PluralBridge.apiClient.fetchJson("/api/me/session", { signal: controller.signal })
            .then(function (payload) {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                const account = payload && payload.currentAccount;
                if (!account) throw new Error("The signed-in account could not be resolved.");
                settings.accountName.textContent = typeof account.displayName === "string" && account.displayName.trim()
                    ? account.displayName : "Not set";
            })
            .catch(function () {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                settings.accountName.textContent = "Unavailable";
            })
            .finally(function () {
                observer.disconnect();
            });
    }
    return { render };
})();
