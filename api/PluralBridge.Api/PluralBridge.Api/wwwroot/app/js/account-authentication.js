// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Production authentication presentation and authenticated password change. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountAuthentication = (function () {
    function createElement(tagName, className, textContent) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        if (textContent !== undefined && textContent !== null) element.textContent = textContent;
        return element;
    }
    function makeGroup(heading, child) {
        const section = createElement("section", "account-authentication-group");
        section.append(createElement("h4", "account-authentication-group-title", heading), child);
        return section;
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
        const identity = createElement("span", "account-authentication-social-provider");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "account-authentication-social-provider-icon");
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

    function addPasswordChange(login, row) {
        const button = row.querySelector("button");
        button.disabled = false;
        button.removeAttribute("title");
        button.setAttribute("aria-expanded", "false");
        const status = createElement("p", "account-authentication-password-status");
        status.setAttribute("role", "status");
        status.setAttribute("aria-live", "polite");
        status.hidden = true;
        login.append(status);

        function showStatus(message, isError) {
            status.textContent = message;
            status.hidden = !message;
            status.classList.toggle("is-error", isError);
        }

        button.addEventListener("click", function () {
            showStatus("", false);
            button.disabled = true;
            button.setAttribute("aria-expanded", "true");
            const form = createElement("form", "account-authentication-password-form");
            form.setAttribute("aria-label", "Change password");
            form.autocomplete = "on";
            form.noValidate = true;
            const fields = createElement("div", "account-authentication-password-fields");

            const passwordControls = [];

            function passwordField(label, name, autocomplete) {
                const wrapper = createElement("div", "account-authentication-password-field");
                const labelElement = createElement("label", "", label);
                const inputWrap = createElement("div", "account-authentication-password-input-wrap");
                const input = createElement("input", "");
                input.id = "account-authentication-" + name;
                labelElement.htmlFor = input.id;
                input.type = "password";
                input.name = name;
                input.autocomplete = autocomplete;
                input.required = true;

                const toggle = createElement("button", "account-authentication-password-toggle");
                toggle.type = "button";
                toggle.setAttribute("aria-controls", input.id);
                const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
                svg.setAttribute("viewBox", "0 0 24 24");
                svg.setAttribute("aria-hidden", "true");
                svg.setAttribute("focusable", "false");
                const eye = document.createElementNS("http://www.w3.org/2000/svg", "path");
                eye.setAttribute("fill", "currentColor");
                eye.setAttribute("d", "M12 5c-4.6 0-8.4 2.9-10 7 1.6 4.1 5.4 7 10 7s8.4-2.9 10-7c-1.6-4.1-5.4-7-10-7Zm0 12c-2.8 0-5-2.2-5-5s2.2-5 5-5 5 2.2 5 5-2.2 5-5 5Zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z");
                const slash = document.createElementNS("http://www.w3.org/2000/svg", "path");
                slash.setAttribute("class", "account-authentication-password-eye-slash");
                slash.setAttribute("d", "M3 3l18 18");
                slash.setAttribute("fill", "none");
                slash.setAttribute("stroke", "currentColor");
                slash.setAttribute("stroke-width", "2");
                slash.setAttribute("stroke-linecap", "round");
                svg.append(eye, slash);
                toggle.append(svg);
                function setVisible(visible) {
                    input.type = visible ? "text" : "password";
                    const action = (visible ? "Hide " : "Show ") + label.toLowerCase();
                    toggle.setAttribute("aria-label", action);
                    toggle.setAttribute("aria-pressed", String(visible));
                    toggle.title = action;
                }
                setVisible(false);
                toggle.addEventListener("click", function () {
                    setVisible(input.type === "password");
                });
                passwordControls.push({ toggle, hide: function () { setVisible(false); } });
                inputWrap.append(input, toggle);
                wrapper.append(labelElement, inputWrap);
                fields.append(wrapper);
                return input;
            }

            const current = passwordField("Current password", "currentPassword", "current-password");
            const next = passwordField("New password", "newPassword", "new-password");
            const confirm = passwordField("Confirm new password", "confirmNewPassword", "new-password");
            // Match the existing Create account password checklist and the API's shared policy.
            const minimumPasswordLength = 8;
            next.minLength = minimumPasswordLength;
            confirm.minLength = minimumPasswordLength;
            const passwordRequirements = "Your new password must contain at least " + minimumPasswordLength +
                " characters, one number, one special character, and no leading or trailing whitespace.";
            const rules = [
                { label: minimumPasswordLength + " characters", test: value => value.length >= minimumPasswordLength },
                { label: "1 number", test: value => /\d/.test(value) },
                { label: "1 special character e.g., $, !, @, %, &", test: value => /[^A-Za-z0-9\s]/.test(value) },
                { label: "No leading or trailing whitespace", test: value => value.length > 0 && value === value.trim() }
            ];
            const checklist = createElement("div", "account-authentication-password-rules");
            checklist.id = "account-authentication-password-rules";
            checklist.append(createElement("p", "account-authentication-password-rules-title",
                "Try a password that contains at least:"));
            const ruleList = createElement("ul", "");
            rules.forEach(function (rule) {
                const item = createElement("li", "");
                const mark = createElement("span", "account-authentication-password-rule-mark");
                mark.setAttribute("aria-hidden", "true");
                item.append(mark, createElement("span", "", rule.label));
                rule.item = item;
                ruleList.append(item);
            });
            checklist.append(ruleList);
            next.closest(".account-authentication-password-field").append(checklist);
            next.setAttribute("aria-describedby", checklist.id);
            function refreshPasswordRules() {
                rules.forEach(function (rule) {
                    const met = rule.test(next.value);
                    rule.item.classList.toggle("is-met", met);
                    rule.item.setAttribute("aria-label", rule.label + (met ? ": met" : ": not met"));
                });
            }
            const actions = createElement("div", "member-add-dialog-actions account-authentication-password-actions");
            const cancel = createElement("button", "member-add-dialog-cancel", "Cancel");
            const save = createElement("button", "member-add-dialog-save", "Change password");
            cancel.type = "button";
            save.type = "submit";
            actions.append(cancel, save);
            form.append(fields, actions);
            login.insertBefore(form, status);
            let saving = false;
            let retryAllowed = true;

            function resetPasswords() {
                form.reset();
                passwordControls.forEach(function (control) { control.hide(); });
                refreshPasswordRules();
            }

            function sync() {
                save.disabled = saving || !retryAllowed;
                cancel.disabled = saving;
                current.disabled = next.disabled = confirm.disabled = saving || !retryAllowed;
                passwordControls.forEach(function (control) {
                    control.toggle.disabled = saving || !retryAllowed;
                });
            }
            function close() {
                resetPasswords();
                form.remove();
                button.disabled = false;
                button.setAttribute("aria-expanded", "false");
                button.focus();
            }
            cancel.addEventListener("click", function () {
                if (saving) return;
                if (retryAllowed) showStatus("", false);
                close();
            });
            form.addEventListener("input", function () {
                refreshPasswordRules();
                if (retryAllowed) {
                    if (confirm.value && next.value !== confirm.value) {
                        showStatus("The new passwords do not match.", true);
                    } else {
                        showStatus("", false);
                    }
                }
                sync();
            });
            async function submitPasswordChange() {
                if (saving || !retryAllowed) return;
                if (!current.value.trim()) {
                    showStatus("Enter your current password.", true);
                    current.focus();
                    return;
                }
                if (!rules.every(function (rule) { return rule.test(next.value); })) {
                    showStatus(passwordRequirements, true);
                    next.focus();
                    return;
                }
                if (next.value !== confirm.value) {
                    showStatus("The new passwords do not match.", true);
                    confirm.focus();
                    return;
                }
                const body = JSON.stringify({ currentPassword: current.value, newPassword: next.value });
                saving = true;
                showStatus("Changing password...", false);
                let responseStatus = null;
                let rejection = null;
                let requestStarted = false;
                try {
                    resetPasswords();
                    sync();
                    requestStarted = true;
                    const result = await window.PluralBridge.apiClient.fetchJson("/api/account/change-password", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body,
                        onResponse: function (response) {
                            responseStatus = response.status;
                            if (response.status === 400) {
                                rejection = response.clone().json().catch(function () { return null; });
                            }
                        }
                    });
                    if (!result || result.succeeded !== true) {
                        throw new Error("Password change could not be confirmed.");
                    }
                    close();
                    showStatus("Password changed successfully.", false);
                } catch (error) {
                    const failure = rejection ? await rejection : null;
                    if (!requestStarted) {
                        showStatus("The password change could not be prepared. Please try again.", true);
                    } else if (responseStatus === 400 && failure && failure.succeeded === false && failure.outcome === "rejected") {
                        showStatus(failure.message || "Password change was rejected. Check your current password and try again.", true);
                    } else if (responseStatus === 401 || responseStatus === 403) {
                        retryAllowed = false;
                        showStatus("Your session is unavailable. Sign in again before changing your password.", true);
                    } else {
                        retryAllowed = false;
                        showStatus("The password change outcome could not be confirmed. Verify which password works before attempting another change.", true);
                    }
                } finally {
                    saving = false;
                    if (form.isConnected) {
                        sync();
                        if (retryAllowed) current.focus();
                    }
                }
            }
            save.addEventListener("click", function (event) {
                event.preventDefault();
                void submitPasswordChange();
            });
            form.addEventListener("submit", function (event) {
                event.preventDefault();
                void submitPasswordChange();
            });
            refreshPasswordRules();
            sync();
            current.focus();
        });
    }

    function buildAuthentication() {
        const article = createElement("div", "account-authentication-content");
        article.append(createElement("p", "account-authentication-description",
            "Manage your password and two-factor authentication methods to keep your account secure."),
            createElement("p", "account-authentication-availability",
                "Two-factor authentication and social login are not yet available."));

        function statusBadge(text) {
            return createElement("span", "account-authentication-auth-status", text);
        }

        function actionRow(name, description, action) {
            const row = createElement("div", "account-authentication-auth-row");
            const identity = createElement("div", "account-authentication-auth-identity");
            identity.append(createElement("div", "account-authentication-auth-label", name),
                createElement("p", "account-authentication-auth-description", description));
            const button = createElement("button", "account-authentication-neutral-button", action);
            button.type = "button";
            button.disabled = true;
            button.title = "Authentication services are not connected yet";
            row.append(identity, button);
            return row;
        }

        const factors = createElement("div", "account-authentication-auth-card");
        factors.append(
            actionRow("Security Key Authentication", "Add a hardware security key as a two-factor authentication method.", "Add key"),
            actionRow("Mobile App Authentication", "Secure your account with TOTP two-factor authentication.", "Set up"),
            actionRow("Email Authentication", "Receive authentication codes by email as a two-factor authentication method.", "Enable")
        );
        const factorGroup = makeGroup("Two-Factor Authentication", factors);
        factorGroup.firstElementChild.append(statusBadge("Not loaded"));
        article.append(factorGroup);

        const login = createElement("div", "account-authentication-auth-card");
        const passwordRow = actionRow("Password", "Change your account password.", "Change password");
        login.append(passwordRow);
        addPasswordChange(login, passwordRow);
        const social = createElement("div", "account-authentication-social");
        const socialHeading = createElement("h5", "account-authentication-group-title", "Social login");
        socialHeading.append(statusBadge("Not loaded"));
        social.append(socialHeading);

        const table = createElement("table", "account-authentication-social-table");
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
            status.append(statusBadge("Not loaded"));
            row.append(makeSocialProvider(provider), status, createElement("td", "", "—"));
            body.append(row);
        });
        table.append(head, body);
        const tableWrap = createElement("div", "account-authentication-social-table-wrap");
        tableWrap.append(table);
        social.append(tableWrap);
        login.append(social);
        article.append(makeGroup("Password & Login", login));
        return article;
    }

    function render() {
        const host = document.getElementById("appOutput");
        if (!host || host.querySelector(":scope > .account-authentication-screen")) return;
        // Prevent an earlier Session request from replacing this page.
        if (typeof contractRenderGeneration === "number") contractRenderGeneration += 1;
        clearOutput();
        const frame = createAppPage("Authentication");
        frame.page.classList.add("account-authentication-screen");
        frame.page.dataset.shellScreen = "authentication";
        frame.body.classList.add("account-authentication-form");
        const docs = createElement("button", "account-authentication-docs", "View docs");
        docs.type = "button";
        docs.disabled = true;
        docs.title = "Documentation link is not configured yet";
        frame.page.querySelector(".app-page-header").append(docs);
        frame.body.append(buildAuthentication());
        host.appendChild(frame.page);
    }
    return { render };
})();
