/** Account Settings demonstration: sample identity, local avatar preview and authentication mockup. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountSettingsDemo = (function () {
    function open() {
        const shared = window.PluralBridge.settingsDemoDialog;
        const { createElement, makeRows, makeGroup } = shared;
        let profileAvatarUrl = null;
        const pages = [
            { title: "Profile" },
            { title: "Authentication" },
            { title: "Security" },
            { title: "Settings" }
        ];

        function makeAccountProfile() {
            const article = createElement("div", "settings-demo-page");
            article.append(createElement("h3", "settings-demo-page-title", "Profile"),
                createElement("p", "settings-demo-description", "View your account details and update your profile image."));
            const card = createElement("div", "settings-demo-profile-card");
            const controls = createElement("div", "settings-demo-avatar-controls");
            const avatar = createElement("div", "settings-demo-profile-avatar");
            const initials = createElement("span", "", "E9");
            avatar.append(initials);
            const change = createElement("button", "settings-demo-avatar-change", "Change image");
            change.type = "button";
            const input = createElement("input", "");
            input.type = "file";
            input.accept = "image/*";
            input.hidden = true;
            const status = createElement("span", "settings-demo-avatar-status");
            status.setAttribute("role", "status");

            function paintAvatar() {
                avatar.replaceChildren(initials);
                if (!profileAvatarUrl) return;
                const url = profileAvatarUrl;
                const image = createElement("img", "");
                image.alt = "Profile avatar preview";
                image.addEventListener("error", function () {
                    if (profileAvatarUrl !== url) return;
                    URL.revokeObjectURL(url);
                    profileAvatarUrl = null;
                    avatar.replaceChildren(initials);
                    status.textContent = "The selected image could not be displayed.";
                });
                image.src = url;
                avatar.replaceChildren(image);
            }

            change.addEventListener("click", function () { input.click(); });
            input.addEventListener("change", function () {
                const file = input.files && input.files[0];
                input.value = "";
                if (!file) return;
                if (!file.type.startsWith("image/")) {
                    status.textContent = "Select an image file.";
                    return;
                }
                const nextUrl = URL.createObjectURL(file);
                if (profileAvatarUrl) URL.revokeObjectURL(profileAvatarUrl);
                profileAvatarUrl = nextUrl;
                status.textContent = "";
                paintAvatar();
            });
            controls.append(avatar, change, input);
            const identity = createElement("div", "settings-demo-profile-identity");
            const name = createElement("h4", "settings-demo-profile-name", "Example 9");
            const email = createElement("div", "settings-demo-profile-email");
            const envelope = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            envelope.setAttribute("viewBox", "0 0 24 24");
            envelope.setAttribute("fill", "none");
            envelope.setAttribute("stroke", "currentColor");
            envelope.setAttribute("stroke-width", "1.75");
            envelope.setAttribute("stroke-linecap", "round");
            envelope.setAttribute("stroke-linejoin", "round");
            envelope.setAttribute("aria-hidden", "true");
            envelope.setAttribute("focusable", "false");
            const frame = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            frame.setAttribute("x", "3");
            frame.setAttribute("y", "5");
            frame.setAttribute("width", "18");
            frame.setAttribute("height", "14");
            frame.setAttribute("rx", "2");
            const flap = document.createElementNS("http://www.w3.org/2000/svg", "path");
            flap.setAttribute("d", "M3 7l9 6 9-6");
            envelope.append(frame, flap);
            email.append(envelope, createElement("span", "", "example9@example.test"));
            identity.append(name, email);
            card.append(controls, identity);
            paintAvatar();
            article.append(createElement("h4", "settings-demo-group-title", "Settings"), card, status);
            return article;
        }

        // Apple and GitHub: Simple Icons (https://github.com/simple-icons/simple-icons).
        // Google: Devicon (https://github.com/devicons/devicon).
        /*
         * The MIT License (MIT)
         * 
         * Copyright (c) 2015 konpa
         * 
         * Permission is hereby granted, free of charge, to any person obtaining a copy of
         * this software and associated documentation files (the "Software"), to deal in
         * the Software without restriction, including without limitation the rights to
         * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
         * the Software, and to permit persons to whom the Software is furnished to do so,
         * subject to the following conditions:
         * 
         * The above copyright notice and this permission notice shall be included in all
         * copies or substantial portions of the Software.
         * 
         * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
         * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
         * FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
         * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
         * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
         * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
         */
        function makeSocialProvider(provider) {
            const icons = {"Apple":{"viewBox":"0 0 24 24","paths":[["currentColor","M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"]]},"Google":{"viewBox":"0 0 128 128","paths":[["#fff","M44.59 4.21a63.28 63.28 0 004.33 120.9 67.6 67.6 0 0032.36.35 57.13 57.13 0 0025.9-13.46 57.44 57.44 0 0016-26.26 74.33 74.33 0 001.61-33.58H65.27v24.69h34.47a29.72 29.72 0 01-12.66 19.52 36.16 36.16 0 01-13.93 5.5 41.29 41.29 0 01-15.1 0A37.16 37.16 0 0144 95.74a39.3 39.3 0 01-14.5-19.42 38.31 38.31 0 010-24.63 39.25 39.25 0 019.18-14.91A37.17 37.17 0 0176.13 27a34.28 34.28 0 0113.64 8q5.83-5.8 11.64-11.63c2-2.09 4.18-4.08 6.15-6.22A61.22 61.22 0 0087.2 4.59a64 64 0 00-42.61-.38z"],["#e33629","M44.59 4.21a64 64 0 0142.61.37 61.22 61.22 0 0120.35 12.62c-2 2.14-4.11 4.14-6.15 6.22Q95.58 29.23 89.77 35a34.28 34.28 0 00-13.64-8 37.17 37.17 0 00-37.46 9.74 39.25 39.25 0 00-9.18 14.91L8.76 35.6A63.53 63.53 0 0144.59 4.21z"],["#f8bd00","M3.26 51.5a62.93 62.93 0 015.5-15.9l20.73 16.09a38.31 38.31 0 000 24.63q-10.36 8-20.73 16.08a63.33 63.33 0 01-5.5-40.9z"],["#587dbd","M65.27 52.15h59.52a74.33 74.33 0 01-1.61 33.58 57.44 57.44 0 01-16 26.26c-6.69-5.22-13.41-10.4-20.1-15.62a29.72 29.72 0 0012.66-19.54H65.27c-.01-8.22 0-16.45 0-24.68z"],["#319f43","M8.75 92.4q10.37-8 20.73-16.08A39.3 39.3 0 0044 95.74a37.16 37.16 0 0014.08 6.08 41.29 41.29 0 0015.1 0 36.16 36.16 0 0013.93-5.5c6.69 5.22 13.41 10.4 20.1 15.62a57.13 57.13 0 01-25.9 13.47 67.6 67.6 0 01-32.36-.35 63 63 0 01-23-11.59A63.73 63.73 0 018.75 92.4z"]]},"GitHub":{"viewBox":"0 0 24 24","paths":[["currentColor","M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"]]}};
            const definition = icons[provider];
            const identity = createElement("span", "settings-demo-social-provider");
            const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            svg.setAttribute("class", "settings-demo-social-provider-icon");
            svg.setAttribute("viewBox", definition.viewBox);
            svg.setAttribute("aria-hidden", "true");
            svg.setAttribute("focusable", "false");
            definition.paths.forEach(function ([fill, data]) {
                const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
                path.setAttribute("fill", fill);
                path.setAttribute("d", data);
                svg.append(path);
            });
            identity.append(svg, createElement("span", "", provider));
            const cell = createElement("td", "");
            cell.append(identity);
            return cell;
        }

        function makeAccountAuthentication() {
            const article = createElement("div", "settings-demo-page");
            const heading = createElement("div", "settings-demo-auth-heading");
            heading.append(createElement("h3", "settings-demo-page-title", "Authentication"));
            const docs = createElement("button", "settings-demo-auth-docs", "View docs");
            docs.type = "button";
            docs.disabled = true;
            docs.title = "Demo only";
            heading.append(docs);
            article.append(heading, createElement("p", "settings-demo-description",
                "Manage your password and two-factor authentication methods to keep your account secure."));

            function statusBadge(text) {
                return createElement("span", "settings-demo-auth-status", text);
            }

            function actionRow(name, description, action) {
                const row = createElement("div", "settings-demo-auth-row");
                const identity = createElement("div", "settings-demo-auth-identity");
                identity.append(createElement("div", "settings-demo-auth-label", name),
                    createElement("p", "settings-demo-auth-description", description));
                const button = createElement("button", "settings-demo-neutral-button", action);
                button.type = "button";
                button.disabled = true;
                button.title = "Demo only";
                row.append(identity, button);
                return row;
            }

            const factors = createElement("div", "settings-demo-auth-card");
            factors.append(
                actionRow("Security Key Authentication", "Add a hardware security key as a two-factor authentication method.", "Add key"),
                actionRow("Mobile App Authentication", "Secure your account with TOTP two-factor authentication.", "Set up"),
                actionRow("Email Authentication", "Receive authentication codes by email as a two-factor authentication method.", "Enable")
            );
            const factorGroup = makeGroup("Two-Factor Authentication", factors);
            factorGroup.firstElementChild.append(statusBadge("Inactive"));
            article.append(factorGroup);

            const login = createElement("div", "settings-demo-auth-card");
            login.append(actionRow("Password", "Change your password any time. This does not affect your two-factor authentication configuration.", "Change password"));
            const social = createElement("div", "settings-demo-social");
            const socialHeading = createElement("h5", "settings-demo-group-title", "Social login");
            socialHeading.append(statusBadge("Inactive"));
            social.append(socialHeading);

            const table = createElement("table", "settings-demo-social-table");
            const head = createElement("thead", "");
            const headers = createElement("tr", "");
            ["Provider", "Status", "Connected on"].forEach(function (name) {
                const cell = createElement("th", "", name);
                cell.scope = "col";
                headers.append(cell);
            });
            head.append(headers);
            const body = createElement("tbody", "");
            ["Apple", "Google", "GitHub"].forEach(function (provider) {
                const row = createElement("tr", "");
                const status = createElement("td", "");
                status.append(statusBadge("Not connected"));
                row.append(makeSocialProvider(provider), status, createElement("td", "", "—"));
                body.append(row);
            });
            table.append(head, body);
            const tableWrap = createElement("div", "settings-demo-social-table-wrap");
            tableWrap.append(table);
            social.append(tableWrap);
            login.append(social);
            article.append(makeGroup("Password & Login", login));
            return article;
        }

        function makeAccountSecurity() {
            const article = createElement("div", "settings-demo-page");
            article.append(createElement("h3", "settings-demo-page-title", "Login events"),
                createElement("p", "settings-demo-description", "View recent login activity to monitor for unauthorized access."));

            // Synthetic demo records only. The IP addresses are reserved for documentation.
            const records = [
                ["2026-12-24", "14:59:35", true, "192.0.2.41", "United States", "Example broadband"],
                ["2026-12-23", "09:18:27", false, "198.51.100.72", "United States", "Example broadband"],
                ["2026-12-18", "17:34:43", true, "192.0.2.41", "United States", "Example broadband"],
                ["2026-12-12", "08:41:06", true, "192.0.2.41", "United States", "Example broadband"],
                ["2026-12-08", "12:36:14", true, "2001:db8:12::45", "United States", "Example mobile"],
                ["2026-12-02", "11:34:05", true, "192.0.2.41", "United States", "Example broadband"],
                ["2026-11-28", "19:36:19", true, "192.0.2.41", "United States", "Example broadband"],
                ["2026-11-21", "20:08:57", true, "203.0.113.18", "United States", "Example mobile"],
                ["2026-11-16", "12:47:40", true, "192.0.2.41", "United States", "Example broadband"]
            ];
            let descending = true;
            let pageSize = 20;
            let page = 0;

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
            article.append(tableWrap);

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
            article.append(footer);

            function paint() {
                const sorted = descending ? records : records.slice().reverse();
                const start = page * pageSize;
                const visible = sorted.slice(start, start + pageSize);
                timeHeader.setAttribute("aria-sort", descending ? "descending" : "ascending");
                sort.textContent = descending ? "Time ↓" : "Time ↑";
                body.replaceChildren();
                visible.forEach(function ([date, time, successful, ip, country, network]) {
                    const row = createElement("tr", "");
                    const timeCell = createElement("td", "settings-demo-login-time");
                    timeCell.append(createElement("span", "", date), createElement("span", "settings-demo-login-clock", time));
                    const statusCell = createElement("td", "");
                    const status = createElement("span", "settings-demo-login-status", successful ? "Successful" : "Rejected");
                    status.dataset.outcome = successful ? "success" : "rejected";
                    statusCell.append(status);
                    row.append(timeCell, statusCell, createElement("td", "settings-demo-login-ip", ip),
                        createElement("td", "", country), createElement("td", "", network));
                    body.append(row);
                });
                count.textContent = (start + 1) + "–" + (start + visible.length) + " of " + records.length;
                prev.disabled = page === 0;
                next.disabled = start + visible.length >= records.length;
            }
            sort.addEventListener("click", function () { descending = !descending; page = 0; paint(); });
            sizes.addEventListener("change", function () { pageSize = Number(sizes.value); page = 0; paint(); });
            prev.addEventListener("click", function () { if (page > 0) { page--; paint(); } });
            next.addEventListener("click", function () { if ((page + 1) * pageSize < records.length) { page++; paint(); } });
            paint();
            return article;
        }

        function makeAccountSettings() {
            const article = createElement("div", "settings-demo-page");
            article.append(createElement("h3", "settings-demo-page-title", "Settings"),
                createElement("p", "settings-demo-description", "Manage your account details and review our approach to privacy."));
            article.append(makeGroup("Account details", makeRows([["Account name", "Example 9"]])));

            const card = createElement("div", "settings-demo-account-privacy");
            const copy = createElement("div", "settings-demo-account-privacy-copy");
            copy.append(createElement("h5", "settings-demo-account-privacy-title", "Privacy and data ownership"),
                createElement("p", "settings-demo-account-privacy-description",
                    "Your data belongs to you. PluralBridge is designed to keep your sensitive information under your control and to let you choose who can view or change it."));
            const review = createElement("a", "settings-demo-account-privacy-link", "Review");
            review.href = "https://thepluralbridge.org/safety";
            review.target = "_blank";
            review.rel = "noopener noreferrer";
            review.setAttribute("aria-label", "Review PluralBridge safety and privacy guidance (opens in a new tab)");
            const icon = createElement("span", "settings-demo-account-privacy-external", "↗");
            icon.setAttribute("aria-hidden", "true");
            review.append(icon);
            card.append(copy, review);
            article.append(makeGroup("Privacy and data", card));
            return article;
        }

        function renderPage(page) {
            if (page.title === "Profile") return makeAccountProfile();
            if (page.title === "Authentication") return makeAccountAuthentication();
            if (page.title === "Security") return makeAccountSecurity();
            if (page.title === "Settings") return makeAccountSettings();
            return null;
        }

        return shared.open({
            kind: "account", title: "Account Settings", closeLabel: "Close account demo",
            navigationLabel: "Account categories", pages, renderPage,
            onClose: function () {
                if (profileAvatarUrl) {
                    URL.revokeObjectURL(profileAvatarUrl);
                    profileAvatarUrl = null;
                }
            }
        });
    }
    return { open };
})();
