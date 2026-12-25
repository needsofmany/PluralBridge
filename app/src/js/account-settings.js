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
