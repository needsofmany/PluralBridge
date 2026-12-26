// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Production account profile reads and field-scoped saves. */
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
    const avatarTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
    const avatarBytesMax = 2 * 1024 * 1024;
    const avatarEdgeMax = 2048;
    const requestBytesMax = 4 * 1024 * 1024;

    function profileFromResponse(account) {
        let avatarUrl = null;
        if (account.hasAvatar) {
            if (!avatarTypes.has(account.avatarContentType) || typeof account.avatarImageBase64 !== "string") {
                throw new Error("The stored avatar could not be read.");
            }
            const decoded = atob(account.avatarImageBase64);
            if (!decoded.length || decoded.length > avatarBytesMax) {
                throw new Error("The stored avatar size is invalid.");
            }
            const bytes = Uint8Array.from(decoded, value => value.charCodeAt(0));
            avatarUrl = URL.createObjectURL(new Blob([bytes], { type: account.avatarContentType }));
        }
        return {
            displayName: account.displayName || "",
            pronouns: account.pronouns || "",
            description: account.description || "",
            avatarUrl
        };
    }

    async function encodeAvatar(file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        return btoa(binary);
    }

    function buildProfile(account, signal) {
        let savedProfile = profileFromResponse(account);
        let draftProfile = { ...savedProfile };
        let draftAvatarFile = null;
        let pendingAvatarUrl = null;
        let avatarLoading = false;
        let saving = false;
        let reloadRequired = false;
        let disposed = false;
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
        input.accept = "image/png,image/jpeg,image/webp";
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
        const saveStatus = createElement("p", "account-profile-save-status");
        saveStatus.setAttribute("role", "alert");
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
            const locked = saving || reloadRequired;
            cancel.disabled = locked || (!dirty && !avatarLoading);
            save.disabled = locked || avatarLoading || !dirty;
            save.textContent = saving ? "Saving…" : "Save";
            save.setAttribute("aria-busy", String(saving));
            change.disabled = input.disabled = locked;
            article.querySelectorAll(".account-profile-field-pencil, .account-profile-field-control, .account-profile-avatar-change")
                .forEach(control => { control.disabled = locked; });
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
                if (disposed || draftProfile.avatarUrl !== url) return;
                if (savedProfile.avatarUrl !== url) {
                    URL.revokeObjectURL(url);
                    draftAvatarFile = null;
                    draftProfile.avatarUrl = savedProfile.avatarUrl;
                    paintAvatar();
                } else {
                    avatar.replaceChildren(initials);
                }
                status.textContent = "The profile image could not be displayed.";
                syncDirty();
            });
            image.src = url;
            avatar.replaceChildren(image);
        }

        function cancelPendingAvatar() {
            if (pendingAvatarUrl) {
                URL.revokeObjectURL(pendingAvatarUrl);
                pendingAvatarUrl = null;
            }
            avatarLoading = false;
        }

        change.addEventListener("click", function () {
            if (!saving && !reloadRequired) input.click();
        });
        input.addEventListener("change", function () {
            const file = input.files && input.files[0];
            input.value = "";
            if (!file || saving || reloadRequired || disposed) return;
            cancelPendingAvatar();
            saveStatus.textContent = "";
            if (!avatarTypes.has(file.type) || file.size < 1 || file.size > avatarBytesMax) {
                status.textContent = "Select a PNG, JPEG or WebP image no larger than 2 MiB.";
                syncDirty();
                return;
            }

            const candidate = URL.createObjectURL(file);
            pendingAvatarUrl = candidate;
            avatarLoading = true;
            status.textContent = "";
            syncDirty();

            // Validate the candidate before replacing the current draft.
            const probe = new Image();
            function rejectCandidate(message) {
                if (disposed || pendingAvatarUrl !== candidate) return;
                cancelPendingAvatar();
                status.textContent = message;
                syncDirty();
            }
            probe.addEventListener("error", function () {
                rejectCandidate("The selected image could not be displayed.");
            });
            probe.addEventListener("load", function () {
                if (disposed || pendingAvatarUrl !== candidate) return;
                if (probe.naturalWidth < 1 || probe.naturalHeight < 1 ||
                    probe.naturalWidth > avatarEdgeMax || probe.naturalHeight > avatarEdgeMax) {
                    rejectCandidate("The image must be at most 2048 pixels on either edge.");
                    return;
                }
                const previous = draftProfile.avatarUrl;
                pendingAvatarUrl = null;
                avatarLoading = false;
                draftAvatarFile = file;
                draftProfile.avatarUrl = candidate;
                if (previous && previous !== savedProfile.avatarUrl) URL.revokeObjectURL(previous);
                paintAvatar();
                syncDirty();
            });
            probe.src = candidate;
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
                edit.disabled = saving || reloadRequired;
                if (multiline || isName) heading.append(edit);
                field.append(heading);
                if (!isName) field.append(createElement("div", "account-profile-field-value" +
                    (value.trim() ? "" : " is-empty"), value.trim() ? value : placeholder));
                if (!multiline && !isName) field.append(edit);
                edit.addEventListener("click", paintEditor);
                if (restoreFocus) edit.focus();
            }

            function paintEditor() {
                if (saving || reloadRequired) return;
                const original = draftProfile[key];
                field.replaceChildren();
                const editorLabel = createElement("strong", "account-profile-field-label", label + ":");
                registerDirtyLabel(key, editorLabel);
                field.append(editorLabel);
                const editor = createElement(multiline ? "textarea" : "input", "account-profile-field-control");
                activeEditor = editor;
                if (multiline) editor.rows = 4;
                else editor.type = "text";
                if (key === "displayName") editor.maxLength = 255;
                if (key === "pronouns") editor.maxLength = 510;
                editor.value = original;
                editor.placeholder = placeholder;
                editor.setAttribute("aria-label", label);
                editor.addEventListener("input", function () {
                    draftProfile[key] = editor.value;
                    saveStatus.textContent = "";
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
        const emailText = createElement("span", "", account.email || "");
        const verification = createElement("span", "account-profile-verification");
        const deleteDescription = createElement("p", "account-profile-delete-description");
        email.append(envelope, emailText, verification);
        const accountStatus = createElement("div", "account-profile-status");
        const accountStatusValue = createElement("span", "account-profile-status-value");
        accountStatus.append(createElement("span", "", "Account status:"), accountStatusValue);
        function paintIdentity(profile) {
            emailText.textContent = profile.email || "";
            deleteDescription.textContent = "Permanently delete the user " + (profile.email || "") + ".";
            verification.textContent = profile.isEmailVerified ? "Verified" : "Unverified";
            verification.classList.toggle("is-unverified", !profile.isEmailVerified);
            accountStatusValue.textContent = profile.accountStatus?.statusName || "Unknown";
            accountStatusValue.classList.toggle("is-inactive", !profile.accountStatus?.isActive);
        }
        paintIdentity(account);
        identity.append(name.element, email, accountStatus);
        card.append(controls, identity);
        article.append(createElement("h4", "account-profile-group-title", "Settings"), card, status);

        const fields = createElement("div", "account-profile-fields");
        const pronouns = makeProfileTextField("pronouns", "Pronouns", "Enter pronouns", false, false);
        const description = makeProfileTextField("description", "Description", "Enter description", true, false);
        fields.append(pronouns.element, description.element);
        const deleteCard = createElement("div", "account-profile-delete-card");
        const deleteIdentity = createElement("div", "account-profile-delete-identity");
        deleteIdentity.append(createElement("strong", "", "Delete your profile"), deleteDescription);
        const deleteUser = createElement("button", "account-profile-delete-user", "Delete user");
        deleteUser.type = "button";
        // The Danger Zone GUI is present; deletion is reserved for the final implementation.
        deleteUser.disabled = true;
        deleteCard.append(deleteIdentity, deleteUser);
        const dangerZone = makeGroup("Danger Zone", deleteCard);
        dangerZone.classList.add("account-profile-danger-zone");
        article.append(makeGroup("Profile details", fields), dangerZone, actions, saveStatus);

        function paintProfile() {
            paintAvatar();
            name.render();
            pronouns.render();
            description.render();
            syncDirty();
        }
        cancel.addEventListener("click", function () {
            if (saving || reloadRequired) return;
            cancelPendingAvatar();
            const previous = draftProfile.avatarUrl;
            draftProfile = { ...savedProfile };
            draftAvatarFile = null;
            if (previous && previous !== savedProfile.avatarUrl) URL.revokeObjectURL(previous);
            status.textContent = "";
            saveStatus.textContent = "";
            paintProfile();
        });

        save.addEventListener("click", async function () {
            if (saving || avatarLoading || reloadRequired || disposed) return;
            const payload = {};
            ["displayName", "pronouns", "description"].forEach(function (key) {
                if (savedProfile[key] !== draftProfile[key]) payload[key] = draftProfile[key];
            });
            const avatarChanged = savedProfile.avatarUrl !== draftProfile.avatarUrl;
            if (!Object.keys(payload).length && !avatarChanged) return;
            if (Object.hasOwn(payload, "displayName") && !payload.displayName.trim()) {
                saveStatus.textContent = "Display name is required.";
                return;
            }

            saving = true;
            saveStatus.textContent = "";
            syncDirty();
            let requestSent = false;
            let responseStatus = null;
            try {
                if (avatarChanged) {
                    if (!draftAvatarFile) throw new Error("Select the avatar again before saving.");
                    payload.avatarContentType = draftAvatarFile.type;
                    payload.avatarImageBase64 = await encodeAvatar(draftAvatarFile);
                }
                if (disposed || signal.aborted) return;
                const body = JSON.stringify(payload);
                if (new TextEncoder().encode(body).length > requestBytesMax) {
                    throw new Error("The profile changes exceed the 4 MiB request limit.");
                }
                requestSent = true;
                const response = await window.PluralBridge.apiClient.fetchJson("/api/me/profile", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body,
                    signal,
                    onResponse: function (result) { responseStatus = result.status; }
                });
                if (disposed || signal.aborted) return;
                if (!response || response.accountId !== account.accountId) {
                    throw new Error("The saved account profile could not be confirmed.");
                }

                const nextSaved = profileFromResponse(response);
                new Set([savedProfile.avatarUrl, draftProfile.avatarUrl]).forEach(function (url) {
                    if (url && url !== nextSaved.avatarUrl) URL.revokeObjectURL(url);
                });
                savedProfile = nextSaved;
                draftProfile = { ...savedProfile };
                draftAvatarFile = null;
                status.textContent = "";
                paintIdentity(response);
                window.PluralBridge.shell?.updateAccountProfile?.(response);
                paintProfile();
            } catch (error) {
                if (disposed || signal.aborted) return;
                if (!requestSent) {
                    saveStatus.textContent = error.message || "The profile changes could not be prepared.";
                } else if (responseStatus === null || responseStatus === 409 || responseStatus >= 500 ||
                    (responseStatus >= 200 && responseStatus < 300)) {
                    reloadRequired = true;
                    saveStatus.textContent = "The save outcome could not be confirmed. Reopen Profile to reload before retrying.";
                } else if (responseStatus === 401 || responseStatus === 403) {
                    reloadRequired = true;
                    saveStatus.textContent = "The signed-in account is unavailable. Sign in again before retrying.";
                } else {
                    saveStatus.textContent = "The profile could not be saved (HTTP " + responseStatus + "). Your changes are still unsaved.";
                }
            } finally {
                if (!disposed) {
                    saving = false;
                    syncDirty();
                }
            }
        });
        paintProfile();
        return {
            article,
            dispose: function () {
                disposed = true;
                cancelPendingAvatar();
                new Set([savedProfile.avatarUrl, draftProfile.avatarUrl]).forEach(function (url) {
                    if (url) URL.revokeObjectURL(url);
                });
                savedProfile.avatarUrl = draftProfile.avatarUrl = null;
                draftAvatarFile = null;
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

        window.PluralBridge.apiClient.fetchJson("/api/me/profile", { signal: controller.signal })
            .then(function (account) {
                if (controller.signal.aborted || !frame.page.isConnected) return;
                if (!account || typeof account.accountId !== "string") {
                    throw new Error("The signed-in account could not be resolved.");
                }
                const profile = buildProfile(account, controller.signal);
                window.PluralBridge.shell?.updateAccountProfile?.(account);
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
