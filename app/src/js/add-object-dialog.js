/** Add System, Group, and Place share this dialog. The host owns the map, policy helpers,
 * dialog lifetime, and account-scoped creation. Add Member has its own module. */
window.PluralBridge = window.PluralBridge || {};

window.PluralBridge.addObjectDialog = (function () {
    function present(host, opener, mode, editContext) {
        if (!["system", "group", "place"].includes(mode)) {
            throw new Error("Unsupported add object mode: " + mode);
        }
        const editing = Boolean(editContext);
        const profile = editing ? editContext.profile : null;
        const titleText = (editing ? "Edit " : "Add ") + mode[0].toUpperCase() + mode.slice(1);
        const snapshot = editing ? editContext.snapshot : host.readMapSnapshot();
        const openedAccountId = snapshot.accountId || host.currentAccountId();
        const controller = new AbortController();
        const signal = controller.signal;
        host.setOpener(opener);
        host.setController(controller);
        const expansion = host.createTreeExpansion(snapshot.rows);
        Object.keys(expansion.membersOpen).forEach(key => { expansion.membersOpen[key] = true; });
        const accountRow = editing ? null : host.accountDestinationRow(openedAccountId);
        let selectedRow = editing
            ? snapshot.rows.find(row => row.pathKey === snapshot.selectedPathKey)
            : host.containingAnchor(snapshot);
        if (editing && (!selectedRow || selectedRow.objectType !== mode || selectedRow.header === true)) {
            throw new Error("The selected anchor occurrence is no longer available.");
        }
        if (!editing && !host.isModeDestination(selectedRow, mode)) selectedRow = accountRow;
        let visibilityChoice = "inherit", permissionChoice = "inherit";
        let visibilityOverridden = false, permissionOverridden = false, saving = false, uncertain = false;
        if (editing) {
            visibilityChoice = profile.visibilityMode === "explicit" ? String(profile.visibilityTypeId) :
                profile.visibilityMode === "inherit" ? "inherit" : "";
            permissionChoice = profile.permissionMode === "explicit" ? profile.permissionCode :
                profile.permissionMode === "inherit" ? "inherit" : "";
            visibilityOverridden = permissionOverridden = true;
            let ancestor = selectedRow;
            const seen = new Set();
            while (ancestor && !seen.has(ancestor.pathKey)) {
                seen.add(ancestor.pathKey);
                if (expansion.structureOpen) expansion.structureOpen[ancestor.pathKey] = true;
                ancestor = snapshot.rows.find(row => row.pathKey === ancestor.parentPathKey);
            }
        }

        function element(tag, className, text) {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        }
        function button(className, text) {
            const node = element("button", className, text);
            node.type = "button";
            return node;
        }
        function listen(node, event, fn) { node.addEventListener(event, fn, { signal }); }
        function accountChanged() {
            if (openedAccountId && host.currentAccountId() !== openedAccountId) {
                host.closeDialog();
                return true;
            }
            return false;
        }
        function currentDestination() {
            // Edit highlights the anchor itself; inheritance still refers to its parent.
            const destination = editing ? editContext.parent : selectedRow;
            return host.isModeDestination(destination, mode) ? destination : null;
        }

        const dialog = element("dialog", "member-add-dialog member-add-object-dialog");
        dialog.setAttribute("data-add-mode", mode);
        if (editing) dialog.setAttribute("data-anchor-edit", "");
        dialog.setAttribute("aria-labelledby", "member-add-overlay-title");
        host.setDialog(dialog);
        const form = element("form", "member-add-dialog-form");
        const heading = element("div", "member-add-dialog-heading");
        const title = element("h2", "member-add-dialog-title", titleText);
        title.id = "member-add-overlay-title";
        const close = button("member-add-dialog-close");
        close.setAttribute("aria-label", "Close");
        const closeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        const closeAttributes = { viewBox: "0 0 16 16", width: "14", height: "14", "aria-hidden": "true",
            focusable: "false", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round" };
        Object.entries(closeAttributes).forEach(([key, value]) => closeIcon.setAttribute(key, value));
        const closePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        closePath.setAttribute("d", "M3 3l10 10M13 3L3 13");
        closeIcon.appendChild(closePath);
        close.appendChild(closeIcon);
        heading.append(title, close);
        const layout = element("div", "member-add-dialog-layout");
        const side = element("div", "member-add-dialog-side");
        const sideHeading = element("div", "member-add-dialog-side-heading");
        const treeLabel = editing ? "Current anchor:" : titleText + " to:";
        const expand = button("member-add-dialog-expand-all member-systems-expand-all");
        sideHeading.append(element("p", "member-add-dialog-side-label", treeLabel), expand);
        const tree = element("div", "member-add-dialog-tree member-systems-tree");
        tree.setAttribute("role", "group");
        tree.setAttribute("aria-label", treeLabel);
        side.append(sideHeading, tree);
        const main = element("div", "member-add-dialog-main");
        const policyRow = element("div", "member-add-dialog-policy");
        const visibilityHint = element("p", "member-policy-hint");
        const permissionHint = element("p", "member-policy-hint");
        const visibilityMenu = host.createPolicyDropdown({
            layout: "section", heading: "Visible to:", note: "Who can see you.", label: "Visible to",
            choices: host.policyChoices("visibility", editing), getValue: () => visibilityChoice,
            loadChoices: () => window.PluralBridge.policyDropdown.loadVisibilityChoices(selectedRow, editing, null, signal),
            setValue(next) { visibilityChoice = editing ? next : next || "inherit"; visibilityOverridden = true; paintPolicy(); syncSave(); }
        });
        const permissionMenu = host.createPolicyDropdown({
            layout: "section", heading: "Permissions:", note: "What are you allowed to do.", label: "Permissions",
            choices: host.policyChoices("permission", editing), getValue: () => permissionChoice,
            definitionName: "permissions",
            loadChoices: () => window.PluralBridge.policyDropdown.loadPermissionChoices(selectedRow, editing, signal),
            setValue(next) { permissionChoice = editing ? next : next || "inherit"; permissionOverridden = true; paintPolicy(); syncSave(); }
        });
        for (const [menu, hint] of [[visibilityMenu, visibilityHint], [permissionMenu, permissionHint]]) {
            const field = element("div", "member-add-dialog-policy-field");
            field.append(menu.root, hint);
            policyRow.appendChild(field);
        }
        function paintPolicy() {
            const destination = currentDestination();
            const sourceName = destination && destination.objectType !== "account" ? host.destinationDisplayName(destination) : "";
            host.paintInheritanceHint(visibilityHint, visibilityChoice === "inherit", sourceName);
            host.paintInheritanceHint(permissionHint, permissionChoice === "inherit", sourceName);
            visibilityMenu.refresh();
            permissionMenu.refresh();
        }
        function applyDestinationDefaults() {
            const destination = currentDestination();
            const standalone = destination && destination.objectType === "account";
            if (!visibilityOverridden) visibilityChoice = standalone ? "1" : "inherit";
            if (!permissionOverridden) permissionChoice = standalone ? "owner" : "inherit";
        }
        function paintTree() {
            host.renderDialogTree(tree, snapshot.rows, expansion, {
                leadingRows: accountRow ? [accountRow] : [], selectedPathKey: selectedRow?.pathKey || "",
                canSelect: row => editing ? row.pathKey === selectedRow?.pathKey : host.isModeDestination(row, mode),
                disableUnselectable: editing,
                nodeTitle: editing ? (row, selectable) => selectable ? "" : "Only the anchor being edited is enabled." : undefined,
                onSelect(row) {
                    if (editing || saving || accountChanged() || !host.isModeDestination(row, mode)) return;
                    if (selectedRow?.pathKey === row.pathKey) return;
                    visibilityMenu.close();
                    permissionMenu.close();
                    selectedRow = row;
                    applyDestinationDefaults();
                    paintPolicy();
                    syncSave();
                    paintTree();
                },
                onChange() { if (!accountChanged()) paintTree(); },
                inlineMembers: true, emptyText: "The signed-in account map is not available."
            });
            const expanded = host.treeFullyOpen(expansion);
            const label = expanded ? "Collapse all" : "Expand all";
            expand.setAttribute("aria-label", label);
            expand.title = label;
            expand.replaceChildren(host.dialogChevron(expanded));
        }

        // Keep the existing draft values in editable controls; the read view is purely presentation.
        const nameField = element("div", "member-object-field");
        const nameLabel = element("label", "member-object-label", "Name:");
        const nameInput = element("input");
        nameInput.id = "member-add-overlay-name";
        nameInput.type = "text";
        nameInput.autocomplete = "off";
        nameInput.placeholder = "Enter " + mode + " name";
        nameInput.value = editing ? profile.displayName || "" : "";
        nameLabel.htmlFor = nameInput.id;
        const namePreview = element("div", "member-object-value");
        const nameEdit = button("member-object-link", "Change name");
        nameField.append(nameLabel, namePreview, nameEdit, nameInput);

        const descriptionField = element("div", "member-object-field member-object-description");
        const descriptionHeading = element("div", "member-object-field-heading");
        const descriptionLabel = element("label", "member-object-label", "Description:");
        const descriptionEdit = button("member-add-dialog-pencil is-revealed");
        descriptionEdit.setAttribute("aria-label", "Change description");
        descriptionEdit.appendChild(host.dialogPencil());
        descriptionHeading.append(descriptionLabel, descriptionEdit);
        const descriptionInput = element("textarea");
        descriptionInput.id = "member-add-overlay-description";
        descriptionInput.rows = 5;
        descriptionInput.placeholder = "Enter description";
        descriptionInput.value = editing ? profile.description || "" : "";
        descriptionLabel.htmlFor = descriptionInput.id;
        const descriptionPreview = element("div", "member-object-value member-object-description-preview");
        descriptionPreview.id = "member-object-description-preview";
        const more = button("member-object-link member-object-more", "More");
        more.setAttribute("aria-controls", descriptionPreview.id);
        let expandedDescription = false;
        function updateMore() {
            if (signal.aborted || !descriptionInput.hidden) return;
            descriptionPreview.classList.toggle("is-expanded", false);
            const overflows = descriptionPreview.scrollHeight > descriptionPreview.clientHeight + 1;
            expandedDescription = overflows && expandedDescription;
            descriptionPreview.classList.toggle("is-expanded", expandedDescription);
            more.hidden = !overflows;
            more.textContent = expandedDescription ? "Less" : "More";
            more.setAttribute("aria-expanded", String(expandedDescription));
        }
        more.hidden = true;
        descriptionField.append(descriptionHeading, descriptionPreview, more, descriptionInput);

        function inlineEditor(input, preview, edit, afterRead) {
            let previous = "";
            function read() {
                preview.textContent = input.value.trim() || input.placeholder;
                preview.classList.toggle("is-empty", !input.value.trim());
                input.hidden = true;
                preview.hidden = false;
                edit.hidden = false;
                if (afterRead) afterRead();
            }
            function open() {
                if (accountChanged() || !input.hidden) return;
                previous = input.value;
                if (input === descriptionInput) more.hidden = true;
                preview.hidden = true;
                edit.hidden = true;
                input.hidden = false;
                input.focus();
            }
            listen(edit, "click", open);
            listen(input, "blur", () => { read(); syncSave(); });
            listen(input, "keydown", event => {
                if (event.key === "Escape" || (input === nameInput && event.key === "Enter" && !event.isComposing)) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === "Escape") input.value = previous;
                    read();
                    syncSave();
                    edit.focus();
                }
            });
            read();
            return open;
        }
        const editName = inlineEditor(nameInput, namePreview, nameEdit);
        inlineEditor(descriptionInput, descriptionPreview, descriptionEdit, () => window.requestAnimationFrame(updateMore));
        listen(more, "click", () => { expandedDescription = !expandedDescription; updateMore(); });
        listen(window, "resize", updateMore);
        main.append(policyRow, nameField, descriptionField);
        const colorField = element("div", "member-object-field member-object-color-field");
        const colorLabel = element("label", "member-object-label", "Anchor Color:");
        const colorNote = element("p", "member-header-menu-note", "Used to identify this anchor throughout the app.");
        const colorInput = element("input", "member-object-color-input");
        colorInput.id = "member-add-overlay-anchor-color";
        colorInput.type = "color";
        const storedColor = editing && typeof profile.color === "string" ? profile.color : null;
        colorInput.value = storedColor && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(storedColor)
            ? storedColor.slice(0, 7).toLowerCase() : "#397fb0";
        colorLabel.htmlFor = colorInput.id;
        const colorEdit = button("member-object-link", "Change color");
        listen(colorEdit, "click", () => {
            if (saving || accountChanged()) return;
            if (typeof colorInput.showPicker === "function") colorInput.showPicker();
            else colorInput.click();
        });
        colorField.append(colorLabel, colorNote, colorInput, colorEdit);
        main.appendChild(colorField);
        layout.append(side, main);

        const actions = element("div", "member-add-dialog-actions");
        const save = button("member-add-dialog-save", "Save");
        save.type = "submit";
        const cancel = button("member-add-dialog-cancel", "Cancel");
        const unsavedIndicator = element("span", "member-card-unsaved-indicator", "Unsaved changes");
        unsavedIndicator.setAttribute("role", "status");
        if (editing) actions.append(unsavedIndicator, cancel, save);
        else actions.append(save, cancel);

        // Compare every editable field against its value when the dialog opened.
        // The color picker exposes RGB. An unchanged picker never overwrites the stored color.
        function draftValues() {
            return {
                displayName: nameInput.value.trim(),
                description: descriptionInput.value.trim(),
                visibility: visibilityChoice,
                permission: permissionChoice,
                color: colorInput.value
            };
        }
        const savedValues = editing ? Object.freeze(draftValues()) : null;
        function dirtyFields() {
            const draft = draftValues();
            return Object.fromEntries(Object.keys(draft).map(key =>
                [key, Boolean(savedValues && draft[key] !== savedValues[key])]));
        }
        function isDirty(changed = dirtyFields()) {
            return Object.values(changed).some(Boolean);
        }

        const status = host.createStatusMessage();
        status.classList.add("member-add-dialog-status");
        form.append(heading, layout, actions, status);
        dialog.appendChild(form);
        function syncSave() {
            const changed = dirtyFields();
            const dirty = isDirty(changed);
            nameLabel.classList.toggle("is-anchor-field-dirty", changed.displayName);
            descriptionLabel.classList.toggle("is-anchor-field-dirty", changed.description);
            visibilityMenu.root.classList.toggle("is-anchor-field-dirty", changed.visibility);
            permissionMenu.root.classList.toggle("is-anchor-field-dirty", changed.permission);
            colorLabel.classList.toggle("is-anchor-field-dirty", changed.color);
            unsavedIndicator.classList.toggle("is-visible", dirty);
            save.disabled = saving || uncertain || !currentDestination()
                || (editing && (!dirty || !nameInput.value.trim()));
            close.disabled = cancel.disabled = saving;
            layout.inert = saving;
        }
        listen(nameInput, "input", syncSave);
        listen(descriptionInput, "input", syncSave);
        listen(colorInput, "input", syncSave);
        listen(colorInput, "change", syncSave);
        listen(expand, "click", () => {
            if (saving || accountChanged()) return;
            host.setTreeFullyOpen(expansion, !host.treeFullyOpen(expansion));
            paintTree();
        });
        listen(close, "click", () => { if (!saving) host.closeDialog(); });
        listen(cancel, "click", () => { if (!saving) host.closeDialog(); });
        listen(dialog, "cancel", event => { event.preventDefault(); if (!saving) host.closeDialog(); });
        listen(window, "focus", accountChanged);
        signal.addEventListener("abort", () => { visibilityMenu.close(); permissionMenu.close(); }, { once: true });
        listen(form, "submit", async event => {
            event.preventDefault();
            if (saving || uncertain || accountChanged() || (editing && !isDirty())) return;
            const displayName = nameInput.value.trim();
            if (!displayName) {
                status.textContent = "Name is required.";
                editName();
                nameInput.focus();
                return;
            }
            const destination = currentDestination();
            if (!destination) {
                status.textContent = "Select a parent, or This account for a standalone " + mode + ", before saving.";
                syncSave();
                return;
            }
            if (!host.currentAccountId()) {
                status.textContent = "The signed-in account is not available.";
                return;
            }
            saving = true;
            syncSave();
            status.textContent = "Saving...";
            visibilityMenu.close();
            permissionMenu.close();
            try {
                const saveRequest = {
                    accountId: openedAccountId, rows: snapshot.rows,
                    displayName, description: descriptionInput.value.trim(),
                    visibility: visibilityChoice, permission: permissionChoice,
                    destination: { objectType: destination.objectType, objectId: destination.objectId,
                        pathKey: destination.pathKey, anchorName: destination.anchorName || "" }
                };
                const setColor = editing && dirtyFields().color;
                const outcome = editing
                    ? await host.saveAnchorEdit(mode, { ...saveRequest, anchor: selectedRow,
                        setColor, color: setColor ? colorInput.value : null })
                    : await host.createAnchor(mode, { ...saveRequest, color: colorInput.value });
                if (!signal.aborted && !accountChanged()) {
                    if (outcome?.created || outcome?.saved) {
                        host.closeDialog();
                        return;
                    }
                    uncertain = outcome?.uncertain === true;
                    status.textContent = outcome?.status || "";
                }
            } catch (error) {
                if (!signal.aborted && !accountChanged()) {
                    uncertain = true;
                    status.textContent = "Save could not be confirmed. Close this dialog and reload the map before retrying.";
                }
            } finally {
                saving = false;
                if (!signal.aborted) syncSave();
            }
        });
        applyDestinationDefaults();
        paintPolicy();
        syncSave();
        paintTree();

        document.body.appendChild(dialog);
        dialog.showModal();
        nameEdit.focus();
        window.requestAnimationFrame(updateMore);
    }

    return { present };
})();
