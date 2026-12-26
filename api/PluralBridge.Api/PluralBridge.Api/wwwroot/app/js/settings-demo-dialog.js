/** Shared, demo-only dialog layout and appearance preview. No account or database access. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.settingsDemoDialog = (function () {
    function createElement(tagName, className, textContent) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        if (textContent !== undefined && textContent !== null) element.textContent = textContent;
        return element;
    }

    function makeRows(pairs) {
        const rows = createElement("dl", "settings-demo-rows");
        pairs.forEach(function (pair) {
            const row = createElement("div", "settings-demo-row");
            row.append(createElement("dt", "", pair[0]), createElement("dd", "", pair[1]));
            rows.append(row);
        });
        return rows;
    }

    function makeGroup(heading, child) {
        const section = createElement("section", "settings-demo-group");
        section.append(createElement("h4", "settings-demo-group-title", heading), child);
        return section;
    }

    function makeDisclosure(label, subtitle, body, initiallyOpen, count) {
        const details = createElement("details", "settings-demo-disclosure");
        details.open = initiallyOpen === true;
        const summary = createElement("summary", "settings-demo-disclosure-summary");
        const identity = createElement("span", "settings-demo-disclosure-label");
        identity.append(createElement("span", "", label));
        if (subtitle) identity.append(createElement("span", "settings-demo-disclosure-subtitle", subtitle));
        summary.append(identity);
        if (count) summary.append(createElement("span", "settings-demo-disclosure-count", count));
        const chevron = createElement("span", "settings-demo-disclosure-chevron");
        chevron.setAttribute("aria-hidden", "true");
        summary.append(chevron);
        const panel = createElement("div", "settings-demo-disclosure-content");
        panel.append(body);
        details.append(summary, panel);
        return details;
    }

    function makeJson(value) {
        return createElement("pre", "settings-demo-json", JSON.stringify(value, null, 2));
    }

    function open(options) {
        if (document.querySelector(".settings-demo-dialog")) return false;

        const dialog = createElement("dialog", "settings-demo-dialog");
        dialog.dataset.demoKind = options.kind;
        dialog.setAttribute("aria-labelledby", "settings-demo-title");
        let appearance = document.documentElement.dataset.theme === "light" ? "light" : "dark";
        const deviceTheme = window.matchMedia("(prefers-color-scheme: dark)");
        function applyAppearance() {
            dialog.dataset.demoTheme = appearance === "system" ? (deviceTheme.matches ? "dark" : "light") : appearance;
        }
        function onDeviceThemeChange() {
            if (appearance === "system") applyAppearance();
        }
        const context = {
            getAppearance: function () { return appearance; },
            setAppearance: function (value) {
                if (!["light", "dark", "system"].includes(value)) return;
                appearance = value;
                applyAppearance();
            }
        };
        applyAppearance();
        deviceTheme.addEventListener("change", onDeviceThemeChange);
        const header = createElement("header", "settings-demo-header");
        const title = createElement("h2", "settings-demo-title", options.title);
        title.id = "settings-demo-title";
        const sample = createElement("span", "settings-demo-sample", options.sampleLabel || "Demo data");
        const close = createElement("button", "settings-demo-close", "×");
        close.type = "button";
        close.setAttribute("aria-label", options.closeLabel);
        close.addEventListener("click", function () { dialog.close(); });
        header.append(title, sample, close);

        const layout = createElement("div", options.continuous
            ? "settings-demo-layout settings-demo-layout-continuous" : "settings-demo-layout");
        const nav = createElement("nav", "settings-demo-nav");
        nav.setAttribute("aria-label", options.navigationLabel);
        const content = createElement("section", "settings-demo-content");
        content.setAttribute("aria-label", options.continuous ? "Session information" : "Selected session category");
        const buttons = [];

        function selectPage(index) {
            const page = options.pages[index];
            buttons.forEach(function (button, i) {
                button.setAttribute("aria-pressed", String(i === index));
            });
            const article = options.renderPage(page, context);
            if (article) content.replaceChildren(article);
            else content.replaceChildren();
            content.scrollTop = 0;
        }

        if (options.continuous) {
            layout.append(content);
        } else {
            options.pages.forEach(function (page, index) {
                const button = createElement("button", "settings-demo-category", page.title);
                button.type = "button";
                button.addEventListener("click", function () { selectPage(index); });
                buttons.push(button);
                nav.append(button);
            });
            layout.append(nav, content);
        }
        dialog.append(header, layout);

        function dispose() {
            deviceTheme.removeEventListener("change", onDeviceThemeChange);
            try { options.onClose?.(); }
            finally { dialog.remove(); }
        }
        dialog.addEventListener("close", dispose, { once: true });
        document.body.append(dialog);
        try {
            if (options.continuous) {
                options.pages.forEach(function (page) {
                    const article = options.renderPage(page, context);
                    if (article) content.append(article);
                });
            } else selectPage(0);
            dialog.showModal();
            if (options.continuous) close.focus();
            else buttons[0].focus();
        } catch (error) {
            dispose();
            throw error;
        }
        return true;
    }

    return { open, createElement, makeRows, makeGroup, makeDisclosure, makeJson };
})();
