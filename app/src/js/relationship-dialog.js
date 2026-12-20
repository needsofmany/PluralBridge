// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Approved relationship layout. Step 1 keeps all choices local; Save is unavailable. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.relationshipDialog = (function () {
    "use strict";

    function isEndpoint(row) {
        return Boolean(row && row.header !== true && row.objectId &&
            ["system", "group", "place", "member"].includes(row.objectType));
    }
    function objectKey(row) {
        return isEndpoint(row) ? row.objectType + ":" + String(row.objectId).toLowerCase() : "";
    }
    function endpointName(row) {
        return row ? row.anchorName || String(row.nodeLabel || "").replace(/^(?:Child System|System|Group|Place|Member):\s*/, "") : "";
    }
    function endpointContext(row) {
        const types = { system: "System", group: "Group", place: "Place", member: "Member" };
        return isEndpoint(row) ? types[row.objectType] + ": " + endpointName(row) : "";
    }
    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function present(host, opener) {
        const snapshot = host.readMapSnapshot();
        const rows = snapshot.rows || [];
        const accountId = snapshot.accountId || host.currentAccountId();
        const selected = rows.find(row => row.pathKey === snapshot.selectedPathKey);
        let source = isEndpoint(selected) ? selected : host.containingAnchor(snapshot);
        let target = null;
        let activeTab = "myself";
        let otherType = "none";
        const controller = new AbortController();
        const signal = controller.signal;
        host.setOpener(opener);
        host.setController(controller);
        const sourceExpansion = host.createTreeExpansion(rows);
        const targetExpansion = host.createTreeExpansion(rows);
        const policyMenus = [];
        const flags = {};
        const radios = {};
        const policyState = {
            myself: { visibility: "1", permission: "inherit" },
            another: { visibility: "1", permission: "inherit" }
        };

        const dialog = element("dialog", "member-add-dialog member-relationship-dialog");
        dialog.dataset.relationshipStep = "layout";
        dialog.dataset.relationshipTab = activeTab;
        dialog.setAttribute("aria-labelledby", "member-relationship-title");
        host.setDialog(dialog);
        const form = element("form", "member-add-dialog-form");
        const heading = element("div", "member-add-dialog-heading");
        const title = element("h2", "member-add-dialog-title");
        title.id = "member-relationship-title";
        const closeButton = element("button", "member-add-dialog-close", "\u00d7");
        closeButton.type = "button";
        closeButton.setAttribute("aria-label", "Close");
        heading.append(title, closeButton);

        const layout = element("div", "member-relationship-layout");
        function treeColumn(label, side) {
            const column = element("div", "member-relationship-column member-relationship-" + side);
            const caption = element("p", "member-relationship-column-label", label);
            const tree = element("div", "member-add-dialog-tree member-relationship-tree");
            tree.setAttribute("role", "group");
            tree.setAttribute("aria-label", label);
            column.append(caption, tree);
            return { column, tree };
        }
        const left = treeColumn("Who?", "source");
        const right = treeColumn("With who?", "target");
        const center = element("div", "member-relationship-center");
        const tabs = element("div", "member-card-tabs member-relationship-tabs");
        tabs.setAttribute("role", "tablist");
        tabs.setAttribute("aria-label", "Relationship perspective");
        const tabButtons = {};
        const panels = {};
        const panelHost = element("div", "member-relationship-panels");
        const sectionLabel = element("p", "member-relationship-column-label member-relationship-question");

        for (const tab of ["myself", "another"]) {
            const button = element("button", "member-card-tab", tab === "myself" ? "Myself" : "Another");
            button.type = "button";
            button.id = "member-relationship-" + tab + "-tab";
            button.setAttribute("role", "tab");
            button.setAttribute("aria-controls", "member-relationship-" + tab + "-panel");
            button.addEventListener("click", function () { selectTab(tab); }, { signal });
            button.addEventListener("keydown", function (event) {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === "Home" ? "myself" : event.key === "End" ? "another" : tab === "myself" ? "another" : "myself";
                selectTab(next);
                tabButtons[next].focus();
            }, { signal });
            tabButtons[tab] = button;
            tabs.appendChild(button);
            const panel = element("section", "member-relationship-tab-panel");
            panel.id = "member-relationship-" + tab + "-panel";
            panel.setAttribute("role", "tabpanel");
            panel.setAttribute("aria-labelledby", button.id);
            panels[tab] = panel;
            panelHost.appendChild(panel);
        }

        function choiceBox(label) {
            const box = element("fieldset", "member-relationship-choices");
            box.setAttribute("aria-label", label);
            return box;
        }
        const myselfChoices = choiceBox("About this object");
        for (const item of [["evolving", "Evolving"], ["unknown", "Unknown"], ["archived", "Archived"]]) {
            const label = element("label", "member-relationship-choice");
            const input = element("input");
            input.type = "checkbox";
            input.name = item[0];
            flags[item[0]] = input;
            label.append(input, element("span", "", item[1]));
            myselfChoices.appendChild(label);
        }
        panels.myself.appendChild(myselfChoices);
        const anotherChoices = choiceBox("What kind of relationship?");
        let friendChoice;
        for (const item of [["none", "None"], ["friend", "Friend"], ["sibling", "Sibling"], ["associated", "Associated"], ["related", "Related"]]) {
            const label = element("label", "member-relationship-choice");
            const input = element("input");
            input.type = "radio";
            input.name = "relationshipType";
            input.value = item[0];
            input.addEventListener("change", function () {
                if (input.checked) { otherType = input.value; paintPreview(); }
            }, { signal });
            radios[item[0]] = input;
            label.append(input, element("span", "", item[1]));
            if (item[0] === "friend") friendChoice = label;
            anotherChoices.appendChild(label);
        }
        panels.another.appendChild(anotherChoices);

        const hints = {};
        for (const tab of ["myself", "another"]) {
            const policies = element("div", "member-relationship-policies");
            hints[tab] = {};
            for (const kind of ["visibility", "permission"]) {
                const label = kind === "visibility" ? "Visible to:" : "Permissions:";
                const field = element("div", "member-add-dialog-policy-field");
                const caption = element("span", "member-add-dialog-label", label);
                const menu = host.createPolicyDropdown({
                    label: label,
                    choices: host.policyChoices(kind, true),
                    getValue: function () { return policyState[tab][kind]; },
                    setValue: function (value) {
                        policyState[tab][kind] = value;
                        paintHints();
                    }
                });
                menu.root.setAttribute("data-relationship-policy", tab + "-" + kind);
                policyMenus.push(menu);
                const hint = element("p", "member-policy-hint");
                hints[tab][kind] = hint;
                field.append(caption, menu.root, hint);
                policies.appendChild(field);
            }
            panels[tab].appendChild(policies);
        }
        center.append(tabs, sectionLabel, panelHost);
        layout.append(left.column, center, right.column);

        const preview = element("p", "member-relationship-preview");
        preview.setAttribute("aria-live", "polite");
        const actions = element("div", "member-add-dialog-actions");
        const saveButton = element("button", "member-add-dialog-save", "Save");
        saveButton.type = "submit";
        saveButton.disabled = true;
        saveButton.title = "Saving is not available yet.";
        const cancelButton = element("button", "member-add-dialog-cancel", "Cancel");
        cancelButton.type = "button";
        actions.append(saveButton, cancelButton);
        const status = element("p", "member-add-dialog-status", "Layout preview only. Saving is not available yet.");
        status.setAttribute("role", "status");
        form.append(heading, layout, preview, actions, status);
        dialog.appendChild(form);

        function current() {
            return !signal.aborted && (!accountId || host.currentAccountId() === accountId);
        }
        function closeMenus() { policyMenus.forEach(menu => menu.close()); }
        function paintHints() {
            const context = endpointContext(source);
            for (const tab of ["myself", "another"]) {
                const visibilityHint = hints[tab].visibility;
                visibilityHint.textContent = context ? "Visible to: " + context : "";
                visibilityHint.classList.toggle("is-quiet", !context);
                visibilityHint.setAttribute("aria-hidden", context ? "false" : "true");
                host.paintInheritanceHint(hints[tab].permission, policyState[tab].permission === "inherit", context);
            }
        }
        function paintPreview() {
            preview.hidden = activeTab === "myself";
            preview.textContent = source && target && otherType !== "none"
                ? endpointName(source) + " (" + otherType[0].toUpperCase() + otherType.slice(1) + " -> " + endpointName(target) + ")" : "";
        }
        function canSelectTarget(row) {
            return activeTab === "another" && isEndpoint(row) && Boolean(source) &&
                objectKey(source) !== objectKey(row) &&
                (source.objectType === "member") === (row.objectType === "member");
        }
        function paintTreeState(tree, side) {
            const selectedRow = side === "source" ? source : target;
            tree.querySelectorAll(".member-system-node-button").forEach(button => {
                const row = rows.find(item => item.pathKey === button.dataset.pathKey);
                const selected = Boolean(selectedRow && selectedRow.pathKey === button.dataset.pathKey);
                button.classList.toggle("is-active", selected);
                if (selected) button.setAttribute("aria-current", "true");
                else button.removeAttribute("aria-current");
                if (side === "target") {
                    const selectable = canSelectTarget(row);
                    button.disabled = !selectable;
                    button.setAttribute("aria-disabled", selectable ? "false" : "true");
                    button.classList.toggle("is-not-destination", !selectable);
                    button.classList.toggle("is-relationship-unavailable", !selectable);
                }
            });
            if (side === "target") {
                tree.querySelectorAll(".member-system-tree-toggle").forEach(button => {
                    button.disabled = activeTab !== "another";
                });
            }
        }
        function paintTree(tree, side) {
            const selectedRow = side === "source" ? source : target;
            host.renderDialogTree(tree, rows, side === "source" ? sourceExpansion : targetExpansion, {
                inlineMembers: true,
                selectedPathKey: selectedRow ? selectedRow.pathKey : "",
                memberTitle: "Select a Member to describe a Member relationship.",
                headingTitle: "This heading cannot be selected.",
                canSelect: function (row) {
                    if (!isEndpoint(row)) return false;
                    if (side === "source") return true;
                    return canSelectTarget(row);
                },
                onSelect: function (row) {
                    if (side === "target" && !canSelectTarget(row)) return;
                    if (!current()) { host.closeDialog(); return; }
                    closeMenus();
                    if (side === "source") {
                        source = row;
                        target = null;
                        otherType = "none";
                        Object.values(flags).forEach(input => { input.checked = false; });
                        for (const tab of ["myself", "another"]) {
                            policyState[tab].visibility = "1";
                            policyState[tab].permission = "inherit";
                        }
                    } else target = row;
                    paint(side === "source");
                },
                onChange: function () {
                    if (side === "source" || activeTab === "another") paintTree(tree, side);
                }
            });
            paintTreeState(tree, side);
        }
        function paint(rebuildTrees = true) {
            title.textContent = activeTab === "myself"
                ? "Add Relationship to:" + (source ? " " + endpointContext(source) : "")
                : "Add Relationship between" + (source ? " " + endpointContext(source) : "") +
                    (source && target ? " and " + endpointContext(target) : "");
            sectionLabel.textContent = activeTab === "another" ? "What kind of relationship?" : source && source.objectType === "member" ? "About this member" : "About this anchor";
            const targetDisabled = activeTab === "myself";
            right.column.inert = targetDisabled;
            right.column.setAttribute("aria-disabled", targetDisabled ? "true" : "false");
            right.column.classList.toggle("is-disabled", targetDisabled);
            for (const tab of ["myself", "another"]) {
                panels[tab].hidden = tab !== activeTab;
                tabButtons[tab].classList.toggle("is-active", tab === activeTab);
                tabButtons[tab].setAttribute("aria-selected", tab === activeTab ? "true" : "false");
                tabButtons[tab].tabIndex = tab === activeTab ? 0 : -1;
            }
            friendChoice.hidden = !source || source.objectType !== "member";
            Object.keys(radios).forEach(type => { radios[type].checked = type === otherType; });
            policyMenus.forEach(menu => menu.refresh());
            paintHints();
            if (rebuildTrees) {
                paintTree(left.tree, "source");
                paintTree(right.tree, "target");
            } else {
                paintTreeState(left.tree, "source");
                paintTreeState(right.tree, "target");
            }
            paintPreview();
        }
        function selectTab(tab) {
            if (!current()) { host.closeDialog(); return; }
            closeMenus();
            activeTab = tab;
            dialog.dataset.relationshipTab = tab;
            paint();
        }
        closeButton.addEventListener("click", function () { host.closeDialog(); }, { signal });
        cancelButton.addEventListener("click", function () { host.closeDialog(); }, { signal });
        dialog.addEventListener("cancel", function (event) { event.preventDefault(); host.closeDialog(); }, { signal });
        form.addEventListener("submit", function (event) { event.preventDefault(); }, { signal });
        signal.addEventListener("abort", closeMenus, { once: true });
        document.body.appendChild(dialog);
        paint();
        dialog.showModal();
        tabButtons.myself.focus();
    }
    return { present: present };
})();
