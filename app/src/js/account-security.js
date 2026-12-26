// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
// Live account status and current-session display. Security actions remain disabled.
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountSecurity = (function () {
    function createElement(tagName, className, textContent) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        if (textContent !== undefined && textContent !== null) element.textContent = textContent;
        return element;
    }

    function makeGroup(heading, child) {
        const section = createElement("section", "settings-demo-group");
        section.append(createElement("h4", "settings-demo-group-title", heading), child);
        return section;
    }

    /** Renders one UTC instant in the saved account timezone and refreshes after preference changes. */
    function appendTimestamp(cell, value) {
        const day = createElement("span", "");
        const clock = createElement("span", "settings-demo-login-clock");
        const date = value == null ? null : new Date(value);
        if (!date || !Number.isFinite(date.getTime())) {
            day.textContent = "Unknown";
        } else {
            const zone = window.PluralBridge.accountTimeZone;
            zone.bind(day, function () { return zone.formatParts(date).date; });
            zone.bind(clock, function () { return zone.formatParts(date).time; });
        }
        cell.append(day, clock);
    }

    function makeAccountSecurity(accountSecurity) {
        const article = createElement("div", "settings-demo-page");
        article.append(createElement("p", "settings-demo-description",
                "Monitor account security, manage active sessions, and review recent login activity."));

        const securityCard = createElement("div", "settings-demo-auth-card");
        function securityRow(name, description, value, isHealthy) {
            const row = createElement("div", "settings-demo-auth-row");
            const identity = createElement("div", "settings-demo-auth-identity");
            identity.append(createElement("div", "settings-demo-auth-label", name),
                createElement("p", "settings-demo-auth-description", description));
            const status = createElement("span", "settings-demo-login-status", value);
            status.dataset.outcome = isHealthy ? "success" : "rejected";
            const detail = createElement("div", "settings-demo-security-detail");
            detail.append(status);
            row.append(identity, detail);
            return { row, detail };
        }
        const email = securityRow("Email verification", accountSecurity.email,
            accountSecurity.isEmailVerified ? "Verified" : "Verification required", accountSecurity.isEmailVerified);
        if (!accountSecurity.isEmailVerified) {
            const resend = createElement("button", "settings-demo-neutral-button", "Resend verification code");
            resend.type = "button";
            resend.disabled = true;
            resend.title = "Verification action is not connected";
            email.detail.append(resend);
        }
        const lock = securityRow("Account lock",
            accountSecurity.isLocked ? "Account recovery is required to restore access." : "Your account is available for sign-in.",
            accountSecurity.isLocked ? "Locked" : "Unlocked", !accountSecurity.isLocked);
        securityCard.append(email.row, lock.row);
        article.append(makeGroup("Account security", securityCard));

        const current = accountSecurity.session;
        const sessions = [{
            id: current.sessionId, device: current.device || "Unknown", browser: current.browser || "Unknown",
            ip: current.ipAddress || "Unknown", country: current.countryCode || "Unknown",
            lastActivityAtUtc: current.lastActivityAtUtc,
            current: current.isCurrentSession
        }];

        const sessionContent = createElement("div", "");
        const sessionToolbar = createElement("div", "settings-demo-security-session-toolbar");
        const sessionDescription = createElement("p", "settings-demo-auth-description",
            "Review devices signed in to your account and revoke sessions you no longer use.");
        const revokeOthers = createElement("button", "settings-demo-neutral-button settings-demo-security-revoke", "Revoke all other sessions");
        revokeOthers.type = "button";
        sessionToolbar.append(sessionDescription, revokeOthers);
        const sessionWrap = createElement("div", "settings-demo-login-table-wrap");
        sessionWrap.tabIndex = 0;
        sessionWrap.setAttribute("role", "region");
        sessionWrap.setAttribute("aria-label", "Active sessions table");
        const sessionTable = createElement("table", "settings-demo-login-table settings-demo-security-session-table");
        const sessionHead = createElement("thead", "");
        const sessionHeaders = createElement("tr", "");
        ["Device / browser", "IP address / country", "Last activity", "Session"].forEach(function (label) {
            const cell = createElement("th", "", label);
            cell.scope = "col";
            sessionHeaders.append(cell);
        });
        sessionHead.append(sessionHeaders);
        const sessionBody = createElement("tbody", "");
        sessionTable.append(sessionHead, sessionBody);
        sessionWrap.append(sessionTable);
        const sessionStatus = createElement("p", "settings-demo-security-session-status");
        sessionStatus.setAttribute("role", "status");
        sessionContent.append(sessionToolbar, sessionWrap, sessionStatus);
        article.append(makeGroup("Active sessions", sessionContent));
        const attribution = createElement("p", "settings-demo-auth-description");
        const countrySource = createElement("a", "", "IP Geolocation by DB-IP");
        countrySource.href = "https://db-ip.com";
        countrySource.target = "_blank";
        countrySource.rel = "noopener noreferrer";
        attribution.append(countrySource);
        article.append(attribution);

        function paintSessions() {
            sessionBody.replaceChildren();
            sessions.forEach(function (session) {
                const row = createElement("tr", "");
                const device = createElement("td", "");
                device.append(createElement("span", "settings-demo-security-session-primary", session.device),
                    createElement("span", "settings-demo-login-clock", session.browser));
                const network = createElement("td", "settings-demo-login-ip");
                network.append(createElement("span", "", session.ip),
                    createElement("span", "settings-demo-login-clock", session.country));
                const activity = createElement("td", "settings-demo-login-time");
                appendTimestamp(activity, session.lastActivityAtUtc);
                const action = createElement("td", "settings-demo-security-session-action");
                if (session.current) {
                    const current = createElement("span", "settings-demo-login-status", "Current session");
                    current.dataset.outcome = "success";
                    action.append(current);
                } else {
                    const revoke = createElement("button", "settings-demo-neutral-button settings-demo-security-revoke", "Revoke");
                    revoke.type = "button";
                    revoke.setAttribute("aria-label", "Revoke " + session.device + " " + session.browser + " session");
                    action.append(revoke);
                }
                row.append(device, network, activity, action);
                sessionBody.append(row);
            });
            revokeOthers.disabled = sessions.every(session => session.current);
        }
        paintSessions();

        const loginContent = createElement("div", "");
        loginContent.append(createElement("p", "settings-demo-auth-description settings-demo-security-login-description",
            "View recent login activity to monitor for unauthorized access."));
        article.append(makeGroup("Login events", loginContent));

        let records = [];
        let descending = true;
        let pageSize = 20;
        let page = 0;
        let totalCount = 0;
        let loading = false;

        const tableWrap = createElement("div", "settings-demo-login-table-wrap");
        tableWrap.tabIndex = 0;
        tableWrap.setAttribute("role", "region");
        tableWrap.setAttribute("aria-label", "Login events table");
        const table = createElement("table", "settings-demo-login-table");
        const head = createElement("thead", "");
        const headers = createElement("tr", "");
        const timeHeader = createElement("th", "");
        timeHeader.scope = "col";
        const sort = createElement("button", "settings-demo-login-sort");
        sort.type = "button";
        timeHeader.append(sort);
        headers.append(timeHeader);
        ["Status", "IP address", "Country", "Network"].forEach(function (label) {
            const cell = createElement("th", "", label);
            cell.scope = "col";
            headers.append(cell);
        });
        head.append(headers);
        const body = createElement("tbody", "");
        table.append(head, body);
        tableWrap.append(table);
        loginContent.append(tableWrap);

        const footer = createElement("div", "settings-demo-login-footer");
        const label = createElement("label", "settings-demo-login-page-size", "Per page");
        const sizes = createElement("select", "");
        [5, 10, 20].forEach(function (size) {
            const option = createElement("option", "", String(size));
            option.value = String(size);
            sizes.append(option);
        });
        sizes.value = String(pageSize);
        label.append(sizes);
        const navigation = createElement("div", "settings-demo-login-pagination");
        const count = createElement("span", "settings-demo-login-count");
        count.setAttribute("aria-live", "polite");
        const prev = createElement("button", "settings-demo-neutral-button", "‹");
        const next = createElement("button", "settings-demo-neutral-button", "›");
        prev.type = next.type = "button";
        prev.setAttribute("aria-label", "Previous page");
        next.setAttribute("aria-label", "Next page");
        navigation.append(count, prev, next);
        footer.append(label, navigation);
        loginContent.append(footer);

        function paint() {
            const start = page * pageSize;
            const visible = records;
            timeHeader.setAttribute("aria-sort", descending ? "descending" : "ascending");
            sort.textContent = descending ? "Time ↓" : "Time ↑";
            body.replaceChildren();
            visible.forEach(function (event) {
                const successful = event.successful;
                const ip = event.ipAddress || "Unknown";
                const country = event.countryCode || "Unknown";
                const network = "Unknown";
                const row = createElement("tr", "");
                const timeCell = createElement("td", "settings-demo-login-time");
                appendTimestamp(timeCell, event.createdAtUtc);
                const statusCell = createElement("td", "");
                const status = createElement("span", "settings-demo-login-status", successful ? "Successful" : "Rejected");
                status.dataset.outcome = successful ? "success" : "rejected";
                statusCell.append(status);
                row.append(timeCell, statusCell, createElement("td", "settings-demo-login-ip", ip),
                    createElement("td", "", country), createElement("td", "", network));
                body.append(row);
            });
            count.textContent = visible.length ? (start + 1) + "–" + (start + visible.length) + " of " + totalCount : "0 of " + totalCount;
            updateControls();
        }

        function updateControls() {
            sort.disabled = loading;
            sizes.disabled = loading;
            prev.disabled = loading || page === 0;
            next.disabled = loading || (page + 1) * pageSize >= totalCount;
        }

        async function loadPage() {
            if (loading) return;
            loading = true;
            body.replaceChildren();
            count.textContent = "Loading login history…";
            updateControls();

            try {
                const url = "/api/account/security/login-events?page=" + page
                    + "&pageSize=" + pageSize + "&descending=" + descending;
                const response = await window.PluralBridge.apiClient.fetchJson(url);
                const host = document.getElementById("appOutput");
                if (!host || !host.contains(article)) return;
                if (!response || response.page !== page || response.pageSize !== pageSize
                    || response.descending !== descending || !Number.isSafeInteger(response.totalCount)
                    || response.totalCount < 0 || !Array.isArray(response.events)
                    || response.events.length > pageSize
                    || response.events.some(event => !event || typeof event.successful !== "boolean")) {
                    throw new Error("Invalid login history response.");
                }
                records = response.events;
                totalCount = response.totalCount;
                paint();
            } catch (error) {
                const host = document.getElementById("appOutput");
                if (!host || !host.contains(article)) return;
                records = [];
                totalCount = 0;
                body.replaceChildren();
                count.textContent = "Login history could not be loaded.";
            } finally {
                loading = false;
                updateControls();
            }
        }

        sort.addEventListener("click", function () {
            descending = !descending;
            page = 0;
            void loadPage();
        });
        sizes.addEventListener("change", function () {
            const selected = Number(sizes.value);
            if (![5, 10, 20].includes(selected)) return;
            pageSize = selected;
            page = 0;
            void loadPage();
        });
        prev.addEventListener("click", function () {
            if (loading || page === 0) return;
            page--;
            void loadPage();
        });
        next.addEventListener("click", function () {
            if (loading || (page + 1) * pageSize >= totalCount) return;
            page++;
            void loadPage();
        });




        paint();
        article.querySelectorAll("button, select").forEach(function (control) {
            if ([sort, sizes, prev, next].includes(control)) return;
            // Security actions will be connected separately; preserve the existing disabled controls.
            if (!control.disabled) control.dataset.guiOnly = "true";
            control.disabled = true;
        });
        void loadPage();
        return article;
    }

    async function render() {
        const host = document.getElementById("appOutput");
        if (!host || host.querySelector(":scope > .account-security-screen")) return;
        if (typeof contractRenderGeneration === "number") contractRenderGeneration += 1;
        clearOutput();
        const frame = createAppPage("Security");
        frame.page.classList.add("account-security-screen");
        frame.page.dataset.shellScreen = "security";
        frame.body.classList.add("account-security-form");
        const status = createElement("p", "settings-demo-description", "Loading account security…");
        status.setAttribute("role", "status");
        frame.body.append(status);
        host.appendChild(frame.page);

        try {
            const accountSecurity = await window.PluralBridge.apiClient.fetchJson("/api/account/security");
            if (!host.contains(frame.page)) return;
            if (!accountSecurity || typeof accountSecurity.email !== "string"
                || typeof accountSecurity.isEmailVerified !== "boolean"
                || typeof accountSecurity.isLocked !== "boolean"
                || !accountSecurity.session || accountSecurity.session.isCurrentSession !== true) {
                throw new Error("Invalid account security response.");
            }
            frame.body.replaceChildren(makeAccountSecurity(accountSecurity));
        } catch (error) {
            if (!host.contains(frame.page)) return;
            status.textContent = "Account security could not be loaded.";
            status.setAttribute("role", "alert");
        }
    }
    return { render };
})();
