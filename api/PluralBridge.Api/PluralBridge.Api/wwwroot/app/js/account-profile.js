// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Production account profile presentation. Read-only identity; local draft until the profile API is connected. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountProfile = (function () {
    function createElement(tagName, className, textContent) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        if (textContent !== undefined && textContent !== null) element.textContent = textContent;
        return element;
    }
    function makeGroup(heading, child) {
        const section = createElement("section", "account-profile-group");
        section.append(createElement("h4", "account-profile-group-title", heading), child);
        return section;
    }
    function buildProfile(account) {
        const savedProfile = { displayName: account.displayName || "", pronouns: "", description: "", avatarUrl: null };
        let draftProfile = { ...savedProfile };
        const article = createElement("div", "account-profile-content");
        article.append(createElement("p", "account-profile-description", "View your account details and update your profile information."));
        const card = createElement("div", "account-profile-card");
        const controls = createElement("div", "account-profile-avatar-controls");
        const avatar = createElement("div", "account-profile-avatar");
        const initials = createElement("span", "");
        const change = createElement("button", "account-profile-avatar-change", "Change image");
        change.type = "button";
        const input = createElement("input", "");
        input.type = "file";
        input.accept = "image/*";
        input.hidden = true;
        const status = createElement("span", "account-profile-avatar-status");
        status.setAttribute("role", "status");

        const actions = createElement("div", "member-add-dialog-actions account-profile-actions");
        const indicator = createElement("span", "member-card-unsaved-indicator", "Unsaved changes");
        indicator.setAttribute("role", "status");
        const cancel = createElement("button", "member-add-dialog-cancel", "Cancel");
        const save = createElement("button", "member-add-dialog-save", "Save");
        cancel.type = save.type = "button";
        actions.append(indicator, cancel, save);
        const dirtyLabels = new Map([["avatarUrl", change]]);

        function registerDirtyLabel(key, label) {
            dirtyLabels.set(key, label);
            label.classList.toggle("is-profile-field-dirty", savedProfile[key] !== draftProfile[key]);
        }
        function syncDirty() {
            dirtyLabels.forEach(function (label, key) {
                label.classList.toggle("is-profile-field-dirty", savedProfile[key] !== draftProfile[key]);
            });
            const dirty = Object.keys(savedProfile).some(key => savedProfile[key] !== draftProfile[key]);
            indicator.classList.toggle("is-visible", dirty);
            indicator.setAttribute("aria-hidden", String(!dirty));
            cancel.disabled = !dirty;
            save.disabled = true;
            save.title = "Profile saving is not connected yet.";
        }

        function updateInitials() {
            const words = draftProfile.displayName.trim().split(/\s+/).filter(Boolean);
            initials.textContent = words.length > 1
                ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
                : (words[0] || "?").slice(0, 2).toUpperCase();
        }

        function paintAvatar() {
            updateInitials();
            avatar.replaceChildren(initials);
            if (!draftProfile.avatarUrl) return;
            const url = draftProfile.avatarUrl;
            const image = createElement("img", "");
            image.alt = "Profile avatar preview";
            image.addEventListener("error", function () {
                if (draftProfile.avatarUrl !== url) return;
                if (savedProfile.avatarUrl === url) savedProfile.avatarUrl = null;
                draftProfile.avatarUrl = null;
                URL.revokeObjectURL(url);
                status.textContent = "The selected image could not be displayed.";
                avatar.replaceChildren(initials);
                syncDirty();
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
            const previous = draftProfile.avatarUrl;
            draftProfile.avatarUrl = URL.createObjectURL(file);
            if (previous && previous !== savedProfile.avatarUrl) URL.revokeObjectURL(previous);
            status.textContent = "";
            paintAvatar();
            syncDirty();
        });
        controls.append(avatar, change, input);

        function makePencil(label) {
            const edit = createElement("button", "account-profile-field-pencil");
            edit.type = "button";
            edit.title = "Change " + label.toLowerCase();
            edit.setAttribute("aria-label", edit.title);
            const pencil = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            pencil.setAttribute("viewBox", "0 0 24 24");
            pencil.setAttribute("fill", "none");
            pencil.setAttribute("stroke", "currentColor");
            pencil.setAttribute("stroke-width", "2");
            pencil.setAttribute("stroke-linecap", "round");
            pencil.setAttribute("stroke-linejoin", "round");
            pencil.setAttribute("aria-hidden", "true");
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", "M16 3l5 5-13 13H3v-5L16 3zm-3 3l5 5");
            pencil.append(path);
            edit.append(pencil);
            return edit;
        }

        function makeProfileTextField(key, label, placeholder, multiline, isName) {
            const field = createElement("div", "account-profile-field" +
                (isName ? " account-profile-name-field" : ""));
            let activeEditor = null;

            function paintView(restoreFocus) {
                activeEditor = null;
                field.replaceChildren();
                const heading = createElement("div", "account-profile-field-heading");
                const value = draftProfile[key];
                const headingLabel = isName
                    ? createElement("h4", "account-profile-name account-profile-field-label" +
                        (value.trim() ? "" : " is-empty"), value.trim() ? value : placeholder)
                    : createElement("strong", "account-profile-field-label", label + ":");
                registerDirtyLabel(key, headingLabel);
                heading.append(headingLabel);
                const edit = multiline || isName ? makePencil(label)
                    : createElement("button", "account-profile-avatar-change", "Change pronouns");
                edit.type = "button";
                if (multiline || isName) heading.append(edit);
                field.append(heading);
                if (!isName) field.append(createElement("div", "account-profile-field-value" +
                    (value.trim() ? "" : " is-empty"), value.trim() ? value : placeholder));
                if (!multiline && !isName) field.append(edit);
                edit.addEventListener("click", paintEditor);
                if (restoreFocus) edit.focus();
            }

            function paintEditor() {
                const original = draftProfile[key];
                field.replaceChildren();
                const editorLabel = createElement("strong", "account-profile-field-label", label + ":");
                registerDirtyLabel(key, editorLabel);
                field.append(editorLabel);
                const editor = createElement(multiline ? "textarea" : "input", "account-profile-field-control");
                activeEditor = editor;
                if (multiline) editor.rows = 4;
                else editor.type = "text";
                editor.value = original;
                editor.placeholder = placeholder;
                editor.setAttribute("aria-label", label);
                editor.addEventListener("input", function () {
                    draftProfile[key] = editor.value;
                    if (isName) updateInitials();
                    syncDirty();
                });
                editor.addEventListener("blur", function () {
                    if (activeEditor === editor) paintView(false);
                });
                editor.addEventListener("keydown", function (event) {
                    if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        draftProfile[key] = original;
                        if (isName) updateInitials();
                        syncDirty();
                        paintView(true);
                    } else if (!multiline && event.key === "Enter") {
                        event.preventDefault();
                        paintView(true);
                    }
                });
                field.append(editor);
                editor.focus();
            }

            paintView(false);
            return { element: field, render: function () { paintView(false); } };
        }

        const identity = createElement("div", "account-profile-identity");
        const name = makeProfileTextField("displayName", "Display name", "Enter name", false, true);
        const email = createElement("div", "account-profile-email");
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
        email.append(envelope, createElement("span", "", account.email || ""));
        const accountStatus = createElement("div", "account-profile-status");
        accountStatus.append(createElement("span", "", "Account status:"),
            createElement("span", "account-profile-status-value" +
                (account.accountStatus?.isActive ? "" : " is-inactive"), account.accountStatus?.statusName || "Unknown"));
        identity.append(name.element, email, accountStatus);
        card.append(controls, identity);
        article.append(createElement("h4", "account-profile-group-title", "Settings"), card, status);

        const fields = createElement("div", "account-profile-fields");
        const pronouns = makeProfileTextField("pronouns", "Pronouns", "Enter pronouns", false, false);
        const description = makeProfileTextField("description", "Description", "Enter description", true, false);
        fields.append(pronouns.element, description.element);
        article.append(makeGroup("Profile details", fields), actions);

        function paintProfile() {
            paintAvatar();
            name.render();
            pronouns.render();
            description.render();
            syncDirty();
        }
        cancel.addEventListener("click", function () {
            const previous = draftProfile.avatarUrl;
            draftProfile = { ...savedProfile };
            if (previous && previous !== savedProfile.avatarUrl) URL.revokeObjectURL(previous);
            status.textContent = "";
            paintProfile();
        });
        paintProfile();
        return {
            article,
            dispose: function () {
                if (draftProfile.avatarUrl) URL.revokeObjectURL(draftProfile.avatarUrl);
                draftProfile.avatarUrl = null;
            }
        };
    }

    function render() {
        const host = document.getElementById("appOutput");
        if (!host || host.querySelector(":scope > .account-profile-screen")) return;
        // A previous Session request must not paint over this page.
        if (typeof contractRenderGeneration === "number") contractRenderGeneration += 1;
        clearOutput();
        const frame = createAppPage("Profile");
        frame.page.classList.add("account-profile-screen");
        frame.page.dataset.shellScreen = "profile";
        frame.body.classList.add("account-profile-form");
        const loading = createElement("p", "account-profile-description", "Loading profile…");
        loading.setAttribute("role", "status");
        frame.body.append(loading);
        host.appendChild(frame.page);

        const controller = new AbortController();
        let dispose = null;
        const observer = new MutationObserver(function () {
            if (frame.page.isConnected) return;
            observer.disconnect();
            controller.abort();
            if (dispose) dispose();
        });
        observer.observe(host, { childList: true });

        window.PluralBridge.apiClient.fetchJson("/api/me/session", { signal: controller.signal })
            .then(function (payload) {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                const account = payload && payload.currentAccount;
                if (!account) throw new Error("The signed-in account could not be resolved.");
                const profile = buildProfile(account);
                dispose = profile.dispose;
                frame.body.replaceChildren(profile.article);
            })
            .catch(function () {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                const error = createElement("p", "account-profile-description", "The profile could not be loaded.");
                error.setAttribute("role", "alert");
                frame.body.replaceChildren(error);
            });
    }
    return { render };
})();
