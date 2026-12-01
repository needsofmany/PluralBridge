/**
 * Creation dialog for a member, system, group, or place.
 * This file does not own the dialog slot, preview maps, relationship dialog, or sign-out cleanup.
 * present receives a host from members.js. The host supplies every helper and the mutable slot.
 * readMapSnapshot reads the navigator map. currentAccountId is the signed-in account.
 * createTreeExpansion, setTreeFullyOpen, treeFullyOpen, and renderDialogTree draw the shared destination tree.
 * accountDestinationRow, containingAnchor, isModeDestination, destinationTypeLabel, and destinationDisplayName choose and label a destination.
 * dialogPencil, dialogChevron, dialogFrontingIcon, and dialogOutlineIcon are the shared icons.
 * createStatusMessage and paintInheritanceHint are the shared status and inheritance text.
 * createPolicyDropdown and policyChoices build the visibility and permission menus.
 * holdAccountPreview stores the draft on the signed-in account. closeDialog runs the shared cleanup.
 * setOpener, setController, and setDialog write the shared slot. trackAvatarUrl, avatarUrlIsCommitted, and commitAvatarUrl record avatar object URLs on that slot.
 */

window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the creation dialog.
 * The host owns helpers and slot state. This module does not fetch, store previews, or release a context.
 * @returns {{present: function(object, Element, string): void}} The creation dialog API.
 */
window.PluralBridge.addObjectDialog = (function () {

function present(host, opener, addMode) {
    const readMapSnapshot = host.readMapSnapshot;
    const currentAccountId = host.currentAccountId;
    const createTreeExpansion = host.createTreeExpansion;
    const accountDestinationRow = host.accountDestinationRow;
    const containingAnchor = host.containingAnchor;
    const isModeDestination = host.isModeDestination;
    const dialogPencil = host.dialogPencil;
    const createStatusMessage = host.createStatusMessage;
    const dialogFrontingIcon = host.dialogFrontingIcon;
    const dialogChevron = host.dialogChevron;
    const destinationTypeLabel = host.destinationTypeLabel;
    const dialogOutlineIcon = host.dialogOutlineIcon;
    const destinationDisplayName = host.destinationDisplayName;
    const treeFullyOpen = host.treeFullyOpen;
    const setTreeFullyOpen = host.setTreeFullyOpen;
    const renderDialogTree = host.renderDialogTree;
    const createPolicyDropdown = host.createPolicyDropdown;
    const policyChoices = host.policyChoices;
    const paintInheritanceHint = host.paintInheritanceHint;
    const closeAddMemberDialog = host.closeDialog;
    const holdAccountPreview = host.holdAccountPreview;
        const mode = addMode === "group" || addMode === "system" || addMode === "place" ? addMode : "member";
        const memberOnly = mode === "member";
        const isGroup = !memberOnly;
        const modeTitle = mode === "group" ? "Add Group" : mode === "system" ? "Add System" : mode === "place" ? "Add Place" : "Add Member";
        const modeTreeLabel = "Add " + mode + " to:";
        const snapshot = readMapSnapshot();
        const openedAccountId = snapshot.accountId || currentAccountId();
        host.setOpener(opener);
        const controller = new AbortController();
        host.setController(controller);
        const signal = controller.signal;
        const expansion = createTreeExpansion(snapshot.rows);
        /**
         * Member rows are drawn in the open branch, so the separate member list is not a closed section.
         *
         * @param {string} key Parent path key.
         * @returns {void} Nothing is returned.
         */
        Object.keys(expansion.membersOpen).forEach(function (key) {
            expansion.membersOpen[key] = true;
        });

        const accountRow = accountDestinationRow(openedAccountId);
        let selectedRow = containingAnchor(snapshot);
        if (!isModeDestination(selectedRow, mode)) {
            selectedRow = memberOnly ? null : accountRow;
        }
        let visibilityChoice = selectedRow && selectedRow.objectType === "account" ? "1" : "inherit";
        let permissionChoice = selectedRow && selectedRow.objectType === "account" ? "owner" : "inherit";
        let visibilityOverridden = false;
        let permissionOverridden = false;
        let fronting = false;
        let draftAvatarUrl = "";

        const dialog = document.createElement("dialog");
        dialog.className = "member-add-dialog";
        dialog.setAttribute("data-add-mode", mode);
        dialog.setAttribute("aria-labelledby", "member-add-overlay-title");
        host.setDialog(dialog);

        const title = document.createElement("h2");
        title.id = "member-add-overlay-title";
        title.className = "member-add-dialog-title";
        title.textContent = modeTitle;

        const layout = document.createElement("div");
        layout.className = "member-add-dialog-layout";

        const side = document.createElement("div");
        side.className = "member-add-dialog-side";

        const sideHeading = document.createElement("div");
        sideHeading.className = "member-add-dialog-side-heading";

        const sideLabel = document.createElement("p");
        sideLabel.className = "member-add-dialog-side-label";
        sideLabel.textContent = modeTreeLabel;

        const expandAllButton = document.createElement("button");
        expandAllButton.type = "button";
        expandAllButton.className = "member-add-dialog-expand-all member-systems-expand-all";
        sideHeading.appendChild(sideLabel);
        sideHeading.appendChild(expandAllButton);

        const tree = document.createElement("div");
        tree.className = "member-add-dialog-tree member-systems-tree";
        tree.setAttribute("role", "group");
        tree.setAttribute("aria-label", modeTreeLabel);

        const actions = document.createElement("div");
        actions.className = "member-add-dialog-actions";

        const saveButton = document.createElement("button");
        saveButton.type = "submit";
        saveButton.className = "member-add-dialog-save";
        saveButton.textContent = "Save";

        const cancelButton = document.createElement("button");
        cancelButton.type = "button";
        cancelButton.className = "member-add-dialog-cancel";
        cancelButton.textContent = "Cancel";

        actions.appendChild(saveButton);
        actions.appendChild(cancelButton);
        side.appendChild(sideHeading);
        side.appendChild(tree);

        const main = document.createElement("div");
        main.className = "member-add-dialog-main";

        const toolbar = document.createElement("div");
        toolbar.className = "member-add-dialog-toolbar";

        const frontingButton = document.createElement("button");
        frontingButton.type = "button";
        frontingButton.className = "member-add-dialog-fronting member-add-dialog-member-only";
        frontingButton.hidden = true;

        const closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.className = "member-add-dialog-close";
        closeButton.setAttribute("aria-label", "Close");
        closeButton.textContent = "×";

        toolbar.appendChild(frontingButton);

        const typeLine = document.createElement("p");
        typeLine.className = "member-add-dialog-type";
        typeLine.appendChild(document.createTextNode(memberOnly ? "Type: " : "Parent: "));
        const typeValue = document.createElement("span");
        typeLine.appendChild(typeValue);

        const destinationName = document.createElement("div");
        destinationName.className = "member-add-dialog-destination-name";
        let destinationIcon = null;
        let destinationText = null;
        if (memberOnly) {
            destinationIcon = document.createElement("span");
            destinationIcon.className = "member-add-dialog-destination-icon";
            destinationIcon.setAttribute("aria-hidden", "true");
            destinationText = document.createElement("span");
            destinationText.className = "member-add-dialog-destination-text";
            destinationName.appendChild(destinationIcon);
            destinationName.appendChild(destinationText);
        }

        const media = document.createElement("div");
        media.className = "member-add-dialog-media";

        const colorField = document.createElement("div");
        colorField.className = "member-add-dialog-field member-add-dialog-color-field";
        const colorInput = document.createElement("input");
        colorInput.type = "color";
        colorInput.className = "member-add-dialog-color";
        colorInput.value = "#3aa655";
        colorInput.setAttribute("aria-label", "Select your color");
        if (memberOnly) {
            colorInput.id = "member-add-overlay-color";
            const colorLabel = document.createElement("label");
            colorLabel.className = "member-add-dialog-label member-add-dialog-color-caption";
            colorLabel.setAttribute("for", colorInput.id);
            colorLabel.textContent = "Member color";
            colorField.appendChild(colorLabel);
        }
        const colorPencil = document.createElement("button");
        colorPencil.type = "button";
        colorPencil.className = "member-add-dialog-pencil";
        colorPencil.setAttribute("aria-label", "Edit color");
        colorPencil.appendChild(dialogPencil());
        colorField.appendChild(colorInput);
        if (!memberOnly) {
            const colorCopy = document.createElement("span");
            colorCopy.className = "member-add-dialog-color-label";
            colorCopy.textContent = "Select your color";
            colorField.appendChild(colorCopy);
        }
        colorField.appendChild(colorPencil);

        const avatarField = document.createElement("div");
        avatarField.className = "member-add-dialog-field member-add-dialog-avatar-field member-add-dialog-member-only";
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.tabIndex = -1;
        fileInput.className = "member-add-dialog-file";
        fileInput.setAttribute("aria-label", "Choose an avatar image");
        const avatarFrame = document.createElement("div");
        avatarFrame.className = "member-add-dialog-avatar";
        const avatarPencil = document.createElement("button");
        avatarPencil.type = "button";
        avatarPencil.className = "member-add-dialog-pencil";
        avatarPencil.setAttribute("aria-label", "Choose an avatar image");
        avatarPencil.appendChild(dialogPencil());
        avatarField.appendChild(avatarFrame);
        avatarField.appendChild(avatarPencil);
        avatarField.appendChild(fileInput);

        media.appendChild(colorField);
        media.appendChild(avatarField);

        /**
         * Wraps a dialog control with its label and pencil.
         *
         * @param {string} fieldId Label and control id.
         * @param {string} labelText Visible label.
         * @param {HTMLElement} control Input or textarea.
         * @param {object} fieldOptions mode add hides the pencil.
         * @returns {HTMLDivElement} The field.
         */
        function labeledField(fieldId, labelText, control, fieldOptions) {
            const field = document.createElement("div");
            field.className = "member-add-dialog-field";
            const label = document.createElement("label");
            label.className = "member-add-dialog-label";
            label.setAttribute("for", fieldId);
            label.textContent = labelText;
            const pencil = document.createElement("button");
            pencil.type = "button";
            pencil.className = "member-add-dialog-pencil";
            pencil.setAttribute("aria-label", "Edit " + labelText);
            pencil.appendChild(dialogPencil());
            /**
             * Moves focus to the labeled control.
             *
             * @returns {void} Nothing is returned.
             */
            pencil.addEventListener("click", function () {
                control.focus();
            });
            if (fieldOptions && fieldOptions.mode === "add") {
                pencil.hidden = true;
                pencil.tabIndex = -1;
                pencil.setAttribute("aria-hidden", "true");
            }
            field.appendChild(label);
            field.appendChild(control);
            field.appendChild(pencil);
            return field;
        }

        const nameInput = document.createElement("input");
        nameInput.id = "member-add-overlay-name";
        nameInput.type = "text";
        nameInput.autocomplete = "off";
        nameInput.placeholder = mode === "group"
            ? "Enter group name"
            : mode === "system"
                ? "Enter system name"
                : mode === "place"
                    ? "Enter place name"
                    : "Enter member name";
        nameInput.value = "";
        let anchorNameEdited = false;
        /**
         * Remembers that the user typed an anchor name, so later destination changes do not clear it.
         *
         * @returns {void} Nothing is returned.
         */
        nameInput.addEventListener("input", function () {
            anchorNameEdited = true;
        });
        /**
         * Clears a generated anchor name until the user types one.
         *
         * @returns {void} A member dialog, or a name the user already edited, is left as typed.
         */
        function keepTypedAnchorName() {
            if (memberOnly || anchorNameEdited) {
                return;
            }
            nameInput.value = "";
        }

        const pronounsInput = document.createElement("input");
        pronounsInput.id = "member-add-overlay-pronouns";
        pronounsInput.type = "text";
        pronounsInput.autocomplete = "off";
        pronounsInput.placeholder = "Enter pronouns";

        const descriptionInput = document.createElement("textarea");
        descriptionInput.id = "member-add-overlay-description";
        descriptionInput.rows = memberOnly ? 4 : 6;
        descriptionInput.placeholder = "Enter description";

        const status = createStatusMessage();
        status.classList.add("member-add-dialog-status");

        /**
         * Redraws the add-dialog Fronting button from the local draft.
         *
         * @returns {void} Nothing is returned.
         */
        function paintFronting() {
            frontingButton.replaceChildren(dialogFrontingIcon(fronting));
            const label = document.createElement("span");
            label.textContent = fronting ? "Fronting" : "Not fronting";
            frontingButton.appendChild(label);
            frontingButton.setAttribute("aria-pressed", fronting ? "true" : "false");
            frontingButton.setAttribute("aria-label", fronting ? "Fronting" : "Not fronting");
        }

        /**
         * Paints the add-dialog avatar through the avatars helper when it exists.
         *
         * @returns {void} Without that helper, an empty draft shows No avatar selected.
         */
        function paintAvatar() {
            avatarFrame.replaceChildren();
            const avatars = window.PluralBridge.avatars;
            if (avatars && typeof avatars.paintFrame === "function") {
                avatars.paintFrame(avatarFrame, draftAvatarUrl, "No avatar selected");
                return;
            }
            avatarFrame.textContent = draftAvatarUrl ? "" : "No avatar selected";
        }

        /**
         * Reads the selected destination when it is valid for this mode.
         *
         * @returns {object|null} The selected row, or null.
         */
        function currentDestination() {
            return isModeDestination(selectedRow, mode) ? selectedRow : null;
        }

        /**
         * Sets visibility and permission defaults for the current destination unless the user already changed them.
         *
         * @returns {void} An account destination uses Only you and owner. Another destination uses inherit.
         */
        function applyDestinationDefaults() {
            const destination = currentDestination();
            const standalone = Boolean(destination && destination.objectType === "account");
            if (!visibilityOverridden) {
                visibilityChoice = standalone ? "1" : "inherit";
            }
            if (!permissionOverridden) {
                permissionChoice = standalone ? "owner" : "inherit";
            }
        }

        /**
         * Enables Save only when a valid destination is selected.
         *
         * @returns {void} Nothing is returned.
         */
        function syncSave() {
            saveButton.disabled = !currentDestination();
        }

        /**
         * Updates the expand-all button for the current tree state.
         *
         * @returns {void} Nothing is returned.
         */
        function syncExpandAll() {
            const collapseAll = treeFullyOpen(expansion);
            const label = collapseAll ? "Collapse all" : "Expand all";
            expandAllButton.setAttribute("aria-label", label);
            expandAllButton.title = label;
            let icon = expandAllButton.querySelector(".member-tree-chevron");
            if (!icon) {
                expandAllButton.replaceChildren(dialogChevron(collapseAll));
                return;
            }
            icon.classList.toggle("is-expanded", collapseAll);
        }

        /**
         * Shows the selected destination type and name.
         *
         * @returns {void} No selection shows None and Select a destination.
         */
        function paintDestination() {
            const destination = currentDestination();
            if (!destination) {
                typeValue.textContent = "None";
                if (memberOnly) {
                    destinationIcon.replaceChildren();
                    destinationText.textContent = "Select a destination";
                } else {
                    destinationName.textContent = "Select a destination";
                }
                destinationName.classList.add("is-empty");
                return;
            }

            typeValue.textContent = destinationTypeLabel(destination.objectType);
            if (memberOnly) {
                destinationIcon.replaceChildren();
                const icon = dialogOutlineIcon(destination.objectType);
                if (icon) {
                    destinationIcon.appendChild(icon);
                }
                destinationText.textContent = destinationDisplayName(destination);
            } else {
                destinationName.textContent = destinationDisplayName(destination);
            }
            destinationName.classList.remove("is-empty");
        }

        /**
         * Selects a destination row and refreshes the defaults, policy, tree, and name.
         *
         * @param {object} row Clicked row. An account change closes the dialog. A row that is not valid for the mode is ignored.
         * @returns {void} Nothing is returned.
         */
        function selectOccurrence(row) {
            if (accountChanged()) {
                return;
            }
            if (!isModeDestination(row, mode)) {
                return;
            }
            if (selectedRow && selectedRow.pathKey === row.pathKey) {
                syncSave();
                return;
            }
            selectedRow = row;
            applyDestinationDefaults();
            paintDestination();
            paintPolicy();
            syncSave();
            paintTree();
            keepTypedAnchorName();
        }

        /**
         * Closes the dialog when the signed-in account is no longer the account that opened it.
         *
         * @returns {boolean} True when the account changed and the dialog was closed.
         */
        function accountChanged() {
            const now = currentAccountId();
            if (openedAccountId && now !== openedAccountId) {
                closeAddMemberDialog();
                return true;
            }
            return false;
        }

        /**
         * Redraws the destination tree for the current account snapshot.
         *
         * @returns {void} Nothing is returned.
         */
        function paintTree() {
            renderDialogTree(tree, snapshot.rows, expansion, {
                leadingRows: accountRow && !memberOnly ? [accountRow] : [],
                selectedPathKey: selectedRow && selectedRow.pathKey ? selectedRow.pathKey : "",
                /**
                 * Allows selection of rows that are valid destinations for this add mode.
                 *
                 * @param {object} row Tree row.
                 * @returns {boolean} True when the row can be the destination.
                 */
                canSelect: function (row) {
                    return isModeDestination(row, mode);
                },
                onSelect: selectOccurrence,
                /**
                 * Repaints the tree after an expansion change, unless the account changed.
                 *
                 * @returns {void} Nothing is returned.
                 */
                onChange: function () {
                    if (accountChanged()) {
                        return;
                    }
                    syncExpandAll();
                    paintTree();
                },
                inlineMembers: true,
                emptyText: "The signed-in account map is not available."
            });
            syncExpandAll();
        }

        const form = document.createElement("form");
        form.className = "member-add-dialog-form";
        const heading = document.createElement("div");
        heading.className = "member-add-dialog-heading";
        heading.appendChild(title);
        heading.appendChild(closeButton);
        form.appendChild(heading);
        form.appendChild(layout);
        layout.appendChild(side);
        layout.appendChild(main);
        const identity = document.createElement("div");
        identity.className = "member-add-dialog-identity";
        if (!memberOnly) {
            identity.appendChild(destinationName);
            identity.appendChild(media);
        }

        const policyRow = document.createElement("div");
        policyRow.className = "member-add-dialog-policy";
        const visibilityHint = document.createElement("p");
        visibilityHint.className = "member-policy-hint";
        const permissionHint = document.createElement("p");
        permissionHint.className = "member-policy-hint";
        const visibilityMenu = createPolicyDropdown({
            label: "Visible to",
            choices: policyChoices("visibility", false),
            /**
             * Reads the add-dialog visibility choice.
             *
             * @returns {string} The current visibility id.
             */
            getValue: function () { return visibilityChoice; },
            /**
             * Stores a visibility choice and marks it as chosen by the user.
             *
             * @param {string} next Choice id. A missing value becomes inherit.
             * @returns {void} Nothing is returned.
             */
            setValue: function (next) {
                visibilityChoice = next || "inherit";
                visibilityOverridden = true;
                paintPolicy();
            }
        });
        const permissionMenu = createPolicyDropdown({
            label: "Permissions",
            choices: policyChoices("permission", false),
            /**
             * Reads the add-dialog permission choice.
             *
             * @returns {string} The current permission id.
             */
            getValue: function () { return permissionChoice; },
            /**
             * Stores a permission choice and marks it as chosen by the user.
             *
             * @param {string} next Choice id. A missing value becomes inherit.
             * @returns {void} Nothing is returned.
             */
            setValue: function (next) {
                permissionChoice = next || "inherit";
                permissionOverridden = true;
                paintPolicy();
            }
        });
        const visibilityField = document.createElement("div");
        visibilityField.className = "member-add-dialog-policy-field";
        const visibilityLabel = document.createElement("span");
        visibilityLabel.className = "member-add-dialog-label";
        visibilityLabel.textContent = "Visible to:";
        visibilityField.appendChild(visibilityLabel);
        visibilityField.appendChild(visibilityMenu.root);
        visibilityField.appendChild(visibilityHint);
        const permissionField = document.createElement("div");
        permissionField.className = "member-add-dialog-policy-field";
        const permissionLabel = document.createElement("span");
        permissionLabel.className = "member-add-dialog-label";
        permissionLabel.textContent = "Permissions:";
        permissionField.appendChild(permissionLabel);
        permissionField.appendChild(permissionMenu.root);
        permissionField.appendChild(permissionHint);
        policyRow.appendChild(visibilityField);
        policyRow.appendChild(permissionField);

        /**
         * Refreshes the inheritance hints and both policy menus.
         *
         * @returns {void} An account destination supplies no inheritance source name.
         */
        function paintPolicy() {
            const destination = currentDestination();
            const sourceName = destination && destination.objectType !== "account"
                ? destinationDisplayName(destination)
                : "";
            paintInheritanceHint(visibilityHint, visibilityChoice === "inherit", sourceName);
            paintInheritanceHint(permissionHint, permissionChoice === "inherit", sourceName);
            visibilityMenu.refresh();
            permissionMenu.refresh();
        }

        main.appendChild(policyRow);
        if (memberOnly) {
            main.appendChild(media);
            main.appendChild(typeLine);
            main.appendChild(destinationName);
        } else {
            main.appendChild(typeLine);
            main.appendChild(identity);
        }
        const nameField = labeledField("member-add-overlay-name", "Name", nameInput, { mode: "add" });
        nameField.classList.add("member-add-dialog-name-field");
        if (!memberOnly) {
            main.appendChild(nameField);
        }
        const pronounsField = labeledField("member-add-overlay-pronouns", "Pronouns", pronounsInput, { mode: "add" });
        pronounsField.classList.add("member-add-dialog-member-only");
        if (isGroup) {
            pronounsField.hidden = true;
            frontingButton.hidden = true;
            avatarField.hidden = true;
        }
        const descriptionField = labeledField("member-add-overlay-description", "Description", descriptionInput, { mode: "add" });
        descriptionField.classList.add("member-add-dialog-description-field");
        if (memberOnly) {
            const lower = document.createElement("div");
            lower.className = "member-add-dialog-lower";
            const fields = document.createElement("div");
            fields.className = "member-add-dialog-fields";
            fields.appendChild(nameField);
            fields.appendChild(pronounsField);
            lower.appendChild(fields);
            lower.appendChild(descriptionField);
            form.appendChild(lower);
            form.appendChild(actions);
            form.appendChild(status);
        } else {
            main.appendChild(pronounsField);
            main.appendChild(descriptionField);
            main.appendChild(status);
            form.appendChild(actions);
        }
        dialog.appendChild(form);

        paintFronting();
        paintAvatar();
        applyDestinationDefaults();
        paintDestination();
        paintPolicy();
        syncSave();
        paintTree();
        keepTypedAnchorName();

        /**
         * Expands or collapses the whole destination tree.
         *
         * @returns {void} An account change closes the dialog instead.
         */
        expandAllButton.addEventListener("click", function () {
            if (accountChanged()) {
                return;
            }
            setTreeFullyOpen(expansion, !treeFullyOpen(expansion));
            syncExpandAll();
            paintTree();
        }, { signal: signal });

        /**
         * Toggles the local Fronting draft. This dialog does not persist it.
         *
         * @returns {void} An account change closes the dialog instead.
         */
        frontingButton.addEventListener("click", function () {
            if (accountChanged()) {
                return;
            }
            fronting = !fronting;
            paintFronting();
        }, { signal: signal });

        /**
         * Closes the add dialog from the close button.
         *
         * @returns {void} Nothing is returned.
         */
        closeButton.addEventListener("click", function () {
            closeAddMemberDialog();
        }, { signal: signal });
        /**
         * Closes the add dialog from Cancel.
         *
         * @returns {void} Nothing is returned.
         */
        cancelButton.addEventListener("click", function () {
            closeAddMemberDialog();
        }, { signal: signal });

        /**
         * Opens the add-dialog color picker.
         *
         * @returns {void} Nothing is returned.
         */
        colorPencil.addEventListener("click", function () {
            colorInput.click();
        }, { signal: signal });
        /**
         * Opens the add-dialog avatar chooser from the pencil.
         *
         * @returns {void} Nothing is returned.
         */
        avatarPencil.addEventListener("click", function () {
            fileInput.click();
        }, { signal: signal });
        /**
         * Opens the add-dialog avatar chooser from the frame.
         *
         * @returns {void} Nothing is returned.
         */
        avatarFrame.addEventListener("click", function () {
            fileInput.click();
        }, { signal: signal });
        /**
         * Replaces the add-dialog avatar preview with the chosen file.
         *
         * @returns {void} An empty selection returns. The previous uncommitted object URL is revoked.
         */
        fileInput.addEventListener("change", function () {
            const file = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
            if (!file) {
                return;
            }
            if (draftAvatarUrl) {
                if (!host.avatarUrlIsCommitted(draftAvatarUrl)) {
                    URL.revokeObjectURL(draftAvatarUrl);
                }
            }
            const avatars = window.PluralBridge.avatars;
            draftAvatarUrl = avatars && typeof avatars.createObjectUrl === "function"
                ? avatars.createObjectUrl(file)
                : URL.createObjectURL(file);
            host.trackAvatarUrl(draftAvatarUrl);
            paintAvatar();
        }, { signal: signal });

        /**
         * Closes the add dialog when the browser cancel event fires.
         *
         * @param {Event} event Dialog cancel event. The browser close is prevented so this dialog can clean up.
         * @returns {void} Nothing is returned.
         */
        dialog.addEventListener("cancel", function (event) {
            event.preventDefault();
            closeAddMemberDialog();
        }, { signal: signal });

        /**
         * Closes the add dialog if the account changed while the window was unfocused.
         *
         * @returns {void} Nothing is returned.
         */
        window.addEventListener("focus", function () {
            accountChanged();
        }, { signal: signal });

        /**
         * Holds the add dialog as an account preview.
         * A blank name, missing destination, missing account, or account change returns without storing. A stored member preview keeps its avatar URL.
         *
         * @param {SubmitEvent} event Form submission. The browser submit is cancelled.
         * @returns {Promise<void>} The promise settles after the status is written. holdAccountPreview does not reject.
         */
        form.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (accountChanged()) {
                return;
            }

            const displayName = nameInput.value.trim();
            if (!displayName) {
                status.textContent = "Name is required.";
                nameInput.focus();
                return;
            }

            const destination = currentDestination();
            if (!destination) {
                status.textContent = memberOnly
                    ? "Select a system, group, or place before saving this member."
                    : "Select a parent, or This account for a standalone " + mode + ", before saving.";
                syncSave();
                return;
            }

            if (!currentAccountId()) {
                status.textContent = "The signed-in account is not available, so this " + mode + " preview was not stored.";
                return;
            }

            saveButton.disabled = true;
            const previewRequest = {
                displayName: displayName,
                description: descriptionInput.value.trim(),
                color: colorInput.value,
                visibility: visibilityChoice,
                permission: permissionChoice,
                destination: {
                    objectType: destination.objectType,
                    objectId: destination.objectId,
                    pathKey: destination.pathKey,
                    anchorName: destination.anchorName || ""
                }
            };
            if (memberOnly) {
                previewRequest.pronouns = pronounsInput.value.trim();
                previewRequest.fronting = fronting;
                previewRequest.avatarObjectUrl = draftAvatarUrl;
            }
            try {
                const outcome = await holdAccountPreview(mode, previewRequest);
                if (accountChanged()) {
                    return;
                }
                if (outcome && outcome.reset && draftAvatarUrl) {
                    host.commitAvatarUrl(draftAvatarUrl);
                }
                status.textContent = outcome && outcome.status ? outcome.status : "";
            } finally {
                if (saveButton.isConnected) {
                    syncSave();
                }
            }
        }, { signal: signal });

        document.body.appendChild(dialog);
        dialog.showModal();
        keepTypedAnchorName();
        if (currentDestination()) {
            nameInput.focus();
        }
        /**
         * Clears an untouched generated anchor name after the dialog has opened.
         *
         * @returns {void} A disconnected input is ignored.
         */
        window.setTimeout(function () {
            if (nameInput.isConnected) {
                keepTypedAnchorName();
            }
        }, 0);
    }

    

    return {
        present: present
    };
})();
