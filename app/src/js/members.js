/**
 * Member forms, local profile previews, and the account-scoped profile and Fronting saves used by the card.
 * Toolbar entry points forward to window.PluralBridge.memberToolbar.
 * Depends on window.PluralBridge.apiClient, the navigator account and map snapshot, and window.PluralBridge.developerTools for the write switch.
 * When database writes are disabled, profile Save returns the local preview and does not report persisted true. Fronting then returns saved false. Failures from the API are caught and returned as saved false. They do not reject.
 */
window.PluralBridge = window.PluralBridge || {};

/**
 * Creates the members module.
 * @returns {object} The members API, including saveMemberProfile and saveMemberFronting.
 */
window.PluralBridge.members = (function () {
    /**
     * Creates the polite status line used by the add and edit forms.
     *
     * @returns {HTMLParagraphElement} An empty status element.
     */
    function createStatusMessage() {
        const status = document.createElement("p");
        status.className = "member-form-status";
        status.setAttribute("aria-live", "polite");
        status.textContent = "";
        return status;
    }

    /**
     * Creates a labeled text input.
     *
     * @param {string} id Input id and name.
     * @param {string} labelText Label text.
     * @param {boolean} required True marks the input required.
     * @returns {object} row and input.
     */
    function createTextField(id, labelText, required) {
        const row = document.createElement("div");
        row.className = "field-row";

        const label = document.createElement("label");
        label.setAttribute("for", id);
        label.textContent = labelText;

        const input = document.createElement("input");
        input.id = id;
        input.name = id;
        input.type = "text";
        input.autocomplete = "off";

        if (required) {
            input.required = true;
        }

        row.appendChild(label);
        row.appendChild(input);

        return {
            row: row,
            input: input
        };
    }

    /**
     * Creates a labeled description textarea.
     *
     * @param {string} id Textarea id and name.
     * @param {string} labelText Label text.
     * @returns {object} row and input.
     */
    function createDescriptionField(id, labelText) {
        const row = document.createElement("div");
        row.className = "field-row";

        const label = document.createElement("label");
        label.setAttribute("for", id);
        label.textContent = labelText;

        const textarea = document.createElement("textarea");
        textarea.id = id;
        textarea.name = id;
        textarea.rows = 6;

        row.appendChild(label);
        row.appendChild(textarea);

        return {
            row: row,
            input: textarea
        };
    }

    /**
     * Disables or enables every input, textarea, and button in a form.
     *
     * @param {HTMLFormElement} form Form whose controls change.
     * @param {boolean} isBusy True disables the controls.
     * @returns {void} Nothing is returned.
     */
    function setFormBusy(form, isBusy) {
        const controls = form.querySelectorAll("input, textarea, button");

        /**
         * Disables or enables one form control.
         *
         * @param {Element} control Input, textarea, or button.
         * @returns {void} Nothing is returned.
         */
        controls.forEach(function (control) {
            control.disabled = isBusy;
        });
    }

    /**
     * Reads a member id.
     *
     * @param {object} member Member record. A missing member or id yields an empty string.
     * @returns {string} The member id.
     */
    function getMemberId(member) {
        return member && member.memberId ? member.memberId : "";
    }

    /**
     * Builds an add or edit body from the form fields.
     *
     * @param {HTMLInputElement} displayNameInput Name field. The value is trimmed and always included.
     * @param {HTMLInputElement} pronounsInput Pronouns field. A blank value is omitted.
     * @param {HTMLTextAreaElement} descriptionInput Description field. A blank value is omitted.
     * @returns {object} displayName, and pronouns or description when those values are present.
     */
    function buildMemberRequest(displayNameInput, pronounsInput, descriptionInput) {
        const request = {
            displayName: displayNameInput.value.trim()
        };

        const pronouns = pronounsInput.value.trim();
        const description = descriptionInput.value.trim();

        if (pronouns) {
            request.pronouns = pronouns;
        }

        if (description) {
            request.description = description;
        }

        return request;
    }

    /**
     * Builds the member toolbar.
     * The member toolbar module builds it.
     * @param {object} options isSystemPanelOpen and the Add-menu callbacks. toggleSystemPanel runs from the tree button.
     * @returns {HTMLDivElement} The toolbar.
     */
    function createMemberToolbar(options) {
        return window.PluralBridge.memberToolbar.createMemberToolbar(options);
    }

    /**
     * Builds the theme button used by the member toolbar and other full-page toolbars.
     * The member toolbar module builds it.
     * @returns {HTMLButtonElement} The button. A missing theme reader is treated as dark.
     */
    function createThemeToolbarButton() {
        return window.PluralBridge.memberToolbar.createThemeToolbarButton();
    }

    /**
     * Aborts the listeners owned by the current Add menu.
     * The member toolbar module owns those listeners.
     * @returns {void} A missing controller does nothing.
     */
    function releaseAddMenuHandlers() {
        window.PluralBridge.memberToolbar.releaseAddMenuHandlers();
    }

    /**
     * Updates the tree toggle to the current panel visibility.
     * The member toolbar module updates the label and icon. This command is not a pressed toggle.
     * @param {HTMLButtonElement} button Tree button. A missing button does nothing.
     * @param {boolean} isVisible True when the panel is open.
     * @returns {void} Nothing is returned.
     */
    function setTreeToggleVisible(button, isVisible) {
        window.PluralBridge.memberToolbar.setTreeToggleVisible(button, isVisible);
    }

    /**
     * Draws a form action icon.
     *
     * @param {string} iconName save, add, or any other name, which draws the cancel mark.
     * @returns {SVGElement} The icon.
     */
    function createFormActionIcon(iconName) {
        const svgNamespace = "http://www.w3.org/2000/svg";

        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-form-action-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");

        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("fill", "currentColor");

        if (iconName === "save") {
            path.setAttribute("d", "M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4zM7 5h8v5H7V5zm10 14H7v-6h10v6z");
        } else if (iconName === "add") {
            path.setAttribute("d", "M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0 2c-4 0-7 2-7 5v1h10.5a5.5 5.5 0 0 1 .6-6H9zm8 0h2v3h3v2h-3v3h-2v-3h-3v-2h3v-3z");
        } else {
            path.setAttribute("d", "M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6 6.4 5z");
        }

        svg.appendChild(path);
        return svg;
    }

    /**
     * Builds a labeled form action button.
     *
     * @param {string} iconName Icon name.
     * @param {string} labelText Button label.
     * @param {string} buttonType Button type, such as submit or button.
     * @returns {HTMLButtonElement} The button.
     */
    function createFormActionButton(iconName, labelText, buttonType) {
        const button = document.createElement("button");
        button.type = buttonType;
        button.className = "member-form-action-button";

        button.appendChild(createFormActionIcon(iconName));

        const label = document.createElement("span");
        label.textContent = labelText;

        button.appendChild(label);

        return button;
    }

    const memberPreviewsByAccount = {};
    const memberProfilePreviewsByAccount = {};

    /**
     * Reports whether profile and Fronting writes must stay local.
     * Writes are disabled unless developerTools exists and databaseWritesDisabled is strictly false.
     * @returns {boolean} True when writes must not be sent.
     */
    function databaseWritesAreDisabled() {
        const tools = window.PluralBridge && window.PluralBridge.developerTools
            ? window.PluralBridge.developerTools
            : null;

        return !tools || tools.databaseWritesDisabled !== false;
    }

    /**
     * Reads the signed-in account id from the navigator.
     *
     * @returns {string} The account id, or an empty string when the navigator cannot supply one.
     */
    function currentAccountId() {
        const navigatorView = window.PluralBridge && window.PluralBridge.navigator
            ? window.PluralBridge.navigator
            : null;

        if (!navigatorView || typeof navigatorView.getAccountId !== "function") {
            return "";
        }

        const accountId = navigatorView.getAccountId();
        return accountId ? String(accountId) : "";
    }

    /**
     * Copies the destination fields from an add request.
     *
     * @param {object} request Request with a destination object. A missing destination returns null.
     * @returns {object|null} objectType, objectId, pathKey, and anchorName.
     */
    function previewDestination(request) {
        if (!request || !request.destination || typeof request.destination !== "object") {
            return null;
        }

        return {
            objectType: request.destination.objectType ? String(request.destination.objectType) : "",
            objectId: request.destination.objectId ? String(request.destination.objectId) : "",
            pathKey: request.destination.pathKey ? String(request.destination.pathKey) : "",
            anchorName: typeof request.destination.anchorName === "string" ? request.destination.anchorName : ""
        };
    }

    /**
     * Keeps a known preview kind.
     *
     * @param {string} kind group, system, place, member, or any other value, which becomes member.
     * @returns {string} The preview noun.
     */
    function previewNounFor(kind) {
        if (kind === "group" || kind === "system" || kind === "place" || kind === "member") {
            return kind;
        }

        return "member";
    }

    /**
     * Holds an add-member or anchor draft in memory for the current account.
     * When writes are enabled, this refuses to store a local preview. A missing or changed account stores nothing.
     *
     * @param {string} kind Preview kind passed to previewNounFor.
     * @param {object} request Draft fields and destination.
     * @returns {Promise<object>} Fulfills with status and, for a stored preview, reset true. It does not reject.
     */
    async function holdAccountPreview(kind, request) {
        const previewNoun = previewNounFor(kind);
        const isMember = previewNoun === "member";

        if (!databaseWritesAreDisabled()) {
            return {
                status: "Database writes are enabled; no local preview was stored."
            };
        }

        const accountId = currentAccountId();
        if (!accountId) {
            return {
                status: "The signed-in account is not available, so this " + previewNoun + " preview was not stored."
            };
        }

        await Promise.resolve();

        if (currentAccountId() !== accountId) {
            return {
                status: "The signed-in account changed, so this " + previewNoun + " preview was not stored."
            };
        }

        if (!memberPreviewsByAccount[accountId]) {
            memberPreviewsByAccount[accountId] = [];
        }

        const destination = previewDestination(request);
        const record = {
            previewKind: previewNoun,
            objectType: previewNoun,
            displayName: request && request.displayName ? String(request.displayName) : "",
            description: request && request.description ? String(request.description) : "",
            color: request && request.color ? String(request.color) : "",
            visibility: request && request.visibility ? String(request.visibility) : "",
            permission: request && request.permission ? String(request.permission) : "",
            destination: destination
        };
        if (isMember) {
            record.pronouns = request && request.pronouns ? String(request.pronouns) : "";
            record.fronting = Boolean(request && request.fronting === true);
            record.avatarObjectUrl = request && request.avatarObjectUrl ? String(request.avatarObjectUrl) : "";
        }
        memberPreviewsByAccount[accountId].push(record);

        console.info(
            "Suppressed add-" + previewNoun + " database write. Details were held in browser memory for the signed-in account. No fields were written to the log."
        );

        return {
            status: "Preview only: " + previewNoun + " details held in browser memory. Nothing was saved to the database.",
            reset: true
        };
    }

    /**
     * Holds a member add draft through the account preview.
     *
     * @param {object} request Member draft passed to holdAccountPreview.
     * @returns {Promise<object>} The preview result. It fulfills and does not reject.
     */
    async function previewAddMember(request) {
        return holdAccountPreview("member", request);
    }

    /**
     * Maps a visibility choice to the profile-save mode and type id.
     * Inherit stays inherit. Type ids 1, 2, and 3 are explicit. Any other choice is unset.
     * @param {*} value Dialog choice id.
     * @returns {{visibilityMode: string, visibilityTypeId: number|null}} The fields sent on the creation body.
     */
    function visibilityPlacement(value) {
        const choice = value == null ? "" : String(value);
        if (choice === "inherit") {
            return { visibilityMode: "inherit", visibilityTypeId: null };
        }

        const typeId = Number(choice);
        if (typeId === 1 || typeId === 2 || typeId === 3) {
            return { visibilityMode: "explicit", visibilityTypeId: typeId };
        }

        return { visibilityMode: "unset", visibilityTypeId: null };
    }

    /**
     * Maps a permission choice to the profile-save mode and code.
     * Inherit stays inherit. Viewer, editor, manager, and owner are explicit. Any other choice is unset.
     * @param {*} value Dialog choice id.
     * @returns {{permissionMode: string, permissionCode: string|null}} The fields sent on the creation body.
     */
    function permissionPlacement(value) {
        const choice = value == null ? "" : String(value);
        if (choice === "inherit") {
            return { permissionMode: "inherit", permissionCode: null };
        }

        if (choice === "viewer" || choice === "editor" || choice === "manager" || choice === "owner") {
            return { permissionMode: "explicit", permissionCode: choice };
        }

        return { permissionMode: "unset", permissionCode: null };
    }

    /**
     * Reads one blob as base64 without the data-URL prefix.
     * @param {Blob} blob Image blob.
     * @returns {Promise<string>} The base64 payload.
     */
    function readBlobAsBase64(blob) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onload = function () {
                const text = String(reader.result || "");
                const comma = text.indexOf(",");
                resolve(comma >= 0 ? text.slice(comma + 1) : text);
            };
            reader.onerror = function () {
                reject(new Error("The image could not be read."));
            };
            reader.readAsDataURL(blob);
        });
    }

    /**
     * Encodes a dialog avatar object URL for the creation body.
     * @param {string} url Object URL owned by the open dialog.
     * @returns {Promise<{contentType: string, base64: string}>} The content type and base64 payload.
     */
    async function encodeAvatarObjectUrl(url) {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error("The image could not be read.");
        }

        const blob = await response.blob();
        const base64 = await readBlobAsBase64(blob);
        if (!base64) {
            throw new Error("The image could not be read.");
        }

        return {
            contentType: blob.type ? String(blob.type) : "",
            base64: base64
        };
    }

    /**
     * Reloads the navigator after a confirmed create and keeps the dialog destination.
     * The path is the occurrence captured with the draft. This does not read the navigator's current selection.
     * @param {string} pathKey Destination path from the open dialog.
     * @returns {void}
     */
    function refreshSelectedAnchor(pathKey) {
        const navigatorView = window.PluralBridge && window.PluralBridge.navigator
            ? window.PluralBridge.navigator
            : null;
        if (!navigatorView || typeof navigatorView.refresh !== "function") {
            return;
        }

        return navigatorView.refresh(pathKey);
    }

    /**
     * Creates a member on the dialog's selected destination.
     * Writes that are disabled return without an API call and without storing a preview. The branch comes from the destination row and the rows supplied with the request. Success requires the creation response's memberId. A failure keeps the caller's draft.
     * @param {object} request Draft fields, destination row, and the snapshot rows used to build the branch.
     * @returns {Promise<object>} A status outcome. created is true only after the API confirms memberId. error is true when the dialog should show the status as a failure.
     */
    async function createMember(request) {
        if (databaseWritesAreDisabled()) {
            return {
                status: "Database writes are disabled, so this member was not created."
            };
        }

        const accountId = currentAccountId();
        if (!accountId) {
            return {
                status: "The signed-in account is not available, so this member was not created.",
                error: true
            };
        }

        const destination = request && request.destination ? request.destination : null;
        const objectType = destination && destination.objectType ? String(destination.objectType) : "";
        const objectId = destination && destination.objectId ? String(destination.objectId) : "";
        if ((objectType !== "system" && objectType !== "group" && objectType !== "place") || !objectId) {
            return {
                status: "Select a system, group, or place before saving this member.",
                error: true
            };
        }

        const navigatorView = window.PluralBridge && window.PluralBridge.navigator
            ? window.PluralBridge.navigator
            : null;
        const branch = navigatorView && typeof navigatorView.selectedBranch === "function"
            ? navigatorView.selectedBranch(destination, request && request.rows)
            : "";
        if (!branch) {
            return {
                status: "The selected branch is not valid.",
                error: true
            };
        }

        const displayName = request && request.displayName ? String(request.displayName).trim() : "";
        if (!displayName) {
            return {
                status: "Name is required.",
                error: true
            };
        }

        const apiClient = window.PluralBridge && window.PluralBridge.apiClient
            ? window.PluralBridge.apiClient
            : null;
        if (!apiClient || typeof apiClient.createAnchorMember !== "function") {
            return {
                status: "Member creation is not available in the current browser session.",
                error: true
            };
        }

        const visibility = visibilityPlacement(request && request.visibility);
        const permission = permissionPlacement(request && request.permission);
        const body = {
            anchorObjectType: objectType,
            anchorObjectId: objectId,
            branch: branch,
            displayName: displayName,
            pronouns: request && request.pronouns ? String(request.pronouns).trim() : "",
            description: request && request.description ? String(request.description).trim() : "",
            color: request && request.color ? String(request.color) : "",
            visibilityMode: visibility.visibilityMode,
            visibilityTypeId: visibility.visibilityTypeId,
            permissionMode: permission.permissionMode,
            permissionCode: permission.permissionCode
        };

        if (request && request.avatarObjectUrl) {
            try {
                const encoded = await encodeAvatarObjectUrl(request.avatarObjectUrl);
                body.avatarContentType = encoded.contentType;
                body.avatarImageBase64 = encoded.base64;
            } catch (error) {
                return {
                    status: error && error.message ? error.message : "The image could not be read.",
                    error: true
                };
            }
        }

        if (currentAccountId() !== accountId) {
            return {
                status: "The signed-in account changed, so this member was not created.",
                error: true
            };
        }

        try {
            const payload = await apiClient.createAnchorMember(body);
            if (currentAccountId() !== accountId) {
                return {
                    status: "The signed-in account changed after this member was created."
                };
            }

            const anchorMatches = !payload || !payload.anchorObjectType || String(payload.anchorObjectType) === objectType;
            const idMatches = !payload || !payload.anchorObjectId ||
                String(payload.anchorObjectId).toLowerCase() === objectId.toLowerCase();
            if (!payload || !payload.memberId || !anchorMatches || !idMatches) {
                return {
                    status: "The member was not created.",
                    error: true
                };
            }

            try {
                refreshSelectedAnchor(destination && destination.pathKey ? String(destination.pathKey) : "");
            } catch (refreshError) {
                // The member is already created. A refresh failure does not undo that confirmation.
            }

            return {
                status: "Member added.",
                created: true,
                memberId: String(payload.memberId)
            };
        } catch (error) {
            return {
                status: error && error.message ? error.message : "The member could not be created.",
                error: true
            };
        }
    }

    /**
     * Persists an anchor on the captured account or occurrence branch.
     * The same path serves all three anchor types, including accounts with zero Systems.
     */
    async function createAnchor(kind, request) {
        const anchorTypes = ["system", "group", "place"];
        if (!anchorTypes.includes(kind)) return { status: "Invalid anchor type.", error: true };
        const accountId = currentAccountId();
        const destination = request && request.destination;
        const destinationType = destination && destination.objectType;
        const destinationId = destination && destination.objectId;
        const displayName = request && typeof request.displayName === "string" ? request.displayName.trim() : "";
        if (!accountId || !request || accountId !== request.accountId) {
            return { status: "The signed-in account changed.", error: true };
        }
        if (!displayName) return { status: "Name is required.", error: true };
        if (!destinationId || !["account", ...anchorTypes].includes(destinationType) ||
            (destinationType === "account" && String(destinationId).toLowerCase() !== accountId.toLowerCase())) {
            return { status: "Select a valid destination.", error: true };
        }
        if (databaseWritesAreDisabled()) {
            return holdAccountPreview(kind, request);
        }
        const navigatorView = window.PluralBridge.navigator;
        const destinationRow = Array.isArray(request.rows) ? request.rows.find(row =>
            row.pathKey === destination.pathKey && row.objectType === destinationType &&
            String(row.objectId).toLowerCase() === String(destinationId).toLowerCase()) : null;
        const branch = destinationType === "account" ? null :
            (destinationRow && navigatorView && typeof navigatorView.selectedBranch === "function" ?
                navigatorView.selectedBranch(destinationRow, request.rows) : "");
        if (destinationType !== "account" && !branch) {
            return { status: "The selected branch is not valid.", error: true };
        }
        const client = window.PluralBridge.apiClient;
        if (!client || typeof client.createAnchor !== "function") {
            return { status: "Anchor creation is unavailable.", error: true };
        }
        const body = {
            anchorType: kind, destinationType, destinationId, branch, displayName,
            description: typeof request.description === "string" ? request.description.trim() : "",
            color: request.color ?? null,
            ...visibilityPlacement(request.visibility), ...permissionPlacement(request.permission)
        };
        let receipt;
        try {
            receipt = await client.createAnchor(body);
        } catch (error) {
            // Conflict, transport failure, and server failure can leave the commit outcome uncertain.
            const rejected = error && [400, 401, 403, 404, 422].includes(error.status);
            return { status: rejected ? error.message : "Save could not be confirmed. Close this dialog and reload the map before retrying.",
                error: true, uncertain: !rejected };
        }
        if (!receipt || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(receipt.anchorId || "") ||
            receipt.anchorId === "00000000-0000-0000-0000-000000000000" ||
            receipt.anchorType !== kind || receipt.destinationType !== destinationType ||
            String(receipt.destinationId).toLowerCase() !== String(destinationId).toLowerCase()) {
            return { status: "Save could not be confirmed. Close this dialog and reload the map before retrying.", error: true, uncertain: true };
        }
        if (currentAccountId() === accountId) {
            // Refresh the complete workspace map, retaining the destination when it is an anchor.
            try { await refreshSelectedAnchor(destinationType === "account" ? "" : destination.pathKey); }
            catch (error) { console.warn("Anchor created; navigator refresh failed."); }
        }
        return { status: "Anchor added.", created: true, anchorId: receipt.anchorId };
    }

    async function saveAnchorEdit(kind, request) {
        const accountId = currentAccountId();
        if (!request || !accountId || accountId !== request.accountId)
            return { error: true, status: "The signed-in account changed." };

        if (databaseWritesAreDisabled())
            return { error: true, status: "Database writes are disabled." };

        const anchor = request.anchor;
        const navigatorView = window.PluralBridge.navigator;
        const client = window.PluralBridge.apiClient;

        if (!anchor || anchor.objectType !== kind || !anchor.objectId ||
            !["system", "group", "place"].includes(kind) ||
            !navigatorView || !client || typeof client.saveAnchorEdit !== "function")
            return { error: true, status: "Anchor editing is unavailable." };

        const branch = navigatorView.selectedBranch(anchor, request.rows);
        if (!branch)
            return { error: true, status: "The anchor branch is invalid." };

        const body = {
            accountId,
            anchorType: kind,
            anchorId: anchor.objectId,
            branch,
            displayName: request.displayName.trim(),
            description: request.description,
            setColor: request.setColor === true,
            color: request.setColor === true ? request.color : null,
            ...visibilityPlacement(request.visibility),
            ...permissionPlacement(request.permission)
        };

        let receipt;
        try {
            receipt = await client.saveAnchorEdit(body);
        } catch (error) {
            const rejected = [400, 401, 403, 404, 422].includes(error.status);
            return {
                error: true,
                uncertain: !rejected,
                status: rejected ? error.message :
                    "Save could not be confirmed. Reload before retrying."
            };
        }

        if (!receipt || receipt.anchorType !== kind ||
            String(receipt.anchorId).toLowerCase() !== String(anchor.objectId).toLowerCase())
            return { error: true, uncertain: true,
                status: "Save could not be confirmed. Reload before retrying." };

        if (currentAccountId() === accountId) {
            try { await refreshSelectedAnchor(anchor.pathKey); }
            catch (error) { console.warn("Anchor saved; navigator refresh failed."); }
        }

        return { saved: true, status: "Anchor saved." };
    }

    /**
     * Builds the account or member key used by profile previews.
     *
     * @param {*} value Account or member id. A missing value becomes an empty string.
     * @returns {string} The lowercased key.
     */
    function profilePreviewKey(value) {
        return value ? String(value).toLowerCase() : "";
    }

    /**
     * Accepts only a #RRGGBB preview color.
     *
     * @param {*} value Candidate color.
     * @returns {string|null} The color, or null.
     */
    function explicitPreviewColor(value) {
        return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value) ? value : null;
    }

    /**
     * Keeps only a boolean Fronting preview value.
     *
     * @param {*} value Candidate Fronting value.
     * @returns {boolean|null} true, false, or null.
     */
    function explicitPreviewFronting(value) {
        return value === true || value === false ? value : null;
    }

    /**
     * Keeps visibility type ids 1 through 4.
     *
     * @param {*} value Candidate id.
     * @returns {number|null} The id, or null.
     */
    function canonicalVisibilityId(value) {
        if (value === 1 || value === 2 || value === 3 || value === 4) {
            return value;
        }

        return null;
    }

    /**
     * Keeps inherit, viewer, editor, manager, and owner.
     *
     * @param {*} value Candidate permission.
     * @returns {string|null} The permission, or null.
     */
    function canonicalPermission(value) {
        if (value === "inherit" || value === "viewer" || value === "editor" || value === "manager" || value === "owner") {
            return value;
        }

        return null;
    }

    /**
     * Copies visibility onto a profile preview when the new fields include it or the previous preview already marked it explicit.
     *
     * @param {object} record Preview being written.
     * @param {object} previous Previous preview, or null.
     * @param {object} fields Incoming fields, or null when reading the stored preview back.
     * @returns {void} A preview with neither source is left unchanged.
     */
    function assignVisibilityPreview(record, previous, fields) {
        const incoming = Boolean(fields) && (
            Object.prototype.hasOwnProperty.call(fields, "visibilityTypeId")
            || Object.prototype.hasOwnProperty.call(fields, "visibilityInherit")
        );
        const retained = !incoming && Boolean(previous) && previous.visibilityExplicit === true;
        if (!incoming && !retained) {
            return;
        }

        const source = incoming ? fields : previous;
        record.visibilityExplicit = true;
        record.visibilityInherit = source.visibilityInherit === true;
        record.visibilityTypeId = record.visibilityInherit ? null : canonicalVisibilityId(source.visibilityTypeId);
    }

    /**
     * Copies permission onto a profile preview when the new fields include it or the previous preview already marked it explicit.
     *
     * @param {object} record Preview being written.
     * @param {object} previous Previous preview.
     * @param {object} fields Incoming fields, or null when reading the stored preview back.
     * @returns {void} A preview with neither source is left unchanged.
     */
    function assignPermissionPreview(record, previous, fields) {
        const incoming = Boolean(fields) && Object.prototype.hasOwnProperty.call(fields, "permission");
        const retained = !incoming && Boolean(previous) && previous.permissionExplicit === true;
        if (!incoming && !retained) {
            return;
        }

        const source = incoming ? fields : previous;
        record.permissionExplicit = true;
        record.permission = canonicalPermission(source.permission);
    }

    /**
     * Keeps a non-empty avatar preview URL.
     *
     * @param {*} value Candidate URL.
     * @returns {string|null} The URL, or null.
     */
    function explicitPreviewAvatar(value) {
        return typeof value === "string" && value ? value : null;
    }

    /**
     * Copies color onto a profile preview. An incoming null clears it. A non-hex incoming color leaves the stored color unchanged.
     *
     * @param {object} record Preview being written.
     * @param {object} previous Previous preview used when color is absent.
     * @param {object} fields Incoming fields, or null when retaining the previous color.
     * @returns {void} Nothing is returned.
     */
    function assignColorPreview(record, previous, fields) {
        const incoming = Boolean(fields) && Object.prototype.hasOwnProperty.call(fields, "color");
        if (incoming) {
            if (fields.color === null) {
                record.color = null;
                return;
            }

            const hex = explicitPreviewColor(fields.color);
            if (hex) {
                record.color = hex;
            }
            return;
        }

        if (previous && Object.prototype.hasOwnProperty.call(previous, "color")) {
            record.color = previous.color;
        }
    }

    /**
     * Copies one explicit preview value when the incoming fields or the previous preview contain that key.
     *
     * @param {object} record Preview being written.
     * @param {object} previous Previous preview.
     * @param {object} fields Incoming fields. A present key wins over previous.
     * @param {string} key Field name.
     * @param {function} explicitValue Converts the source value. Null means the key is not copied.
     * @returns {void} Nothing is returned.
     */
    function assignExplicitPreview(record, previous, fields, key, explicitValue) {
        const source = fields && Object.prototype.hasOwnProperty.call(fields, key)
            ? fields
            : previous;
        if (!source || !Object.prototype.hasOwnProperty.call(source, key)) {
            return;
        }

        const value = explicitValue(source[key]);
        if (value !== null) {
            record[key] = value;
        }
    }

    /**
     * Reads the in-memory profile preview for one member.
     *
     * @param {string} accountId Account key.
     * @param {string} memberId Member key.
     * @returns {object|null} The stored fields, or null when this account has no preview for the member.
     */
    function readMemberProfilePreview(accountId, memberId) {
        const accountKey = profilePreviewKey(accountId);
        const memberKey = profilePreviewKey(memberId);
        const accountPreviews = accountKey ? memberProfilePreviewsByAccount[accountKey] : null;
        const preview = accountPreviews && memberKey ? accountPreviews[memberKey] : null;

        if (!preview) {
            return null;
        }

        const record = {};
        if (Object.prototype.hasOwnProperty.call(preview, "displayName")) {
            record.displayName = preview.displayName;
        }
        if (Object.prototype.hasOwnProperty.call(preview, "pronouns")) {
            record.pronouns = preview.pronouns;
        }
        if (Object.prototype.hasOwnProperty.call(preview, "description")) {
            record.description = preview.description;
        }
        assignColorPreview(record, preview, null);
        assignExplicitPreview(record, preview, null, "fronting", explicitPreviewFronting);
        assignVisibilityPreview(record, preview, null);
        assignPermissionPreview(record, preview, null);
        assignExplicitPreview(record, preview, null, "avatarObjectUrl", explicitPreviewAvatar);
        return record;
    }

    /**
     * Stores a profile preview in memory while database writes are disabled.
     * When writes are enabled, it returns saved false and the not-connected status. A missing or changed account also returns saved false.
     *
     * @param {string} accountId Account that owns the preview.
     * @param {string} memberId Member being previewed.
     * @param {object} fields Name, pronouns, and description are stored from the fields. Color and the other explicit values are merged with the previous preview. A null avatarContentType clears the stored avatar preview.
     * @returns {Promise<object>} Fulfills with saved true for a stored preview, or saved false. It does not reject.
     */
    async function saveMemberProfilePreview(accountId, memberId, fields) {
        if (!databaseWritesAreDisabled()) {
            return {
                saved: false,
                status: "Member profile saving is not connected to an anchor-specific endpoint yet."
            };
        }

        const accountKey = profilePreviewKey(accountId);
        const memberKey = profilePreviewKey(memberId);
        if (!accountKey || !memberKey || currentAccountId() !== accountKey) {
            return {
                saved: false,
                status: "The signed-in account is not available, so this member profile preview was not stored."
            };
        }

        await Promise.resolve();

        if (currentAccountId() !== accountKey) {
            return {
                saved: false,
                status: "The signed-in account changed, so this member profile preview was not stored."
            };
        }

        if (!memberProfilePreviewsByAccount[accountKey]) {
            memberProfilePreviewsByAccount[accountKey] = {};
        }

        const previous = memberProfilePreviewsByAccount[accountKey][memberKey] || {};
        const record = {
            displayName: fields && fields.displayName ? String(fields.displayName) : "",
            pronouns: fields && fields.pronouns ? String(fields.pronouns) : "",
            description: fields && fields.description ? String(fields.description) : ""
        };
        assignColorPreview(record, previous, fields);
        assignExplicitPreview(record, previous, fields, "fronting", explicitPreviewFronting);
        assignVisibilityPreview(record, previous, fields);
        assignPermissionPreview(record, previous, fields);
        assignExplicitPreview(record, previous, fields, "avatarObjectUrl", explicitPreviewAvatar);
        if (fields && Object.prototype.hasOwnProperty.call(fields, "avatarContentType") && fields.avatarContentType == null) {
            record.avatarObjectUrl = null;
        }
        memberProfilePreviewsByAccount[accountKey][memberKey] = record;

        console.info("Suppressed member-profile database write. Profile details were held in browser memory for the signed-in account. No profile fields were written to the log.");

        return {
            saved: true,
            status: "Preview only: member profile held in browser memory. Nothing was saved to the database."
        };
    }

    /**
     * Removes the persisted text and color from a stored profile preview after a database save.
     *
     * @param {string} accountId Account key.
     * @param {string} memberId Member key. A missing preview does nothing.
     * @returns {void} The member entry is removed when no remaining key is defined.
     */
    function forgetPersistedProfilePreview(accountId, memberId) {
        const accountKey = profilePreviewKey(accountId);
        const memberKey = profilePreviewKey(memberId);
        const accountPreviews = accountKey ? memberProfilePreviewsByAccount[accountKey] : null;
        const stored = accountPreviews && memberKey ? accountPreviews[memberKey] : null;
        if (!stored) {
            return;
        }

        delete stored.displayName;
        delete stored.pronouns;
        delete stored.description;
        delete stored.color;

        /**
         * Reports whether a preview key is still defined.
         *
         * @param {string} key Stored preview key.
         * @returns {boolean} True when the value is not undefined.
         */
        const remaining = Object.keys(stored).some(function (key) {
            return stored[key] !== undefined;
        });
        if (!remaining) {
            delete accountPreviews[memberKey];
        }
    }

    /**
     * Saves one member profile for the selected anchor, or keeps a local preview when database writes are disabled.
     * The disabled path must not report the change as persisted. The branch is the selected occurrence chain the server uses for inherited Owner authority. A missing anchor type or id returns saved false without a request. API rejection is returned as saved false.
     * @param {string} accountId Account that owns the preview and the save.
     * @param {string} memberId Member to update.
     * @param {object} anchor Selected anchor. objectType must be system, group, or place, and objectId must be present. branch may be empty. The server rejects an empty or invalid branch.
     * @param {object} fields Profile fields. Name, pronouns, and description are always sent. Color, placement, and avatar are sent only when those keys are present.
     * @returns {Promise<object>} saved true and persisted true when the API returns a profile. Otherwise saved false and a status string. The disabled-write path returns the preview result.
     */
    async function saveMemberProfile(accountId, memberId, anchor, fields) {
        if (databaseWritesAreDisabled()) {
            return saveMemberProfilePreview(accountId, memberId, fields);
        }

        const objectType = anchor && anchor.objectType ? String(anchor.objectType) : "";
        const objectId = anchor && anchor.objectId ? String(anchor.objectId) : "";
        if (objectType !== "system" && objectType !== "group" && objectType !== "place") {
            return {
                saved: false,
                status: "The selected anchor cannot authorize this member profile save."
            };
        }

        if (!objectId) {
            return {
                saved: false,
                status: "The selected anchor has no id, so this member profile was not saved."
            };
        }

        const apiClient = window.PluralBridge && window.PluralBridge.apiClient
            ? window.PluralBridge.apiClient
            : null;
        if (!apiClient || typeof apiClient.saveAnchorMemberProfile !== "function") {
            return {
                saved: false,
                status: "Member profile saving is not available in the current browser session."
            };
        }

        const body = {
            anchorObjectType: objectType,
            anchorObjectId: objectId,
            branch: anchor && anchor.branch ? String(anchor.branch) : "",
            displayName: fields ? fields.displayName : "",
            pronouns: fields ? fields.pronouns : "",
            description: fields ? fields.description : ""
        };
        // Color is included only when the card marked it. Sending a missing
        // color would clear a stored value the user did not edit.
        if (fields && Object.prototype.hasOwnProperty.call(fields, "color")) {
            body.color = fields.color;
        }
        if (fields && Object.prototype.hasOwnProperty.call(fields, "visibilityMode")) {
            body.visibilityMode = fields.visibilityMode;
            body.visibilityTypeId = Object.prototype.hasOwnProperty.call(fields, "visibilityTypeId")
                ? fields.visibilityTypeId
                : null;
        }
        if (fields && Object.prototype.hasOwnProperty.call(fields, "permissionMode")) {
            body.permissionMode = fields.permissionMode;
            body.permissionCode = Object.prototype.hasOwnProperty.call(fields, "permissionCode")
                ? fields.permissionCode
                : null;
        }
        if (fields && Object.prototype.hasOwnProperty.call(fields, "avatarContentType")) {
            body.avatarContentType = fields.avatarContentType;
            body.avatarImageBase64 = fields.avatarImageBase64;
        }

        try {
            const payload = await apiClient.saveAnchorMemberProfile(memberId, body);
            const profile = payload && payload.profile ? payload.profile : null;
            if (!profile) {
                return {
                    saved: false,
                    status: "The member profile save did not return the saved values."
                };
            }

            forgetPersistedProfilePreview(accountId, memberId);
            return {
                saved: true,
                persisted: true,
                profile: profile,
                status: "Member saved."
            };
        } catch (error) {
            return {
                saved: false,
                status: error && error.message
                    ? error.message
                    : "Member could not be saved."
            };
        }
    }

    /**
     * Saves Fronting immediately and independently of profile Save. The same anchor and branch authorize it.
     * Database writes disabled returns saved false and does not change the server. A missing anchor, missing API, or rejection also returns saved false. The card keeps the marked draft.
     * @param {string} accountId Accepted by the signature and unused by this function.
     * @param {string} memberId Member whose open interval changes.
     * @param {object} anchor Selected anchor. Type and id are required. branch is sent as an empty string when absent.
     * @param {boolean} fronting Requested state. The sent body always includes fronting as a boolean: strict true becomes true, and every other value becomes false.
     * @returns {Promise<object>} saved true and the boolean fronting value from the response, or saved false and a status string.
     */
    async function saveMemberFronting(accountId, memberId, anchor, fronting) {
        if (databaseWritesAreDisabled()) {
            return {
                saved: false,
                status: "Fronting was not saved because database writes are disabled."
            };
        }

        const objectType = anchor && anchor.objectType ? String(anchor.objectType) : "";
        const objectId = anchor && anchor.objectId ? String(anchor.objectId) : "";
        if ((objectType !== "system" && objectType !== "group" && objectType !== "place") || !objectId) {
            return {
                saved: false,
                status: "The selected anchor cannot authorize this fronting change."
            };
        }

        const apiClient = window.PluralBridge && window.PluralBridge.apiClient
            ? window.PluralBridge.apiClient
            : null;
        if (!apiClient || typeof apiClient.saveMemberFronting !== "function") {
            return {
                saved: false,
                status: "Fronting could not be saved."
            };
        }

        try {
            const payload = await apiClient.saveMemberFronting(memberId, {
                anchorObjectType: objectType,
                anchorObjectId: objectId,
                branch: anchor && anchor.branch ? String(anchor.branch) : "",
                fronting: fronting === true
            });
            if (!payload || (payload.fronting !== true && payload.fronting !== false)) {
                return {
                    saved: false,
                    status: "Fronting could not be saved."
                };
            }

            return {
                saved: true,
                fronting: payload.fronting
            };
        } catch (error) {
            return {
                saved: false,
                status: error && error.message
                    ? error.message
                    : "Fronting could not be saved."
            };
        }
    }

    /**
     * Builds the legacy edit-member form and fills it from the member.
     *
     * @param {object} member Member being edited. A missing member id is reported on submit.
     * @param {object} options cancelEdit and refreshMembers callbacks.
     * @returns {HTMLElement} The form section.
     */
    function createMemberEditForm(member, options) {
        const section = document.createElement("section");
        section.className = "member-edit-panel";

        const memberId = getMemberId(member);

        const heading = document.createElement("h3");
        heading.className = "me-section-heading";
        heading.textContent = "Edit member";

        const form = document.createElement("form");
        form.className = "member-edit-form";

        const displayNameField = createTextField("member-edit-display-name-" + memberId, "Display name", true);
        const pronounsField = createTextField("member-edit-pronouns-" + memberId, "Pronouns", false);
        const descriptionField = createDescriptionField("member-edit-description-" + memberId, "Description");

        displayNameField.input.value = member && member.displayName ? member.displayName : "";
        pronounsField.input.value = member && member.pronouns ? member.pronouns : "";
        descriptionField.input.value = member && member.description ? member.description : "";

        const buttonRow = document.createElement("div");
        buttonRow.className = "button-row member-form-button-row";

        const saveButton = createFormActionButton("save", "Save", "submit");
        const cancelButton = createFormActionButton("cancel", "Cancel", "button");

        const status = createStatusMessage();

        buttonRow.appendChild(saveButton);
        buttonRow.appendChild(cancelButton);

        form.appendChild(displayNameField.row);
        form.appendChild(pronounsField.row);
        form.appendChild(descriptionField.row);
        form.appendChild(buttonRow);
        form.appendChild(status);

        /**
         * Calls cancelEdit when that callback exists.
         *
         * @returns {void} Nothing is returned.
         */
        cancelButton.addEventListener("click", function () {
            if (options && typeof options.cancelEdit === "function") {
                options.cancelEdit();
            }
        });

        /**
         * Saves the legacy edit through apiClient.editMember.
         * A missing member id, missing client, or blank name sets the status and returns. refreshMembers runs after a successful edit. A rejection sets the status.
         *
         * @param {SubmitEvent} event Form submission. The browser submit is cancelled.
         * @returns {Promise<void>} The promise settles after the status is written. A failed edit is caught.
         */
        form.addEventListener("submit", async function (event) {
            event.preventDefault();

            const apiClient = window.PluralBridge && window.PluralBridge.apiClient
                ? window.PluralBridge.apiClient
                : null;

            if (!memberId) {
                status.textContent = "Member edit is not available because this member has no member ID.";
                return;
            }

            if (!apiClient || typeof apiClient.editMember !== "function") {
                status.textContent = "Member edit is not available in the current browser session.";
                return;
            }

            const request = buildMemberRequest(displayNameField.input, pronounsField.input, descriptionField.input);

            if (!request.displayName) {
                status.textContent = "Display name is required.";
                return;
            }

            setFormBusy(form, true);
            status.textContent = "Saving member.";

            let editSucceeded = false;

            try {
                await apiClient.editMember(memberId, request);
                editSucceeded = true;
                status.textContent = "Member saved. Refreshing members.";

                if (options && typeof options.refreshMembers === "function") {
                    await options.refreshMembers();
                }
            } catch (error) {
                if (editSucceeded) {
                    status.textContent = "Member was saved, but the member list could not refresh. Click members to reload.";
                } else {
                    status.textContent = "Member could not be saved. Confirm the API is running and try again.";
                }
            } finally {
                setFormBusy(form, false);
            }
        });

        section.appendChild(heading);
        section.appendChild(form);

        return section;
    }

    let addMemberDialogEpoch = 0;
    let addMemberDialog = null;
    let addMemberDialogController = null;
    let addMemberDialogOpener = null;
    let addMemberDialogOwnedUrls = [];
    const addMemberDialogCommittedUrls = {};

    /**
     * Returns focus to the Add-menu summary, or to the opener when that summary is gone.
     *
     * @param {Element} opener Element that opened the dialog.
     * @returns {void} Nothing is returned.
     */
    function focusAddMemberOpener(opener) {
        const details = opener && typeof opener.closest === "function"
            ? opener.closest(".member-toolbar-add-menu")
            : null;
        const summary = details ? details.querySelector(".member-toolbar-add-trigger") : null;
        if (summary && summary.isConnected) {
            summary.focus();
            return;
        }

        if (opener && opener.isConnected) {
            opener.focus();
        }
    }

    /**
     * Revokes avatar object URLs created by the add dialog and not kept by a stored preview.
     *
     * @returns {void} The owned-url list is cleared.
     */
    function revokeUncommittedAvatarUrls() {
        /**
         * Revokes one uncommitted avatar URL.
         *
         * @param {string} url Object URL. A URL recorded as committed is kept.
         * @returns {void} Nothing is returned.
         */
        addMemberDialogOwnedUrls.forEach(function (url) {
            if (!addMemberDialogCommittedUrls[url]) {
                URL.revokeObjectURL(url);
            }
        });
        addMemberDialogOwnedUrls = [];
    }

    /**
     * Aborts the dialog listeners, revokes uncommitted avatar URLs, and removes the dialog.
     *
     * @returns {void} Nothing is returned.
     */
    function destroyAddMemberDialog() {
        if (addMemberDialogController) {
            addMemberDialogController.abort();
            addMemberDialogController = null;
        }

        revokeUncommittedAvatarUrls();

        const dialog = addMemberDialog;
        addMemberDialog = null;
        if (!dialog) {
            return;
        }

        if (dialog.open) {
            dialog.close();
        }
        dialog.remove();
    }

    /**
     * Closes the add dialog and returns focus to its opener.
     *
     * @returns {void} The dialog epoch advances so a queued open from the previous dialog does not continue.
     */
    function closeAddMemberDialog() {
        addMemberDialogEpoch += 1;
        const opener = addMemberDialogOpener;
        addMemberDialogOpener = null;
        destroyAddMemberDialog();
        focusAddMemberOpener(opener);
    }

    /**
     * Reads the navigator map snapshot.
     *
     * @returns {object} The snapshot, or an empty rows list when the navigator cannot supply one.
     */
    function readMapSnapshot() {
        const navigatorView = window.PluralBridge && window.PluralBridge.navigator
            ? window.PluralBridge.navigator
            : null;
        if (!navigatorView || typeof navigatorView.getMapSnapshot !== "function") {
            return {
                accountId: "",
                selectedPathKey: "",
                rows: []
            };
        }

        return navigatorView.getMapSnapshot();
    }

    /**
     * Reports whether a row can contain a new member.
     *
     * @param {object} row Map row. Headers are excluded. system, group, and place are destinations.
     * @returns {boolean} True for a destination anchor.
     */
    function isDestinationAnchor(row) {
        return Boolean(
            row &&
            row.header !== true &&
            (row.objectType === "system" || row.objectType === "group" || row.objectType === "place")
        );
    }

    /**
     * Walks from the selected row to the nearest destination anchor.
     *
     * @param {object} snapshot Map snapshot with rows and selectedPathKey.
     * @returns {object|null} The anchor row, or null when the walk does not find one.
     */
    function containingAnchor(snapshot) {
        const byKey = {};
        /**
         * Indexes one snapshot row by its path key.
         *
         * @param {object} row Map row. A row without pathKey is skipped.
         * @returns {void} Nothing is returned.
         */
        snapshot.rows.forEach(function (row) {
            if (row.pathKey) {
                byKey[row.pathKey] = row;
            }
        });

        let row = snapshot.selectedPathKey ? byKey[snapshot.selectedPathKey] : null;
        const seen = {};
        while (row && row.pathKey && !seen[row.pathKey]) {
            seen[row.pathKey] = true;
            if (isDestinationAnchor(row)) {
                return row;
            }
            row = row.parentPathKey ? byKey[row.parentPathKey] : null;
        }

        return null;
    }

    /**
     * Labels a destination type.
     *
     * @param {string} objectType system, group, place, or another type, which returns an empty string.
     * @returns {string} The label.
     */
    function destinationTypeLabel(objectType) {
        if (objectType === "system") {
            return "System";
        }
        if (objectType === "group") {
            return "Group";
        }
        if (objectType === "place") {
            return "Place";
        }
        return "";
    }

    /**
     * Reads the visible name of a destination row.
     *
     * @param {object} row Map row. anchorName wins over nodeLabel.
     * @returns {string} The name, or an empty string.
     */
    function destinationDisplayName(row) {
        if (row && row.anchorName) {
            return row.anchorName;
        }
        return row && row.nodeLabel ? row.nodeLabel : "";
    }

    /**
     * Draws a small dialog SVG from one path.
     *
     * @param {string} pathData SVG path data.
     * @returns {SVGElement} The icon.
     */
    function dialogSvg(pathData) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("fill", "currentColor");
        path.setAttribute("d", pathData);
        svg.appendChild(path);
        return svg;
    }

    /**
     * Draws the shared edit pencil.
     *
     * @returns {SVGElement} The pencil icon.
     */
    function createEditPencil() {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-edit-pencil-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");

        /**
         * Appends one SVG shape to the pencil.
         *
         * @param {string} tagName SVG element name.
         * @param {object} attributes Attribute names and values.
         * @returns {void} Nothing is returned.
         */
        function addShape(tagName, attributes) {
            const node = document.createElementNS(svgNamespace, tagName);
            /**
             * Copies one attribute onto the pencil shape.
             *
             * @param {string} name Attribute name.
             * @returns {void} Nothing is returned.
             */
            Object.keys(attributes).forEach(function (name) {
                node.setAttribute(name, attributes[name]);
            });
            svg.appendChild(node);
        }

        addShape("path", {
            d: "M3.1 18.2 6.8 21.2 5.2 22.4 2.2 20.2Z",
            fill: "#F3D7A1",
            stroke: "#8A6A12",
            "stroke-width": "0.6",
            "stroke-linejoin": "round"
        });
        addShape("path", {
            d: "M2.4 20.4 3.5 22.2 4.8 21.4 3.6 19.6Z",
            fill: "#5C4A32"
        });
        addShape("path", {
            d: "M6.2 17.6 18.4 5.4 15.6 2.6 3.4 14.8Z",
            fill: "#F6C445",
            stroke: "#8A6A12",
            "stroke-width": "0.8",
            "stroke-linejoin": "round"
        });
        addShape("path", {
            d: "M15.5 2.7 18.3 5.5 19.6 4.2 16.8 1.4Z",
            fill: "#E4E4E4",
            stroke: "#6E6E6E",
            "stroke-width": "0.45",
            "stroke-linejoin": "round"
        });
        addShape("path", {
            d: "M16.9 1.5 21.2 5.8 19.7 7.3 15.4 3Z",
            fill: "#F48FB1",
            stroke: "#9D4E6C",
            "stroke-width": "0.55",
            "stroke-linejoin": "round"
        });
        return svg;
    }

    /**
     * Draws the pencil used inside the add dialog.
     *
     * @returns {SVGElement} The pencil icon.
     */
    function dialogPencil() {
        const icon = createEditPencil();
        icon.classList.add("member-add-dialog-pencil-icon");
        return icon;
    }

    

    /**
     * Draws the Fronting icon for the add dialog.
     *
     * @param {boolean} isFronting True draws the upward arrow. False draws the downward arrow.
     * @returns {SVGElement} The icon.
     */
    function dialogFrontingIcon(isFronting) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-add-dialog-fronting-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "20");
        svg.setAttribute("height", "20");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "1.8");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        const person = document.createElementNS(svgNamespace, "path");
        person.setAttribute("d", "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4.5 19v-1.2A3.8 3.8 0 0 1 8.3 14h1.4a3.8 3.8 0 0 1 3.8 3.8V19");
        const arrow = document.createElementNS(svgNamespace, "path");
        arrow.setAttribute("d", isFronting ? "M17 19V8M14 11l3-3 3 3" : "M17 5v11M14 13l3 3 3-3");
        svg.appendChild(person);
        svg.appendChild(arrow);
        return svg;
    }

    /**
     * Shows or hides an inheritance hint.
     * The policy module paints the hint. This function forwards to it.
     * @param {HTMLElement} hint Hint element.
     * @param {boolean} show True only shows the hint when sourceName is also present.
     * @param {string} sourceName Name of the source the value inherits from.
     * @returns {void} Nothing is returned.
     */
    function paintInheritanceHint(hint, show, sourceName) {
        window.PluralBridge.policyDropdown.paintInheritanceHint(hint, show, sourceName);
    }

    /**
     * Builds visibility or permission choices.
     * The policy module owns the choice lists. This function forwards to it.
     * @param {string} kind permission returns the permission list. Any other kind returns the visibility list.
     * @param {boolean} includeUnset True adds Not set as the first choice.
     * @returns {Array<object>} The choices. Selected people is present and disabled.
     */
    function policyChoices(kind, includeUnset) {
        return window.PluralBridge.policyDropdown.policyChoices(kind, includeUnset);
    }

    /**
     * Builds a policy dropdown bound to getValue and setValue.
     * The policy module owns the menu. This function forwards to it.
     * @param {object} options label, choices, getValue, and setValue. A missing choices list is empty.
     * @returns {object} root and refresh. refresh repaints the button from getValue.
     */
    function createPolicyDropdown(options) {
        return window.PluralBridge.policyDropdown.createPolicyDropdown(options);
    }

    /**
     * Builds the This account row used as a standalone destination.
     *
     * @param {string} accountId Account id. A missing id returns null.
     * @returns {object|null} The synthetic account row.
     */
    function accountDestinationRow(accountId) {
        if (!accountId) {
            return null;
        }

        return {
            pathKey: "account:" + accountId,
            parentPathKey: null,
            objectType: "account",
            objectId: accountId,
            anchorName: "This account",
            nodeLabel: "This account",
            header: false,
            accountDestination: true
        };
    }

    /**
     * Reports whether a row can be chosen for this add mode.
     *
     * @param {object} row Map row. Headers cannot be chosen.
     * @param {string} mode group, system, and place can choose the account row. Every mode can choose a system, group, or place.
     * @returns {boolean} True when the row is a valid destination.
     */
    function isModeDestination(row, mode) {
        if (!row || row.header === true) {
            return false;
        }
        if (row.objectType === "account") {
            return mode === "group" || mode === "system" || mode === "place";
        }
        return row.objectType === "system" || row.objectType === "group" || row.objectType === "place";
    }

    /**
     * Draws the outline icon for a dialog object type.
     * The dialog tree module draws the icon. This function forwards to it.
     * @param {string} objectType account, system, group, place, member, relationship, or another type, which draws the unset mark.
     * @returns {SVGElement} The icon.
     */
    function dialogOutlineIcon(objectType) {
        return window.PluralBridge.dialogTree.dialogOutlineIcon(objectType);
    }

    /**
     * Draws an expanded or collapsed tree chevron.
     * The dialog tree module draws the chevron. This function forwards to it.
     * @param {boolean} expanded True adds the expanded class.
     * @returns {SVGElement} The chevron.
     */
    function dialogChevron(expanded) {
        return window.PluralBridge.dialogTree.dialogChevron(expanded);
    }

    /**
     * Groups map rows under their parent path and opens structural branches.
     * The dialog tree module builds the expansion. The caller keeps the returned object.
     * @param {Array<object>} rows Map rows. Rows without a parent path are roots.
     * @returns {object} children, structureOpen, and membersOpen. Member lists start closed.
     */
    function createTreeExpansion(rows) {
        return window.PluralBridge.dialogTree.createTreeExpansion(rows);
    }

    /**
     * Reports whether every structural branch and member list is open.
     * The dialog tree module reads the caller-owned expansion.
     * @param {object} expansion Tree expansion state.
     * @returns {boolean} True when nothing that can open is still closed.
     */
    function treeFullyOpen(expansion) {
        return window.PluralBridge.dialogTree.treeFullyOpen(expansion);
    }

    /**
     * Opens or closes every structural branch and member list.
     * The dialog tree module writes the caller-owned expansion.
     * @param {object} expansion Tree expansion state.
     * @param {boolean} open True opens both kinds of list.
     * @returns {void} Nothing is returned.
     */
    function setTreeFullyOpen(expansion, open) {
        window.PluralBridge.dialogTree.setTreeFullyOpen(expansion, open);
    }

    /**
     * Redraws a dialog tree and restores its scroll and focused row.
     * The dialog tree module paints the rows. This function forwards to it.
     * @param {HTMLElement} host Tree container.
     * @param {Array<object>} rows Map rows.
     * @param {object} expansion Open and closed state.
     * @param {object} options leadingRows, selectedPathKey, canSelect, onSelect, onChange, memberTitle, emptyText, and inlineMembers. inlineMembers draws member rows in map order.
     * @returns {void} Nothing is returned.
     */
    function renderDialogTree(host, rows, expansion, options) {
        window.PluralBridge.dialogTree.renderDialogTree(host, rows, expansion, options);
    }

    /**
     * Opens the creation dialog for a member, group, system, or place.
     * The dialog module paints the form. This function supplies the shared host and stays so the toolbar can call it.
     * @param {Element} opener Element that opened the dialog.
     * @param {string} addMode group, system, place, or any other value, which opens the member dialog.
     * @returns {void} The dialog is modal. Closing it returns focus to the opener.
     */
    function presentAddMemberDialog(opener, addMode) {
        if (addMode === "group" || addMode === "system" || addMode === "place") {
            window.PluralBridge.addObjectDialog.present(addObjectDialogHost(), opener, addMode);
            return;
        }
        return window.PluralBridge.addMemberDialog.present(addObjectDialogHost(), opener);
    }

    /**
     * Composes the shared presentation helpers with caller-owned data and lifetime
     * services. The production account and isolated demo use the same dialogs.
     */
    function composeAddObjectDialogHost(services) {
        return {
            createTreeExpansion: createTreeExpansion,
            accountDestinationRow: accountDestinationRow,
            containingAnchor: containingAnchor,
            isModeDestination: isModeDestination,
            dialogPencil: dialogPencil,
            createStatusMessage: createStatusMessage,
            dialogFrontingIcon: dialogFrontingIcon,
            dialogChevron: dialogChevron,
            destinationTypeLabel: destinationTypeLabel,
            dialogOutlineIcon: dialogOutlineIcon,
            destinationDisplayName: destinationDisplayName,
            treeFullyOpen: treeFullyOpen,
            setTreeFullyOpen: setTreeFullyOpen,
            renderDialogTree: renderDialogTree,
            createPolicyDropdown: createPolicyDropdown,
            policyChoices: policyChoices,
            paintInheritanceHint: paintInheritanceHint,
            ...services
        };
    }

    function addObjectDialogHost() {
        return composeAddObjectDialogHost({
            readMapSnapshot: readMapSnapshot,
            currentAccountId: currentAccountId,
            closeDialog: closeAddMemberDialog,
            createAnchor: createAnchor,
            saveAnchorEdit: saveAnchorEdit,
            createMember: createMember,
            setOpener: function (opener) { addMemberDialogOpener = opener; },
            setController: function (controller) { addMemberDialogController = controller; },
            setDialog: function (dialog) { addMemberDialog = dialog; },
            avatarUrlIsCommitted: function (url) { return Boolean(addMemberDialogCommittedUrls[url]); },
            commitAvatarUrl: function (url) { addMemberDialogCommittedUrls[url] = true; },
            trackAvatarUrl: function (url) { addMemberDialogOwnedUrls.push(url); }
        });
    }

    /**
     * A separate Add-item dialog lifetime for an in-memory workspace.
     * It receives all data operations explicitly and never reads the live navigator,
     * account, developer switches, or API client.
     */
    function createAddItemSession(services) {
        let epoch = 0, controller = null, dialog = null, opener = null, disposed = false;
        const owned = new Set(), committed = new Set();
        function close(returnFocus = true) {
            epoch += 1;
            const previousOpener = opener;
            opener = null;
            if (controller) controller.abort();
            controller = null;
            if (dialog) {
                if (dialog.open) dialog.close();
                dialog.remove();
                dialog = null;
            }
            for (const url of owned) if (!committed.has(url)) URL.revokeObjectURL(url);
            owned.clear();
            if (returnFocus) focusAddMemberOpener(previousOpener);
        }
        function open(mode, trigger) {
            if (disposed || !["member", "system", "group", "place"].includes(mode)) return;
            close(false);
            opener = trigger;
            const scheduled = epoch;
            window.setTimeout(() => {
                if (disposed || scheduled !== epoch) return;
                const active = () => !disposed && scheduled === epoch;
                const host = composeAddObjectDialogHost({
                    readMapSnapshot: services.readMapSnapshot,
                    currentAccountId: services.currentAccountId,
                    createMember: request => {
                        if (!active()) return { error: true, status: "The demo dialog is closed." };
                        const outcome = services.createMember(request);
                        if (outcome.created && request.avatarObjectUrl && owned.has(request.avatarObjectUrl)) {
                            committed.add(request.avatarObjectUrl);
                        }
                        return outcome;
                    },
                    createAnchor: (kind, request) => active()
                        ? services.createAnchor(kind, request)
                        : { error: true, status: "The demo dialog is closed." },
                    closeDialog: () => { if (active()) close(); },
                    setOpener: value => { opener = value; },
                    setController: value => { controller = value; },
                    setDialog: value => { dialog = value; },
                    avatarUrlIsCommitted: url => committed.has(url),
                    trackAvatarUrl: url => owned.add(url)
                });
                try {
                    if (mode === "member") window.PluralBridge.addMemberDialog.present(host, trigger);
                    else window.PluralBridge.addObjectDialog.present(host, trigger, mode);
                } catch (error) {
                    close();
                    window.alert("Add item could not open. " + error.message);
                }
            }, 0);
        }
        function dispose() {
            disposed = true;
            close(false);
            for (const url of committed) URL.revokeObjectURL(url);
            committed.clear();
        }
        return { open, dispose };
    }

    /**
     * Opens the relationship dialog.
     * The dialog module paints the form. This function supplies the shared host.
     * @param {Element} opener Element that opened the dialog.
     * @returns {void} The dialog is modal.
     */
    function presentRelationshipDialog(opener, sourcePathKey) {
        window.PluralBridge.relationshipDialog.present(relationshipDialogHost(), opener, sourcePathKey);
    }

    /**
     * Supplies the relationship dialog with members-owned helpers and the shared slot.
     * closeDialog is closeAddMemberDialog.
     * @returns {object} The host passed to relationshipDialog.present.
     */
    function relationshipDialogHost() {
        return {
            readMapSnapshot: readMapSnapshot,
            currentAccountId: currentAccountId,
            createTreeExpansion: createTreeExpansion,
            containingAnchor: containingAnchor,
            renderDialogTree: renderDialogTree,
            createPolicyDropdown: createPolicyDropdown,
            policyChoices: policyChoices,
            closeDialog: closeAddMemberDialog,
            refreshAfterSave: refreshSelectedAnchor,
            setOpener: function (opener) { addMemberDialogOpener = opener; },
            setController: function (controller) { addMemberDialogController = controller; },
            setDialog: function (dialog) { addMemberDialog = dialog; }
        };
    }

    /**
     * Schedules the add or relationship dialog for the next turn.
     *
     * @param {object} options opener, mode, and optional relationship sourcePathKey. An unrecognized mode opens the member dialog.
     * @returns {void} A dialog closed before the turn runs is not opened again.
     */
    function openAddMemberDialog(options) {
        const opener = options && options.opener instanceof Element ? options.opener : null;
        const requested = options && options.mode ? String(options.mode) : "member";
        const mode = requested === "group" || requested === "system" || requested === "place" || requested === "relationship"
            ? requested
            : "member";
        const sourcePathKey = options && typeof options.sourcePathKey === "string" ? options.sourcePathKey : "";
        const scheduledEpoch = ++addMemberDialogEpoch;
        /**
         * Opens the scheduled dialog unless a newer close advanced the dialog epoch.
         *
         * @returns {void} Nothing is returned.
         */
        window.setTimeout(function () {
            if (scheduledEpoch !== addMemberDialogEpoch) {
                return;
            }
            destroyAddMemberDialog();
            if (mode === "relationship") {
                presentRelationshipDialog(opener, sourcePathKey);
                return;
            }
            presentAddMemberDialog(opener, mode);
        }, 0);
    }

    /**
     * Captures the selected occurrence, reads its actual profile, then opens
     * the shared anchor form. Obsolete reads never open a dialog.
     */
    async function openAnchorEditor(options) {
        const opener = options && options.opener;
        const pathKey = options && options.pathKey;
        const snapshot = readMapSnapshot();
        const accountId = snapshot.accountId;
        const selected = snapshot.rows.find(row => row.pathKey === pathKey);
        if (!accountId || accountId !== currentAccountId() || snapshot.selectedPathKey !== pathKey ||
            !isDestinationAnchor(selected) || !opener || opener.disabled) return;
        const navigatorView = window.PluralBridge.navigator;
        const api = window.PluralBridge.apiClient;
        const branch = navigatorView.selectedBranch(selected, snapshot.rows);
        const parent = selected.parentPathKey
            ? snapshot.rows.find(row => row.pathKey === selected.parentPathKey)
            : accountDestinationRow(accountId);
        if (!branch || !parent || !api || typeof api.readAnchorForEdit !== "function") {
            window.alert("The selected anchor could not be loaded. Reload the map.");
            return;
        }
        const epoch = ++addMemberDialogEpoch;
        destroyAddMemberDialog();
        const controller = new AbortController();
        addMemberDialogController = controller;
        opener.disabled = true;
        opener.setAttribute("aria-busy", "true");
        const current = () => !controller.signal.aborted && epoch === addMemberDialogEpoch &&
            currentAccountId() === accountId && readMapSnapshot().selectedPathKey === pathKey &&
            opener.isConnected !== false;
        const sameId = (a,b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
        try {
            const profile = await api.readAnchorForEdit({
                accountId, anchorType: selected.objectType, anchorId: selected.objectId, branch
            }, controller.signal);
            if (!current()) return;
            if (!profile || profile.anchorType !== selected.objectType || !sameId(profile.anchorId, selected.objectId) ||
                profile.parentType !== parent.objectType || !sameId(profile.parentId, parent.objectId) ||
                typeof profile.hasStoredPolicy !== "boolean") {
                throw new Error("The anchor placement changed. Reload the map.");
            }
            window.PluralBridge.addObjectDialog.present(addObjectDialogHost(), opener, selected.objectType,
                { snapshot, profile, parent });
        } catch (error) {
            if (current()) {
                destroyAddMemberDialog();
                window.alert("The anchor editor could not open. " + (error.message || ""));
            }
        } finally {
            if (addMemberDialogController === controller) addMemberDialogController = null;
            opener.disabled = false;
            opener.removeAttribute("aria-busy");
        }
    }

    /**
     * Revokes one browser object URL.
     * @param {string} url Candidate URL. A route or an empty string is left alone.
     * @returns {void}
     */
    function revokePreviewObjectUrl(url) {
        if (url && String(url).indexOf("blob:") === 0 && typeof URL.revokeObjectURL === "function") {
            URL.revokeObjectURL(url);
        }
    }

    /**
     * Drops every in-memory add and profile preview and revokes their avatar object URLs.
     * Sign-out uses this so the next account cannot read the previous account's drafts. A second call finds empty maps.
     * @returns {void}
     */
    function releaseHeldAccountMemory() {
        if (window.PluralBridge.memberNotes && typeof window.PluralBridge.memberNotes.releaseHeldMemory === "function") {
            window.PluralBridge.memberNotes.releaseHeldMemory();
        }
        Object.keys(memberPreviewsByAccount).forEach(function (accountId) {
            (memberPreviewsByAccount[accountId] || []).forEach(function (record) {
                revokePreviewObjectUrl(record && record.avatarObjectUrl);
            });
            delete memberPreviewsByAccount[accountId];
        });
        Object.keys(memberProfilePreviewsByAccount).forEach(function (accountId) {
            const previews = memberProfilePreviewsByAccount[accountId] || {};
            Object.keys(previews).forEach(function (memberId) {
                revokePreviewObjectUrl(previews[memberId] && previews[memberId].avatarObjectUrl);
            });
            delete memberProfilePreviewsByAccount[accountId];
        });
    }

    return {
        createMemberToolbar: createMemberToolbar,
        createThemeToolbarButton: createThemeToolbarButton,
        releaseAddMenuHandlers: releaseAddMenuHandlers,
        setTreeToggleVisible: setTreeToggleVisible,
        openAddMemberDialog: openAddMemberDialog,
        createAddItemSession: createAddItemSession,
        openAnchorEditor: openAnchorEditor,
        createPolicyDropdown: createPolicyDropdown,
        policyChoices: policyChoices,
        createEditPencil: createEditPencil,
        closeAddMemberDialog: closeAddMemberDialog,
        releaseHeldAccountMemory: releaseHeldAccountMemory,
        previewAddMember: previewAddMember,
        createMember: createMember,
        createAnchor: createAnchor,
            saveAnchorEdit: saveAnchorEdit,
        readMemberProfilePreview: readMemberProfilePreview,
        saveMemberProfilePreview: saveMemberProfilePreview,
        saveMemberProfile: saveMemberProfile,
        saveMemberFronting: saveMemberFronting,
        createMemberEditForm: createMemberEditForm
    };
})();
