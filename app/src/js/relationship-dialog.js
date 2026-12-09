/**
 * Relationship dialog. It chooses two anchors and holds one relationship preview.
 * This file does not own the dialog slot, preview maps, custom relationship-type lists, or sign-out cleanup.
 * present receives a host from members.js.
 * readMapSnapshot and containingAnchor supply the map. currentAccountId is the signed-in account.
 * createTreeExpansion and renderDialogTree draw the shared tree. This dialog does not pass inlineMembers.
 * createPolicyDropdown, policyChoices, and paintInheritanceHint are the shared menus and hints.
 * dialogPencil and createStatusMessage are the shared icon and status line.
 * holdAccountPreview stores the draft. closeDialog runs the shared cleanup.
 * relationshipObjectKey is the shared endpoint key. relationshipPreviews reads the account preview list for cycle detection.
 * customRelationshipTypes returns the account list owned by members.js. setOpener, setController, and setDialog write the shared slot.
 */

window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the relationship dialog.
 * The host owns helpers, preview maps, custom relationship types, and slot state.
 * @returns {{present: function(object, Element): void}} The relationship dialog API.
 */
window.PluralBridge.relationshipDialog = (function () {

    const supportedRelationshipTypes = [
        { id: "parent", label: "Parent" },
        { id: "sibling", label: "Sibling" },
        { id: "related", label: "Related" },
        { id: "associated", label: "Associated" },
        { id: "subsystem", label: "Subsystem" },
        { id: "evolving", label: "Evolving" }
    ];
/**
     * Draws the relationship arrow.
     *
     * @returns {SVGElement} The arrow icon.
     */
    function relationshipArrow() {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-relationship-arrow-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "40");
        svg.setAttribute("height", "40");
        svg.setAttribute("fill", "none");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("d", "M4 12h14M14 6l6 6-6 6");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.75");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        return svg;
    }
/**
     * Builds an id for a custom relationship label.
     *
     * @param {string} label Typed label. Non-letters become hyphens, and a random suffix keeps repeated labels distinct.
     * @returns {string} The custom id.
     */
    function customRelationshipId(label) {
        const slug = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "type";
        return "custom:" + slug + ":" + Math.random().toString(36).slice(2, 8);
    }
/**
     * Lists the built-in relationship types and the custom types stored for one account.
     *
     * @param {string} accountId Account whose custom types are appended. A missing account adds none.
     * @returns {Array<object>} Choice objects with id, label, icon, disabled, and custom.
     */
    function relationshipTypeChoices(accountId, customTypes) {
        /**
         * Copies one built-in relationship type into a choice.
         *
         * @param {object} item Supported type with id and label.
         * @returns {object} The choice.
         */
        const choices = supportedRelationshipTypes.map(function (item) {
            return { id: item.id, label: item.label, icon: "link", disabled: false, custom: false };
        });
        const custom = customTypes || [];
        /**
         * Appends one custom relationship type.
         *
         * @param {object} item Custom type with id and label.
         * @returns {void} Nothing is returned.
         */
        custom.forEach(function (item) {
            choices.push({
                id: item.id,
                label: item.label,
                icon: "link",
                disabled: false,
                custom: true
            });
        });
        return choices;
    }
/**
     * Reports whether a row can be a relationship endpoint.
     *
     * @param {object} row Map row. Headers and rows without an id are excluded. system, group, and place qualify.
     * @returns {boolean} True for an endpoint.
     */
    function anchorEndpoint(row) {
        return Boolean(
            row &&
            row.header !== true &&
            row.objectId &&
            (row.objectType === "system" || row.objectType === "group" || row.objectType === "place")
        );
    }
/**
     * Reports whether a parent relationship would point a child at one of its own ancestors.
     *
     * @param {object} host Members host. Cycle detection reads its account id, endpoint key, and preview list.
     * @param {object} snapshot Map snapshot whose rows supply parent links.
     * @param {object} parentRow Proposed parent, the left endpoint.
     * @param {object} childRow Proposed child, the right endpoint.
     * @returns {boolean} True for the same endpoint or when the proposed parent is already under the proposed child.
     */
    function parentLinkWouldCycle(host, snapshot, parentRow, childRow) {
        const parentKey = host.relationshipObjectKey(parentRow);
        const childKey = host.relationshipObjectKey(childRow);
        if (!parentKey || !childKey || parentKey === childKey) {
            return parentKey !== "" && parentKey === childKey;
        }

        const byPath = {};
        /**
         * Indexes one snapshot row by path key for the cycle walk.
         *
         * @param {object} row Map row. A row without pathKey is skipped.
         * @returns {void} Nothing is returned.
         */
        (snapshot.rows || []).forEach(function (row) {
            if (row.pathKey) {
                byPath[row.pathKey] = row;
            }
        });
        const parentsOf = {};
        /**
         * Records one parent key for a child key.
         *
         * @param {string} child Child object key.
         * @param {string} parent Parent object key. Equal or empty keys are ignored.
         * @returns {void} Nothing is returned.
         */
        function addParent(child, parent) {
            if (!child || !parent || child === parent) {
                return;
            }
            if (!parentsOf[child]) {
                parentsOf[child] = [];
            }
            if (parentsOf[child].indexOf(parent) < 0) {
                parentsOf[child].push(parent);
            }
        }
        /**
         * Adds the nearest keyed ancestor of one map row.
         *
         * @param {object} row Map row. A row without an object key or parent path is skipped.
         * @returns {void} Nothing is returned.
         */
        (snapshot.rows || []).forEach(function (row) {
            const child = host.relationshipObjectKey(row);
            if (!child || !row.parentPathKey) {
                return;
            }
            let current = byPath[row.parentPathKey];
            const seen = {};
            while (current && current.pathKey && !seen[current.pathKey]) {
                seen[current.pathKey] = true;
                const parent = host.relationshipObjectKey(current);
                if (parent) {
                    addParent(child, parent);
                    break;
                }
                current = current.parentPathKey ? byPath[current.parentPathKey] : null;
            }
        });
        const accountId = host.currentAccountId();
        const previews = host.relationshipPreviews(accountId);
        /**
         * Adds a stored parent-relationship preview to the cycle graph.
         *
         * @param {object} record Preview record. Other kinds and relationship types are skipped.
         * @returns {void} Nothing is returned.
         */
        previews.forEach(function (record) {
            if (!record || record.previewKind !== "relationship" || record.relationshipType !== "parent") {
                return;
            }
            addParent(host.relationshipObjectKey(record.target), host.relationshipObjectKey(record.source));
        });

        const seen = {};
        const stack = (parentsOf[parentKey] || []).slice();
        while (stack.length) {
            const key = stack.pop();
            if (!key || seen[key]) {
                continue;
            }
            if (key === childKey) {
                return true;
            }
            seen[key] = true;
            /**
             * Continues the ancestor walk through one parent.
             *
             * @param {string} next Parent object key.
             * @returns {void} Nothing is returned.
             */
            (parentsOf[key] || []).forEach(function (next) {
                stack.push(next);
            });
        }
        return false;
    }
/**
     * Opens the relationship dialog and holds a chosen relationship as a preview.
     *
     * @param {Element} opener Element that opened the dialog.
     * @returns {void} The dialog is modal.
     */
    function present(host, opener) {
    const readMapSnapshot = host.readMapSnapshot;
    const currentAccountId = host.currentAccountId;
    const createTreeExpansion = host.createTreeExpansion;
    const containingAnchor = host.containingAnchor;
    const renderDialogTree = host.renderDialogTree;
    const createPolicyDropdown = host.createPolicyDropdown;
    const policyChoices = host.policyChoices;
    const paintInheritanceHint = host.paintInheritanceHint;
    const dialogPencil = host.dialogPencil;
    const createStatusMessage = host.createStatusMessage;
    const holdAccountPreview = host.holdAccountPreview;
    const closeAddMemberDialog = host.closeDialog;
    const relationshipObjectKey = host.relationshipObjectKey;
        const snapshot = readMapSnapshot();
        const openedAccountId = snapshot.accountId || currentAccountId();
        host.setOpener(opener);
        const controller = new AbortController();
        host.setController(controller);
        const signal = controller.signal;
        const leftExpansion = createTreeExpansion(snapshot.rows);
        const rightExpansion = createTreeExpansion(snapshot.rows);
        const relationshipChoices = relationshipTypeChoices(openedAccountId, host.customRelationshipTypes(openedAccountId));
        let leftRow = containingAnchor(snapshot);
        let rightRow = null;
        let relationshipType = "sibling";
        let visibilityChoice = "inherit";
        let permissionChoice = "inherit";

        const dialog = document.createElement("dialog");
        dialog.className = "member-add-dialog member-relationship-dialog";
        dialog.setAttribute("aria-labelledby", "member-relationship-title");
        host.setDialog(dialog);

        const title = document.createElement("h2");
        title.id = "member-relationship-title";
        title.className = "member-add-dialog-title";
        title.textContent = "Add Relationship";

        const closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.className = "member-add-dialog-close";
        closeButton.setAttribute("aria-label", "Close");
        closeButton.textContent = "×";

        const layout = document.createElement("div");
        layout.className = "member-relationship-layout";

        /**
         * Reads the visible name of a relationship endpoint.
         *
         * @param {object} row Endpoint row. A missing row returns an empty string.
         * @returns {string} anchorName, otherwise nodeLabel.
         */
        function endpointName(row) {
            if (!row) {
                return "";
            }
            return row.anchorName || row.nodeLabel || "";
        }

        /**
         * Redraws one side of the relationship tree.
         *
         * @param {HTMLElement} host Tree container for this side.
         * @param {string} side left uses the source selection. Any other value uses the target selection.
         * @returns {void} Nothing is returned.
         */
        function paintTree(host, side) {
            const selected = side === "left" ? leftRow : rightRow;
            renderDialogTree(host, snapshot.rows, side === "left" ? leftExpansion : rightExpansion, {
                selectedPathKey: selected && selected.pathKey ? selected.pathKey : "",
                memberTitle: "Members stay visible and cannot be relationship endpoints.",
                headingTitle: "This heading cannot be a relationship endpoint.",
                /**
                 * Allows selection of system, group, and place endpoints.
                 *
                 * @param {object} row Tree row.
                 * @returns {boolean} True when the row can be an endpoint.
                 */
                canSelect: function (row) {
                    return anchorEndpoint(row);
                },
                /**
                 * Stores the selected endpoint for this side.
                 *
                 * @param {object} row Selected row. The left side is the source and the other side is the target.
                 * @returns {void} Nothing is returned.
                 */
                onSelect: function (row) {
                    if (side === "left") {
                        leftRow = row;
                    } else {
                        rightRow = row;
                    }
                    paint();
                },
                /**
                 * Redraws this side after its expansion changes.
                 *
                 * @returns {void} Nothing is returned.
                 */
                onChange: function () {
                    paintTree(host, side);
                },
                emptyText: "The signed-in account map is not available."
            });
        }

        /**
         * Builds one labeled relationship column and its tree.
         *
         * @param {string} labelText Column label.
         * @param {string} side left or the target side.
         * @returns {object} The column element and its tree host.
         */
        function column(labelText, side) {
            const wrap = document.createElement("div");
            wrap.className = "member-relationship-column";
            const label = document.createElement("p");
            label.className = "member-add-dialog-side-label member-relationship-column-label";
            label.textContent = labelText;
            const tree = document.createElement("div");
            tree.className = "member-add-dialog-tree member-relationship-tree";
            tree.setAttribute("role", "group");
            tree.setAttribute("aria-label", labelText);
            wrap.appendChild(label);
            wrap.appendChild(tree);
            wrap.tree = tree;
            wrap.side = side;
            return wrap;
        }

        const leftColumn = column("Who?", "left");
        const rightColumn = column("With who?", "right");
        const center = document.createElement("div");
        center.className = "member-relationship-center";
        const kindLabel = document.createElement("p");
        kindLabel.className = "member-add-dialog-label member-relationship-column-label";
        kindLabel.textContent = "What kind of relationship?";
        const kindRow = document.createElement("div");
        kindRow.className = "member-relationship-kind";
        const kindMenu = createPolicyDropdown({
            label: "Relationship type",
            choices: relationshipChoices,
            /**
             * Reads the selected relationship type.
             *
             * @returns {string} The type id.
             */
            getValue: function () { return relationshipType; },
            /**
             * Stores the selected relationship type.
             *
             * @param {string} next Type id. A missing value becomes sibling.
             * @returns {void} Nothing is returned.
             */
            setValue: function (next) {
                relationshipType = next || "sibling";
                paint();
            }
        });
        const kindPencil = document.createElement("button");
        kindPencil.type = "button";
        kindPencil.className = "member-add-dialog-pencil is-revealed";
        kindPencil.setAttribute("aria-label", "Add a relationship type");
        kindPencil.title = "Add a relationship type";
        kindPencil.appendChild(dialogPencil());
        const arrow = document.createElement("span");
        arrow.className = "member-relationship-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.appendChild(relationshipArrow());
        kindRow.appendChild(kindMenu.root);
        kindRow.appendChild(kindPencil);
        kindRow.appendChild(arrow);
        const typeEditor = document.createElement("div");
        typeEditor.className = "member-relationship-type-editor";
        typeEditor.hidden = true;
        const typeInput = document.createElement("input");
        typeInput.type = "text";
        typeInput.className = "member-relationship-type-input";
        typeInput.placeholder = "Enter relationship type";
        typeInput.setAttribute("aria-label", "Relationship type name");
        typeInput.autocomplete = "off";
        const typeAdd = document.createElement("button");
        typeAdd.type = "button";
        typeAdd.className = "member-relationship-type-add";
        typeAdd.textContent = "Add";
        const typeCancel = document.createElement("button");
        typeCancel.type = "button";
        typeCancel.className = "member-relationship-type-cancel";
        typeCancel.textContent = "Cancel";
        const typeStatus = document.createElement("p");
        typeStatus.className = "member-relationship-type-status";
        const typeActions = document.createElement("div");
        typeActions.className = "member-relationship-type-actions";
        typeActions.appendChild(typeAdd);
        typeActions.appendChild(typeCancel);
        typeEditor.appendChild(typeInput);
        typeEditor.appendChild(typeActions);
        typeEditor.appendChild(typeStatus);

        const visibilityHint = document.createElement("p");
        visibilityHint.className = "member-policy-hint";
        const permissionHint = document.createElement("p");
        permissionHint.className = "member-policy-hint";
        const visibilityMenu = createPolicyDropdown({
            label: "Visible to",
            choices: policyChoices("visibility", false),
            /**
             * Reads the relationship visibility choice.
             *
             * @returns {string} The visibility id.
             */
            getValue: function () { return visibilityChoice; },
            /**
             * Stores the relationship visibility choice.
             *
             * @param {string} next Choice id. A missing value becomes inherit.
             * @returns {void} Nothing is returned.
             */
            setValue: function (next) {
                visibilityChoice = next || "inherit";
                paint();
            }
        });
        const permissionMenu = createPolicyDropdown({
            label: "Permissions",
            choices: policyChoices("permission", false),
            /**
             * Reads the relationship permission choice.
             *
             * @returns {string} The permission id.
             */
            getValue: function () { return permissionChoice; },
            /**
             * Stores the relationship permission choice.
             *
             * @param {string} next Choice id. A missing value becomes inherit.
             * @returns {void} Nothing is returned.
             */
            setValue: function (next) {
                permissionChoice = next || "inherit";
                paint();
            }
        });

        /**
         * Wraps a relationship policy control with its label and hint.
         *
         * @param {string} text Label text.
         * @param {HTMLElement} control Policy dropdown root.
         * @param {HTMLElement} hint Inheritance hint.
         * @returns {HTMLDivElement} The field.
         */
        function labeled(text, control, hint) {
            const field = document.createElement("div");
            field.className = "member-add-dialog-policy-field";
            const label = document.createElement("span");
            label.className = "member-add-dialog-label";
            label.textContent = text;
            field.appendChild(label);
            field.appendChild(control);
            field.appendChild(hint);
            return field;
        }

        const kindBlock = document.createElement("div");
        kindBlock.className = "member-relationship-kind-block";
        kindBlock.appendChild(kindRow);
        kindBlock.appendChild(typeEditor);
        const centerBody = document.createElement("div");
        centerBody.className = "member-relationship-center-body";
        centerBody.appendChild(kindBlock);
        centerBody.appendChild(labeled("Visible to:", visibilityMenu.root, visibilityHint));
        centerBody.appendChild(labeled("Permissions:", permissionMenu.root, permissionHint));
        center.appendChild(kindLabel);
        center.appendChild(centerBody);

        const status = createStatusMessage();
        status.classList.add("member-add-dialog-status");
        const preview = document.createElement("p");
        preview.className = "member-relationship-preview";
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

        /**
         * Repaints both relationship trees, the inheritance hints, and the preview sentence.
         *
         * @returns {void} Nothing is returned.
         */
        function paint() {
            paintTree(leftColumn.tree, "left");
            paintTree(rightColumn.tree, "right");
            const sourceName = endpointName(leftRow);
            paintInheritanceHint(visibilityHint, visibilityChoice === "inherit", sourceName);
            paintInheritanceHint(permissionHint, permissionChoice === "inherit", sourceName);
            visibilityMenu.refresh();
            permissionMenu.refresh();
            kindMenu.refresh();
            /**
             * Finds the choice for the selected relationship type.
             *
             * @param {object} item Relationship choice.
             * @returns {boolean} True when the choice id is the selected type.
             */
            const typeLabel = relationshipChoices.filter(function (item) {
                return item.id === relationshipType;
            })[0];
            const typeText = typeLabel ? (typeLabel.custom ? typeLabel.label : typeLabel.id) : relationshipType;
            preview.textContent = sourceName && endpointName(rightRow)
                ? "Relationship: " + sourceName + " (" + typeText + " → " + endpointName(rightRow) + ")"
                : "Relationship: Select who the relationship starts from and who it points to.";
        }

        const form = document.createElement("form");
        form.className = "member-add-dialog-form";
        const headingRow = document.createElement("div");
        headingRow.className = "member-relationship-heading";
        headingRow.appendChild(title);
        headingRow.appendChild(closeButton);
        form.appendChild(headingRow);
        layout.appendChild(leftColumn);
        layout.appendChild(center);
        layout.appendChild(rightColumn);
        form.appendChild(layout);
        const footer = document.createElement("div");
        footer.className = "member-relationship-footer";
        footer.appendChild(actions);
        footer.appendChild(preview);
        form.appendChild(footer);
        form.appendChild(status);
        dialog.appendChild(form);
        paint();

        /**
         * Adds a custom relationship type for the current account and selects it.
         *
         * @param {string} label Typed label. A blank or duplicate label sets the status and does not add a type.
         * @returns {void} A missing account sets the status and stores nothing.
         */
        function rememberRelationshipType(label) {
            const name = label.trim();
            if (!name) {
                typeStatus.textContent = "Enter a relationship type.";
                typeInput.focus();
                return;
            }
            const accountId = currentAccountId();
            if (!accountId || accountId !== openedAccountId) {
                typeStatus.textContent = "The signed-in account is not available, so this relationship type was not stored.";
                return;
            }
            /**
             * Reports whether a relationship label is already in the choice list.
             *
             * @param {object} item Relationship choice.
             * @returns {boolean} True when the labels match, ignoring case.
             */
            const duplicate = relationshipChoices.some(function (item) {
                return item.label.toLowerCase() === name.toLowerCase();
            });
            if (duplicate) {
                typeStatus.textContent = "That relationship type is already available.";
                typeInput.focus();
                return;
            }
            const record = {
                id: customRelationshipId(name),
                label: name,
                custom: true
            };
            host.customRelationshipTypes(accountId).push(record);
            relationshipChoices.push({
                id: record.id,
                label: record.label,
                icon: "link",
                disabled: false,
                custom: true
            });
            relationshipType = record.id;
            typeInput.value = "";
            typeStatus.textContent = "";
            typeEditor.hidden = true;
            paint();
        }

        /**
         * Shows the custom relationship-type editor.
         *
         * @returns {void} Nothing is returned.
         */
        kindPencil.addEventListener("click", function () {
            typeEditor.hidden = false;
            typeStatus.textContent = "";
            typeInput.focus();
        }, { signal: signal });
        /**
         * Hides the custom relationship-type editor.
         *
         * @returns {void} Nothing is returned.
         */
        typeCancel.addEventListener("click", function () {
            typeEditor.hidden = true;
            typeStatus.textContent = "";
        }, { signal: signal });
        /**
         * Adds the typed relationship type.
         *
         * @returns {void} Nothing is returned.
         */
        typeAdd.addEventListener("click", function () {
            rememberRelationshipType(typeInput.value);
        }, { signal: signal });
        /**
         * Adds the typed relationship type when Enter is pressed.
         *
         * @param {KeyboardEvent} event Enter is prevented so the dialog form does not submit.
         * @returns {void} Nothing is returned.
         */
        typeInput.addEventListener("keydown", function (event) {
            if (event.key === "Enter") {
                event.preventDefault();
                rememberRelationshipType(typeInput.value);
            }
        }, { signal: signal });

        closeButton.addEventListener("click", closeAddMemberDialog, { signal: signal });
        cancelButton.addEventListener("click", closeAddMemberDialog, { signal: signal });
        /**
         * Closes the relationship dialog when the browser cancel event fires.
         *
         * @param {Event} event Dialog cancel event.
         * @returns {void} Nothing is returned.
         */
        dialog.addEventListener("cancel", function (event) {
            event.preventDefault();
            closeAddMemberDialog();
        }, { signal: signal });
        /**
         * Holds the relationship as an account preview.
         * Missing endpoints, a parent cycle, the same anchor on both sides, or a missing account set the status and store nothing.
         *
         * @param {SubmitEvent} event Form submission. The browser submit is cancelled.
         * @returns {Promise<void>} The promise settles after the status is written. holdAccountPreview does not reject.
         */
        form.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (!anchorEndpoint(leftRow) || !anchorEndpoint(rightRow)) {
                status.textContent = "Choose a system, group, or place for both sides of the relationship.";
                return;
            }
            if (relationshipType === "parent" && parentLinkWouldCycle(host, snapshot, leftRow, rightRow)) {
                status.textContent = "This would create a circular parent relationship.";
                return;
            }
            if (relationshipObjectKey(leftRow) === relationshipObjectKey(rightRow)) {
                status.textContent = "Choose two different anchors. An anchor cannot be related to itself in this preview.";
                return;
            }
            if (!currentAccountId()) {
                status.textContent = "The signed-in account is not available, so this relationship preview was not stored.";
                return;
            }
            const label = endpointName(leftRow) + " (" + relationshipType + "-> " + endpointName(rightRow) + ")";
            saveButton.disabled = true;
            try {
                const outcome = await holdAccountPreview("relationship", {
                    displayName: label,
                    previewLabel: label,
                    relationshipType: relationshipType,
                    visibility: visibilityChoice,
                    permission: permissionChoice,
                    source: {
                        objectType: leftRow.objectType,
                        objectId: leftRow.objectId,
                        pathKey: leftRow.pathKey,
                        anchorName: leftRow.anchorName || ""
                    },
                    target: {
                        objectType: rightRow.objectType,
                        objectId: rightRow.objectId,
                        pathKey: rightRow.pathKey,
                        anchorName: rightRow.anchorName || ""
                    },
                    destination: {
                        objectType: leftRow.objectType,
                        objectId: leftRow.objectId,
                        pathKey: leftRow.pathKey,
                        anchorName: leftRow.anchorName || ""
                    }
                });
                status.textContent = outcome && outcome.status ? outcome.status : "";
            } finally {
                if (saveButton.isConnected) {
                    saveButton.disabled = false;
                }
            }
        }, { signal: signal });

        document.body.appendChild(dialog);
        dialog.showModal();
    }

    return {
        present: present
    };
})();
