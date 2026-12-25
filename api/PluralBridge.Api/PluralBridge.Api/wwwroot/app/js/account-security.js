// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Production Security presentation. Security reads and session actions await API integration. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountSecurity = (function () {
    function createElement(tagName, className, textContent) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        if (textContent !== undefined && textContent !== null) element.textContent = textContent;
        return element;
    }

    function makeGroup(heading, child) {
        const section = createElement("section", "account-security-group");
        section.append(createElement("h4", "account-security-group-title", heading), child);
        return section;
    }

    function makeUnavailableButton(text, className) {
        const button = createElement("button", "account-security-neutral-button" + (className ? " " + className : ""), text);
        button.type = "button";
        button.disabled = true;
        button.title = "Security services are not connected yet";
        return button;
    }

    function securityRow(name, description) {
        const row = createElement("div", "account-security-row");
        const identity = createElement("div", "account-security-identity");
        identity.append(createElement("div", "account-security-label", name),
            createElement("p", "account-security-row-description", description));
        const detail = createElement("div", "account-security-detail");
        detail.append(createElement("span", "account-security-status", "Not loaded"));
        row.append(identity, detail);
        return row;
    }

    function buildAccountSecurity() {
        const card = createElement("div", "account-security-card");
        card.append(
            securityRow("Email verification", "Verification status for the email address associated with your account."),
            securityRow("Account lock", "Whether access to your account is restricted.")
        );
        return makeGroup("Account security", card);
    }

    function buildUnavailableTable(label, columns, message, className, sortableTime) {
        const wrap = createElement("div", "account-security-table-wrap");
        wrap.tabIndex = 0;
        wrap.setAttribute("role", "region");
        wrap.setAttribute("aria-label", label);
        const table = createElement("table", "account-security-table" + (className ? " " + className : ""));
        const head = createElement("thead", "");
        const headers = createElement("tr", "");
        columns.forEach(function (column, index) {
            const cell = createElement("th", "", sortableTime && index === 0 ? "" : column);
            cell.scope = "col";
            if (sortableTime && index === 0) {
                const sort = makeUnavailableButton("Time ↓", "account-security-sort");
                sort.setAttribute("aria-label", "Sort login events by time");
                cell.append(sort);
            }
            headers.append(cell);
        });
        head.append(headers);
        const body = createElement("tbody", "");
        const row = createElement("tr", "");
        const empty = createElement("td", "account-security-unavailable", message);
        empty.colSpan = columns.length;
        row.append(empty);
        body.append(row);
        table.append(head, body);
        wrap.append(table);
        return wrap;
    }

    function buildActiveSessions() {
        const content = createElement("div", "");
        const toolbar = createElement("div", "account-security-session-toolbar");
        const description = createElement("p", "account-security-row-description",
            "Review devices signed in to your account and revoke sessions you no longer use.");
        const revoke = makeUnavailableButton("Revoke all other sessions", "account-security-revoke");
        toolbar.append(description, revoke);
        const table = buildUnavailableTable("Active sessions table",
            ["Device / browser", "IP address / country", "Last activity", "Session"],
            "Active session data is not available yet.", "account-security-session-table", false);
        content.append(toolbar, table);
        return makeGroup("Active sessions", content);
    }

    function buildLoginEvents() {
        const content = createElement("div", "");
        content.append(createElement("p", "account-security-row-description account-security-login-description",
            "View recent login activity to monitor for unauthorized access."));
        const table = buildUnavailableTable("Login events table",
            ["Time", "Status", "IP address", "Country", "Network"],
            "Login event data is not available yet.", "", true);
        const footer = createElement("div", "account-security-login-footer");
        const label = createElement("label", "account-security-login-page-size", "Per page");
        const sizes = createElement("select", "");
        [5, 10, 20].forEach(function (size) {
            const option = createElement("option", "", String(size));
            option.value = String(size);
            sizes.append(option);
        });
        sizes.value = "20";
        sizes.disabled = true;
        label.append(sizes);
        const navigation = createElement("div", "account-security-login-pagination");
        const prev = makeUnavailableButton("‹");
        const next = makeUnavailableButton("›");
        prev.setAttribute("aria-label", "Previous page");
        next.setAttribute("aria-label", "Next page");
        navigation.append(prev, next);
        footer.append(label, navigation);
        content.append(table, footer);
        return makeGroup("Login events", content);
    }

    function buildSecurity() {
        const article = createElement("div", "account-security-content");
        article.append(createElement("p", "account-security-description",
            "Monitor account security, manage active sessions, and review recent login activity."),
            createElement("p", "account-security-availability",
                "Security services are not connected yet. Account status and session actions are unavailable."),
            buildAccountSecurity(), buildActiveSessions(), buildLoginEvents());
        return article;
    }

    function render() {
        const host = document.getElementById("appOutput");
        if (!host || host.querySelector(":scope > .account-security-screen")) return;
        // Prevent an earlier Session request from replacing this page.
        if (typeof contractRenderGeneration === "number") contractRenderGeneration += 1;
        clearOutput();
        const frame = createAppPage("Security");
        frame.page.classList.add("account-security-screen");
        frame.page.dataset.shellScreen = "security";
        frame.body.classList.add("account-security-form");
        frame.body.append(buildSecurity());
        host.appendChild(frame.page);
    }
    return { render };
})();
